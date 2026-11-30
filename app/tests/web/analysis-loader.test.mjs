import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createAnalysisLoader, immediateAnalysisKinds, scheduleWhenIdle, createAnalysisWait, pollAnalysis, pause, ANALYSIS_KINDS, POLL_DELAYS} from '../../web/src/reader/analysisLoader.js';

function manualSchedule() {
  const queue = [];
  const schedule = run => { const entry = {run, cancelled: false}; queue.push(entry); return () => { entry.cancelled = true; }; };
  schedule.flush = () => { for (const entry of queue.splice(0)) if (!entry.cancelled) entry.run(); };
  schedule.queue = queue;
  return schedule;
}

function counters(values = {figures: ['f1'], references: {items: ['r1']}}) {
  const calls = {figures: 0, references: 0};
  const loaders = Object.fromEntries(Object.keys(values).map(kind => [kind, async () => { calls[kind]++; return values[kind]; }]));
  return {calls, loaders};
}

test('nothing is requested until the reader is ready and the browser is idle', async () => {
  const {calls, loaders} = counters();
  const schedule = manualSchedule();
  const loader = createAnalysisLoader({loaders, schedule});
  await Promise.resolve();
  assert.deepEqual(calls, {figures: 0, references: 0});
  loader.afterReady();
  loader.afterReady();
  assert.equal(schedule.queue.length, 1, 'ready schedules one idle task');
  assert.deepEqual(calls, {figures: 0, references: 0});
  schedule.flush();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls, {figures: 1, references: 1});
  assert.ok(ANALYSIS_KINDS.every(kind => loader.isLoaded(kind)));
});

test('an explicit trigger loads at once and shares the request with the idle load', async () => {
  const {calls, loaders} = counters();
  const schedule = manualSchedule();
  const loader = createAnalysisLoader({loaders, schedule});
  const first = loader.ensure('figures');
  assert.equal(loader.ensure('figures'), first);
  assert.deepEqual(await first, ['f1']);
  loader.afterReady(); schedule.flush();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls, {figures: 1, references: 1});
});

test('leaving the paper before idle cancels the deferred requests', async () => {
  const {calls, loaders} = counters();
  const schedule = manualSchedule();
  const loader = createAnalysisLoader({loaders, schedule});
  loader.afterReady();
  loader.destroy();
  schedule.flush();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls, {figures: 0, references: 0});
});

test('a failed load is reported once and can be retried by the next trigger', async () => {
  let attempts = 0;
  const errors = [];
  const loader = createAnalysisLoader({loaders: {figures: async () => { attempts++; if (attempts === 1) throw new Error('busy'); return ['ok']; }}, onError: error => errors.push(error.message), schedule: manualSchedule()});
  await assert.rejects(loader.ensure('figures'), /busy/);
  assert.equal(loader.isLoaded('figures'), false);
  assert.deepEqual(await loader.ensure('figures'), ['ok']);
  assert.deepEqual(errors, ['busy']);
  await assert.rejects(loader.ensure('unknown'), /Unknown analysis kind/);
});

test('panels restored on figures/references and a restored pinned figure need data immediately', () => {
  assert.deepEqual(immediateAnalysisKinds({tab: 'figures', sideOpen: true}), ['figures']);
  assert.deepEqual(immediateAnalysisKinds({tab: 'references', sideOpen: true}), ['references']);
  assert.deepEqual(immediateAnalysisKinds({tab: 'figures', sideOpen: false}), []);
  assert.deepEqual(immediateAnalysisKinds({tab: 'notes', sideOpen: true}), []);
  assert.deepEqual(immediateAnalysisKinds({tab: 'notes', sideOpen: false, pinnedFigureId: 'fig-1'}), ['figures']);
});

function deferredLoader(kind = 'figures') {
  const runs = [], order = [];
  const loader = createAnalysisLoader({
    loaders: {[kind]: () => new Promise((resolve, reject) => { runs.push({resolve, reject}); })},
    prioritize: async name => { order.push('prioritize:' + name); },
    schedule: manualSchedule(),
  });
  return {loader, runs, order};
}
const settle = () => new Promise(resolve => setImmediate(resolve));

