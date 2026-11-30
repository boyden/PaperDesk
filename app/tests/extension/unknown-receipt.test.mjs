// Complete production worker with controlled storage, time, HTTP and PDF bytes. No real service/browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
import {build} from 'esbuild';
import * as T from '../../extension/lib/tasks.js';
import {taskActions, folderMode} from '../../extension/lib/popup-model.js';

const NOW = 1800000000000, SERVER = 'http://127.0.0.1:18500';
const ID = 'r1.' + (NOW - 2 * T.HISTORY_MS) + '.' + 'a'.repeat(32);
const PDF = '%PDF-1.4\nself-authored original bytes\n';
const clone = value => structuredClone(value);
const event = () => ({listeners: [], addListener(fn) { this.listeners.push(fn); }});
const compiled = (await build({entryPoints: [new URL('../../extension/background.js', import.meta.url).pathname], bundle: true,
  write: false, format: 'cjs', platform: 'browser', logLevel: 'silent',
  footer: {js: 'globalThis.testReady=load();globalThis.testReady.catch(()=>{});'},
})).outputFiles[0].text;
function unknownTask(extra = {}) {
  const task = T.createTask({url: 'https://fixture.example/original.pdf', source: 'page', filename: 'original.pdf',
    pageUrl: 'https://fixture.example/article', title: 'Original title', authors: ['Original Author'], venue: 'Original Venue'}, {id: ID, now: NOW - 2000});
  return {...task, status: 'queued', reason: 'no_receipt', reconcile: true, notBefore: NOW + 15000, folders: ['original-folder'], ...extra};
}
function seed(tasks = [unknownTask()]) {
  return {retentionVersion: 3, connection: {server: SERVER, connectionId: 'fixture-pair', secret: 'fixture-secret', status: 'ok'},
    tasks: clone(tasks), siteOff: [], userSites: [{host: 'fixture.example', added: 123}]};
}
function harness(data, {lookup = 'unknown', canSubmit, submit = 'expired', resolve = 'unknown', pdf = 'success', now = NOW} = {}) {
  const clock = {now}, calls = [], session = {}, alarms = new Map();
  const net = {lookup, canSubmit, submit, resolve, pdf};
  const chrome = {storage: {onChanged: event(), local: {
    async get(keys) { return Object.fromEntries(keys.filter(key => key in data).map(key => [key, clone(data[key])])); },
    async set(value) { Object.assign(data, clone(value)); }, async remove(keys) { for (const key of [].concat(keys)) delete data[key]; },
  }, session: {async get() { return clone(session); }, async set(value) { Object.assign(session, clone(value)); }, async remove(key) { delete session[key]; }}},
  runtime: {id: 'self', onMessage: event(), onStartup: event(), onInstalled: event(), getManifest: () => ({version: 'fixture'})},
  action: {async setBadgeText() {}, async setTitle() {}, async setIcon() {}},
  alarms: {onAlarm: event(), async create(name, value) { alarms.set(name, value); }, async clear(name) { alarms.delete(name); }, async get(name) { return alarms.get(name); }},
  webRequest: Object.fromEntries(['onHeadersReceived', 'onBeforeRequest', 'onBeforeRedirect', 'onCompleted', 'onErrorOccurred'].map(name => [name, event()])),
  downloads: {onCreated: event()}, tabs: {onCreated: event(), onRemoved: event(), onUpdated: event(), async query() { return []; }},
  permissions: {onAdded: event(), onRemoved: event(), async contains() { return true; }, async getAll() { return {origins: []}; }},
  scripting: {async getRegisteredContentScripts() { return []; }, async unregisterContentScripts() {}, async registerContentScripts() {}},
  declarativeNetRequest: {async getSessionRules() { return []; }, async updateSessionRules() {}}, i18n: {getUILanguage: () => 'zh'},
  };
  const reply = (body, status = 200) => new Response(JSON.stringify(body), {status, headers: {'content-type': 'application/json'}});
  async function fetch(url, options = {}) {
    url = String(url);
    const record = {url, route: url.startsWith(SERVER) ? url.slice((SERVER + '/api/extension/v1/').length) : 'pdf'};
    if (options.body instanceof FormData) record.id = options.body.get('request_id');
    else if (options.body) { record.body = JSON.parse(options.body); record.id = record.body.request_id; }
    calls.push(record);
    if (record.route === 'imports/lookup' && net.holdLookup) await net.holdLookup;
    if (record.route === 'pdf') {
      if (net.pdf === 'network') throw new TypeError('Controlled network failure');
      if (typeof net.pdf === 'number') return new Response('Controlled site refusal', {status: net.pdf});
      return net.pdf === 'not_pdf' ? new Response('<html>Not PDF</html>', {headers: {'content-type': 'text/html'}}) : new Response(PDF, {headers: {'content-type': 'application/pdf'}});
    }
    if (record.route === 'connection') return reply({connection_id: 'fixture-pair'});
    if (record.route === 'imports/lookup') return net.lookup === 'gone' ? reply({detail: 'Original receipt is no longer available'}, 410)
      : net.lookup === 'imported' ? reply({request_id: record.id, status: 'imported', paper: {id: 'b'.repeat(32), title: 'Confirmed'}})
      : net.lookup === 'pending' ? reply({request_id: record.id, status: 'pending', pending: {kind: 'same_title', title: 'Held title', papers: []}})
      : net.lookup === 'discarded' ? reply({request_id: record.id, status: 'discarded'})
      : net.lookup === 'unexpected' ? reply({status: 'unrecognized', can_submit: true})
      : reply({status: 'unknown', ...(net.canSubmit === undefined ? {} : {can_submit: net.canSubmit})});
    const issued = /^r1\.([0-9]{13})\.[a-f0-9]{32}$/.exec(record.id || '');
    const outsideWindow = !issued || Number(issued[1]) > clock.now || Number(issued[1]) + T.HISTORY_MS <= clock.now;
    if (record.route === 'imports') return net.submit === 'expired' || net.submit === 'window' && outsideWindow ? reply({detail: 'This request_id is outside its execution window; it is not executed again.'}, 410)
      : net.submit === 'reject' ? reply({detail: 'Invalid PDF'}, 400)
      : reply({request_id: record.id, status: 'imported', paper: {id: 'b'.repeat(32), title: 'Confirmed'}});
    if (record.route === 'imports/resolve') return reply({request_id: record.id, status: net.resolve});
    throw Error('Unexpected fixture request ' + record.route);
  }
  class ClockDate extends Date { constructor(...args) { super(...(args.length ? args : [clock.now])); } static now() { return clock.now; } }
  const context = {chrome, Date: ClockDate, crypto: webcrypto, structuredClone, URL, TextEncoder, TextDecoder,
    Response, Request, Blob, FormData, AbortController, setTimeout, clearTimeout, fetch, console: {log() {}, warn() {}, error() {}}};
  vm.runInNewContext(compiled, context);
  const send = body => new Promise(resolve => chrome.runtime.onMessage.listeners[0](body, {id: 'self'}, reply => resolve(clone(reply))));
  return {ready: context.testReady, send, calls, clock, net, data, id: data.tasks[0]?.id, async alarm() { for (const fn of chrome.alarms.onAlarm.listeners) await fn({name: 'paperdesk-retry'}); }};
}
async function until(check) { for (let i = 0; i < 300; i++) { if (check()) return; await new Promise(setImmediate); } assert.fail('Worker did not settle'); }
const current = h => h.data.tasks.find(task => task.id === h.id);
const byteCalls = h => h.calls.filter(call => ['pdf', 'imports'].includes(call.route));
async function settledAttempt(h) { await until(() => current(h)?.status === 'failed' || current(h)?.notBefore > h.clock.now); }

