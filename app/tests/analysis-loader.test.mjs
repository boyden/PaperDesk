import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createAnalysisLoader, immediateAnalysisKinds, scheduleWhenIdle, analysisData, ANALYSIS_KINDS} from '../web/src/analysisLoader.js';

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

test('clicks use loaded data as is, otherwise wait for this load, and fall back on failure', async () => {
  const {calls, loaders} = counters();
  const loader = createAnalysisLoader({loaders, schedule: manualSchedule()});
  assert.deepEqual(await analysisData(loader, 'figures', []), ['f1']);
  assert.equal(await analysisData(loader, 'figures', 'current-state'), 'current-state');
  assert.equal(calls.figures, 1);
  const failing = createAnalysisLoader({loaders: {references: async () => { throw new Error('down'); }}, schedule: manualSchedule()});
  assert.deepEqual(await analysisData(failing, 'references', {items: []}), {items: []});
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

test('the reader no longer requests figures or references when it mounts', () => {
  const source = readFileSync(new URL('../web/src/main.jsx', import.meta.url), 'utf8');
  const mount = source.split('\n').find(line => line.includes('loadNotes().catch') && line.includes('/chats'));
  assert.ok(mount, 'mount effect found');
  assert.ok(!/loadFigures|references/.test(mount), mount);
  assert.match(source, /analysis\.current\?\.afterReady\(\)/);
});
