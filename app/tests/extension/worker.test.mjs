// The extension service worker driven through a fake chrome.* and a fake PaperDesk/site network: detection to
// import, de-duplication, lost responses, restarts, offline PaperDesk, revocation, auto-import off and cancel.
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
};

function event() {
  const listeners = [];
  return {listeners, addListener: fn => listeners.push(fn), fire: (...args) => listeners.map(fn => fn(...args))};
}

function fakeChrome(storage) {
  const alarms = new Map();
  return {
    created: [],
    storage: {local: {
      async get(keys) { return Object.fromEntries(keys.filter(k => k in storage).map(k => [k, structuredClone(storage[k])])); },
      async set(values) { Object.assign(storage, structuredClone(values)); },
    }, onChanged: event()},
    action: {badge: '', title: '', async setBadgeText({text}) { this.badge = text; }, async setBadgeBackgroundColor() {}, async setTitle({title}) { this.title = title; }, async setIcon() {}},
    alarms: {alarms, async create(name, info) { alarms.set(name, info); }, async clear(name) { alarms.delete(name); }, async get(name) { return alarms.get(name); }, onAlarm: event()},
    runtime: {id: 'self', onStartup: event(), onInstalled: event(), onMessage: event(), getManifest: () => ({version: '0.1.0'})},
    webRequest: {onHeadersReceived: event()},
    downloads: {onCreated: event()},
    tabs: {onUpdated: event(), async create(options) { globalThis.chrome.created.push(options.url); }},
    permissions: {granted: new Set(['http://127.0.0.1/*', 'https://allowed.example/*']), async contains({origins}) { return origins.every(o => this.granted.has(o)); }},
    scripting: {pages: {}, async executeScript({target}) { return [{result: this.pages[target.tabId]}]; }},
  };
}

