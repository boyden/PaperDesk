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

const RETRY_ALARM = 'paperdesk-retry';
const OFFLINE_DELAY = 60 * 1000;
const NO_RECEIPT_DELAY = 15 * 1000;

let state = null; // {connection, tasks}; connection = {server, connectionId, name, secret, status}
let loading = null;
let chain = Promise.resolve();
let pumping = false;
const controllers = new Map(); // task id -> AbortController for an in-flight fetch in this worker
// One temporary Referer rule per PDF fetch (HOF-20261121-006 r2); creating it removes rules a stopped worker left.
const referers = createRefererRules({dnr: chrome.declarativeNetRequest, extensionId: chrome.runtime.id});

function serial(fn) {
  const run = chain.then(fn, fn);
  chain = run.catch(() => {});
  return run;
}

function load() {
  if (state) return Promise.resolve(state);
  loading ||= (async () => {
    const stored = await chrome.storage.local.get(['connection', 'tasks']);
    // The retired auto-import switch (r18) is dropped from a stored connection; its tasks stay as they are.
    const {autoImport, ...connection} = stored.connection || {};
    // A fresh worker has nothing in flight: anything left mid-way is requeued (and reconciled if it was uploading).
    state = {connection: stored.connection ? connection : null, tasks: T.recover(Array.isArray(stored.tasks) ? stored.tasks : [])};
    await persist();
    return state;
  })();
  return loading;
}

