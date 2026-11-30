import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../../extension/lib/tasks.js';
import {t} from '../../extension/lib/i18n.js';
import {REASONS, reasonText, statusText, STATUS_LABEL} from '../../extension/lib/labels.js';
import {fetchPdf, FetchError} from '../../extension/lib/fetch-pdf.js';
import {createClient, normalizeServer, PaperDeskError} from '../../extension/lib/paperdesk.js';

const candidate = (url = 'https://a.example/x.pdf', extra = {}) => ({url, source: 'response', filename: 'x.pdf', ...extra});
let ids = 0;
// A candidate the user saved ("保存到文献库", r18): queued with its folders.
const saved = (c, options, folders = []) => T.save(T.createTask(c, options), folders);
const add = (tasks, c, options = {}) => T.addCandidate(tasks, c, {id: 'id-' + (++ids), now: ids, ...options});

test('each URL is tried once; every candidate waits for the user and saving queues it with its folders (r18)', () => {
  let {tasks, added} = add([], candidate());
  assert.equal(added.status, 'discovered', 'nothing is imported automatically');
  assert.equal(added.host, 'a.example');
  assert.deepEqual(added.folders, []);
  assert.equal(T.canStart(added), true);
  const again = add(tasks, candidate());
  assert.equal(again.added, null);
  assert.equal(again.tasks, tasks);
  const queued = T.save(added, ['f1', 'f2', 'f1', 7, '']);
  assert.equal(queued.status, 'queued');
  assert.deepEqual(queued.folders, ['f1', 'f2'], 'de-duplicated, invalid ids dropped');
  assert.deepEqual(T.save(added, undefined).folders, [], 'no choice: 未分类');
  assert.equal(T.save(queued, []), null, 'a queued task is not saved twice');
  const ignored = T.move(added, 'cancelled', {reason: 'cancelled'});
  assert.equal(T.save(ignored, ['f3']).status, 'queued', 'an ignored candidate can still be saved later');
  // A failed save keeps the chosen folders for the retry, or takes a new choice.
  const failed = T.move(queued, 'failed', {reason: 'rejected', detail: '文件夹不存在'});
  assert.deepEqual(T.save(failed, failed.folders).folders, ['f1', 'f2']);
  assert.deepEqual(T.save(failed, ['f9']).folders, ['f9']);
  ({tasks, added} = add(tasks, candidate('https://b.example/y.pdf')));
  assert.equal(added.status, 'discovered');
  const generated = add(tasks, {url: 'download:9', source: 'download', filename: 'g.pdf', blocked: 'generated'}).added;
  assert.equal(generated.status, 'failed');
  assert.equal(generated.reason, 'generated');
  assert.equal(T.canRetry(generated), false);
  assert.equal(T.save(generated, []), null);
});

test('an explicit page check enriches the same unsent download without changing ID, position or choices', () => {
  const pdf='https://www.nature.com/articles/synthetic.pdf',page='https://www.nature.com/articles/synthetic';
  const download={...T.createTask(candidate(pdf,{source:'download'}),{id:'download-first',now:10}),folders:['chosen'],seen:false};
  const older=T.createTask(candidate('https://a.example/older.pdf'),{id:'older',now:1});
  const newer=T.createTask(candidate('https://a.example/newer.pdf'),{id:'newer',now:20});
  const input=[newer,download,older],authors=['Solène Hervé','Jan Böhm'];
  const checked=candidate(pdf,{source:'page',pageUrl:page,title:'Synthetic title',venue:'Nature',authors});
  const result=add(input,checked,{activeTab:true});
  assert.equal(result.added,null);assert.deepEqual(result.tasks.map(task=>task.id),['newer','download-first','older']);
  const updated=result.tasks[1];
  assert.equal(updated.source,'page');assert.equal(updated.pageUrl,page);assert.equal(updated.title,'Synthetic title');assert.equal(updated.venue,'Nature');
  assert.deepEqual(updated.authors,authors);assert.notEqual(updated.authors,authors);assert.equal(updated.activeTab,true);assert.equal(updated.host,'www.nature.com');
  for(const key of ['id','url','status','folders','created','updated','attempts','seen','filename'])assert.deepEqual(updated[key],download[key],key);
  assert.equal(updated.status,'discovered');assert.deepEqual(download.authors,[]);assert.equal(download.pageUrl,'');
  const saved=T.save(updated,updated.folders);assert.equal(saved.id,download.id);assert.deepEqual(saved.folders,['chosen']);
});

