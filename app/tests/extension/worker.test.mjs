// The extension service worker driven through a fake chrome.* and a fake PaperDesk/site network: detection lists
// candidates only, "保存到文献库" with folders imports (r18), de-duplication, lost responses, restarts, offline
// PaperDesk, revocation, ignore and the folder tree read with its failure and retry.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

const SERVER = 'http://127.0.0.1:8421';
const PDF_A = '%PDF-1.4\nfirst paper\n', PDF_B = '%PDF-1.4\nsecond paper\n';
const site = {
  'https://allowed.example/a.pdf': PDF_A,
  'https://allowed.example/mirror/a-copy.pdf': PDF_A,
  'https://allowed.example/b.pdf': PDF_B,
  'https://allowed.example/c.pdf': '%PDF-1.4\nthird\n',
  'https://allowed.example/d.pdf': '%PDF-1.4\nfourth\n',
  'https://allowed.example/e.pdf': '%PDF-1.4\nfifth\n',
  'https://allowed.example/login.pdf': '<!doctype html><title>Sign in</title>',
  'https://denied.example/x.pdf': '%PDF-1.4\nnot allowed\n',
  'https://allowed.example/article/9.pdf': '%PDF-1.4\npage link\n',
  'https://allowed.example/self.pdf': '%PDF-1.4\nself declared\n',
  'https://allowed.example/same-1.pdf': '%PDF-1.4\nsame title one\n',
  'https://allowed.example/same-2.pdf': '%PDF-1.4\nsame title two\n',
  'https://allowed.example/same-3.pdf': '%PDF-1.4\nsame title three\n',
  'https://allowed.example/article/77.pdf': '%PDF-1.4\nsame title page\n',
  'https://allowed.example/update.pdf': '%PDF-1.4\nupdate version one\n',
};

function event() {
  const listeners = [];
  return {listeners, addListener: fn => listeners.push(fn), fire: (...args) => listeners.map(fn => fn(...args))};
}

// Chrome's session rule set outlives a stopped worker within the browser session (HOF-20261121-006 r2).
const dnr = {
  rules: new Map([[42, {id: 42, action: {type: 'modifyHeaders'}, condition: {urlFilter: '|https://stale.example/|'}}]]),
  async getSessionRules() { return [...this.rules.values()].map(rule => structuredClone(rule)); },
  async updateSessionRules({removeRuleIds = [], addRules = []}) {
    removeRuleIds.forEach(id => this.rules.delete(id));
    for (const rule of addRules) { if (this.rules.has(rule.id)) throw new Error('duplicate rule id'); this.rules.set(rule.id, structuredClone(rule)); }
  },
  /** The Referer a request to `url` from the worker would carry under the current rules. */
  refererFor(url) {
    const rule = [...this.rules.values()].find(r => r.condition.urlFilter === `|${url}|` && r.condition.tabIds?.includes(-1) && r.condition.initiatorDomains?.includes('self'));
    return rule?.action.requestHeaders?.find(h => h.header === 'Referer')?.value ?? null;
  },
};

function fakeChrome(storage) {
  const alarms = new Map();
  return {
    created: [],
    storage: {session:{async get(keys){return Object.fromEntries(keys.filter(k=>k in session).map(k=>[k,structuredClone(session[k])]));},async set(values){Object.assign(session,structuredClone(values));},async remove(key){delete session[key];}},local: {
      async get(keys) { return Object.fromEntries(keys.filter(k => k in storage).map(k => [k, structuredClone(storage[k])])); },
      async set(values) { Object.assign(storage, structuredClone(values)); },
      async remove(keys) { for(const key of Array.isArray(keys)?keys:[keys])delete storage[key]; },
    }, onChanged: event()},
    action: {badge: '', title: '', async setBadgeText({text}) { this.badge = text; }, async setBadgeBackgroundColor() {}, async setTitle({title}) { this.title = title; }, async setIcon() {}},
    alarms: {alarms, async create(name, info) { alarms.set(name, info); }, async clear(name) { alarms.delete(name); }, async get(name) { return alarms.get(name); }, onAlarm: event()},
    runtime: {id: 'self', onStartup: event(), onInstalled: event(), onMessage: event(), getManifest: () => ({version: '0.1.0'})},
    webRequest: {onHeadersReceived: event(),onBeforeRequest:event(),onBeforeRedirect:event(),onCompleted:event(),onErrorOccurred:event()},
    downloads: {onCreated: event()},
    tabs: {onUpdated: event(),onCreated:event(),onRemoved:event(), pages: {}, async query(){return [];},async create(options) { globalThis.chrome.created.push(options.url); },
      async get(id) { if (!(id in this.pages)) throw new Error('No tab with id: ' + id); return {id, url: this.pages[id]}; }},
    permissions: {granted: new Set(['http://127.0.0.1/*', 'https://allowed.example/*']),onAdded:event(),onRemoved:event(),async getAll(){return {origins:[...this.granted]};},async contains({origins}) { return origins.every(o => this.granted.has(o)); }},
    scripting: {pages: {},documents:{},registered:[],injected:[],async getRegisteredContentScripts(){return this.registered;},async unregisterContentScripts(){this.registered=[];},async registerContentScripts(items){this.registered=items;},async executeScript({target,files}) {
      if(files){this.injected.push({target,files});return [];}
      if(target.documentIds)return target.documentIds.filter(id=>this.documents[id]).map(id=>({documentId:id,result:this.documents[id]}));
      return [{result: this.pages[target.tabId]}];
    }},
    declarativeNetRequest: dnr,
  };
}

