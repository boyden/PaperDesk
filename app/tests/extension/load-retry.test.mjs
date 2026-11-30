// Full background module, self-authored input, controlled Chrome storage/clock; no real browser or network.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {webcrypto, createHash} from 'node:crypto';
import {build} from 'esbuild';
import * as T from '../../extension/lib/tasks.js';

const NOW = 1800000000000;
const code = (await build({entryPoints: [new URL('../../extension/background.js', import.meta.url).pathname],
  bundle: true, write: false, format: 'cjs', platform: 'browser', logLevel: 'silent',
  footer: {js: 'globalThis.readyForTest=load();globalThis.readyForTest.catch(()=>{});'},
})).outputFiles[0].text;
const event = () => ({listeners: [], addListener(fn) { this.listeners.push(fn); }});
const clone = value => structuredClone(value);
const requestId = id => 'r1.0000000000000.' + createHash('sha256').update(id).digest('hex').slice(0, 32);
function seed() {
  const task = id => T.createTask({url: 'https://allowed.example/' + id + '.pdf', pageUrl: 'https://allowed.example/article/' + id,
    source: 'page', title: 'Original ' + id, authors: ['Fixture Author']}, {id, now: NOW - 10000});
  return {connection: {server: 'http://127.0.0.1:18500', connectionId: 'synthetic-connection', secret: 'fixture-only-secret', status: 'ok'},
    userSites: [{host: 'allowed.example', added: 123}], siteOff: ['nature'],
    tasks: [{...task('pending'), status: 'pending', pending: {kind: 'same_title', title: 'Original pending', papers: []}},
      {...task('unknown'), status: 'queued', reconcile: true, notBefore: NOW + 60000, reason: 'no_receipt'},
      {...task('finished'), status: 'imported', paper: {id: 'a'.repeat(32)}, updated: NOW - 20000}],
  };
}
function storage(seedValue, fail = () => false) {
  const data = clone(seedValue), calls = [];
  let fault = true, corruptRead = null;
  return {data, calls, release() { fault = false; }, corruptOnce(fn) { corruptRead = fn; },
    async get(keys) {
      calls.push({op: 'get', keys: [...keys]});
      const result = Object.fromEntries(keys.filter(key => key in data).map(key => [key, clone(data[key])]));
      if (corruptRead && corruptRead(keys)) { corruptRead = null; return {}; }
      return result;
    },
    async set(values) { calls.push({op: 'set', keys: Object.keys(values)}); if (fault && fail(values)) throw Error('Controlled storage write failure'); Object.assign(data, clone(values)); },
    async remove(keys) { for (const key of Array.isArray(keys) ? keys : [keys]) delete data[key]; },
  };
}
function worker(store, now = NOW, source = storage({})) {
  const network = [], clock = {now};
  const chrome = {storage: {local: store, session: source, onChanged: event()},
    runtime: {id: 'self', onMessage: event(), onStartup: event(), onInstalled: event(), getManifest: () => ({version: 'test'})},
    action: {async setBadgeText() {}, async setTitle() {}, async setIcon() {}},
    alarms: {onAlarm: event(), async create() {}, async clear() {}, async get() { return null; }},
    webRequest: Object.fromEntries(['onHeadersReceived', 'onBeforeRequest', 'onBeforeRedirect', 'onCompleted', 'onErrorOccurred'].map(name => [name, event()])),
    downloads: {onCreated: event()}, tabs: {onUpdated: event(), onCreated: event(), onRemoved: event(), async query() { return []; }},
    permissions: {onAdded: event(), onRemoved: event(), async getAll() { return {origins: []}; }},
    scripting: {async getRegisteredContentScripts() { return []; }, async unregisterContentScripts() {}, async registerContentScripts() {}},
    declarativeNetRequest: {async getSessionRules() { return []; }, async updateSessionRules() {}}, i18n: {getUILanguage: () => 'zh'},
  };
  class ClockDate extends Date { constructor(...args) { super(...(args.length ? args : [clock.now])); } static now() { return clock.now; } }
  const context = {chrome, Date: ClockDate, crypto: webcrypto, structuredClone, URL, TextEncoder, TextDecoder,
    Response, Request, Blob, FormData, AbortController, setTimeout, clearTimeout, console: {log() {}, warn() {}, error() {}},
    fetch: async (...args) => { network.push(args); throw Error('No network allowed'); }};
  vm.runInNewContext(code, context);
  const send = message => new Promise(resolve => chrome.runtime.onMessage.listeners[0](message, {id: 'self'}, resolve));
  return {ready: context.readyForTest, send, network, clock};
}