test('automatic rediscovery or another PDF cannot enrich a task or grant activeTab', () => {
  const first=T.createTask(candidate('https://a.example/first.pdf',{source:'download'}),{id:'first',now:1});
  const page=candidate(first.url,{source:'page',pageUrl:'https://a.example/article',authors:['Actual Author']});
  assert.equal(add([first],page).tasks[0],first);
  const unrelated=add([first],{...page,url:'https://a.example/other.pdf'},{activeTab:true});
  assert.equal(unrelated.tasks.find(task=>task.id===first.id),first);
  const invalid=add([first],{...page,pageUrl:'javascript:alert(1)'},{activeTab:true});assert.equal(invalid.tasks[0],first);
});

test('checking the PDF itself fills a missing page without downgrading a known article byline', () => {
  const pdf='https://a.example/paper.pdf',first=T.createTask(candidate(pdf,{source:'download'}),{id:'download',now:1});
  const response=candidate(pdf,{pageUrl:pdf});
  const checked=add([first],response,{activeTab:true}).tasks[0];assert.equal(checked.pageUrl,pdf);assert.equal(checked.activeTab,true);assert.equal(checked.id,first.id);
  const article={...first,source:'page',pageUrl:'https://a.example/article',title:'Original title',authors:['Original Author'],venue:'Original journal'};
  const again=add([article],response,{activeTab:true}).tasks[0];
  for(const key of ['source','pageUrl','title','authors','venue'])assert.deepEqual(again[key],article[key],key);
});

test('a later explicit page check fills missing article metadata and preserves every existing value', () => {
  const pdf='https://a.example/paper.pdf',article='https://a.example/article';
  const first=T.createTask(candidate(pdf,{source:'page',pageUrl:article}),{id:'known-page',now:1});
  const checked=candidate(pdf,{source:'page',pageUrl:article,title:'Full article title',venue:'Nature',authors:['Solène Hervé','Jan Böhm']});
  const filled=add([first],checked,{activeTab:true}).tasks[0];
  assert.equal(filled.pageUrl,article);assert.equal(filled.title,checked.title);assert.equal(filled.venue,'Nature');assert.deepEqual(filled.authors,checked.authors);
  assert.equal(filled.id,first.id);assert.equal(filled.status,'discovered');assert.equal(filled.created,first.created);
  const another={...checked,pageUrl:'https://a.example/another-page',title:'Different title',venue:'Other venue',authors:['Other Author']};
  const preserved=add([filled],another,{activeTab:true}).tasks[0];
  for(const key of ['pageUrl','title','venue','authors'])assert.deepEqual(preserved[key],filled[key],key);
  const partial={...first,title:'Already known title'};
  const mixed=add([partial],checked,{activeTab:true}).tasks[0];assert.equal(mixed.title,partial.title);assert.equal(mixed.venue,checked.venue);assert.deepEqual(mixed.authors,checked.authors);
});

test('page checks cannot alter submitted, in-flight, reconciled or final request snapshots', () => {
  const first=T.createTask(candidate('https://a.example/frozen.pdf',{source:'download'}),{id:'frozen',now:1});
  const page=candidate(first.url,{source:'page',pageUrl:'https://a.example/article',title:'New title',authors:['New Author']});
  for(const status of T.STATUSES.filter(status=>status!=='discovered')){
    const frozen={...first,status,folders:['kept'],attempts:status==='queued'?0:1};
    const result=add([frozen],page,{activeTab:true});assert.equal(result.added,null);assert.equal(result.tasks[0],frozen,status);
  }
  for(const extra of [{reconcile:true},{attempts:1},{update:{of:'existing-paper'}}]){
    const frozen={...first,...extra};assert.equal(add([frozen],page,{activeTab:true}).tasks[0],frozen,JSON.stringify(extra));
  }
});