const paperdesk = {
  offline: false, dropNextResponse: false, revoked: false, papers: new Map(), ledger: new Map(), deleted: new Set(), submits: [], sources: [], fetched: [],
  // Same-title check (PD-EXT-001): a PDF whose text says "same title" is held as pending until the user decides.
  held: new Map(), titles: [], resolves: [], revision: 'r1',
  pendingBody(id, changed = false) {
    return {request_id: id, status: 'pending', pending: {kind: 'same_title', reason: '', title: 'Same Title', suggestion: 'Same Title', alternatives: [], changed,
      papers: [{id: 'p-same', short_id: 'samesa', title: 'Same Title', authors: ['A. Author'], more_authors: false, year: '2020', has_pdf: true, revision: this.revision}]}};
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
      if (body.action === 'replace' && body.paper_id === 'p-same' && body.revision === this.revision) {
        this.held.delete(body.request_id);
        this.ledger.set(body.request_id, {request_id: body.request_id, status: 'replaced', paper: {id: 'p-same', short_id: 'samesa', title: 'Same Title'}});
        return this.reply(200, {...this.ledger.get(body.request_id), replayed: false});
      }
      return this.reply(200, {...this.pendingBody(body.request_id, true), replayed: false});
    }
    if (path === 'imports') {
      const id = options.body.get('request_id');
      const raw = new Uint8Array(await options.body.get('file').arrayBuffer());
      this.submits.push(id);
      this.sources.push(options.body.get('article_url'));
      this.titles.push(options.body.get('page_title'));
      if (new TextDecoder().decode(raw).includes('same title') && !this.ledger.has(id)) {
        this.held.set(id, true);
        if (this.dropNextResponse) { this.dropNextResponse = false; throw new TypeError('connection reset'); }
        return this.reply(200, {...this.pendingBody(id), replayed: false});
      }
      if (options.body.has('source_url')) throw new Error('the PDF address must never be sent');
      if (!this.ledger.has(id)) {
        const digest = createHash('sha256').update(raw).digest('hex');
        const existing = this.papers.get(digest);
        const paper = existing || {id: 'n' + (++this.serial), short_id: 'short' + this.serial, title: 'T'};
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
  if (!(url in site)) return new Response('missing', {status: 404});
  const response = new Response(site[url], {status: 200});
  Object.defineProperty(response, 'url', {value: url});
  return response;
};

const storage = {};
let generation = 0;
async function startWorker() {
  globalThis.chrome = fakeChrome(storage);
  await import('../../extension/background.js?worker=' + (++generation));
  return globalThis.chrome;
}
const send = message => new Promise(resolve => chrome.runtime.onMessage.listeners[0](message, {id: 'self'}, resolve));
async function until(check, label) {
  for (let i = 0; i < 400; i++) {
    if (check()) return;
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  assert.fail('timed out waiting for ' + label + ': ' + JSON.stringify(storage.tasks?.map(t => [t.url, t.status, t.reason])));
}
const task = url => storage.tasks.find(t => t.url === url);
const pdfLoaded = (url, extra = {}) => chrome.webRequest.onHeadersReceived.fire({type: 'main_frame', tabId: 1, statusCode: 200, url, responseHeaders: [{name: 'content-type', value: 'application/pdf'}], ...extra});

test('worker imports detected PDFs once and reports every outcome', async t => {
  await startWorker();
  pdfLoaded('https://allowed.example/a.pdf');
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.deepEqual(storage.tasks || [], [], 'nothing is tracked before pairing');

  await t.test('pairing stores the secret only inside the worker storage', async () => {
    assert.equal((await send({type: 'pair', server: 'http://127.0.0.1:8421', code: 'bad', autoImport: true})).error, 'rejected');
    assert.equal((await send({type: 'pair', server: 'http://evil.example', code: 'GOOD-CODE'})).error, 'server');
    assert.deepEqual(await send({type: 'pair', server: 'http://127.0.0.1:8421/', code: 'GOOD-CODE', autoImport: true}), {ok: true});
    const state = await send({type: 'state'});
    assert.equal(state.connection.paired, true);
    assert.equal(state.connection.autoImport, true);
    assert.equal(JSON.stringify(state).includes('S'.repeat(43)), false);
    assert.equal(storage.connection.secret, 'S'.repeat(43));
  });

  await t.test('opened PDF imports; same bytes at another URL reuse the paper', async () => {
    pdfLoaded('https://allowed.example/a.pdf');
    pdfLoaded('https://allowed.example/a.pdf'); // a second tab loading the same PDF
    await until(() => task('https://allowed.example/a.pdf')?.status === 'imported', 'first import');
    chrome.downloads.onCreated.fire({id: 3, url: 'https://allowed.example/mirror/a-copy.pdf', mime: 'application/pdf', filename: '/Downloads/a-copy.pdf'});
    await until(() => task('https://allowed.example/mirror/a-copy.pdf')?.status === 'existing', 'duplicate');
    assert.equal(task('https://allowed.example/mirror/a-copy.pdf').paper.id, task('https://allowed.example/a.pdf').paper.id);
    assert.equal(paperdesk.papers.size, 1);
    assert.equal(storage.tasks.filter(t => t.url === 'https://allowed.example/a.pdf').length, 1);
    // A directly opened PDF and a download have no known article page: nothing is sent and the source stays unknown.
    assert.deepEqual(paperdesk.sources, [null, null]);
    assert.equal(chrome.action.badge, '');
  });

  await t.test('HTML served as a PDF fails visibly; unallowed sites are not fetched; PaperDesk is ignored', async () => {
    pdfLoaded('https://allowed.example/login.pdf');
    pdfLoaded('https://denied.example/x.pdf');
    pdfLoaded(SERVER + '/api/papers/p1/pdf');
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
    const id = 'restart-request-1';
    paperdesk.ledger.set(id, {request_id: id, status: 'imported', paper: {id: 'p9', short_id: 'zzzzzz', title: 'Done before restart'}});
    storage.tasks = [{id, url: 'https://allowed.example/z.pdf', source: 'response', filename: 'z.pdf', host: 'allowed.example', status: 'importing', reason: '',
      retryable: true, reconcile: true, attempts: 1, created: 0, updated: 0, seen: true, paper: null, notBefore: 0}, ...storage.tasks];
    await startWorker();
    await until(() => task('https://allowed.example/z.pdf')?.status === 'imported', 'restart reconcile');
    assert.equal(paperdesk.submits.includes(id), false);
    assert.equal(task('https://allowed.example/z.pdf').paper.short_id, 'zzzzzz');
  });

  await t.test('PaperDesk offline keeps the task queued and the alarm resumes it', async () => {
    paperdesk.offline = true;
    pdfLoaded('https://allowed.example/c.pdf');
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

  await t.test('auto-import off lists candidates for the user; cancel and explicit import work', async () => {
    await send({type: 'setAutoImport', value: false});
    pdfLoaded('https://allowed.example/d.pdf');
    chrome.scripting.pages[7] = {url: 'https://allowed.example/article/9', contentType: 'text/html', citation: ['/article/9.pdf'], alternates: []};
    await send({type: 'checkTab', tabId: 7, url: 'https://allowed.example/article/9'});
    await until(() => task('https://allowed.example/d.pdf') && task('https://allowed.example/article/9.pdf'), 'discovered');
    assert.equal(task('https://allowed.example/d.pdf').status, 'discovered');
    assert.equal(task('https://allowed.example/article/9.pdf').source, 'page');
    assert.equal(paperdesk.fetched.includes('https://allowed.example/d.pdf'), false);
    assert.deepEqual(await send({type: 'cancel', id: task('https://allowed.example/d.pdf').id}), {ok: true});
    assert.equal(task('https://allowed.example/d.pdf').status, 'cancelled');
    await send({type: 'start', id: task('https://allowed.example/article/9.pdf').id});
    await until(() => task('https://allowed.example/article/9.pdf')?.status === 'imported', 'explicit import');
    // A PDF imported from "检查此页" carries the article page the user checked (PD-EXT-001 来源记录).
    assert.equal(paperdesk.sources.at(-1), 'https://allowed.example/article/9');
    // A "page" whose address is the PDF's own address is not an article page: nothing is sent.
    chrome.scripting.pages[13] = {url: 'https://allowed.example/self.pdf', contentType: 'text/html', citation: ['/self.pdf'], alternates: []};
    await send({type: 'checkTab', tabId: 13, url: 'https://allowed.example/self.pdf'});
    await until(() => task('https://allowed.example/self.pdf'), 'self page listed');
    await send({type: 'start', id: task('https://allowed.example/self.pdf').id});
    await until(() => task('https://allowed.example/self.pdf')?.status === 'imported', 'self page import');
    assert.equal(paperdesk.sources.at(-1), null);
    await send({type: 'retry', id: task('https://allowed.example/d.pdf').id});
    await until(() => task('https://allowed.example/d.pdf')?.status === 'imported', 'retry after cancel');
    assert.equal(paperdesk.sources.at(-1), null, 'a detected PDF retried later still has no article page');
    await send({type: 'open', id: task('https://allowed.example/d.pdf').id});
    assert.equal(chrome.created.at(-1), SERVER + '/papers/' + task('https://allowed.example/d.pdf').paper.short_id);
    await send({type: 'setAutoImport', value: true});
  });

  await t.test('loading a paper page imports nothing; check this page only lists its declared PDF, even with auto-import on', async () => {
    assert.equal(chrome.tabs.onUpdated.listeners?.length ?? 0, 0, 'no page-load listener');
    chrome.scripting.pages[8] = {url: 'https://allowed.example/article/10', contentType: 'text/html', citation: ['/article/10.pdf'], alternates: []};
    const result = await send({type: 'checkTab', tabId: 8, url: 'https://allowed.example/article/10'});
    assert.equal(result.found, 1);
    assert.deepEqual(result.urls, ['https://allowed.example/article/10.pdf']);
    await until(() => task('https://allowed.example/article/10.pdf'), 'listed');
    assert.equal(task('https://allowed.example/article/10.pdf').status, 'discovered');
    assert.equal(paperdesk.fetched.includes('https://allowed.example/article/10.pdf'), false);
    // Checking a tab that shows a PDF lists it too; only an explicit Import fetches it.
    chrome.scripting.pages[11] = {url: 'https://allowed.example/opened/11.pdf', contentType: 'application/pdf', citation: [], alternates: []};
    assert.equal((await send({type: 'checkTab', tabId: 11, url: 'https://allowed.example/opened/11.pdf'})).found, 1);
    assert.equal(task('https://allowed.example/opened/11.pdf').status, 'discovered');
    assert.equal(paperdesk.fetched.includes('https://allowed.example/opened/11.pdf'), false);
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
    await until(() => task('https://allowed.example/e.pdf')?.reason === 'revoked', 'revoked');
    assert.equal(task('https://allowed.example/e.pdf').status, 'queued');
    assert.equal((await send({type: 'state'})).connection.status, 'revoked');
    assert.equal(paperdesk.fetched.includes('https://allowed.example/e.pdf'), false);
    paperdesk.revoked = false;
    await send({type: 'pair', server: SERVER, code: 'GOOD-CODE', autoImport: true});
    await until(() => task('https://allowed.example/e.pdf')?.status === 'imported', 're-paired');
  });

  await t.test('changing the connection keeps the old one until a new pairing succeeds', async () => {
    const before = structuredClone(storage.connection);
    assert.equal((await send({type: 'pair', server: SERVER, code: 'WRONG', autoImport: true})).error, 'rejected');
    paperdesk.offline = true;
    assert.equal((await send({type: 'pair', server: SERVER, code: 'GOOD-CODE', autoImport: false})).error, 'offline');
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
    assert.equal(task(A).status, 'deleted');
    assert.equal(task(A).id, old.id);
    assert.equal(paperdesk.fetched.length, fetchedBefore);
    assert.equal(paperdesk.submits.length, submitsBefore);
    // Explicit import again: a new request id, one new paper, the old request is never resent.
    await send({type: 'reimport', id: old.id});
    await until(() => task(A)?.status === 'imported', 're-import');
    const again = task(A);
    assert.notEqual(again.id, old.id);
    assert.notEqual(again.paper.id, oldPaper);
    assert.equal(paperdesk.submits.filter(id => id === old.id).length, 1);
    assert.equal(storage.tasks.filter(t => t.url === A).length, 1);

    // The copy at another URL pointed at the deleted paper too; downloading it again (auto-import on) uses a new
    // request and byte de-duplication finds the re-imported paper instead of making a second one.
    const oldCopy = task(COPY).id, papers = paperdesk.papers.size;
    chrome.downloads.onCreated.fire({id: 13, url: COPY, mime: 'application/pdf', filename: '/Downloads/a-copy.pdf'});
    await until(() => task(COPY)?.status === 'existing' && task(COPY).id !== oldCopy, 'auto re-import of the copy');
    assert.equal(task(COPY).paper.id, again.paper.id);
    assert.equal(paperdesk.papers.size, papers);

    // Auto-import off: a PDF opened again after deletion waits for the user's import.
    await send({type: 'setAutoImport', value: false});
    paperdesk.deletePaper(task(B).paper.id);
    const fetchedB = paperdesk.fetched.filter(url => url === B).length;
    pdfLoaded(B);
    await until(() => task(B)?.status === 'deleted', 'deleted without auto-import');
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(paperdesk.fetched.filter(url => url === B).length, fetchedB);
    await send({type: 'setAutoImport', value: true});

    // An unknown receipt whose paper was deleted meanwhile is reconciled as deleted, not resent.
    const id = 'lost-then-deleted-1';
    paperdesk.ledger.set(id, {request_id: id, status: 'imported', paper: {id: 'gone-1', short_id: 'gone01', title: 'Gone'}});
    paperdesk.deletePaper('gone-1');
    storage.tasks = [{id, url: 'https://allowed.example/gone.pdf', source: 'response', filename: 'gone.pdf', host: 'allowed.example', status: 'queued', reason: 'no_receipt',
      retryable: true, reconcile: true, attempts: 1, created: 0, updated: 0, seen: true, paper: null, notBefore: 0}, ...storage.tasks];
    await startWorker();
    await until(() => task('https://allowed.example/gone.pdf')?.status === 'deleted', 'reconciled as deleted');
    assert.equal(paperdesk.submits.includes(id), false);
  });

  await t.test('a same-title PDF waits as pending with a badge, survives restarts and is settled by the user (r15)', async () => {
    const ONE = 'https://allowed.example/same-1.pdf', TWO = 'https://allowed.example/same-2.pdf', THREE = 'https://allowed.example/same-3.pdf';
    const created = chrome.created.length;
    pdfLoaded(ONE);
    await until(() => task(ONE)?.status === 'pending', 'pending');
    assert.equal(task(ONE).pending.kind, 'same_title');
    assert.equal(task(ONE).pending.papers[0].revision, 'r1');
    assert.equal(chrome.created.length, created, 'auto import never opens a tab');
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
    await until(() => task(TWO)?.status === 'pending', 'second pending');
    await send({type: 'resolve', id: task(TWO).id, action: 'keep'});
    assert.equal(task(TWO).status, 'kept');
    assert.equal(chrome.action.title.includes('waiting'), false);
    // PaperDesk no longer holds the file (expired staging): the task fetches it again under the same request.
    pdfLoaded(THREE);
    await until(() => task(THREE)?.status === 'pending', 'third pending');
    const third = task(THREE).id;
    paperdesk.held.delete(third);
    await send({type: 'verify', ids: [third]});
    await until(() => task(THREE)?.status === 'pending' && paperdesk.submits.filter(id => id === third).length === 2, 'fetched again');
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

  await t.test('messages from other senders are ignored', () => {
    assert.equal(chrome.runtime.onMessage.listeners[0]({type: 'state'}, {id: 'another-extension'}, () => assert.fail('replied')), false);
  });
});