test('D1 ready: a click on loaded data uses it at once and shows no waiting state', async () => {
  const {calls, loaders} = counters();
  const loader = createAnalysisLoader({loaders, schedule: manualSchedule()});
  await loader.ensure('figures');
  const states = [];
  const wait = createAnalysisWait({loader, onChange: state => states.push(state)});
  assert.deepEqual(await wait.run({kind: 'figures', context: {type: 'figure', label: '2'}, current: 'current-state'}), {status: 'ready', data: 'current-state'});
  assert.deepEqual(states, []);
  assert.equal(calls.figures, 1);
});

test('D1 pending: a click waits with its context, raises priority, then resolves with the loaded data', async () => {
  const {loader, runs, order} = deferredLoader('figures');
  const states = [];
  const wait = createAnalysisWait({loader, onChange: state => states.push(state)});
  const link = {type: 'figure', label: '3', table: false};
  const outcome = wait.run({kind: 'figures', context: link, current: []});
  assert.equal(wait.state.status, 'waiting');
  assert.equal(wait.state.context, link, 'the click context is kept while waiting');
  await settle();
  assert.deepEqual(order, ['prioritize:figures']);
  runs[0].resolve(['f3']);
  assert.deepEqual(await outcome, {status: 'ready', data: ['f3']});
  assert.equal(wait.state, null);
  assert.deepEqual(states.map(state => state?.status ?? null), ['waiting', null]);
});

test('D1 cancel and a newer click drop the old result', async () => {
  const {loader, runs} = deferredLoader('references');
  const wait = createAnalysisWait({loader});
  const cancelled = wait.run({kind: 'references', context: {type: 'reference', label: '[1]'}, current: {items: []}});
  wait.cancel();
  assert.equal(wait.state, null);
  const first = wait.run({kind: 'references', context: {type: 'reference', label: '[2]'}, current: {items: []}});
  const latest = wait.run({kind: 'references', context: {type: 'reference', label: '[3]'}, current: {items: []}});
  assert.equal(wait.state.context.label, '[3]');
  await settle();
  runs[0].resolve({items: ['r1']});
  assert.deepEqual(await cancelled, {status: 'stale'});
  assert.deepEqual(await first, {status: 'stale'});
  assert.deepEqual(await latest, {status: 'ready', data: {items: ['r1']}});
});

test('D1 failure is reported as a retryable failure, not as an unrecognized item, and retry reuses the click', async () => {
  const {loader, runs, order} = deferredLoader('figures');
  const wait = createAnalysisWait({loader});
  const link = {type: 'figure', label: '4', table: true};
  const failing = wait.run({kind: 'figures', context: link, current: []});
  await settle();
  runs[0].reject(Object.assign(new Error('分析超时'), {analysisFailed: true, retryable: true}));
  assert.deepEqual(await failing, {status: 'failed'});
  assert.equal(wait.state.status, 'failed');
  assert.equal(wait.state.error, '分析超时');
  assert.equal(wait.state.retryable, true);
  assert.equal(wait.state.context, link);
  const retry = wait.run({kind: 'figures', context: wait.state.context, current: []});
  assert.equal(wait.state.status, 'waiting');
  await settle();
  assert.deepEqual(order, ['prioritize:figures', 'prioritize:figures'], 'retry asks the server again');
  runs[1].resolve(['t4']);
  assert.deepEqual(await retry, {status: 'ready', data: ['t4']});
  const fatal = deferredLoader('figures');
  const fatalWait = createAnalysisWait({loader: fatal.loader});
  const done = fatalWait.run({kind: 'figures', context: link, current: []});
  await settle();
  fatal.runs[0].reject(Object.assign(new Error('PDF 无法解析'), {analysisFailed: true, retryable: false}));
  await done;
  assert.equal(fatalWait.state.retryable, false);
});