test('the state machine allows only the documented moves', () => {
  const task = saved(candidate(), {id: 'r1', now: 1});
  const fetching = T.move(task, 'fetching');
  const importing = T.move(fetching, 'importing', {reconcile: true});
  assert.equal(T.canCancel(importing), false); // sent bytes cannot be withdrawn
  assert.throws(() => T.move(importing, 'cancelled'));
  assert.throws(() => T.move(T.move(task, 'cancelled'), 'importing'));
  assert.throws(() => T.move(task, 'importing')); // bytes must be fetched first
  const done = T.settle(importing, {status: 'existing', paper: {id: 'p',  title: 'T', pages: 3}});
  assert.equal(done.status, 'existing');
  assert.deepEqual(done.paper, {id: 'p',  title: 'T'});
  assert.equal(done.reconcile, false);
  for (const to of T.STATUSES) assert.equal(T.canMove('imported', to), to === 'deleted');
  for (const to of T.STATUSES) assert.equal(T.canMove('deleted', to), false);
  const failed = T.move(fetching, 'failed', {reason: 'not_pdf'});
  assert.equal(failed.seen, false);
  assert.equal(T.move(failed, 'queued').reason, '');
  assert.throws(() => T.settle(importing, {status: 'unknown'}));
});

test('a deleted paper is confirmed only by PaperDesk and is imported again under a new request id (r14)', () => {
  const paper = {id: 'p1',  title: 'T'};
  const done = T.settle(T.move(T.move(saved(candidate(), {id: 'old-req', now: 1}), 'fetching'), 'importing'), {status: 'imported', paper});
  // Offline or any answer other than `deleted` never makes it deleted.
  const offline = T.confirm(done, null);
  assert.equal(offline.status, 'imported');
  assert.equal(offline.presence, 'unknown');
  assert.equal(T.confirm(done, {status: 'unknown'}).status, 'imported');
  assert.equal(T.confirm(offline, {status: 'imported', paper: {...paper, title: 'New'}}).presence, '');
  const deleted = T.confirm(done, {status: 'deleted', paper: {id: 'p1'}});
  assert.equal(deleted.status, 'deleted');
  // A page check leaves the deleted task listed (explicit import); a PDF opened again becomes a new candidate.
  assert.equal(add([deleted], candidate()).added, null);
  assert.equal(add([done], candidate(), {replaceDeleted: true}).added, null, 'a paper still in the library is never re-added');
  const auto = add([deleted], candidate(), {replaceDeleted: true});
  assert.equal(auto.tasks.length, 1);
  assert.notEqual(auto.added.id, 'old-req');
  assert.equal(auto.added.status, 'discovered', 'opened again: waits for the user to save it');
  const manual = T.reimport([deleted], 'old-req', {newId: 'new-req', now: 5});
  assert.deepEqual(manual.tasks.map(task => [task.id, task.status, task.url, task.paper]), [['new-req', 'queued', deleted.url, null]]);
  assert.equal(T.reimport([done], 'old-req', {newId: 'x'}).added, null, 'only a confirmed deletion can be imported again');
  // An unknown receipt answered `deleted` settles as deleted instead of being resent.
  const queued = T.move(saved(candidate(), {id: 'r', now: 1}), 'queued', {reconcile: true});
  assert.equal(T.settle(queued, {status: 'deleted', paper: {id: 'p1'}}).status, 'deleted');
});

