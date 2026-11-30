// PaperDesk Importer service worker: detects PDFs the browser loads or downloads and lists them as candidates; only
// the user's "保存到文献库" (with the folders chosen first) fetches the bytes with the browser's own access to the site
// and submits them to the paired local PaperDesk (PD-EXT-001/002, HOF-20261119-001 r18).
import {
  candidateFromDownload, candidateFromResponse, candidatesFromPage, isOwnUrl, isRestrictedUrl, isWebUrl,
  normalizeUrl, ownOrigins, readDeclaredPdfLinks, sitePattern, displayFilename, urlFilename,
} from './lib/detect.js';
import * as T from './lib/tasks.js';
import {t} from './lib/i18n.js';
import {fetchPdf, FetchError} from './lib/fetch-pdf.js';
import {createRefererRules, refererFor} from './lib/referer.js';
import {createClient, normalizeServer, PaperDeskError} from './lib/paperdesk.js';
import {OFF_KEY, offSet, siteTurnedOff} from './lib/sites.js';
import {createSourceContext} from './lib/source-context.js';

const RETRY_ALARM = 'paperdesk-retry';
const RETENTION_ALARM = 'paperdesk-retention';
const OFFLINE_DELAY = 60 * 1000;
const NO_RECEIPT_DELAY = 15 * 1000;

let state = null; // {connection, tasks}; connection = {server, connectionId, name, secret, status}
let loading = null;
let chain = Promise.resolve();
let pumping = false;
let savingSource=Promise.resolve();
const controllers = new Map(); // task id -> AbortController for an in-flight fetch in this worker
const receiptRetries = new Set(); // This worker's explicit Retry clicks; never persisted or treated as a new request.
// One temporary Referer rule per PDF fetch (HOF-20261121-006 r2); creating it removes rules a stopped worker left.
const referers = createRefererRules({dnr: chrome.declarativeNetRequest, extensionId: chrome.runtime.id});

function serial(fn) {
  const run = chain.then(fn, fn);
  chain = run.catch(() => {});
  return run;
}

function load() {
  // A persisted state may exist while source-session restoration is still awaiting Chrome.
  // Every public action must join that same initialization, rather than using the partial cache.
  if (loading) return loading;
  if (state) return Promise.resolve(state);
  loading ||= (async () => {
    const stored = await chrome.storage.local.get(['connection', 'tasks', 'retentionVersion', 'retentionRecovery']);
    let tasks=Array.isArray(stored.tasks)?stored.tasks:[];
    if(stored.retentionVersion!==3){
      let recovery=stored.retentionRecovery;
      if(!recovery&&(stored.connection||tasks.length)){recovery={created:Date.now(),verified:null,connection:stored.connection||null,tasks:structuredClone(tasks)};await chrome.storage.local.set({retentionRecovery:recovery});}
      if(recovery){
        const readback=(await chrome.storage.local.get(['retentionRecovery'])).retentionRecovery;
        if(JSON.stringify(readback)!==JSON.stringify(recovery))throw new Error('Extension recovery copy verification failed');
      }
      tasks=await T.upgradeTaskKeys(tasks);
      await chrome.storage.local.set({tasks});
      const readback=(await chrome.storage.local.get(['tasks'])).tasks;
      if(JSON.stringify(readback)!==JSON.stringify(tasks))throw new Error('Extension task migration verification failed');
      await chrome.storage.local.set({retentionVersion:3,...(recovery?{retentionRecovery:{...recovery,verified:recovery.verified??Date.now()}}:{})});
    }
    // The retired auto-import switch (r18) is dropped from a stored connection; its tasks stay as they are.
    const {autoImport, ...connection} = stored.connection || {};
    // A fresh worker has nothing in flight: anything left mid-way is requeued (and reconciled if it was uploading).
    const loaded = {connection: stored.connection ? connection : null, tasks: T.pruneHistory(T.recover(tasks))};
    // Do not publish a usable worker state before its recovered tasks are durably stored.
    await persist(loaded);
    state = loaded;
    if(chrome.storage.session){
      const saved=await chrome.storage.session.get(['sourceContext']).catch(()=>({}));
      sourceContext.restore(saved.sourceContext);
    }
    await persistSource().catch(()=>{});
    return state;
  })().catch(error => { state = null; throw error; }).finally(() => { loading = null; });
  return loading;
}