for (const [stage, fail] of [
  ['recovery-copy', value => 'retentionRecovery' in value && !('retentionVersion' in value)],
  ['migrated-tasks', value => Object.keys(value).length === 1 && 'tasks' in value],
  ['version-commit', value => value.retentionVersion === 3],
  ['final-state-persist', value => 'connection' in value && 'tasks' in value],
]) {
  test('same worker reloads durable state after failed ' + stage, async () => {
    const initial = seed(), store = storage(initial, fail), running = worker(store);
    await assert.rejects(running.ready, /Controlled storage write failure/);
    // Persistent failure must never expose an in-memory state that skipped its rejected persistence.
    const rejected = await running.send({type: 'state'});
    assert.equal(rejected.error, 'internal');
    assert.equal(rejected.detail, 'Controlled storage write failure');
    assert.deepEqual(store.data.connection, initial.connection);
    const priorRecovery = clone(store.data.retentionRecovery);
    store.data.tasks.find(task => ['pending', requestId('pending')].includes(task.id)).title = 'Durable edit after failure';
    store.release();
    const [a, b] = await Promise.all([running.send({type: 'state'}), running.send({type: 'state'})]);
    assert.equal(a.error, undefined);
    assert.deepEqual(a, b);
    assert.equal(a.tasks.find(task => task.id === requestId('pending')).title, 'Durable edit after failure');
    assert.equal(store.data.tasks.find(task => task.id === requestId('unknown')).reconcile, true);
    assert.equal(store.data.tasks.find(task => task.id === requestId('unknown')).notBefore, NOW + 60000);
    assert.equal(store.data.retentionVersion, 3);
    assert.equal(store.data.retentionRecovery.created, NOW);
    assert.equal(store.data.retentionRecovery.verified, NOW);
    assert.deepEqual(store.data.retentionRecovery.connection, initial.connection);
    assert.deepEqual(store.data.connection, initial.connection);
    if (priorRecovery) assert.deepEqual(store.data.retentionRecovery.tasks, priorRecovery.tasks);
    assert.deepEqual(store.data.userSites, initial.userSites);
    assert.deepEqual(store.data.siteOff, initial.siteOff);
    assert.equal(running.network.length, 0);
    const checkpoint = clone(store.data.retentionRecovery), finished = clone(store.data.tasks.find(task => task.id === requestId('finished')));
    const restarted = worker(store, NOW + 100);
    await restarted.ready;
    assert.deepEqual(store.data.retentionRecovery, checkpoint);
    assert.equal(store.data.tasks.find(task => task.id === finished.id).completedAt, finished.completedAt);
    restarted.clock.now = checkpoint.verified + T.HISTORY_MS - 1;
    await restarted.send({type: 'markSeen'});
    assert.ok(store.data.retentionRecovery);
    restarted.clock.now++;
    await restarted.send({type: 'markSeen'});
    assert.equal(store.data.retentionRecovery, undefined);
    assert.ok(store.data.tasks.find(task => task.id === requestId('pending')));
    assert.ok(store.data.tasks.find(task => task.id === requestId('unknown')));
    assert.equal(restarted.network.length, 0);
  });
}

for (const field of ['retentionRecovery', 'tasks']) test(field + ' verification failure retries from the same durable recovery point', async () => {
  const store = storage(seed());
  store.corruptOnce(keys => keys.length === 1 && keys[0] === field);
  const running = worker(store);
  await assert.rejects(running.ready, /verification failed/);
  const checkpoint = clone(store.data.retentionRecovery);
  const result = await running.send({type: 'state'});
  assert.equal(result.error, undefined);
  assert.equal(store.data.retentionRecovery.created, checkpoint.created);
  assert.deepEqual(store.data.retentionRecovery.tasks, checkpoint.tasks);
  assert.equal(store.data.retentionVersion, 3);
  assert.equal(running.network.length, 0);
});

test('concurrent state and Save wait until session source restoration finishes', async () => {
  let entered, release;
  const atRead = new Promise(resolve => { entered = resolve; });
  const heldRead = new Promise(resolve => { release = resolve; });
  const source = storage({sourceContext: {launches: [{tabId: 7, pageUrl: 'https://allowed.example/article/save', target: 'https://allowed.example/save.pdf', at: NOW}], requests: [], documents: [], openers: []}});
  const read = source.get.bind(source);
  source.get = async keys => { entered(); await heldRead; return read(keys); };
  const initial = seed();
  initial.retentionVersion = 3;
  initial.tasks = [T.createTask({url: 'https://allowed.example/save.pdf', pageUrl: 'https://allowed.example/article/save', source: 'download'}, {id: 'r1.0000000000000.' + '7'.repeat(32), now: NOW})];
  const store = storage(initial), running = worker(store, NOW, source);
  await atRead;
  let stateDone = false, saveDone = false;
  const reading = running.send({type: 'state'}).then(result => { stateDone = true; return result; });
  const saving = running.send({type: 'start', id: initial.tasks[0].id}).then(result => { saveDone = true; return result; });
  await new Promise(setImmediate);
  const premature = {stateDone, saveDone, requests: running.network.length};
  release();
  await running.ready;
  const [, saved] = await Promise.all([reading, saving]);
  assert.deepEqual(premature, {stateDone: false, saveDone: false, requests: 0});
  assert.equal(saved.ok, true);
  assert.equal(source.data.sourceContext?.launches?.length || 0, 0, 'Save freezes the restored source rather than restoring it after Save');
  await new Promise(setImmediate);
});