test('restart recovery refetches and reconciles anything that may have been uploaded', () => {
  const base = saved(candidate(), {id: 'a', now: 1});
  const fetching = T.move(base, 'fetching');
  const importing = T.move(T.move(saved(candidate('https://c.example/z.pdf'), {id: 'b', now: 2}), 'fetching'), 'importing', {reconcile: true});
  const done = T.settle(T.move(T.move(saved(candidate('https://d.example/z.pdf'), {id: 'c', now: 3}), 'fetching'), 'importing'), {status: 'imported', paper: null});
  const recovered = T.recover([fetching, importing, done], 10);
  assert.deepEqual(recovered.map(t => [t.status, t.reason, Boolean(t.reconcile)]), [['queued', 'restarted', false], ['queued', 'restarted', true], ['imported', '', false]]);
  assert.equal(T.nextRunnable(recovered, 10).id, 'a');
  assert.equal(T.nextRunnable([{...recovered[0], notBefore: 50}], 10), null);
});

test('finished history is time-bounded and never evicts unfinished work by row count',()=>{
 const tasks=Array.from({length:120},(_,i)=>({...T.createTask(candidate('https://a.example/'+i+'.pdf'),{id:String(i),now:0}),status:'imported',completedAt:1000}));
 const next=add(tasks,candidate('https://a.example/new.pdf'));assert.equal(next.tasks.length,121);
 assert.equal(T.pruneHistory(next.tasks,1000+T.HISTORY_MS-1).length,121);
 assert.equal(T.pruneHistory(next.tasks,1000+T.HISTORY_MS).length,1);
});

test('badge shows pending work first, then unseen failures', () => {
  const queued = saved(candidate(), {id: 'q', now: 1});
  const failed = T.move(queued, 'failed', {reason: 'login'});
  assert.deepEqual(T.badge([queued, failed]), {text: '1', color: '#3b6ea5'});
  // A PDF found while browsing waits for "保存到文献库" and is shown on the icon; a page check's own results are not.
  const found = T.createTask(candidate('https://b.example/b.pdf'), {id: 'd', now: 2});
  assert.deepEqual(T.badge([found, failed]), {text: '?', color: '#b7791f', count: 1});
  assert.deepEqual(T.badge([{...found, activeTab: true}, failed]), {text: '!', color: '#b3412f'});
  assert.deepEqual(T.badge([failed]), {text: '!', color: '#b3412f'});
  assert.deepEqual(T.badge(T.markSeen([failed])), {text: '', color: '#3b6ea5'});
  assert.deepEqual(T.clearFinished([queued, failed]).map(t => t.id), ['q']);
});

test('every status and reason has visible text; PaperDesk rejections keep their message', () => {
  for (const status of T.STATUSES) assert.ok(STATUS_LABEL[status] && statusText({status}));
  for (const reason of Object.keys(REASONS)) assert.ok(reasonText({reason, detail: '403'}).length > 4);
  assert.match(reasonText({reason: 'login', detail: '401'}), /HTTP 401/);
  assert.equal(reasonText({reason: 'rejected', detail: '单个 PDF 最大 80 MB'}), '单个 PDF 最大 80 MB');
  assert.equal(reasonText({reason: 'cancelled'}), '');
});

const stream = (parts, headers = {}, init = {}) => {
  const body = new ReadableStream({start(controller) { for (const part of parts) controller.enqueue(typeof part === 'string' ? new TextEncoder().encode(part) : part); controller.close(); }});
  const response = new Response(body, {status: init.status || 200, headers});
  Object.defineProperty(response, 'url', {value: init.url || 'https://a.example/x.pdf'});
  return response;
};