const labelsCompiled = (await build({entryPoints: [new URL('../../extension/lib/labels.js', import.meta.url).pathname], bundle: true,
  write: false, format: 'cjs', platform: 'browser', logLevel: 'silent',
})).outputFiles[0].text;
function reopenedReason(task, language) {
  const context = {module: {exports: {}}, chrome: {i18n: {getUILanguage: () => language}}, URL};
  vm.runInNewContext(labelsCompiled, context);
  return context.module.exports.reasonText(task);
}

for (const [response, reason] of [[401, 'login'], [403, 'forbidden'], [404, 'not_found'], [500, 'http'], ['network', 'network']]) {
  test('production worker persists ' + response + ' classification across reopen without uploading', async () => {
    const id = 'r1.' + (NOW - 1000) + '.' + 'c'.repeat(32);
    const input = unknownTask({id, status: 'discovered', reason: '', reconcile: false, attempts: 0, notBefore: 0});
    const data = seed([input]), originalConnection = clone(data.connection);
    const h = harness(data, {pdf: response});
    await h.ready;
    assert.equal((await h.send({type: 'start', id, folderIds: input.folders})).ok, true);
    await until(() => current(h)?.status === 'failed');
    assert.equal(current(h).reason, reason);
    assert.equal(current(h).detail, typeof response === 'number' ? String(response) : 'Controlled network failure');
    assert.equal(current(h).reconcile, false);
    assert.equal(h.calls.filter(call => call.route === 'pdf').length, 1);
    assert.equal(h.calls.filter(call => call.route === 'imports').length, 0);
    for (const key of ['id', 'url', 'pageUrl', 'filename', 'title', 'authors', 'venue', 'folders']) assert.deepEqual(current(h)[key], input[key]);
    const restarted = harness(JSON.parse(JSON.stringify(data)), {pdf: response});
    await restarted.ready;
    const state = await restarted.send({type: 'state'});
    assert.equal(state.tasks.length, 1);
    assert.equal(current(restarted).reason, reason);
    assert.equal(current(restarted).detail, current(h).detail);
    assert.deepEqual(restarted.data.connection, originalConnection);
    assert.equal(byteCalls(restarted).length, 0, 'opening a saved failed task never retries it');
    assert.ok(taskActions(current(restarted)).includes('retry'));
    if (response === 403) {
      assert.equal(reopenedReason(current(restarted), 'zh-CN'), '网站拒绝下载PDF（403）。请在浏览器中确认PDF可打开后重试。');
      assert.equal(reopenedReason(current(restarted), 'en-US'), 'The site blocked the PDF download (403). Check that it opens in your browser, then retry.');
      assert.doesNotMatch(JSON.stringify(restarted.data), /网站拒绝|The site blocked|signed out|不一定未登录/);
      await restarted.send({type: 'retry', id});
      await until(() => current(restarted)?.status === 'failed' && current(restarted)?.attempts === 2);
      assert.equal(current(restarted).id, id);
      assert.equal(current(restarted).reason, 'forbidden');
      assert.equal(restarted.data.tasks.length, 1);
      assert.equal(restarted.calls.filter(call => call.route === 'pdf').length, 1);
      assert.equal(restarted.calls.filter(call => call.route === 'imports').length, 0);
      assert.deepEqual(restarted.data.connection, originalConnection);
      assert.deepEqual(current(restarted).folders, input.folders);
    }
  });
}