const paperdesk = {
  offline: false, dropNextResponse: false, revoked: false, papers: new Map(), ledger: new Map(), deleted: new Set(), submits: [], sources: [], folderChoices: [], fetched: [], referers: [],
  folderTree: [{id: 'f1', name: 'Reading', parent_id: null}, {id: 'f2', name: 'Methods', parent_id: 'f1'}], foldersFail: false,
  // Same-title check (PD-EXT-001): a PDF whose text says "same title" is held as pending until the user decides.
  held: new Map(), titles: [], venues: [], authors: [], resolves: [], revision: 'r1', updates: [],
  pendingBody(id, changed = false) {
    return {request_id: id, status: 'pending', pending: {kind: 'same_title', reason: '', title: 'Same Title', suggestion: 'Same Title', alternatives: [], changed,
      papers: [{id: 'p-same',  title: 'Same Title', authors: ['A. Author'], more_authors: false, year: '2020', has_pdf: true, revision: this.revision}]}};
  },
  reply(status, body) { return new Response(JSON.stringify(body), {status, headers: {'content-type': 'application/json'}}); },
  // Like PaperDesk: the ledger outlives a deleted paper and then answers `deleted` for that request.
  deletePaper(id) {
    this.deleted.add(id);
    for (const [digest, paper] of this.papers) if (paper.id === id) this.papers.delete(digest);
  },
  outcome(found) { return found && this.deleted.has(found.paper?.id) ? {request_id: found.request_id, status: 'deleted', paper: {id: found.paper.id}} : found; },
  serial: 0,
  async handle(path, options) {
    if (this.offline) throw new TypeError('Failed to fetch');
    if (path === 'pair') {
      const body = JSON.parse(options.body);
      return body.code === 'GOOD-CODE' ? this.reply(200, {connection_id: 'c1', name: body.name, secret: 'S'.repeat(43)}) : this.reply(403, {detail: '配对码无效或已过期，请在PaperDesk设置中重新生成'});
    }
    if (options.headers.Authorization !== 'Bearer ' + 'S'.repeat(43)) return this.reply(401, {detail: 'unpaired'});
    if (this.revoked) return this.reply(403, {detail: '此扩展连接已在PaperDesk设置中撤销，请重新配对'});
    if (path === 'connection') return this.reply(200, {connection_id: 'c1', name: 'x'});
    if (path === 'folders') return this.foldersFail ? this.reply(500, {}) : this.reply(200, {folders: this.folderTree});
    if (path === 'imports/lookup') {
      const body = JSON.parse(options.body);
      const found = this.outcome(this.ledger.get(body.request_id)) || (this.held.has(body.request_id) ? this.pendingBody(body.request_id) : null)
        || (this.deleted.has(body.paper_id) ? {request_id: body.request_id, status: 'deleted', paper: {id: body.paper_id}} : null);
      return this.reply(200, found ? {...found, replayed: true} : {status: 'unknown'});
    }
    if (path === 'imports/resolve') {
      const body = JSON.parse(options.body);
      this.resolves.push(body);
      if (this.ledger.has(body.request_id)) return this.reply(200, {...this.ledger.get(body.request_id), replayed: true});
      if (!this.held.has(body.request_id)) return this.reply(200, {request_id: body.request_id, status: body.action === 'keep' ? 'discarded' : 'unknown', replayed: true});
      if (body.action === 'keep') { this.held.delete(body.request_id); return this.reply(200, {request_id: body.request_id, status: 'discarded', replayed: false}); }
      const target = this.held.get(body.request_id);
      if (typeof target === 'object' && body.action === 'replace' && body.paper_id === target.paper.id) {
        this.held.delete(body.request_id);
        this.papers.set(target.digest, target.paper);
        this.ledger.set(body.request_id, {request_id: body.request_id, status: 'replaced', paper: target.paper});
        return this.reply(200, {...this.ledger.get(body.request_id), replayed: false});
      }
      if (body.action === 'replace' && body.paper_id === 'p-same' && body.revision === this.revision) {
        this.held.delete(body.request_id);
        this.ledger.set(body.request_id, {request_id: body.request_id, status: 'replaced', paper: {id: 'p-same',  title: 'Same Title'}});
        return this.reply(200, {...this.ledger.get(body.request_id), replayed: false});
      }
      return this.reply(200, {...this.pendingBody(body.request_id, true), replayed: false});
    }
    if (path === 'imports') {
      const id = options.body.get('request_id');
      const raw = new Uint8Array(await options.body.get('file').arrayBuffer());
      this.submits.push(id);
      this.sources.push(options.body.get('page_url'));
      this.folderChoices.push(options.body.get('folder_ids'));
      if (options.body.has('article_url')) throw new Error('the retired article_url field must not be sent');
      this.titles.push(options.body.get('page_title'));
      this.venues.push(options.body.get('page_venue'));
      this.authors.push(options.body.get('page_authors'));
      this.updates.push(options.body.get('update_of'));
      // An update check (r25): identical bytes answer existing; changed bytes wait for Replace / Keep on that paper.
      const updateOf = options.body.get('update_of');
      const digestOf = createHash('sha256').update(raw).digest('hex');
      if (updateOf && !this.papers.has(digestOf) && !this.ledger.has(id)) {
        const paper = [...this.papers.values()].find(item => item.id === updateOf);
        this.held.set(id, {digest: digestOf, paper});
        return this.reply(200, {request_id: id, status: 'pending', replayed: false, pending: {kind: 'same_title', reason: '', title: paper.title, suggestion: paper.title,
          alternatives: [], changed: false, update_of: updateOf, title_match: 'same', papers: [{id: paper.id,  title: paper.title, authors: [], year: '', has_pdf: true, revision: 'u1'}]}});
      }
      if (new TextDecoder().decode(raw).includes('same title') && !this.ledger.has(id)) {
        this.held.set(id, true);
        if (this.dropNextResponse) { this.dropNextResponse = false; throw new TypeError('connection reset'); }
        return this.reply(200, {...this.pendingBody(id), replayed: false});
      }
      if (options.body.has('source_url')) throw new Error('the PDF address must never be sent');
      if (!this.ledger.has(id)) {
        const digest = createHash('sha256').update(raw).digest('hex');
        const existing = this.papers.get(digest);
        const paper = existing || {id: (++this.serial).toString(16).padStart(32,'0'),  title: 'T'};
        this.papers.set(digest, paper);
        this.ledger.set(id, {request_id: id, status: existing ? 'existing' : 'imported', paper});
      }
      if (this.dropNextResponse) { this.dropNextResponse = false; throw new TypeError('connection reset'); }
      return this.reply(200, {...this.outcome(this.ledger.get(id)), replayed: false});
    }
    return this.reply(404, {});
  },
};

globalThis.fetch = async (url, options = {}) => {
  if (url.startsWith(SERVER + '/api/extension/v1/')) return paperdesk.handle(url.slice((SERVER + '/api/extension/v1/').length), options);
  paperdesk.fetched.push(url);
  paperdesk.referers.push([url, dnr.refererFor(url)]);
  if (!(url in site)) return new Response('missing', {status: 404});
  const response = new Response(site[url], {status: 200});
  Object.defineProperty(response, 'url', {value: url});
  return response;
};