async function persist(current = state) {
  current.tasks=T.pruneHistory(current.tasks.filter(task=>task.status!=='deleted'));
  const stored=await chrome.storage.local.get(['retentionRecovery']);
  if(Number.isFinite(stored.retentionRecovery?.verified)&&stored.retentionRecovery.verified+T.HISTORY_MS<=Date.now())await chrome.storage.local.remove('retentionRecovery');
  await chrome.storage.local.set({connection: current.connection, tasks: current.tasks});
  // Loading persists a private candidate first; its source context is restored only after publication.
  if(current === state)await persistSource().catch(()=>{});
  await showMark(T.badge(current.tasks));
}

// Status is drawn inside the icon's bottom-right corner; Chrome's own badge sits outside the square and cannot move.
const ICON_SIZES = [16, 32];
let iconImages = null;
async function iconImage(size) {
  const blob = await (await fetch(chrome.runtime.getURL(`icons/paperdesk-${size}.png`))).blob();
  return createImageBitmap(blob);
}
async function paintIcon(color) {
  if (typeof OffscreenCanvas === 'undefined') return;
  iconImages ||= await Promise.all(ICON_SIZES.map(iconImage));
  const imageData = {};
  ICON_SIZES.forEach((size, index) => {
    const canvas = new OffscreenCanvas(size, size), g = canvas.getContext('2d');
    g.drawImage(iconImages[index], 0, 0, size, size);
    if (color) {
      const r = size * 0.19, c = size * 0.74;
      g.beginPath(); g.arc(c, c, r + Math.max(1, size / 16), 0, Math.PI * 2); g.fillStyle = '#ffffff'; g.fill();
      g.beginPath(); g.arc(c, c, r, 0, Math.PI * 2); g.fillStyle = color; g.fill();
    }
    imageData[size] = g.getImageData(0, 0, size, size);
  });
  await chrome.action.setIcon({imageData});
}
async function showMark(mark) {
  await chrome.action.setBadgeText({text: ''});
  const title = mark.text === '?' ? t('PaperDesk Importer · {0} 项待处理', mark.count) : mark.text === '!' ? t('PaperDesk Importer · 有导入失败')
    : mark.text ? t('PaperDesk Importer · {0} 项进行中', mark.text) : 'PaperDesk Importer';
  await chrome.action.setTitle({title});
  await paintIcon(mark.text ? mark.color : '').catch(() => {});
}

function mutate(fn) {
  return serial(async () => {
    await load();
    const result = fn(state);
    await persist();
    return result;
  });
}

const own = () => ownOrigins(state?.connection?.server || '');
const findTask = id => state.tasks.find(task => task.id === id);
const client = () => createClient({server: state.connection.server, secret: state.connection.secret});
const sourceContext=createSourceContext({own});
function persistSource(){
  if(!chrome.storage.session)return Promise.resolve();
  const result=savingSource.then(async()=>{
    const value=sourceContext.snapshot();
    if(value.launches.length||value.requests.length||value.documents.length||value.openers.length)await chrome.storage.session.set({sourceContext:value});
    else await chrome.storage.session.remove('sourceContext');
  });
  savingSource=result.catch(()=>{});return result;
}
async function sourceEvent(action){await load();action();await persistSource().catch(()=>{});}

function publicConnection(connection) {
  if (!connection) return null;
  const {secret, ...rest} = connection;
  return {...rest, paired: Boolean(secret)};
}

// Detection -----------------------------------------------------------------------------------------------------

// Every candidate waits for the user's "保存到文献库" (r18); nothing is fetched or imported on discovery.
// activeTab: found by the user's "check this page" in the popup, which grants access to that tab's site once.
// A built-in site the user turned off in the extension settings gets no automatic handling (PD-EXT-004).
async function siteOff() {
  const stored = await chrome.storage.local.get([OFF_KEY]).catch(() => ({}));
  return offSet(stored[OFF_KEY]);
}
async function sourceAllowed(sender){
  const url=sender?.url||sender?.tab?.url;
  if(!(sender?.tab?.id>=0)||!isWebUrl(url)||isOwnUrl(url,own())||siteTurnedOff(url,await siteOff()))return false;
  return chrome.permissions.contains({origins:[sitePattern(url)]}).catch(()=>false);
}