for (const lookup of ['unknown', 'gone']) test(lookup + ' receipt keeps original task without fetching or uploading', async () => {
  const initial = seed(), data = clone(initial), h = harness(data, {lookup});
  await h.ready;
  assert.equal((await h.send({type: 'state'})).version, 'fixture');
  h.clock.now = current(h).notBefore + 1;
  await h.alarm();
  await settledAttempt(h);
  assert.equal(byteCalls(h).length, 0);
  assert.equal(current(h).status, 'queued');
  assert.equal(current(h).reconcile, true);
  assert.equal(current(h).completedAt, undefined);
  assert.ok(taskActions(current(h)).includes('retry'));
  assert.equal(folderMode(current(h)), null);
  for (const key of ['url', 'pageUrl', 'filename', 'title', 'authors', 'venue', 'folders', 'id']) assert.deepEqual(current(h)[key], initial.tasks[0][key]);
  const prior = h.calls.length;
  assert.equal((await h.send({type: 'retry', id: ID, folderIds: ['must-not-rewrite-submitted-payload']})).ok, true);
  await until(() => h.calls.length > prior);
  await settledAttempt(h);
  assert.equal(byteCalls(h).length, 0);
  assert.deepEqual(current(h).folders, ['original-folder']);
  assert.ok(h.calls.filter(call => call.id).every(call => call.id === ID));
  await h.send({type: 'clearFinished'});
  assert.ok(current(h));
  const restarted = harness(data, {lookup, now: NOW + 2 * T.HISTORY_MS});
  await restarted.ready;
  await settledAttempt(restarted);
  await restarted.send({type: 'clearFinished'});
  assert.ok(current(restarted));
  assert.equal(byteCalls(restarted).length, 0);
  assert.deepEqual(data.connection, initial.connection);
  assert.deepEqual(data.userSites, initial.userSites);
});