const storage = {};
const session = {};
let generation = 0;
async function startWorker() {
  globalThis.chrome = fakeChrome(storage);
  await import('../../extension/background.js?worker=' + (++generation));
  return globalThis.chrome;
}
const send = (message,sender={id:'self'}) => new Promise(resolve => chrome.runtime.onMessage.listeners[0](message, sender, resolve));
async function until(check, label) {
  for (let i = 0; i < 400; i++) {
    if (check()) return;
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  assert.fail('timed out waiting for ' + label + ': ' + JSON.stringify(storage.tasks?.map(t => [t.url, t.status, t.reason])));
}
const task = url => storage.tasks.find(t => t.url === url);
// The user's "保存到文献库" for a listed candidate, with the folders chosen first (r18).
async function save(url, folderIds) {
  await until(() => task(url)?.status === 'discovered', 'listed ' + url);
  assert.deepEqual(await send({type: 'start', id: task(url).id, ...(folderIds ? {folderIds} : {})}), {ok: true});
}
const pdfLoaded = (url, extra = {}) => chrome.webRequest.onHeadersReceived.fire({type: 'main_frame', tabId: 1, statusCode: 200, url, responseHeaders: [{name: 'content-type', value: 'application/pdf'}], ...extra});

test('worker imports detected PDFs once and reports every outcome', async t => {
  await startWorker();
  pdfLoaded('https://allowed.example/a.pdf');
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.deepEqual(storage.tasks || [], [], 'nothing is tracked before pairing');
  assert.equal(dnr.rules.has(42), false, 'a Referer rule left by a stopped worker is removed at start-up');

  await t.test('pairing stores the secret only inside the worker storage', async () => {
    assert.equal((await send({type: 'pair', server: 'http://127.0.0.1:8421', code: 'bad'})).error, 'rejected');
    assert.equal((await send({type: 'pair', server: 'http://evil.example', code: 'GOOD-CODE'})).error, 'server');
    assert.deepEqual(await send({type: 'pair', server: 'http://127.0.0.1:8421/', code: 'GOOD-CODE'}), {ok: true});
    const state = await send({type: 'state'});
    assert.equal(state.connection.paired, true);
    assert.equal('autoImport' in state.connection, false, 'no auto-import setting (r18)');
    assert.equal(JSON.stringify(state).includes('S'.repeat(43)), false);
    assert.equal(storage.connection.secret, 'S'.repeat(43));
  });

  await t.test('an opened PDF is only listed; saving imports it; same bytes at another URL reuse the paper', async () => {
    pdfLoaded('https://allowed.example/a.pdf');
    pdfLoaded('https://allowed.example/a.pdf'); // a second tab loading the same PDF
    await until(() => task('https://allowed.example/a.pdf')?.status === 'discovered', 'listed');
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(task('https://allowed.example/a.pdf').status, 'discovered', 'opening a PDF imports nothing (r18)');
    assert.deepEqual([paperdesk.fetched, paperdesk.submits], [[], []]);
    assert.match(chrome.action.title, /1 waiting for your decision/);
    await save('https://allowed.example/a.pdf');
    await until(() => task('https://allowed.example/a.pdf')?.status === 'imported', 'first import');
    chrome.downloads.onCreated.fire({id: 3, url: 'https://allowed.example/mirror/a-copy.pdf', mime: 'application/pdf', filename: '/Downloads/a-copy.pdf'});
    await save('https://allowed.example/mirror/a-copy.pdf');
    await until(() => task('https://allowed.example/mirror/a-copy.pdf')?.status === 'existing', 'duplicate');
    assert.equal(task('https://allowed.example/mirror/a-copy.pdf').paper.id, task('https://allowed.example/a.pdf').paper.id);
    assert.equal(paperdesk.papers.size, 1);
    assert.equal(storage.tasks.filter(t => t.url === 'https://allowed.example/a.pdf').length, 1);
    // An opened PDF records the PDF page the user was on; a download has no known page (never its file address).
    assert.deepEqual(paperdesk.sources, ['https://allowed.example/a.pdf', null]);
    // The PDF request carried a temporary Referer (the page the user was on, else the PDF address); no rule remains.
    assert.deepEqual(paperdesk.referers, [['https://allowed.example/a.pdf', 'https://allowed.example/a.pdf'],
                                          ['https://allowed.example/mirror/a-copy.pdf', 'https://allowed.example/mirror/a-copy.pdf']]);
    assert.equal(dnr.rules.size, 0);
    assert.deepEqual(paperdesk.folderChoices, [null, null], 'no folder chosen: 未分类');
    assert.equal(chrome.action.badge, '');
  });

  await t.test('HTML served as a PDF fails visibly; unallowed sites are not fetched; PaperDesk is ignored', async () => {
    pdfLoaded('https://allowed.example/login.pdf');
    pdfLoaded('https://denied.example/x.pdf');
    pdfLoaded(SERVER + '/api/papers/p1/pdf');
    await save('https://allowed.example/login.pdf');
    await save('https://denied.example/x.pdf');
    await until(() => task('https://allowed.example/login.pdf')?.status === 'failed' && task('https://denied.example/x.pdf')?.status === 'failed', 'failures');
    assert.equal(task('https://allowed.example/login.pdf').reason, 'not_pdf');
    assert.equal(task('https://denied.example/x.pdf').reason, 'no_permission');
    assert.equal(paperdesk.fetched.includes('https://denied.example/x.pdf'), false);
    assert.equal(storage.tasks.some(t => t.url.startsWith(SERVER)), false);
    assert.equal(paperdesk.papers.size, 1);
    assert.equal(chrome.action.badge, '');assert.match(chrome.action.title, /an import failed/);
    await send({type: 'markSeen'});
    assert.equal(chrome.action.badge, '');
  });

  await t.test('a lost response is reconciled by request_id instead of importing twice', async () => {
    paperdesk.dropNextResponse = true;
    pdfLoaded('https://allowed.example/b.pdf');
    await save('https://allowed.example/b.pdf');
    await until(() => task('https://allowed.example/b.pdf')?.reason === 'no_receipt', 'lost response');
    const lost = task('https://allowed.example/b.pdf');
    assert.equal(lost.status, 'queued');
    assert.equal(lost.reconcile, true);
    storage.tasks = storage.tasks.map(t => t.id === lost.id ? {...t, notBefore: 0} : t);
    await startWorker(); // the worker restarts before the retry
    await until(() => task('https://allowed.example/b.pdf')?.status === 'imported', 'reconciled');
    assert.equal(paperdesk.submits.filter(id => id === lost.id).length, 1);
    assert.equal(paperdesk.papers.size, 2);
  });

  await t.test('an upload interrupted by a browser restart is reconciled, not resent', async () => {
    const id = `r1.${Date.now()-1000}.`+'e'.repeat(32);
    paperdesk.ledger.set(id, {request_id: id, status: 'imported', paper: {id: 'p9',  title: 'Done before restart'}});
    storage.retentionVersion=3;storage.tasks = [{id, url: 'https://allowed.example/z.pdf', source: 'response', filename: 'z.pdf', host: 'allowed.example', status: 'importing', reason: '',
      retryable: true, reconcile: true, attempts: 1, created: 0, updated: 0, seen: true, paper: null, notBefore: 0}, ...storage.tasks];
    await startWorker();
    await until(() => task('https://allowed.example/z.pdf')?.status === 'imported', 'restart reconcile');
    assert.equal(paperdesk.submits.includes(id), false);
    assert.equal(task('https://allowed.example/z.pdf').paper.id, 'p9');
  });

  await t.test('PaperDesk offline keeps the task queued and the alarm resumes it', async () => {
    paperdesk.offline = true;
    pdfLoaded('https://allowed.example/c.pdf');
    await save('https://allowed.example/c.pdf');
    await until(() => task('https://allowed.example/c.pdf')?.reason === 'offline', 'offline wait');
    assert.equal(task('https://allowed.example/c.pdf').status, 'queued');
    assert.equal(chrome.action.badge, '');assert.match(chrome.action.title, /1 in progress/);
    assert.ok(chrome.alarms.alarms.has('paperdesk-retry'));
    assert.equal((await send({type: 'state'})).connection.status, 'offline');
    paperdesk.offline = false;
    storage.tasks = storage.tasks.map(t => ({...t, notBefore: 0}));
    await startWorker();
    chrome.alarms.onAlarm.fire({name: 'paperdesk-retry'});
    await until(() => task('https://allowed.example/c.pdf')?.status === 'imported', 'offline resume');
  });

  await t.test('found PDFs and page candidates wait for the user; ignore imports nothing; save sends the page and the folders', async () => {
    pdfLoaded('https://allowed.example/d.pdf');
    chrome.scripting.pages[7] = {url: 'https://allowed.example/article/9', contentType: 'text/html', citation: ['/article/9.pdf'], alternates: []};
    await send({type: 'checkTab', tabId: 7, url: 'https://allowed.example/article/9'});
    await until(() => task('https://allowed.example/d.pdf') && task('https://allowed.example/article/9.pdf'), 'discovered');
    assert.equal(task('https://allowed.example/d.pdf').status, 'discovered');
    assert.equal(task('https://allowed.example/article/9.pdf').source, 'page');
    assert.equal(paperdesk.fetched.includes('https://allowed.example/d.pdf'), false);
    // Ignore: nothing fetched, nothing imported.
    const submits = paperdesk.submits.length;
    assert.deepEqual(await send({type: 'cancel', id: task('https://allowed.example/d.pdf').id}), {ok: true});
    assert.equal(task('https://allowed.example/d.pdf').status, 'cancelled');
    assert.equal(paperdesk.submits.length, submits);
    // The folder tree for the choice comes from PaperDesk; a failed read is an error (never "no folders") and can be retried.
    paperdesk.foldersFail = true;
    assert.equal((await send({type: 'folders'})).error, 'server');
    paperdesk.foldersFail = false;
    paperdesk.offline = true;
    assert.equal((await send({type: 'folders'})).error, 'offline');
    paperdesk.offline = false;
    assert.deepEqual((await send({type: 'folders'})).folders.map(f => f.id), ['f1', 'f2']);
    await save('https://allowed.example/article/9.pdf', ['f1', 'f2', 'f1']);
    await until(() => task('https://allowed.example/article/9.pdf')?.status === 'imported', 'explicit save');
    // A PDF saved from "检查此页" carries the article page the user checked (PD-EXT-001 来源记录) and the chosen folders.
    assert.equal(paperdesk.sources.at(-1), 'https://allowed.example/article/9');
    assert.equal(new Map(paperdesk.referers).get('https://allowed.example/article/9.pdf'), 'https://allowed.example/article/9', 'Referer: the article page the user checked');
    assert.equal(dnr.rules.size, 0);
    assert.equal(paperdesk.folderChoices.at(-1), '["f1","f2"]');
    assert.deepEqual(task('https://allowed.example/article/9.pdf').folders, ['f1', 'f2']);
    // A page whose address is the PDF's own: that is the page the user is on, so it is the source.
    chrome.scripting.pages[13] = {url: 'https://allowed.example/self.pdf', contentType: 'text/html', citation: ['/self.pdf'], alternates: []};
    await send({type: 'checkTab', tabId: 13, url: 'https://allowed.example/self.pdf'});
    await save('https://allowed.example/self.pdf');
    await until(() => task('https://allowed.example/self.pdf')?.status === 'imported', 'self page import');
    assert.equal(paperdesk.sources.at(-1), 'https://allowed.example/self.pdf');
    // An ignored candidate can still be saved later (the retry keeps its choice, here none).
    await send({type: 'retry', id: task('https://allowed.example/d.pdf').id});
    await until(() => task('https://allowed.example/d.pdf')?.status === 'imported', 'save after ignore');
    assert.equal(paperdesk.sources.at(-1), 'https://allowed.example/d.pdf', 'the opened PDF page');
    assert.equal(paperdesk.folderChoices.at(-1), null);
    await send({type: 'open', id: task('https://allowed.example/d.pdf').id});
    assert.equal(chrome.created.at(-1), SERVER + '/papers/' + task('https://allowed.example/d.pdf').paper.id);
    // A PDF embedded in a page records the tab's page, read when it is found.
    site['https://allowed.example/embedded.pdf'] = '%PDF-1.4\nembedded\n';
    chrome.tabs.pages[31] = 'https://unrelated.example/changed-before-response';
    chrome.scripting.documents['parent-31']='https://allowed.example/article/31#figures';
    pdfLoaded('https://allowed.example/embedded.pdf', {type: 'sub_frame', tabId: 31,parentDocumentId:'parent-31',requestId:'embedded-31'});
    await save('https://allowed.example/embedded.pdf');
    await until(() => task('https://allowed.example/embedded.pdf')?.status === 'imported', 'embedded save');
    assert.equal(paperdesk.sources.at(-1), 'https://allowed.example/article/31');
  });

  await t.test('loading a paper page imports nothing; check this page only lists its declared PDF', async () => {
    const before=[paperdesk.fetched.length,paperdesk.submits.length];
    await Promise.all(chrome.tabs.onUpdated.fire(8,{url:'https://allowed.example/article/10',status:'complete'}));
    assert.deepEqual([paperdesk.fetched.length,paperdesk.submits.length],before,'navigation only drops stale source context; it never scans or imports the page');
    chrome.scripting.pages[8] = {url: 'https://allowed.example/article/10', contentType: 'text/html', citation: ['/article/10.pdf'], alternates: []};
    const result = await send({type: 'checkTab', tabId: 8, url: 'https://allowed.example/article/10'});
    assert.equal(result.found, 1);
    assert.deepEqual(result.urls, ['https://allowed.example/article/10.pdf']);
    await until(() => task('https://allowed.example/article/10.pdf'), 'listed');
    assert.equal(task('https://allowed.example/article/10.pdf').status, 'discovered');
    assert.equal(paperdesk.fetched.includes('https://allowed.example/article/10.pdf'), false);
    // Checking a tab that shows a PDF lists it too; only an explicit save fetches it.
    chrome.scripting.pages[11] = {url: 'https://allowed.example/opened/11.pdf', contentType: 'application/pdf', citation: [], alternates: []};
    assert.equal((await send({type: 'checkTab', tabId: 11, url: 'https://allowed.example/opened/11.pdf'})).found, 1);
    assert.equal(task('https://allowed.example/opened/11.pdf').status, 'discovered');
    assert.equal(paperdesk.fetched.includes('https://allowed.example/opened/11.pdf'), false);
  });

  await t.test('checking a previously downloaded PDF enriches its unsent task and explicit save sends the page authors', async () => {
    const pdf='https://allowed.example/download-then-check.pdf',article='https://allowed.example/articles/checked';
    site[pdf]='%PDF-1.4\ncontrolled download then checked article\n';
    chrome.downloads.onCreated.fire({id:73,url:pdf,mime:'application/pdf',filename:'/Downloads/original-name.pdf'});
    await until(()=>task(pdf)?.status==='discovered','download candidate before page check');
    const before=structuredClone(task(pdf)),order=storage.tasks.map(item=>item.id),submits=paperdesk.submits.length,fetched=paperdesk.fetched.length;
    const authors=['Solène Hervé','Jan Böhm','完整作者'];
    chrome.scripting.pages[73]={url:article,contentType:'text/html',citation:[pdf],title:'Controlled article title',venue:'Nature',authors};
    const grants=[...chrome.permissions.granted];
    chrome.permissions.granted.delete('https://allowed.example/*');
    try {
      const checked=await send({type:'checkTab',tabId:73,url:article});
      assert.equal(checked.found,1);assert.equal(checked.added,0);assert.deepEqual(storage.tasks.map(item=>item.id),order);
      assert.equal(task(pdf).id,before.id);assert.equal(task(pdf).status,'discovered');assert.equal(task(pdf).filename,before.filename);
      assert.equal(task(pdf).source,'page');assert.equal(task(pdf).pageUrl,article);assert.equal(task(pdf).activeTab,true);
      assert.deepEqual(task(pdf).authors,authors);assert.equal(paperdesk.submits.length,submits);assert.equal(paperdesk.fetched.length,fetched);
      assert.deepEqual([...chrome.permissions.granted],grants.filter(origin=>origin!=='https://allowed.example/*'),'the check does not request permanent permission');
      await save(pdf,['f2']);await until(()=>task(pdf)?.status==='imported','enriched explicit save');
      assert.equal(paperdesk.sources.at(-1),article);assert.equal(paperdesk.titles.at(-1),'Controlled article title');
      assert.equal(paperdesk.venues.at(-1),'Nature');assert.deepEqual(JSON.parse(paperdesk.authors.at(-1)),authors);
      assert.equal(paperdesk.folderChoices.at(-1),'["f2"]');assert.equal(task(pdf).id,before.id);
      assert.equal(paperdesk.submits.filter(id=>id===before.id).length,1);
      // A later page check cannot rewrite an already submitted task's source or authors.
      chrome.scripting.pages[73]={url:'https://allowed.example/articles/another',contentType:'text/html',citation:[pdf],title:'Another title',authors:['Different Author']};
      await send({type:'checkTab',tabId:73,url:'https://allowed.example/articles/another'});
      assert.equal(task(pdf).pageUrl,article);assert.deepEqual(task(pdf).authors,authors);assert.equal(paperdesk.submits.filter(id=>id===before.id).length,1);
    } finally {
      chrome.permissions.granted=new Set(grants);
    }
  });

  await t.test('allowing the PDF host then retrying imports it; probe revives an unreachable PaperDesk; user sites are untouched by worker writes', async () => {
    storage.userSites = [{host: 'papers.example.org', added: 1}];
    chrome.permissions.granted.add('https://denied.example/*');
    await send({type: 'retry', id: task('https://denied.example/x.pdf').id});
    await until(() => task('https://denied.example/x.pdf')?.status === 'imported', 'import after allowing the host');
    paperdesk.offline = true;
    assert.equal((await send({type: 'probe'})).error, 'offline');
    assert.equal((await send({type: 'state'})).connection.status, 'offline');
    paperdesk.offline = false;
    assert.deepEqual(await send({type: 'probe'}), {ok: true});
    assert.equal((await send({type: 'state'})).connection.status, 'ok');
    assert.deepEqual(storage.userSites, [{host: 'papers.example.org', added: 1}]);
  });

  await t.test('revocation stops submissions and keeps the task waiting for a new pairing', async () => {
    paperdesk.revoked = true;
    pdfLoaded('https://allowed.example/e.pdf');
    await save('https://allowed.example/e.pdf');
    await until(() => task('https://allowed.example/e.pdf')?.reason === 'revoked', 'revoked');
    assert.equal(task('https://allowed.example/e.pdf').status, 'queued');
    assert.equal((await send({type: 'state'})).connection.status, 'revoked');
    assert.equal(paperdesk.fetched.includes('https://allowed.example/e.pdf'), false);
    paperdesk.revoked = false;
    await send({type: 'pair', server: SERVER, code: 'GOOD-CODE'});
    await until(() => task('https://allowed.example/e.pdf')?.status === 'imported', 're-paired');
  });

  await t.test('changing the connection keeps the old one until a new pairing succeeds', async () => {
    const before = structuredClone(storage.connection);
    assert.equal((await send({type: 'pair', server: SERVER, code: 'WRONG'})).error, 'rejected');
    paperdesk.offline = true;
    assert.equal((await send({type: 'pair', server: SERVER, code: 'GOOD-CODE'})).error, 'offline');
    paperdesk.offline = false;
    assert.deepEqual(storage.connection, before);
    assert.equal((await send({type: 'state'})).connection.paired, true);
  });

  await t.test('a common site turned off gets no automatic handling; turning it back on resumes', async () => {
    site['https://arxiv.org/pdf/1.pdf'] = '%PDF-1.4\narxiv one\n';
    chrome.permissions.granted.add('https://arxiv.org/*');
    storage.siteOff = ['arxiv'];
    pdfLoaded('https://arxiv.org/pdf/1.pdf');
    chrome.downloads.onCreated.fire({id: 9, url: 'https://arxiv.org/pdf/1.pdf', mime: 'application/pdf', filename: '/Downloads/1.pdf'});
    await new Promise(resolve => setTimeout(resolve, 30));
    assert.equal(task('https://arxiv.org/pdf/1.pdf'), undefined);
    assert.equal(paperdesk.fetched.includes('https://arxiv.org/pdf/1.pdf'), false);
    storage.siteOff = [];
    pdfLoaded('https://arxiv.org/pdf/1.pdf');
    await save('https://arxiv.org/pdf/1.pdf');
    await until(() => task('https://arxiv.org/pdf/1.pdf')?.status === 'imported', 'site back on');
  });

  await t.test('a paper deleted in PaperDesk can be imported again under a new request id; offline is not deleted (r14)', async () => {
    const A = 'https://allowed.example/a.pdf', COPY = 'https://allowed.example/mirror/a-copy.pdf', B = 'https://allowed.example/b.pdf';
    const old = task(A), oldPaper = old.paper.id;
    // Offline: the popup's check cannot confirm, so the task only says so; it is never shown as deleted.
    paperdesk.offline = true;
    await send({type: 'verify', ids: [old.id]});
    assert.equal(task(A).status, 'imported');
    assert.equal(task(A).presence, 'unknown');
    paperdesk.offline = false;
    await send({type: 'verify', ids: [old.id]});
    assert.equal(task(A).presence, '');

    paperdesk.deletePaper(oldPaper);
    const fetchedBefore = paperdesk.fetched.length, submitsBefore = paperdesk.submits.length;
    // "Check this page" on the opened PDF: confirms the deletion and lists it, but fetches and imports nothing.
    chrome.scripting.pages[12] = {url: A, contentType: 'application/pdf', citation: [], alternates: []};
    assert.equal((await send({type: 'checkTab', tabId: 12, url: A})).found, 1);
    assert.equal(task(A).status, 'discovered');
    assert.notEqual(task(A).id, old.id);
    assert.equal(paperdesk.fetched.length, fetchedBefore);
    assert.equal(paperdesk.submits.length, submitsBefore);
    // Explicit import again: a new request id, one new paper, the old request is never resent.
    await save(A);
    await until(() => task(A)?.status === 'imported', 're-import');
    const again = task(A);
    assert.notEqual(again.id, old.id);
    assert.notEqual(again.paper.id, oldPaper);
    assert.equal(paperdesk.submits.filter(id => id === old.id).length, 1);
    assert.equal(storage.tasks.filter(t => t.url === A).length, 1);

    // The copy at another URL pointed at the deleted paper too; downloading it again lists a new candidate (new
    // request); saving it lets byte de-duplication find the re-imported paper instead of making a second one.
    const oldCopy = task(COPY).id, papers = paperdesk.papers.size;
    await send({type: 'verify', ids: [oldCopy]});
    assert.equal(task(COPY), undefined);
    chrome.downloads.onCreated.fire({id: 13, url: COPY, mime: 'application/pdf', filename: '/Downloads/a-copy.pdf'});
    await until(() => task(COPY)?.status === 'discovered' && task(COPY).id !== oldCopy, 'listed again after deletion');
    await save(COPY);
    await until(() => task(COPY)?.status === 'existing', 're-import of the copy');
    assert.equal(task(COPY).paper.id, again.paper.id);
    assert.equal(paperdesk.papers.size, papers);

    // A PDF opened again after deletion waits for the user's save; nothing is fetched meanwhile.
    const oldB = task(B).id;
    paperdesk.deletePaper(task(B).paper.id);
    const fetchedB = paperdesk.fetched.filter(url => url === B).length;
    pdfLoaded(B);
    await until(() => task(B)?.status === 'discovered' && task(B).id !== oldB, 'listed again, not imported');
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(paperdesk.fetched.filter(url => url === B).length, fetchedB);

    // An unknown receipt whose paper was deleted meanwhile is reconciled as deleted, not resent.
    const id = `r1.${Date.now()-1000}.`+'f'.repeat(32);
    paperdesk.ledger.set(id, {request_id: id, status: 'imported', paper: {id: 'gone-1',  title: 'Gone'}});
    paperdesk.deletePaper('gone-1');
    storage.retentionVersion=3;storage.tasks = [{id, url: 'https://allowed.example/gone.pdf', source: 'response', filename: 'gone.pdf', host: 'allowed.example', status: 'queued', reason: 'no_receipt',
      retryable: true, reconcile: true, attempts: 1, created: 0, updated: 0, seen: true, paper: null, notBefore: 0}, ...storage.tasks];
    await startWorker();
    await until(() => !task('https://allowed.example/gone.pdf'), 'deleted content removed after reconciliation');
    assert.equal(paperdesk.submits.includes(id), false);
  });

  await t.test('a same-title PDF waits as pending with a badge, survives restarts and is settled by the user (r15)', async () => {
    const ONE = 'https://allowed.example/same-1.pdf', TWO = 'https://allowed.example/same-2.pdf', THREE = 'https://allowed.example/same-3.pdf';
    const created = chrome.created.length;
    // Candidates left from earlier steps are ignored first, so the icon counts only this step's decisions.
    for (const left of storage.tasks.filter(t => t.status === 'discovered')) await send({type: 'cancel', id: left.id});
    pdfLoaded(ONE);
    await save(ONE);
    await until(() => task(ONE)?.status === 'pending', 'pending');
    assert.equal(task(ONE).pending.kind, 'same_title');
    assert.equal(task(ONE).pending.papers[0].revision, 'r1');
    assert.equal(chrome.created.length, created, 'saving never opens a tab');
    assert.match(chrome.action.title, /1 waiting for your decision/);
    assert.equal(paperdesk.titles.at(-1), null, 'an opened PDF has no page title');
    // The pending task and PaperDesk's staged file both outlive a worker (browser) restart; the bytes are not resent.
    const submits = paperdesk.submits.length;
    await startWorker();
    await send({type: 'verify', ids: [task(ONE).id]});
    assert.equal(task(ONE).status, 'pending');
    assert.equal(paperdesk.submits.length, submits);
    // A stale choice (the target changed in PaperDesk) is shown again, never applied.
    paperdesk.revision = 'r2';
    assert.equal((await send({type: 'resolve', id: task(ONE).id, action: 'replace', paperId: 'p-same', revision: 'r1'})).status, 'pending');
    assert.equal(task(ONE).pending.changed, true);
    assert.equal(task(ONE).pending.papers[0].revision, 'r2');
    // Offline: the choice is not sent and the task stays pending with the reason.
    paperdesk.offline = true;
    assert.equal((await send({type: 'resolve', id: task(ONE).id, action: 'replace', paperId: 'p-same', revision: 'r2'})).error, 'offline');
    assert.equal(task(ONE).status, 'pending');
    assert.equal(task(ONE).error, 'offline');
    paperdesk.offline = false;
    assert.deepEqual(await send({type: 'resolve', id: task(ONE).id, action: 'replace', paperId: 'p-same', revision: 'r2'}), {ok: true, status: 'replaced'});
    assert.equal(task(ONE).status, 'replaced');
    assert.equal(task(ONE).paper.id, 'p-same');
    assert.equal(task(ONE).error, '');
    // A second click on a settled task sends nothing.
    const resolves = paperdesk.resolves.length;
    assert.equal((await send({type: 'resolve', id: task(ONE).id, action: 'replace', paperId: 'p-same', revision: 'r2'})).error, 'gone');
    assert.equal(paperdesk.resolves.length, resolves);
    // Keep existing: nothing is imported and the task ends as "not imported".
    pdfLoaded(TWO);
    await save(TWO);
    await until(() => task(TWO)?.status === 'pending', 'second pending');
    await send({type: 'resolve', id: task(TWO).id, action: 'keep'});
    assert.equal(task(TWO).status, 'kept');
    assert.equal(chrome.action.title.includes('waiting'), false);
    // A missing receipt is not proof that the original import failed: keep the task and only check its outcome.
    pdfLoaded(THREE);
    await save(THREE);
    await until(() => task(THREE)?.status === 'pending', 'third pending');
    const third = task(THREE).id;
    const originalPending = structuredClone(task(THREE).pending), fetchedBeforeUnknown = paperdesk.fetched.length;
    paperdesk.held.delete(third);
    await send({type: 'verify', ids: [third]});
    await until(() => task(THREE)?.status === 'queued' && task(THREE).reason === 'no_receipt' && task(THREE).notBefore > Date.now(), 'unconfirmed receipt retained');
    assert.equal(task(THREE).reconcile, true);
    assert.deepEqual(task(THREE).pending, originalPending);
    assert.equal(paperdesk.submits.filter(id => id === third).length, 1);
    assert.equal(paperdesk.fetched.length, fetchedBeforeUnknown);
    // "检查此页" sends the checked page's structured title with the import.
    chrome.scripting.pages[21] = {url: 'https://allowed.example/article/77', contentType: 'text/html', title: 'Same Title', citation: ['/article/77.pdf'], alternates: []};
    await send({type: 'checkTab', tabId: 21, url: 'https://allowed.example/article/77'});
    // A lost response to that upload is reconciled as pending, never sent twice.
    paperdesk.dropNextResponse = true;
    await send({type: 'start', id: task('https://allowed.example/article/77.pdf').id});
    await until(() => task('https://allowed.example/article/77.pdf')?.reason === 'no_receipt', 'lost pending response');
    const page = task('https://allowed.example/article/77.pdf');
    storage.tasks = storage.tasks.map(t => t.id === page.id ? {...t, notBefore: 0} : t);
    await startWorker();
    await until(() => task('https://allowed.example/article/77.pdf')?.status === 'pending', 'reconciled as pending');
    assert.equal(paperdesk.submits.filter(id => id === page.id).length, 1);
    assert.equal(paperdesk.titles.at(-1), 'Same Title');
  });

  await t.test('check for update (r25): reopening a URL refetches nothing; an explicit check sends a new request naming the paper', async () => {
    const URL_U = 'https://allowed.example/update.pdf';
    pdfLoaded(URL_U);
    await save(URL_U);
    await until(() => task(URL_U)?.status === 'imported', 'first import');
    const first = task(URL_U), paperId = first.paper.id, fetched = paperdesk.fetched.length;
    // The cause behind "In library without Replace": the same URL opened again reuses its listed task and fetches nothing.
    pdfLoaded(URL_U);
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(task(URL_U).id, first.id);
    assert.equal(paperdesk.fetched.length, fetched);
    // Same bytes: a new request id, the same URL and page, no folders, update_of = the paper; "文件相同".
    const started = await send({type: 'checkUpdate', id: first.id});
    assert.equal(started.ok, true);
    assert.notEqual(started.id, first.id);
    assert.deepEqual(await send({type: 'checkUpdate', id: first.id}), {ok: false, id: ''}, 'a second click starts nothing');
    await until(() => task(URL_U)?.status === 'existing', 'same file');
    assert.equal(paperdesk.submits.at(-1), started.id);
    assert.equal(paperdesk.submits.filter(id => id === started.id).length, 1);
    assert.deepEqual([paperdesk.updates.at(-1), paperdesk.folderChoices.at(-1), paperdesk.sources.at(-1)], [paperId, null, URL_U]);
    assert.deepEqual(task(URL_U).update, {of: paperId});
    // Changed bytes: Replace / Keep for that paper; keep gives the row back unchanged and replaces nothing.
    site[URL_U] = '%PDF-1.4\nupdate version two\n';
    const sameRow = task(URL_U).id;
    await send({type: 'checkUpdate', id: sameRow});
    await until(() => task(URL_U)?.status === 'pending', 'changed bytes pending');
    assert.equal(task(URL_U).pending.update, true);
    assert.deepEqual(task(URL_U).pending.papers.map(p => p.id), [paperId]);
    await send({type: 'resolve', id: task(URL_U).id, action: 'keep'});
    assert.equal(task(URL_U).id, sameRow);
    assert.equal(task(URL_U).status, 'existing');
    assert.equal(task(URL_U).updateNote, 'kept');
    // Checked again and replaced only on the user's choice.
    await send({type: 'checkUpdate', id: sameRow});
    await until(() => task(URL_U)?.status === 'pending', 'pending again');
    assert.equal(task(URL_U).status, 'pending', 'nothing is replaced before the choice');
    assert.deepEqual(await send({type: 'resolve', id: task(URL_U).id, action: 'replace', paperId, revision: 'u1'}), {ok: true, status: 'replaced'});
    assert.equal(task(URL_U).paper.id, paperId);
    assert.deepEqual(task(URL_U).update, {of: paperId});
  });

  await t.test('a connection stored with the retired auto-import switch loses it at the next start; tasks stay', async () => {
    const count = storage.tasks.length;
    storage.connection = {...storage.connection, autoImport: true};
    await startWorker();
    await send({type: 'state'});
    assert.equal('autoImport' in storage.connection, false);
    assert.equal(storage.tasks.length, count);
  });

  await t.test('download directly saved retains the browser article referrer without Check this page',async()=>{
    const url='https://allowed.example/download-source-regression.pdf',article='https://allowed.example/articles/source-regression';
    site[url]='%PDF-1.4\ncontrolled direct download source\n';
    chrome.downloads.onCreated.fire({id:19001,url,mime:'application/pdf',filename:'/Downloads/source-regression.pdf',referrer:article});
    await until(()=>task(url)?.status==='discovered','download with article referrer');
    const original=task(url).id;assert.equal(task(url).pageUrl,article);
    await save(url);await until(()=>task(url)?.status==='imported','saved directly');
    assert.equal(task(url).id,original);assert.equal(paperdesk.sources.at(-1),article);
    const attempts=paperdesk.submits.length;
    chrome.downloads.onCreated.fire({id:19002,url,mime:'application/pdf',filename:'/Downloads/source-regression.pdf',referrer:article});
    await send({type:'state'});assert.equal(paperdesk.submits.length,attempts);
  });

  await t.test('captured launch survives new-tab redirects and worker restart before the slow PDF response',async()=>{
    const article='https://allowed.example/articles/slow-origin',initial='https://allowed.example/slow-initial.pdf',final='https://allowed.example/slow-final.pdf';
    site[final]='%PDF-1.4\ncontrolled source before slow headers\n';
    const sender={id:'self',url:article,documentId:'origin-document',tab:{id:610}},capturedAt=Date.now()-1;
    assert.deepEqual(await send({type:'sourceLaunch',pageUrl:article,targetUrl:initial,capturedAt},sender),{ok:true});
    // The worker is rebuilt before the new-tab event as well: association must
    // wait for the session's launching document, not run ahead of restoration.
    await startWorker();
    await Promise.all(chrome.tabs.onCreated.fire({id:611,openerTabId:610}));
    await Promise.all(chrome.webRequest.onBeforeRequest.fire({requestId:'slow-origin-request',url:initial,type:'main_frame',tabId:611,timeStamp:Date.now(),initiator:'https://allowed.example'}));
    await Promise.all(chrome.webRequest.onBeforeRedirect.fire({requestId:'slow-origin-request',url:initial,redirectUrl:final,tabId:611}));
    assert.equal(session.sourceContext.requests.some(item=>item.id==='slow-origin-request'&&item.pageUrl===article),true);
    // Age only this synthetic pending request by 90 seconds: the rebuilt worker
    // must not treat ordinary slow headers as an expired navigation history.
    for(const item of session.sourceContext.requests)if(item.id==='slow-origin-request')item.at-=90_000;
    for(const item of session.sourceContext.launches)if(item.pageUrl===article)item.at-=90_000;
    await startWorker();await send({type:'state'});
    chrome.tabs.pages[611]='https://unrelated.example/current';
    pdfLoaded(final,{tabId:611,requestId:'slow-origin-request',initiator:'https://allowed.example'});
    await until(()=>task(final)?.status==='discovered','source after worker rebuild');
    assert.equal(task(final).pageUrl,article);
    chrome.downloads.onCreated.fire({id:19004,url:initial,finalUrl:final,mime:'application/pdf',filename:'slow-final.pdf',referrer:final});
    await save(final);await until(()=>task(final)?.status==='imported','saved rebuilt request');
    assert.equal(paperdesk.sources.at(-1),article);
    assert.equal(session.sourceContext?.requests.some(item=>item.id==='slow-origin-request')??false,false,'Save releases its in-flight source context');
  });

  // QA-20261126-001/A10: a native download can precede its already captured launch/opener message.
  for(const late of ['source','opener'])await t.test(`download-only A10 late ${late} keeps its request, task and chosen folders through Save`,async()=>{
    const article=`https://allowed.example/articles/late-${late}`,initial=`https://allowed.example/late-${late}.pdf`,final=`https://allowed.example/late-${late}-final.pdf`;
    site[final]=`%PDF-1.4\nlate ${late} source regression\n`;
    const tab=late==='opener'?702:701,requestId=`late-${late}-request`,capturedAt=Date.now()-1;
    const sender={id:'self',url:article,tab:{id:701}};
    const launch=()=>send({type:'sourceLaunch',pageUrl:article,targetUrl:initial,capturedAt},sender);
    if(late==='opener')assert.deepEqual(await launch(),{ok:true});
    await Promise.all(chrome.webRequest.onBeforeRequest.fire({requestId,url:initial,type:'other',tabId:tab,timeStamp:Date.now(),initiator:'https://allowed.example'}));
    await Promise.all(chrome.webRequest.onBeforeRedirect.fire({requestId,url:initial,redirectUrl:final,tabId:tab}));
    chrome.downloads.onCreated.fire({id:19100,url:initial,finalUrl:final,mime:'application/pdf',referrer:'https://allowed.example/'});
    await until(()=>task(final)?.status==='discovered','A10 download-only row');
    const before=structuredClone(task(final));assert.equal(before.pageUrl,'');assert.equal(before.browserRequestId,requestId);
    if(late==='source')assert.deepEqual(await launch(),{ok:true});
    else await Promise.all(chrome.tabs.onCreated.fire({id:702,openerTabId:701}));
    await until(()=>task(final)?.pageUrl===article,'A10 late source bound');
    assert.deepEqual([task(final).id,task(final).created,task(final).filename,task(final).folders],[before.id,before.created,before.filename,before.folders]);
    await save(final,['f2']);await until(()=>task(final)?.status==='imported','A10 saved');
    assert.equal(paperdesk.sources.at(-1),article);assert.equal(paperdesk.folderChoices.at(-1),'["f2"]');
    assert.equal(task(final).id,before.id);assert.equal(paperdesk.submits.filter(id=>id===before.id).length,1);
  });

  await t.test('A10 indistinguishable concurrent download requests remain unknown without a guessed identity',async()=>{
    const pdf='https://allowed.example/late-ambiguous.pdf',capturedAt=Date.now()-1;
    for(const tabId of [711,712])await Promise.all(chrome.webRequest.onBeforeRequest.fire({requestId:`ambiguous-${tabId}`,url:pdf,type:'other',tabId,timeStamp:Date.now(),initiator:'https://allowed.example'}));
    chrome.downloads.onCreated.fire({id:19101,url:pdf,mime:'application/pdf',referrer:'https://allowed.example/'});
    await until(()=>task(pdf)?.status==='discovered','ambiguous download');const before=structuredClone(task(pdf));
    for(const tabId of [711,712]){const pageUrl=`https://allowed.example/article/${tabId}`;await send({type:'sourceLaunch',pageUrl,targetUrl:pdf,capturedAt},{id:'self',url:pageUrl,tab:{id:tabId}});}
    assert.equal(task(pdf).pageUrl,'');assert.equal(task(pdf).browserRequestId,undefined);assert.equal(task(pdf).id,before.id);
    await send({type:'cancel',id:before.id});
  });

  await t.test('A10 Save freezes an unknown source before late proof and a later download cannot rebind an earlier reliable page',async()=>{
    const pdf='https://allowed.example/late-after-save.pdf',page='https://allowed.example/article/late-after-save',capturedAt=Date.now()-1;
    site[pdf]='%PDF-1.4\nSave freezes missing source\n';
    await Promise.all(chrome.webRequest.onBeforeRequest.fire({requestId:'save-frozen',url:pdf,type:'other',tabId:721,timeStamp:Date.now(),initiator:'https://allowed.example'}));
    chrome.downloads.onCreated.fire({id:19102,url:pdf,mime:'application/pdf',referrer:'https://allowed.example/'});
    await save(pdf,['f1']);await until(()=>task(pdf)?.status==='imported','Save before late proof');const before=structuredClone(task(pdf));
    await send({type:'sourceLaunch',pageUrl:page,targetUrl:pdf,capturedAt},{id:'self',url:page,tab:{id:721}});
    assert.equal(task(pdf).pageUrl,'');assert.equal(task(pdf).id,before.id);assert.deepEqual(task(pdf).folders,['f1']);assert.equal(paperdesk.sources.at(-1),null);
    const checked='https://allowed.example/checked-before-other-download.pdf',first='https://allowed.example/article/first-source',other='https://allowed.example/article/later-source';
    chrome.scripting.pages[722]={url:first,contentType:'text/html',citation:[checked]};
    await send({type:'checkTab',tabId:722,url:first});const original=structuredClone(task(checked));
    const lateAt=Date.now()-1;await Promise.all(chrome.webRequest.onBeforeRequest.fire({requestId:'later-different-import',url:checked,type:'other',tabId:723,timeStamp:Date.now(),initiator:'https://allowed.example'}));
    chrome.downloads.onCreated.fire({id:19103,url:checked,mime:'application/pdf',referrer:'https://allowed.example/'});
    await send({type:'state'});await new Promise(resolve=>setImmediate(resolve));
    await send({type:'sourceLaunch',pageUrl:other,targetUrl:checked,capturedAt:lateAt},{id:'self',url:other,tab:{id:723}});
    assert.equal(task(checked).pageUrl,first);assert.equal(task(checked).browserRequestId,undefined);assert.equal(task(checked).id,original.id);
    await send({type:'cancel',id:original.id});
  });

  await t.test('an injected page cannot provide new source context after its site grant is revoked',async()=>{
    const page='https://allowed.example/articles/revoked',sender={id:'self',url:page,documentId:'revoked-document',tab:{id:640}};
    chrome.permissions.granted.delete('https://allowed.example/*');
    await Promise.all(chrome.permissions.onRemoved.fire({origins:['https://allowed.example/*']}));
    assert.equal(chrome.scripting.registered.some(item=>item.matches.includes('https://allowed.example/*')),false);
    assert.deepEqual(await send({type:'sourceLaunch',pageUrl:page,targetUrl:'https://allowed.example/revoked.pdf',capturedAt:Date.now()-1},sender),{ok:false});
    assert.deepEqual(await send({type:'sourceDocument'},sender),{ok:false});
    chrome.permissions.granted.add('https://allowed.example/*');
    await Promise.all(chrome.permissions.onAdded.fire({origins:['https://allowed.example/*']}));
  });

  await t.test('verified client migration recovery expires without renewing; unverified recovery remains',async()=>{
    const ended=Date.now()-30*86400000;
    storage.retentionRecovery={created:ended-1000,verified:ended,connection:structuredClone(storage.connection),tasks:[]};
    await startWorker();await send({type:'state'});
    assert.equal(storage.retentionRecovery,undefined);
    storage.retentionRecovery={created:ended-1000,verified:null,connection:structuredClone(storage.connection),tasks:[]};
    await startWorker();await send({type:'state'});
    assert.equal(storage.retentionRecovery.verified,null);assert.equal(storage.retentionRecovery.created,ended-1000);
  });

  await t.test('messages from other senders are ignored', () => {
    assert.equal(chrome.runtime.onMessage.listeners[0]({type: 'state'}, {id: 'another-extension'}, () => assert.fail('replied')), false);
  });
});