test('fetching keeps the browser credentials on the site and validates bytes, size and destination', async () => {
  let seen;
  const pdf = await fetchPdf('https://a.example/x.pdf', {fetchImpl: async (url, options) => { seen = options; return stream(['%PDF-1.4\n', 'x'.repeat(2000)], {'content-disposition': 'inline; filename="Real.pdf"'}); }});
  assert.equal(seen.credentials, 'include');
  assert.equal(pdf.filename, 'Real.pdf');
  assert.equal(pdf.bytes.length, 9 + 2000);
  const fails = async (response, options = {}) => (await fetchPdf('https://a.example/x.pdf', {fetchImpl: async () => response, ...options}).then(() => assert.fail('resolved'), error => error));
  assert.equal((await fails(stream(['<!doctype html><title>Sign in</title>'], {'content-type': 'text/html'}))).code, 'not_pdf');
  assert.equal((await fails(stream(['<html>' + ' '.repeat(3000)]))).code, 'not_pdf'); // stops at the first kilobyte
  assert.equal((await fails(stream([''], {}, {status: 401}))).code, 'login');
  assert.equal((await fails(stream([''], {}, {status: 403}))).code, 'forbidden'); // a refusal, not proof of being signed out (r1)
  assert.equal((await fails(stream([''], {}, {status: 404}))).code, 'not_found');
  assert.equal((await fails(stream([''], {}, {status: 500}))).code, 'http');
  assert.equal((await fails(stream(['%PDF-'], {'content-length': '999999'}), {maxBytes: 1000})).code, 'too_large');
  assert.equal((await fails(stream(['%PDF-1.4', 'x'.repeat(600), 'y'.repeat(600)]), {maxBytes: 1000})).code, 'too_large');
  assert.equal((await fails(stream(['%PDF-1.4'], {}, {url: 'http://127.0.0.1:8421/x'}), {isOwnUrl: url => url.startsWith('http://127.0.0.1:8421')})).code, 'redirected_own');
  const network = await fetchPdf('https://a.example/x.pdf', {fetchImpl: async () => { throw new TypeError('Failed to fetch'); }}).catch(error => error);
  assert.ok(network instanceof FetchError);
  assert.equal(network.code, 'network');
  const controller = new AbortController();
  controller.abort();
  assert.equal((await fetchPdf('https://a.example/x.pdf', {signal: controller.signal, fetchImpl: async () => { throw new DOMException('aborted', 'AbortError'); }}).catch(error => error)).code, 'cancelled');
});

test('PaperDesk client: loopback addresses only, bearer only to PaperDesk, errors classified', async () => {
  assert.equal(normalizeServer(' http://127.0.0.1:8421/ '), 'http://127.0.0.1:8421');
  assert.equal(normalizeServer('http://localhost:9000'), 'http://localhost:9000');
  for (const bad of ['https://127.0.0.1:8421', 'http://evil.example:8421', 'http://127.0.0.1:8421/api', 'http://u:p@127.0.0.1:1', 'nonsense']) assert.equal(normalizeServer(bad), '');
  const calls = [];
  const reply = (status, body) => async (url, options) => { calls.push([url, options]); return new Response(JSON.stringify(body), {status}); };
  const ok = createClient({server: 'http://127.0.0.1:8421', secret: 'S'.repeat(43), fetchImpl: reply(200, {status: 'imported'})});
  await ok.submit('req-12345678', new Uint8Array([37, 80, 68, 70, 45]), 'a.pdf');
  const [url, options] = calls.at(-1);
  assert.equal(url, 'http://127.0.0.1:8421/api/extension/v1/imports');
  assert.equal(options.method, 'POST');
  assert.equal(options.credentials, 'omit');
  assert.equal(options.headers.Authorization, 'Bearer ' + 'S'.repeat(43));
  assert.equal(options.body.get('request_id'), 'req-12345678');
  assert.equal(options.body.has('page_url'), false); // optional: a download has no known page and sends none
  assert.equal(options.body.has('folder_ids'), false, 'no folder chosen: 未分类');
  for (const [page, sent] of [['https://a.example/article/1', 'https://a.example/article/1'], ['https://a.example/paper.pdf', 'https://a.example/paper.pdf'],
                              ['blob:https://a.example/1', null], ['https://a.example/' + 'x'.repeat(2031), null],
                              // HOF-20261122-023: a signed PDF link is never sent; secrets and credentials are removed.
                              ['https://pdf.assets.example/main.pdf?X-Amz-Security-Token=SECRET&X-Amz-Signature=SECRET&pii=S1', null],
                              ['https://cdn.example/a.pdf?Expires=1&Signature=SECRET&Key-Pair-Id=K', null],
                              ['https://u:SECRET@j.example/doi/10.1/x?access_token=SECRET&sessionid=SECRET&lang=en#f', 'https://j.example/doi/10.1/x?lang=en'],
                              ['https://www.cell.com/action/showPdf?pii=S1535-6108%2826%2900471-X', 'https://www.cell.com/action/showPdf?pii=S1535-6108%2826%2900471-X']]) {
    await ok.submit('req-12345678', new Uint8Array([37, 80, 68, 70, 45]), 'a.pdf', page);
    assert.equal(calls.at(-1)[1].body.get('page_url'), sent);
    assert.equal(calls.at(-1)[1].body.has('article_url') || calls.at(-1)[1].body.has('source_url'), false, 'one page field only');
  }
  await ok.submit('req-12345678', new Uint8Array([37, 80, 68, 70, 45]), 'a.pdf', '', '', ['f1', 'f2']);
  assert.equal(calls.at(-1)[1].body.get('folder_ids'), '["f1","f2"]');
  await ok.folders();
  assert.equal(calls.at(-1)[0], 'http://127.0.0.1:8421/api/extension/v1/folders');
  const kind = async (status, detail) => (await createClient({server: 'http://127.0.0.1:1', fetchImpl: reply(status, {detail})}).connection().catch(error => error)).kind;
  assert.equal(await kind(401, 'x'), 'unpaired');
  assert.equal(await kind(403, '此扩展连接已在PaperDesk设置中撤销，请重新配对'), 'revoked');
  assert.equal(await kind(403, '只有已配对的浏览器扩展可以提交'), 'rejected');
  assert.equal(await kind(413, '单个 PDF 最大 80 MB'), 'rejected');
  assert.equal(await kind(500, ''), 'server');
  const offline = await createClient({server: 'http://127.0.0.1:1', fetchImpl: async () => { throw new TypeError('refused'); }}).lookup('req-1').catch(error => error);
  assert.ok(offline instanceof PaperDeskError);
  assert.equal(offline.kind, 'offline');
  const pairCall = [];
  await createClient({server: 'http://127.0.0.1:8421', fetchImpl: async (u, o) => { pairCall.push(o); return new Response('{}'); }}).pair('ABCD-EFGH', 'Chrome');
  assert.equal(pairCall[0].headers.Authorization, undefined);
});