test('unknown pending lookup and explicit resolution keep the original pending material', async () => {
  const pending = unknownTask({status: 'pending', reconcile: false, pending: {kind: 'same_title', title: 'Original pending', suggestion: 'Untouched user title', papers: []}});
  const data = seed([pending]), h = harness(data);
  await h.ready;
  await h.send({type: 'verify', ids: [ID]});
  await settledAttempt(h);
  assert.equal(byteCalls(h).length, 0);
  assert.equal(current(h).reconcile, true);
  assert.deepEqual(current(h).pending, pending.pending);
  const other = harness(seed([pending]));
  await other.ready;
  await other.send({type: 'resolve', id: ID, action: 'replace', paperId: 'c'.repeat(32), revision: 'original'});
  await settledAttempt(other);
  assert.equal(byteCalls(other).length, 0);
  assert.deepEqual(current(other).pending, pending.pending);
  assert.equal(current(other).reconcile, true);
});

test('uncertain failed task survives cleanup, while confirmed failures and explicit cancel end normally', async () => {
  const uncertain = unknownTask({status: 'failed', completedAt: NOW - 2 * T.HISTORY_MS});
  assert.ok(T.clearFinished([uncertain]).length);
  assert.ok(T.pruneHistory([uncertain], NOW).length);
  assert.equal(T.clearFinished([{...uncertain, reconcile: false}]).length, 0);
  assert.equal(T.pruneHistory([{...uncertain, reconcile: false}], NOW).length, 0);
  const h = harness(seed());
  await h.ready;
  assert.equal((await h.send({type: 'cancel', id: ID})).ok, true);
  await h.send({type: 'clearFinished'});
  assert.equal(current(h), undefined);
});

test('first legitimate new save works, known receipt settles without resubmission, and 410 retains uncertainty', async () => {
  const fresh = unknownTask({id: 'r1.' + NOW + '.' + 'e'.repeat(32), status: 'discovered', reconcile: false, notBefore: 0});
  const h = harness(seed([fresh]), {submit: 'success'});
  await h.ready;
  await h.send({type: 'start', id: fresh.id, folderIds: ['fresh-choice']});
  await until(() => current(h)?.status === 'imported');
  assert.deepEqual(byteCalls(h).map(call => call.route), ['pdf', 'imports']);
  await h.send({type: 'clearFinished'});
  assert.equal(current(h), undefined);
  const confirmed = harness(seed(), {lookup: 'imported'});
  await confirmed.ready;
  confirmed.clock.now = current(confirmed).notBefore + 1;
  await confirmed.alarm();
  await until(() => current(confirmed)?.status === 'imported');
  assert.equal(byteCalls(confirmed).length, 0);
  const expired = harness(seed([unknownTask({status: 'failed', reconcile: false, attempts: 1, notBefore: 0})]), {submit: 'expired'});
  await expired.ready;
  await expired.send({type: 'retry', id: ID});
  await until(() => expired.calls.some(call => call.route === 'imports'));
  await settledAttempt(expired);
  assert.equal(current(expired).status, 'queued');
  assert.equal(current(expired).reconcile, true);
  assert.equal(current(expired).completedAt, undefined);
  const attempt = byteCalls(expired).length;
  await expired.send({type: 'retry', id: ID});
  await until(() => expired.calls.some(call => call.route === 'imports/lookup'));
  await settledAttempt(expired);
  assert.equal(byteCalls(expired).length, attempt);
});