async function addCandidates(candidates, {activeTab = false} = {}) {
  if (!activeTab && candidates.length) {
    const off = await siteOff();
    candidates = candidates.filter(candidate => !siteTurnedOff(candidate.url, off));
  }
  if (!candidates.length) return [];
  // A URL imported before is not proof the paper is still there: ask PaperDesk first (PD-EXT-001 r14).
  await load();
  const urls = new Set(candidates.map(candidate => candidate.url));
  const done = state.tasks.filter(task => urls.has(task.url) && T.IN_LIBRARY.has(task.status)).map(task => task.id);
  if (done.length) await confirmPresence(done);
  const added = await mutate(current => {
    if (!current.connection?.secret) return [];
    const result = [];
    for (const candidate of candidates) {
      // Opened or downloaded again after a confirmed deletion: a new candidate (new request) waiting to be saved.
      // A page check only lists it; the deleted row then offers an explicit import.
      const {tasks, added} = T.addCandidate(current.tasks, candidate, {id: `r1.${Date.now()}.${crypto.randomUUID().replaceAll('-', '')}`, replaceDeleted: !activeTab, activeTab});
      current.tasks = tasks;
      if (!added) {
        const listed = activeTab && current.tasks.find(task => task.url === candidate.url && T.canReimport(task));
        if (listed) current.tasks = T.replace(current.tasks, {...listed, activeTab: true});
        continue;
      }
      const task = activeTab ? {...added, activeTab: true} : added;
      current.tasks = T.replace(current.tasks, task);
      result.push(task);
    }
    return result;
  });
  return added;
}

async function bindCapturedSources(){
  await mutate(current=>{
    current.tasks=current.tasks.map(task=>{
      if(task.status!=='discovered'||task.attempts||task.reconcile||task.update||!task.browserRequestId)return task;
      const pageUrl=sourceContext.source(task.browserRequestId);
      return pageUrl===null||pageUrl===task.pageUrl?task:{...task,pageUrl,host:T.hostOf(pageUrl||task.url)};
    });
  });
}

// Capture starts before redirects or a PDF viewer can replace the launching document.
chrome.webRequest.onBeforeRequest?.addListener(details=>sourceEvent(()=>sourceContext.before(details)),{urls:['http://*/*','https://*/*'],types:['main_frame','sub_frame','object','other']});
chrome.webRequest.onBeforeRedirect?.addListener(details=>sourceEvent(()=>sourceContext.redirect(details)),{urls:['http://*/*','https://*/*'],types:['main_frame','sub_frame','object','other']});
chrome.webRequest.onCompleted?.addListener(details=>sourceEvent(()=>sourceContext.ended(details)),{urls:['http://*/*','https://*/*']});
chrome.webRequest.onErrorOccurred?.addListener(details=>sourceEvent(()=>sourceContext.ended(details,true)),{urls:['http://*/*','https://*/*']});
chrome.tabs.onCreated?.addListener(tab=>sourceEvent(()=>sourceContext.opened(tab)).then(bindCapturedSources).catch(()=>{}));
chrome.tabs.onRemoved?.addListener(id=>sourceEvent(()=>sourceContext.closed(id)));
chrome.tabs.onUpdated?.addListener((id,change)=>{if(typeof change.url==='string')return sourceEvent(()=>sourceContext.navigated(id,change.url));});

chrome.webRequest.onHeadersReceived.addListener(details => {
  load().then(async () => {
    if(!candidateFromResponse(details,own(),''))return;
    let pageUrl=sourceContext.response(details);
    // Pin the initiating parent document. Never re-read the tab's later URL.
    if(!pageUrl&&details.type!=='main_frame'&&details.parentDocumentId){
      const result=await chrome.scripting.executeScript({target:{tabId:details.tabId,documentIds:[details.parentDocumentId]},func:()=>location.href}).catch(()=>[]);
      const parent=result.find(frame=>frame.documentId===details.parentDocumentId);
      if(parent)pageUrl=sourceContext.documentSource(details,parent.result);
    }
    const candidate = candidateFromResponse(details, own(),pageUrl);
    if (!candidate) return;
    await addCandidates([candidate]);
    await persistSource().catch(()=>{});
  });
}, {urls: ['http://*/*', 'https://*/*'], types: ['main_frame', 'sub_frame', 'object']}, ['responseHeaders']);

chrome.downloads.onCreated.addListener(item => {
  load().then(async() => {
    const candidate = candidateFromDownload(item, own(),sourceContext.download(item));
    if (candidate) {
      const browserRequestId=sourceContext.downloadRequest(item);
      await addCandidates([{...candidate,...(browserRequestId?{browserRequestId}:{})}]);
    }
    await persistSource().catch(()=>{});
  });
});

async function readPage(tabId) {
  const [frame] = await chrome.scripting.executeScript({target: {tabId}, func: readDeclaredPdfLinks});
  return frame?.result || null;
}