test('D1 paper switch: leaving the paper while waiting shows nothing', async () => {
  const {loader} = deferredLoader('figures');
  const states = [];
  const wait = createAnalysisWait({loader, onChange: state => states.push(state)});
  const outcome = wait.run({kind: 'figures', context: {type: 'figure', label: '1'}, current: []});
  await settle();
  loader.destroy();
  assert.deepEqual(await outcome, {status: 'stale'});
  assert.deepEqual(states.map(state => state?.status ?? null), ['waiting'], 'no failure or result is shown after leaving');
});

test('D1: figure and citation clicks never move the reading position', () => {
  const source = readFileSync(new URL('../../web/src/reader/ReaderPage.jsx', import.meta.url), 'utf8');
  const start = source.indexOf('async function openLink(link)');
  const body = source.slice(start, source.indexOf('function locateReference', start));
  assert.ok(start > 0 && body.includes('analysisWait.current.run'), 'openLink waits through createAnalysisWait');
  assert.ok(!/\bgo\(|jumpTo|goToDestination|locateReference/.test(body), body);
});

test('idle scheduling falls back to a timer and can be cancelled', async () => {
  let ran = 0, cancelledHandle = null;
  const cancel = scheduleWhenIdle(() => ran++, {idle: (run, options) => { assert.equal(options.timeout, 2000); run(); return 7; }, cancelIdle: handle => { cancelledHandle = handle; }});
  cancel();
  assert.equal(ran, 1); assert.equal(cancelledHandle, 7);
  const stop = scheduleWhenIdle(() => ran++, {idle: undefined});
  stop();
  await new Promise(resolve => setTimeout(resolve, 250));
  assert.equal(ran, 1);
});

test('polling backs off 1, 2, 4 then 5 s, reports progress and returns the complete body', async () => {
  const replies = [{status: 'queued', done: 0, total: 0}, {status: 'running', done: 1, total: 9}, {status: 'running', done: 4, total: 9},
    {status: 'running', done: 6, total: 9}, {status: 'running', done: 8, total: 9}, {status: 'complete', items: ['f1']}];
  const delays = [], progress = [];
  const result = await pollAnalysis({request: async () => replies.shift(), onProgress: body => progress.push(body.done), sleep: async ms => { delays.push(ms); }});
  assert.deepEqual(result, {status: 'complete', items: ['f1']});
  assert.deepEqual(delays, [1000, 2000, 4000, 5000, 5000]);
  assert.deepEqual(POLL_DELAYS, [1000, 2000, 4000, 5000]);
  assert.deepEqual(progress, [0, 1, 4, 6, 8]);
});

test('a failed analysis rejects with the server retry flag and is not polled again', async () => {
  let calls = 0;
  const error = await pollAnalysis({request: async () => { calls++; return {status: 'failed', retryable: true, error: '分析超时'}; }, sleep: async () => {}}).catch(e => e);
  assert.equal(error.message, '分析超时');
  assert.equal(error.analysisFailed, true);
  assert.equal(error.retryable, true);
  assert.equal(calls, 1);
});

test('leaving the paper stops polling during the back-off wait', async () => {
  const controller = new AbortController();
  let calls = 0;
  const polling = pollAnalysis({request: async () => { calls++; return {status: 'running', done: 0, total: 3}; }, signal: controller.signal});
  await new Promise(resolve => setTimeout(resolve, 20));
  controller.abort();
  await assert.rejects(polling, error => error.name === 'AbortError');
  assert.equal(calls, 1);
  await assert.rejects(pause(10, controller.signal), error => error.name === 'AbortError');
});

test('explicit needs ask the server to prioritize first, once per pending load', async () => {
  const order = [];
  let release;
  const loader = createAnalysisLoader({
    loaders: {figures: () => { order.push('load'); return new Promise(resolve => { release = resolve; }); }, references: async () => { order.push('refs'); return {items: []}; }},
    prioritize: async kind => { order.push('prioritize:' + kind); },
    schedule: manualSchedule(),
  });
  const first = loader.ensure('figures', {priority: true});
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(order, ['prioritize:figures', 'load'], 'a retry reaches the server before the next poll');
  assert.equal(loader.ensure('figures', {priority: true}), first);
  assert.deepEqual(order, ['prioritize:figures', 'load', 'prioritize:figures'], 'a click while waiting raises the priority again');
  release(['f1']);
  await first;
  loader.ensure('figures', {priority: true});
  assert.equal(order.filter(step => step.startsWith('prioritize')).length, 2, 'loaded data needs no priority');
  await loader.ensure('references');
  assert.ok(!order.includes('prioritize:references'), 'the idle load keeps ordinary priority');
});

test('leaving the paper aborts the signal given to loaders without reporting an error', async () => {
  const errors = [];
  let seen;
  const loader = createAnalysisLoader({
    loaders: {figures: ({signal}) => { seen = signal; return pollAnalysis({request: async () => ({status: 'queued', done: 0, total: 0}), signal}); }},
    onError: error => errors.push(error), schedule: manualSchedule(),
  });
  const pending = loader.ensure('figures');
  await new Promise(resolve => setTimeout(resolve, 10));
  loader.destroy();
  await assert.rejects(pending, error => error.name === 'AbortError');
  assert.equal(seen.aborted, true);
  assert.deepEqual(errors, []);
  await assert.rejects(loader.ensure('figures'), error => error.name === 'AbortError');
});

test('the reader no longer requests figures or references when it mounts', () => {
  const source = readFileSync(new URL('../../web/src/reader/ReaderPage.jsx', import.meta.url), 'utf8');
  const mount = source.split('\n').find(line => line.includes('loadNotes().catch') && line.includes('/chats'));
  assert.ok(mount, 'mount effect found');
  assert.ok(!/loadFigures|references/.test(mount), mount);
  assert.match(source, /analysis\.current\?\.afterReady\(\)/);
});

test('refresh replaces a completed result, coalesces in-flight requests and keeps usable data', async () => {
  const {loader,runs}=deferredLoader('figures');
  const initial=loader.ensure('figures');await settle();runs[0].resolve(['old']);await initial;
  const refreshed=loader.ensure('figures',{refresh:true});
  assert.notEqual(refreshed,initial);
  assert.equal(loader.ensure('figures',{refresh:true}),refreshed,'repeated refresh shares its actual GET');
  assert.equal(loader.ensure('figures'),refreshed);
  assert.equal(loader.isLoaded('figures'),true,'the old usable snapshot stays openable');
  const states=[],wait=createAnalysisWait({loader,onChange:state=>states.push(state)});
  assert.deepEqual(await wait.run({kind:'figures',context:{type:'figure',label:'7'},current:['old']}),{status:'ready',data:['old']});
  assert.deepEqual(states,[],'a refresh does not block opening the existing figure');
  await settle();assert.equal(runs.length,2);runs[1].resolve(['new']);
  assert.deepEqual(await refreshed,['new']);assert.equal(loader.ensure('figures'),refreshed);
});

test('failed refresh preserves the usable snapshot and next explicit retry starts a real request', async () => {
  let calls=0,release;const errors=[];
  const loader=createAnalysisLoader({loaders:{references:async()=>{calls++;if(calls===1)return {items:['original']};if(calls===2)throw new Error('503');return new Promise(resolve=>release=resolve);}},onError:error=>errors.push(error.message)});
  await loader.ensure('references');
  const failed=loader.ensure('references',{refresh:true});
  assert.equal(loader.ensure('references',{refresh:true}),failed);
  await assert.rejects(failed,/503/);assert.deepEqual(errors,['503']);
  assert.equal(loader.isLoaded('references'),true);
  const retry=loader.ensure('references',{priority:true,refresh:true});
  await settle();assert.equal(calls,3);assert.equal(loader.ensure('references',{refresh:true}),retry);
  release({items:['replacement']});assert.deepEqual(await retry,{items:['replacement']});
});

test('refresh on the first in-flight analysis does not create duplicate work', async () => {
  const {loader,runs}=deferredLoader();
  const first=loader.ensure('figures');assert.equal(loader.ensure('figures',{refresh:true}),first);
  await settle();assert.equal(runs.length,1);assert.equal(loader.isLoaded('figures'),false);
  runs[0].resolve(['f']);await first;
});