test('unknown receipt waiting does not block an independent new save', async () => {
  const otherId = 'r1.' + NOW + '.' + 'd'.repeat(32);
  const other = unknownTask({id: otherId, status: 'discovered', reconcile: false, notBefore: 0, url: 'https://fixture.example/other.pdf'});
  const h = harness(seed([unknownTask(), other]), {submit: 'success'});
  await h.ready;
  h.clock.now = current(h).notBefore + 1;
  await h.send({type: 'start', id: otherId});
  await until(() => h.data.tasks.find(task => task.id === otherId)?.status === 'imported');
  assert.equal(current(h).status, 'queued');
  assert.equal(byteCalls(h).filter(call => call.route === 'imports').length, 1);
  assert.equal(byteCalls(h).find(call => call.route === 'imports').id, otherId);
});

test('automatic fresh unknown waits, while an explicit Retry with server permission submits the original key once', async () => {
  const freshId = 'r1.' + NOW + '.' + 'f'.repeat(32);
  const input = unknownTask({id: freshId}), h = harness(seed([input]), {canSubmit: true, submit: 'success'});
  await h.ready;
  h.clock.now = current(h).notBefore + 1;
  await h.alarm();
  await settledAttempt(h);
  assert.equal(byteCalls(h).length, 0);
  await h.send({type: 'retry', id: freshId, folderIds: ['must-not-change-original']});
  await until(() => current(h)?.status === 'imported');
  assert.deepEqual(byteCalls(h).map(call => call.route), ['pdf', 'imports']);
  assert.equal(byteCalls(h)[1].id, freshId);
  assert.deepEqual(current(h).folders, input.folders);
  const before = byteCalls(h).length;
  await h.send({type: 'retry', id: freshId});
  assert.equal(byteCalls(h).length, before);
});

for (const permission of [undefined, false, 'true']) test('explicit receipt Retry fails closed for can_submit=' + permission, async () => {
  const h = harness(seed(), {canSubmit: permission});
  await h.ready;
  await h.send({type: 'retry', id: ID});
  await until(() => h.calls.some(call => call.route === 'imports/lookup'));
  await settledAttempt(h);
  assert.equal(byteCalls(h).length, 0);
  assert.equal(current(h).reconcile, true);
  const again = harness(h.data, {canSubmit: true, now: current(h).notBefore + 1});
  await again.ready;
  await settledAttempt(again);
  assert.equal(byteCalls(again).length, 0, 'Restart does not inherit the earlier explicit Retry intent');
});

test('a failed permitted receipt retry retains uncertainty, while a first known PDF failure remains clearable', async () => {
  const id = 'r1.' + NOW + '.' + '9'.repeat(32);
  const uncertain = harness(seed([unknownTask({id})]), {canSubmit: true, pdf: 'not_pdf'});
  await uncertain.ready;
  await uncertain.send({type: 'retry', id});
  await until(() => current(uncertain)?.status === 'failed');
  assert.equal(current(uncertain).reconcile, true);
  await uncertain.send({type: 'clearFinished'});
  assert.ok(current(uncertain));
  const fresh = harness(seed([unknownTask({id, status: 'discovered', reconcile: false, notBefore: 0})]), {pdf: 'not_pdf'});
  await fresh.ready;
  await fresh.send({type: 'start', id});
  await until(() => current(fresh)?.status === 'failed');
  assert.equal(current(fresh).reconcile, false);
  await fresh.send({type: 'clearFinished'});
  assert.equal(current(fresh), undefined);
});

test('cancelling an explicit receipt Retry during lookup prevents its late permission from executing', async () => {
  const id = 'r1.' + NOW + '.' + '8'.repeat(32), h = harness(seed([unknownTask({id})]), {canSubmit: true, submit: 'success'});
  let release;
  h.net.holdLookup = new Promise(resolve => { release = resolve; });
  await h.ready;
  await h.send({type: 'retry', id});
  await until(() => h.calls.some(call => call.route === 'imports/lookup'));
  assert.equal((await h.send({type: 'cancel', id})).ok, true);
  release();
  for (let i = 0; i < 10; i++) await new Promise(setImmediate);
  assert.equal(current(h).status, 'cancelled');
  assert.equal(byteCalls(h).length, 0);
  await h.send({type: 'clearFinished'});
  assert.equal(current(h), undefined);
});