test('same-title pending tasks: settled by the user, kept across restarts, shown first on the icon (PD-EXT-001 r15)', () => {
  const task = T.move(T.move(saved(candidate(), {id: 'p1', now: 1}), 'fetching'), 'importing', {reconcile: true});
  const papers = [{id: 'a',  title: 'Same', authors: ['X'], year: '2020', has_pdf: true, revision: 'r1'}];
  const pending = T.settle(task, {status: 'pending', pending: {kind: 'same_title', title: 'Same', papers}});
  assert.equal(pending.status, 'pending');
  assert.equal(pending.reconcile, false); // it reached PaperDesk: never sent again
  assert.deepEqual(pending.pending.papers.map(p => [p.id, p.revision, p.has_pdf]), [['a', 'r1', true]]);
  assert.deepEqual(T.recover([pending]), [pending]);
  assert.deepEqual(T.badge([pending, saved(candidate('https://b.example/b.pdf'), {id: 'q'})]), {text: '?', color: '#b7791f', count: 1});
  // A refresh with the library changed shows the change; an outcome settles it.
  const changed = T.resolved(pending, {status: 'pending', pending: {kind: 'same_title', papers: [], changed: true}}, 'replace');
  assert.equal(changed.pending.changed, true);
  assert.equal(changed.pending.papers.length, 0);
  const replaced = T.resolved(pending, {status: 'replaced', paper: {id: 'a',  title: 'Same'}}, 'replace');
  assert.equal(replaced.status, 'replaced');
  assert.equal(replaced.pending, null);
  assert.equal(T.IN_LIBRARY.has('replaced') && T.IN_LIBRARY.has('attached'), true);
  assert.equal(T.confirm(replaced, {status: 'replaced', paper: {id: 'a',  title: 'Same'}}).presence, '');
  // Keep existing ends as "kept" (nothing written); cancelling a title confirmation can be retried later.
  assert.equal(T.resolved(pending, {status: 'discarded'}, 'keep').status, 'kept');
  const titled = T.settle(task, {status: 'pending', pending: {kind: 'title', reason: 'no_title', suggestion: ''}});
  const cancelled = T.resolved(titled, {status: 'discarded'}, 'keep');
  assert.equal(cancelled.status, 'cancelled');
  assert.equal(T.canRetry(cancelled), true);
  // A missing receipt preserves its pending material and only retries the original request lookup.
  const again = T.resolved(pending, {status: 'unknown'}, 'replace');
  assert.equal(again.status, 'queued');
  assert.equal(again.reason, 'no_receipt');
  assert.equal(again.reconcile, true);
  assert.deepEqual(again.pending, pending.pending);
  assert.equal(again.id, 'p1');
  assert.equal(T.resolved(replaced, {status: 'discarded'}, 'keep'), replaced, 'a settled task does not move');
  assert.equal(statusText(pending), t('待处理'));
  assert.equal(statusText(replaced), t('已替换 PDF'));
  assert.equal(reasonText(T.resolved(pending, {status: 'discarded'}, 'keep')), '', 'the settled state already says Not imported');
});