async function persist() {
  await chrome.storage.local.set({connection: state.connection, tasks: state.tasks});
  await showMark(T.badge(state.tasks));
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
      const {tasks, added} = T.addCandidate(current.tasks, candidate, {id: crypto.randomUUID(), replaceDeleted: !activeTab});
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

/** The page the user is on for a PDF embedded in it (sub_frame/object): the tab's address, when it is a web page. */
async function tabPage(tabId) {
  const tab = tabId >= 0 ? await chrome.tabs.get(tabId).catch(() => null) : null;
  return tab?.url && isWebUrl(tab.url) && !isOwnUrl(tab.url, own()) ? normalizeUrl(tab.url) : '';
}

chrome.webRequest.onHeadersReceived.addListener(details => {
  load().then(async () => {
    const candidate = candidateFromResponse(details, own());
    if (!candidate) return;
    addCandidates([candidate.pageUrl ? candidate : {...candidate, pageUrl: await tabPage(candidate.tabId)}]);
  });
}, {urls: ['http://*/*', 'https://*/*'], types: ['main_frame', 'sub_frame', 'object']}, ['responseHeaders']);

chrome.downloads.onCreated.addListener(item => {
  load().then(() => {
    const candidate = candidateFromDownload(item, own());
    if (candidate) addCandidates([candidate]);
  });
});

async function readPage(tabId) {
  const [frame] = await chrome.scripting.executeScript({target: {tabId}, func: readDeclaredPdfLinks});
  return frame?.result || null;
}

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
        : answer?.status === 'unknown' ? T.resolved(now, answer, '') : now;
      current.tasks = T.replace(current.tasks, next);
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
async function paperdeskFailed(task, error, uploading) {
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
  await setTask(task.id, 'failed', {reason: 'rejected', detail: error.detail, reconcile: false});
  return true;
}

// The page to record as the paper's source (PD-EXT-001 来源记录): the page the user was on when the PDF was found,
// the article page of a page check, the PDF page itself when it was opened, or the page an embedded PDF sits in. A
// download has none (the downloaded file's address, a referrer or a DOI are never used in its place).
const pageUrl = task => isWebUrl(task.pageUrl || '') ? task.pageUrl : '';

async function runTask(task) {
  const api = client();
  try {
    if (task.reconcile) {
      // Unknown receipt: ask about this same request before sending again. `deleted` means it landed and the user
      // has deleted that paper since; it is never resent under this request_id.
      const found = await api.lookup(task.id);
      if (T.OUTCOMES.has(found.status) || ['deleted', 'pending'].includes(found.status)) {
        await mutate(current => { current.tasks = T.replace(current.tasks, T.settle(findTask(task.id), found)); });
        return true;
      }
    } else {
      await api.connection();
    }
  } catch (error) {
    if (error instanceof PaperDeskError) return paperdeskFailed(task, error, false);
    throw error;
  }
  if (state.connection.status !== 'ok') await mutate(current => { current.connection = {...current.connection, status: 'ok'}; });
  if (!task.activeTab && siteTurnedOff(task.url, await siteOff())) {
    await setTask(task.id, 'failed', {reason: 'site_off', reconcile: false});
    return true;
  }
  if (!task.activeTab && !await chrome.permissions.contains({origins: [sitePattern(task.url)]}).catch(() => false)) {
    await setTask(task.id, 'failed', {reason: 'no_permission', reconcile: false});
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
    if (code !== 'cancelled') await setTask(task.id, 'failed', {reason: code, detail: error.detail || '', redirectHost: error.redirectHost || '', reconcile: false});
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
    if (error instanceof PaperDeskError) return paperdeskFailed(sending, error, true);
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
        await setTask(task.id, 'failed', {reason: 'internal', detail: String(error?.message || error), reconcile: task.reconcile});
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

chrome.alarms.onAlarm.addListener(alarm => { if (alarm.name === RETRY_ALARM) pump(); });
chrome.runtime.onStartup.addListener(() => pump());
chrome.runtime.onInstalled.addListener(() => pump());
load().then(pump);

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
  async state() {
    await load();
    return {connection: publicConnection(state.connection), tasks: state.tasks};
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
      pump();
      return {ok: true};
    } catch (error) {
      return {error: error.kind || 'offline', detail: error.detail || ''};
    }
  },
  async disconnect() {
    await mutate(current => { current.connection = null; });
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
      const next = task && T.canStart(task) ? T.save(task, folderIds) : null;
      if (next) current.tasks = T.replace(current.tasks, next);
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
    await mutate(current => { current.tasks = T.reimport(current.tasks, id, {newId: crypto.randomUUID()}).tasks; });
    pump();
    return {ok: true};
  },
  // "检查更新" on a row in the library (PD-EXT-001 r25): a new request fetches the same URL's current PDF again and asks
  // PaperDesk to compare it with that row's paper. A second click finds no checkable task under the old id: one check.
  async checkUpdate({id}) {
    const added = await mutate(current => {
      const result = T.checkUpdate(current.tasks, id, {newId: crypto.randomUUID()});
      current.tasks = result.tasks;
      return result.added;
    });
    if (added) pump();
    return {ok: Boolean(added), id: added?.id || ''};
  },
  // Retry keeps the folders chosen before (a failed save keeps the user's choice); `folderIds` replaces them.
  async retry({id, folderIds}) {
    await mutate(current => {
      const task = current.tasks.find(item => item.id === id);
      if (task && T.canRetry(task)) current.tasks = T.replace(current.tasks, T.save(task, Array.isArray(folderIds) ? folderIds : task.folders || []));
    });
    pump();
    return {ok: true};
  },
  // ✕: cancels an unsaved or running task; an update check that has not settled gives its "已在文献库" row back.
  async cancel({id}) {
    const cancelled = await mutate(current => {
      const task = current.tasks.find(item => item.id === id);
      if (!task || !T.canCancel(task)) return false;
      current.tasks = current.tasks.map(item => item === task ? T.cancel(task) : item);
      return true;
    });
    if (cancelled) controllers.get(id)?.abort();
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
    await chrome.tabs.create({url: task && T.IN_LIBRARY.has(task.status) && task.paper?.short_id ?`${server}/papers/${task.paper.short_id}` : server + '/'});
    return {ok: true};
  },
  // A same-title candidate of a pending task, opened in PaperDesk so the user can check it before choosing.
  async openCandidate({id, paperId}) {
    await load();
    const paper = findTask(id)?.pending?.papers.find(item => item.id === paperId);
    const server = state.connection?.server;
    if (!server || !/^[a-z]{6}$/.test(paper?.short_id || '')) return {ok: false};
    await chrome.tabs.create({url: `${server}/papers/${paper.short_id}`});
    return {ok: true};
  },
};

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  // Only this extension's own pages talk to the worker; web pages have no messaging channel here.
  if (sender.id !== chrome.runtime.id || !handlers[message?.type]) return false;
  handlers[message.type](message).then(reply, error => reply({error: 'internal', detail: String(error?.message || error)}));
  return true;
});