// Passive hooks use only host grants the user already gave Chrome. Grant changes
// update the hooks; registration neither discovers PDFs nor sends any request.
async function syncSourceCapture(){
  if(!chrome.permissions.getAll||!chrome.scripting.getRegisteredContentScripts)return;
  const {origins=[]}=await chrome.permissions.getAll();
  const matches=state?.connection?.secret?origins.filter(pattern=>/^https?:\/\//.test(pattern)&&!isOwnUrl(pattern.replace(/\*/g,'placeholder'),own())):[];
  const id='paperdesk-pdf-source';
  const registered=await chrome.scripting.getRegisteredContentScripts({ids:[id]});
  if(registered.length)await chrome.scripting.unregisterContentScripts({ids:[id]});
  if(!matches.length)return;
  await chrome.scripting.registerContentScripts([{id,matches,js:['source-capture.js'],runAt:'document_start',allFrames:true}]);
  if(chrome.tabs.query){
    const tabs=await chrome.tabs.query({url:matches});
    await Promise.allSettled(tabs.filter(tab=>Number.isInteger(tab.id)).map(tab=>chrome.scripting.executeScript({target:{tabId:tab.id,allFrames:true},files:['source-capture.js']})));
  }
}
chrome.permissions.onAdded?.addListener(()=>syncSourceCapture().catch(()=>{}));
chrome.permissions.onRemoved?.addListener(()=>syncSourceCapture().catch(()=>{}));

// Paper pages are never scanned on load: only PDFs the user actually opens or downloads are listed by themselves.
// A PDF address declared by a page is only read on the user's "check this page" and listed for an explicit save.

/**
 * Asks PaperDesk whether the papers behind these imported/existing tasks are still in the library. Only PaperDesk's
 * `deleted` answer marks a task deleted; offline or any other answer leaves it as "cannot confirm" (presence unknown).
 */
async function confirmPresence(ids) {
  await load();
  if (!state.connection?.secret || ['revoked', 'unpaired'].includes(state.connection.status)) return;
  const todo = state.tasks.filter(task => ids.includes(task.id) && (T.IN_LIBRARY.has(task.status) || T.canResolve(task)));
  if (!todo.length) return;
  const api = client();
  const answers = await Promise.all(todo.map(task => api.lookup(task.id, task.paper?.id).catch(error => {
    if (!(error instanceof PaperDeskError)) throw error;
    return {error};
  })));
  await mutate(current => {
    todo.forEach((task, index) => {
      const now = current.tasks.find(item => item.id === task.id);
      if (!now) return;
      const answer = answers[index].error ? null : answers[index];
      // A pending task shows PaperDesk's fresh candidates (a target may have been deleted or edited meanwhile); one
      // PaperDesk no longer holds is fetched again under the same request. Offline leaves it as it was.
      const next = !T.canResolve(now) ? T.confirm(now, answer)
        : answer?.status === 'pending' || T.OUTCOMES.has(answer?.status) || answer?.status === 'deleted' ? T.settle(now, answer)
        : ['unknown','discarded'].includes(answer?.status) ? T.resolved(now, answer, answer.status==='discarded'?'keep':'') : now;
      current.tasks = answer?.status==='deleted'?current.tasks.filter(item=>item.id!==now.id):T.replace(current.tasks, next);
    });
  });
  if (answers.some((answer, index) => answer.status === 'unknown' && T.canResolve(todo[index]))) pump();
  const lost = answers.find(answer => ['revoked', 'unpaired'].includes(answer.error?.kind));
  if (lost) await connectionLost(lost.error);
}

// Processing ----------------------------------------------------------------------------------------------------

async function setTask(id, to, fields) {
  return mutate(current => {
    const task = current.tasks.find(item => item.id === id);
    if (!task || !T.canMove(task.status, to)) return null;
    const next = T.move(task, to, fields);
    current.tasks = T.replace(current.tasks, next);
    return next;
  });
}

async function waitAll(reason, delay) {
  await mutate(current => {
    const notBefore = Date.now() + delay;
    current.tasks = current.tasks.map(task => task.status === 'queued' ? T.move(task, 'queued', {reason, notBefore}) : task);
  });
  await chrome.alarms.create(RETRY_ALARM, {delayInMinutes: Math.max(0.5, delay / 60000)});
}

async function connectionLost(error) {
  const status = error.kind === 'revoked' ? 'revoked' : 'unpaired';
  await mutate(current => {
    if (current.connection) current.connection = {...current.connection, status};
    current.tasks = current.tasks.map(task => task.status === 'queued' ? T.move(task, 'queued', {reason: status}) : task);
  });
}

/** Handles a PaperDesk error for a task; returns false when processing must pause. */
async function paperdeskFailed(task, error, uploading, uncertainBefore = task.reconcile) {
  if (error.kind === 'unpaired' || error.kind === 'revoked') {
    await setTask(task.id, 'queued', {reason: error.kind});
    await connectionLost(error);
    return false;
  }
  if (error.kind === 'offline' || error.kind === 'server') {
    // The upload may have been committed even though no answer arrived: ask before sending again.
    await setTask(task.id, 'queued', {reason: uploading ? 'no_receipt' : error.kind,
                                       reconcile: uploading || task.reconcile, notBefore: Date.now() + (uploading ? NO_RECEIPT_DELAY : OFFLINE_DELAY)});
    if (uploading) await chrome.alarms.create(RETRY_ALARM, {delayInMinutes: 0.5});
    else {
      await mutate(current => { if (current.connection) current.connection = {...current.connection, status: 'offline'}; });
      await waitAll(error.kind, OFFLINE_DELAY);
    }
    return false;
  }
  // Expiry refuses this attempt; it cannot establish what happened to an earlier submission.
  if (error.status === 410 && (uploading || task.reconcile)) return waitForReceipt(task, error.detail || '');
  await setTask(task.id, 'failed', {reason: 'rejected', detail: error.detail, reconcile: uncertainBefore});
  return true;
}

async function waitForReceipt(task, detail = '') {
  const waiting = await mutate(current => {
    const taskNow = current.tasks.find(item => item.id === task.id);
    if (!taskNow || !T.ACTIVE.has(taskNow.status)) return false;
    current.tasks = T.replace(current.tasks, T.move(taskNow, 'queued', {reason: 'no_receipt', detail, reconcile: true, notBefore: Date.now() + NO_RECEIPT_DELAY}));
    return true;
  });
  if (waiting) await chrome.alarms.create(RETRY_ALARM, {delayInMinutes: 0.5});
  return true; // Other independently queued saves may run while this request awaits a confirmed outcome.
}

// The page to record as the paper's source (PD-EXT-001 来源记录): the page the user was on when the PDF was found,
// the article page of a page check, the PDF page itself when it was opened, or the page an embedded PDF sits in. A
// The source is frozen in this task; fetch redirects and later tab URLs cannot replace it.
const pageUrl = task => isWebUrl(task.pageUrl || '') ? task.pageUrl : '';

async function runTask(task) {
  const api = client();
  try {
    if (task.reconcile) {
      // Unknown receipt: ask about this same request before sending again. `deleted` means it landed and the user
      // has deleted that paper since; it is never resent under this request_id.
      const found = await api.lookup(task.id);
      const explicitlyRetried = receiptRetries.delete(task.id);
      if (findTask(task.id)?.status !== 'queued') return true; // A cancellation during lookup remains cancelled.
      if (T.OUTCOMES.has(found.status) || ['deleted', 'pending', 'discarded'].includes(found.status)) {
        await mutate(current => {
          const now = current.tasks.find(item => item.id === task.id);
          if (!now || now.status !== 'queued') return;
          const next = found.status === 'discarded' ? T.resolved(now, found, 'keep') : T.settle(now, found);
          current.tasks = current.tasks.map(item => item === now ? next : item);
        });
        return true;
      }
      // Only this explicit Retry and the server's current execution-window decision allow the original key once.
      if (found.status !== 'unknown' || !explicitlyRetried || found.can_submit !== true) return waitForReceipt(task);
    } else {
      await api.connection();
    }
  } catch (error) {
    receiptRetries.delete(task.id);
    if (task.reconcile && findTask(task.id)?.status !== 'queued') return true;
    if (error instanceof PaperDeskError) return paperdeskFailed(task, error, false);
    throw error;
  }
  if (state.connection.status !== 'ok') await mutate(current => { current.connection = {...current.connection, status: 'ok'}; });
  if (!task.activeTab && siteTurnedOff(task.url, await siteOff())) {
    await setTask(task.id, 'failed', {reason: 'site_off', reconcile: task.reconcile});
    return true;
  }
  if (!task.activeTab && !await chrome.permissions.contains({origins: [sitePattern(task.url)]}).catch(() => false)) {
    await setTask(task.id, 'failed', {reason: 'no_permission', reconcile: task.reconcile});
    return true;
  }
  const started = await setTask(task.id, 'fetching', {attempts: (task.attempts || 0) + 1, redirectHost: ''});
  if (!started) return true;
  const controller = new AbortController();
  controllers.set(task.id, controller);
  let fetched;
  try {
    // The Referer for this one request: the page the user was on, else the PDF address (never used as the Source).
    fetched = await fetchPdf(task.url, {signal: controller.signal, isOwnUrl: url => isOwnUrl(url, own()),
                                        referer: refererFor(task.url, pageUrl(task)), withReferer: referers.withReferer});
  } catch (error) {
    const code = error instanceof FetchError ? error.code : 'network';
    if (code !== 'cancelled') await setTask(task.id, 'failed', {reason: code, detail: error.detail || '', redirectHost: error.redirectHost || '', reconcile: task.reconcile});
    return true;
  } finally {
    controllers.delete(task.id);
  }
  const filename = displayFilename(fetched.filename, task.filename, urlFilename(fetched.finalUrl));
  // Cancelled while the bytes were arriving: nothing is sent.
  const sending = await setTask(task.id, 'importing', {reconcile: true, filename});
  if (!sending) return true;
  try {
    // The checked page's structured title helps PaperDesk find a paper with the same title (PD-EXT-001); a PDF opened
    // directly or downloaded has none and PaperDesk reads the PDF's own title.
    const result = await api.submit(task.id, fetched.bytes, filename, pageUrl(task), task.source === 'page' ? task.title || '' : '', task.update ? [] : task.folders || [], task.source === 'page' ? task.venue || '' : '', task.update?.of || '', task.source === 'page' ? task.authors || [] : []);
    await mutate(current => { current.tasks = T.replace(current.tasks, T.settle(findTask(task.id), result)); });
    return true;
  } catch (error) {
    if (error instanceof PaperDeskError) return paperdeskFailed(sending, error, true, task.reconcile);
    await setTask(task.id, 'queued', {reason: 'no_receipt', reconcile: true, notBefore: Date.now() + NO_RECEIPT_DELAY});
    return false;
  }
}

async function pump() {
  if (pumping) return;
  pumping = true;
  try {
    for (;;) {
      await load();
      if (!state.connection?.secret || ['revoked', 'unpaired'].includes(state.connection.status)) break;
      const task = T.nextRunnable(state.tasks);
      if (!task) break;
      let more;
      try {
        more = await runTask(task);
      } catch (error) {
        if (task.reconcile) await waitForReceipt(task, String(error?.message || error));
        else await setTask(task.id, 'failed', {reason: 'internal', detail: String(error?.message || error), reconcile: false});
        more = true;
      }
      if (!more) break;
    }
  } finally {
    pumping = false;
    const waiting = state?.tasks.some(task => task.status === 'queued');
    if (!waiting) chrome.alarms.clear(RETRY_ALARM);
    else if (!await chrome.alarms.get(RETRY_ALARM)) chrome.alarms.create(RETRY_ALARM, {delayInMinutes: 1});
  }
}

chrome.alarms.onAlarm.addListener(alarm => { if (alarm.name === RETRY_ALARM) pump();if(alarm.name===RETENTION_ALARM)mutate(current=>{current.tasks=T.pruneHistory(current.tasks);}).then(()=>confirmPresence(state.tasks.map(task=>task.id))).catch(()=>{}); });
chrome.alarms.create(RETENTION_ALARM,{periodInMinutes:1});
chrome.runtime.onStartup.addListener(() => pump());
chrome.runtime.onInstalled.addListener(() => pump());
load().then(()=>{syncSourceCapture().catch(()=>{});return pump();}).catch(error=>console.error('PaperDesk worker initialization failed',error));

// Popup messages ------------------------------------------------------------------------------------------------

async function checkTab(tabId, url) {
  if (!url || isRestrictedUrl(url) || !isWebUrl(url)) return {found: 0, reason: 'restricted'};
  if (isOwnUrl(url, own())) return {found: 0, reason: 'own'};
  // Opening the popup grants activeTab for this tab only; the page is read once, on this explicit request.
  const page = await readPage(tabId).catch(() => null);
  if (!page) return {found: 0, reason: 'unreadable'};
  const opened = page.contentType === 'application/pdf';
  const candidates = opened
    ? [{url: normalizeUrl(page.url), source: 'response', filename: displayFilename(urlFilename(page.url)), pageUrl: normalizeUrl(page.url)}]
    : candidatesFromPage(page, own());
  // Checking only lists: the tab's own PDF and the links a paper page declares all wait for "保存到文献库".
  // A candidate already in the task list is not added again; the popup finds it by URL and shows its state, which
  // addCandidates has just confirmed with PaperDesk (a deleted paper offers "重新导入" instead of "已在文献库").
  const added = await addCandidates(candidates, {activeTab: true});
  return {found: candidates.length, added: added.length, urls: candidates.map(candidate => candidate.url), reason: candidates.length ? '' : 'none'};
}

const handlers = {
  async sourceDocument(body,sender){
    await load();if(!await sourceAllowed(sender))return {ok:false};sourceContext.ready(sender);await bindCapturedSources();return {ok:true};
  },
  async sourceLaunch(body,sender){
    await load();
    if(!await sourceAllowed(sender)||!sourceContext.capture(body,sender))return {ok:false};
    await bindCapturedSources();
    return {ok:true};
  },
  async state() {
    await load();
    return {version: chrome.runtime.getManifest().version, connection: publicConnection(state.connection), tasks: state.tasks};
  },
  async pair({server, code}) {
    const origin = normalizeServer(server);
    if (!origin) return {error: 'server'};
    try {
      const paired = await createClient({server: origin}).pair(code, 'Chrome · PaperDesk Importer ' + chrome.runtime.getManifest().version);
      await mutate(current => {
        current.connection = {server: origin, connectionId: paired.connection_id, name: paired.name, secret: paired.secret, status: 'ok'};
        current.tasks = current.tasks.map(task => task.status === 'queued' && ['revoked', 'unpaired'].includes(task.reason) ? T.move(task, 'queued', {reason: ''}) : task);
      });
      await syncSourceCapture().catch(()=>{});
      pump();
      return {ok: true};
    } catch (error) {
      return {error: error.kind || 'offline', detail: error.detail || ''};
    }
  },
  async disconnect() {
    await mutate(current => { current.connection = null; });
    await syncSourceCapture().catch(()=>{});
    return {ok: true};
  },
  // The popup's "重试" for an unreachable PaperDesk: asks once now and lets waiting tasks run again if it answers.
  async probe() {
    await load();
    if (!state.connection?.secret) return {error: 'unpaired'};
    try {
      await client().connection();
    } catch (error) {
      if (!(error instanceof PaperDeskError)) throw error;
      if (error.kind === 'revoked' || error.kind === 'unpaired') await connectionLost(error);
      else await mutate(current => { if (current.connection) current.connection = {...current.connection, status: 'offline'}; });
      return {error: error.kind};
    }
    await mutate(current => {
      current.connection = {...current.connection, status: 'ok'};
      current.tasks = current.tasks.map(task => task.status === 'queued' ? T.move(task, 'queued', {reason: '', notBefore: 0}) : task);
    });
    pump();
    return {ok: true};
  },
  // "保存到文献库": the candidate is fetched and submitted with the folders the user chose (none: 未分类).
  async start({id, folderIds}) {
    const saved = await mutate(current => {
      const task = current.tasks.find(item => item.id === id);
      let next = task && T.canStart(task) ? T.save(task, folderIds) : null;
      if (next) {
        const issued = /^r1\.([0-9]{13})\.[a-f0-9]{32}$/.exec(task.id);
        // First Save is a new intent only when this exact candidate is proven never sent.
        if (task.status === 'discovered' && task.attempts === 0 && task.reconcile === false && !task.pending && !task.update
            && issued && Number(issued[1]) + T.HISTORY_MS <= Date.now()) {
          next = {...next, id: `r1.${Date.now()}.${crypto.randomUUID().replaceAll('-', '')}`};
        }
        sourceContext.freeze(task);
        current.tasks = current.tasks.map(item => item === task ? next : item);
      }
      return Boolean(next);
    });
    if (saved) pump();
    return {ok: saved};
  },
  // The popup asks on opening (and its "重试") whether the shown finished papers are still in the library.
  async verify({ids}) {
    await load();
    await confirmPresence(Array.isArray(ids) ? ids : state.tasks.map(task => task.id));
    return {ok: true};
  },
  // Import again after a confirmed deletion: a new task with a new request_id replaces the deleted one.
  async reimport({id}) {
    await mutate(current => { current.tasks = T.reimport(current.tasks, id, {newId: `r1.${Date.now()}.${crypto.randomUUID().replaceAll('-', '')}`}).tasks; });
    pump();
    return {ok: true};
  },
  // "检查更新" on a row in the library (PD-EXT-001 r25): a new request fetches the same URL's current PDF again and asks
  // PaperDesk to compare it with that row's paper. A second click finds no checkable task under the old id: one check.
  async checkUpdate({id}) {
    const added = await mutate(current => {
      const result = T.checkUpdate(current.tasks, id, {newId: `r1.${Date.now()}.${crypto.randomUUID().replaceAll('-', '')}`});
      current.tasks = result.tasks;
      return result.added;
    });
    if (added) pump();
    return {ok: Boolean(added), id: added?.id || ''};
  },
  // Retry keeps the folders chosen before (a failed save keeps the user's choice); `folderIds` replaces them.
  async retry({id, folderIds}) {
    const receiptId = await mutate(current => {
      const task = current.tasks.find(item => item.id === id);
      if (task && T.canRetry(task)) {
        current.tasks = T.replace(current.tasks, T.save(task, Array.isArray(folderIds) ? folderIds : task.folders || []));
        return task.reconcile ? task.id : null;
      }
    });
    if (receiptId) receiptRetries.add(receiptId);
    pump();
    return {ok: true};
  },
  // ✕: cancels an unsaved or running task; an update check that has not settled gives its "已在文献库" row back.
  async cancel({id}) {
    const cancelled = await mutate(current => {
      const task = current.tasks.find(item => item.id === id);
      if (!task || !T.canCancel(task)) return false;
      sourceContext.freeze(task);
      current.tasks = current.tasks.map(item => item === task ? T.cancel(task) : item);
      return true;
    });
    if (cancelled) controllers.get(id)?.abort();
    if (cancelled) receiptRetries.delete(id);
    return {ok: cancelled};
  },
  // The user's choice on a pending task (PD-EXT-001 冲突交互). PaperDesk re-checks the library before it writes and
  // answers pending again (changed) instead of overwriting a paper that changed; a retry replays the recorded outcome.
  async resolve({id, action, paperId, revision, title}) {
    await load();
    const task = findTask(id);
    if (!task || !T.canResolve(task) || !state.connection?.secret) return {error: 'gone'};
    const choice = {action, ...(paperId ? {paper_id: paperId, revision: revision || ''} : {}), ...(action === 'check' ? {title: String(title || '')} : {})};
    let result;
    try {
      result = await client().resolve(id, choice);
    } catch (error) {
      if (!(error instanceof PaperDeskError)) throw error;
      if (error.kind === 'revoked' || error.kind === 'unpaired') await connectionLost(error);
      // Nothing changed on PaperDesk's side that the task does not know: it stays pending with the reason shown.
      await mutate(current => {
        const now = current.tasks.find(item => item.id === id);
        if (now && T.canResolve(now)) current.tasks = T.replace(current.tasks, {...now, error: error.kind === 'rejected' ? error.detail || 'rejected' : error.kind});
      });
      return {error: error.kind, detail: error.detail || ''};
    }
    await mutate(current => {
      const now = current.tasks.find(item => item.id === id);
      // By identity: "不替换" on an update check gives back the row it replaced, under that row's own id.
      if (now) current.tasks = current.tasks.map(item => item === now ? T.resolved(now, result, action) : item);
    });
    if (result.status === 'unknown') pump();
    return {ok: true, status: result.status};
  },
  async clearFinished() {
    await mutate(current => { current.tasks = T.clearFinished(current.tasks); });
    return {ok: true};
  },
  async markSeen() {
    await mutate(current => { current.tasks = T.markSeen(current.tasks); });
    return {ok: true};
  },
  async checkTab({tabId, url}) {
    await load();
    if (!state.connection?.secret) return {found: 0, reason: 'unpaired'};
    return checkTab(tabId, url);
  },
  // The folder tree for choosing folders before "保存到文献库" (no paper yet).
  async folders() {
    await load();
    if (!state.connection?.secret) return {error: 'unpaired', detail: ''};
    try { return {ok: true, ...await client().folders()}; } catch (error) { return {error: error.kind || 'offline', detail: error.detail || ''}; }
  },
  // Folder membership always comes from PaperDesk (the task's own import request_id identifies the paper there);
  // the worker keeps no copy of it.
  async membership({id}) {
    await load();
    if (!state.connection?.secret) return {error: 'unpaired', detail: ''};
    try { return {ok: true, ...await client().membership(id)}; } catch (error) { return {error: error.kind || 'offline', detail: error.detail || ''}; }
  },
  async addFolders({id, folderIds}) {
    await load();
    if (!state.connection?.secret) return {error: 'unpaired', detail: ''};
    try { return {ok: true, ...await client().addFolders(id, folderIds)}; } catch (error) { return {error: error.kind || 'offline', detail: error.detail || ''}; }
  },
  async open({id}) {
    await load();
    const task = id ? findTask(id) : null;
    const server = state.connection?.server;
    if (!server) return {ok: false};
    await chrome.tabs.create({url: task && T.IN_LIBRARY.has(task.status) && task.paper?.id ?`${server}/papers/${task.paper.id}` : server + '/'});
    return {ok: true};
  },
  // A same-title candidate of a pending task, opened in PaperDesk so the user can check it before choosing.
  async openCandidate({id, paperId}) {
    await load();
    const paper = findTask(id)?.pending?.papers.find(item => item.id === paperId);
    const server = state.connection?.server;
    if (!server || !/^[a-f0-9]{32}$/.test(paper?.id || '')) return {ok: false};
    await chrome.tabs.create({url: `${server}/papers/${paper.id}`});
    return {ok: true};
  },
};

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  // Only this extension's own pages talk to the worker; web pages have no messaging channel here.
  if (sender.id !== chrome.runtime.id || !handlers[message?.type]) return false;
  handlers[message.type](message,sender).then(reply, error => reply({error: 'internal', detail: String(error?.message || error)}));
  return true;
});