test('the client sends the page title only when given and posts choices to resolve', async () => {
  const calls = [];
  const fetchImpl = async (url, options) => { calls.push([url, options]); return new Response('{"status":"pending"}', {status: 200}); };
  const api = createClient({server: 'http://127.0.0.1:8421', secret: 's', fetchImpl});
  await api.submit('req-1', new Uint8Array([37]), 'a.pdf', '', '  Page Title ');
  await api.submit('req-2', new Uint8Array([37]), 'a.pdf');
  assert.equal(calls[0][1].body.get('page_title'), 'Page Title');
  assert.equal(calls[1][1].body.has('page_title'), false);
  await api.resolve('req-1', {action: 'replace', paper_id: 'a', revision: 'r1'});
  assert.equal(calls[2][0], 'http://127.0.0.1:8421/api/extension/v1/imports/resolve');
  assert.deepEqual(JSON.parse(calls[2][1].body), {request_id: 'req-1', action: 'replace', paper_id: 'a', revision: 'r1'});
});

test('the client sends the page venue only when given (PD-LIB-003)', async () => {
  const calls = [];
  const fetchImpl = async (url, options) => { calls.push([url, options]); return new Response('{"status":"imported"}', {status: 200}); };
  const api = createClient({server: 'http://127.0.0.1:8421', secret: 's', fetchImpl});
  await api.submit('req-v1', new Uint8Array([37]), 'a.pdf', 'https://example.org/article', 'Title', [], '  Cell  ');
  await api.submit('req-v2', new Uint8Array([37]), 'a.pdf', '', 'Title');
  assert.equal(calls[0][1].body.get('page_venue'), 'Cell');
  assert.equal(calls[1][1].body.has('page_venue'), false);
});

test('the page authors travel with the task and are sent as a JSON array only when present (PD-EXT-001)', async () => {
  const task = T.createTask({url: 'https://j.example/a.pdf', source: 'page', title: 'T', authors: ['Ann Lee', 'Bo Chen']}, {id: 'req-a1'});
  assert.deepEqual(task.authors, ['Ann Lee', 'Bo Chen']);
  assert.deepEqual(T.createTask({url: 'https://j.example/b.pdf', source: 'download'}, {id: 'req-a2'}).authors, []);
  const calls = [];
  const fetchImpl = async (url, options) => { calls.push([url, options]); return new Response('{"status":"imported"}', {status: 200}); };
  const api = createClient({server: 'http://127.0.0.1:8421', secret: 's', fetchImpl});
  await api.submit('req-a1', new Uint8Array([37]), 'a.pdf', '', 'Title', [], '', '', ['Ann Lee', ' ', 'Bo Chen']);
  await api.submit('req-a2', new Uint8Array([37]), 'a.pdf', '', 'Title');
  assert.deepEqual(JSON.parse(calls[0][1].body.get('page_authors')), ['Ann Lee', 'Bo Chen']);
  assert.equal(calls[1][1].body.has('page_authors'), false);
});