for (const kind of ['same_title', 'title', undefined]) test('a confirmed discarded ' + kind + ' receipt settles and remains clearable', async () => {
  const h = harness(seed([unknownTask(kind ? {pending: {kind, title: 'Original pending', papers: []}} : {})]), {lookup: 'discarded'});
  await h.ready;
  h.clock.now = current(h).notBefore + 1;
  await h.alarm();
  await until(() => ['kept', 'cancelled'].includes(current(h)?.status));
  assert.equal(current(h).status, kind === 'same_title' ? 'kept' : 'cancelled');
  assert.equal(current(h).reconcile, false);
  assert.equal(byteCalls(h).length, 0);
  await h.send({type: 'clearFinished'});
  assert.equal(current(h), undefined);
});

test('an unrecognized lookup status cannot authorize submission even with can_submit true', async () => {
  const h = harness(seed(), {lookup: 'unexpected', submit: 'success'});
  await h.ready;
  await h.send({type: 'retry', id: ID});
  await until(() => h.calls.some(call => call.route === 'imports/lookup'));
  await settledAttempt(h);
  assert.equal(byteCalls(h).length, 0);
  assert.equal(current(h).reconcile, true);
});

for (const issued of [0, NOW - T.HISTORY_MS]) test('first Start renews only a proven never-sent expired candidate issued at ' + issued, async () => {
  const oldId = 'r1.' + String(issued).padStart(13, '0') + '.' + '4'.repeat(32);
  const candidate = unknownTask({id: oldId, status: 'discovered', attempts: 0, reconcile: false, notBefore: 0});
  const data = seed([candidate]), pair = clone(data.connection), h = harness(data, {submit: 'window'});
  await h.ready;
  assert.equal((await h.send({type: 'start', id: oldId, folderIds: ['first-user-choice']})).ok, true);
  const saved = h.data.tasks[0];
  assert.notEqual(saved.id, oldId);
  assert.match(saved.id, new RegExp('^r1\\.' + NOW + '\\.[a-f0-9]{32}$'));
  assert.equal(h.data.tasks.length, 1);
  assert.equal(h.data.tasks.some(task => task.id === oldId), false);
  for (const key of ['url', 'pageUrl', 'source', 'filename', 'title', 'authors', 'venue', 'created']) assert.deepEqual(saved[key], candidate[key]);
  assert.deepEqual(saved.folders, ['first-user-choice']);
  assert.equal((await h.send({type: 'start', id: oldId})).ok, false);
  await until(() => h.data.tasks[0]?.status === 'imported');
  assert.equal(byteCalls(h).filter(call => call.route === 'imports').length, 1);
  assert.equal(byteCalls(h).find(call => call.route === 'imports').id, saved.id);
  assert.deepEqual(h.data.connection, pair);
});

for (const [name, extra] of [
  ['already queued', {status: 'queued', notBefore: NOW + 60000}], ['failed', {status: 'failed'}],
  ['cancelled', {status: 'cancelled'}], ['pending', {status: 'pending'}],
  ['attempted', {attempts: 1}], ['reconciling', {reconcile: true}],
  ['has pending material', {pending: {kind: 'same_title'}}], ['update check', {update: {of: 'b'.repeat(32)}}],
  ['unknown attempts', {attempts: undefined}], ['unknown reconciliation', {reconcile: undefined}],
  ['unrecognized id', {id: 'unrecognized-id'}], ['fresh id', {id: 'r1.' + NOW + '.' + '3'.repeat(32)}],
]) test('Start never renews identity for ' + name, async () => {
  const candidate = unknownTask({status: 'discovered', attempts: 0, reconcile: false, notBefore: 0, ...extra});
  const h = harness(seed([candidate]), {submit: 'window'});
  await h.ready;
  await h.send({type: 'start', id: candidate.id});
  for (let i = 0; i < 8; i++) await new Promise(setImmediate);
  assert.equal(h.data.tasks.length, 1);
  assert.equal(h.data.tasks[0].id, candidate.id);
});
