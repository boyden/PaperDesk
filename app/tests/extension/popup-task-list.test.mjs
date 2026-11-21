// The popup's one task list (PD-EXT-002 r21) and its compact rows (r23): each task id shows once in every state, two
// different tasks with the same name both stay, state changes happen in the same row, and the popup source draws one
// list with no empty "Recent tasks" card.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {allTasks, homeList, NAME_MIN, popupLayout, rowView, uniqueTasks} from '../../extension/lib/popup-model.js';
import {createTask, move, save, settle} from '../../extension/lib/tasks.js';
import {reasonText, statusText} from '../../extension/lib/labels.js';
import {t} from '../../extension/lib/i18n.js';

const URL_A = 'https://journal.example/content/showPdf.pdf';
const candidate = (id, url, extra = {}) => createTask({url, source: 'response', filename: 'showPdf.pdf', ...extra}, {id, now: Number(id.replace(/\D/g, '')) || 1});
const ids = rows => rows.map(task => task.id);
const once = (rows, id) => rows.filter(task => task.id === id).length;

test('one task shows exactly once while it goes discovered → queued → fetching → importing → imported, also when the last check found it', () => {
  const old = [1, 2, 3].map(n => ({...candidate('old' + n, `https://journal.example/${n}.pdf`), status: 'imported', paper: {id: 'p' + n, short_id: 'abcdef'}, updated: n}));
  let task = candidate('t10', URL_A);
  const steps = [task];
  task = save(task, ['folder-a'], 20); steps.push(task);
  task = move(task, 'fetching', {}, 21); steps.push(task);
  task = move(task, 'importing', {}, 22); steps.push(task);
  task = settle(task, {status: 'imported', paper: {id: 'p10', short_id: 'ghijkl', title: 'A Paper'}}, 23); steps.push(task);
  for (const step of steps) {
    for (const urls of [[], [URL_A]]) {
      const {rows} = homeList([step, ...old], urls);
      assert.equal(once(rows, 't10'), 1, `${step.status} (check urls: ${urls.length}) shows once`);
      assert.equal(once(allTasks([step, ...old]), 't10'), 1);
    }
  }
  // The same id copied twice in storage (never expected) still draws one row.
  assert.deepEqual(ids(uniqueTasks([steps[3], steps[3], ...old])), ['t10', 'old1', 'old2', 'old3']);
  // A just-saved task is the newest activity, so it stays on the home page right under the candidates.
  assert.deepEqual(ids(homeList([candidate('t30', 'https://x.example/b.pdf'), steps[1], ...old]).rows).slice(0, 2), ['t30', 't10']);
});

test('the row changes in place: save + folder + ignore, then cancel, then no cancel while importing, then the library entry', () => {
  let task = candidate('t1', URL_A);
  assert.deepEqual(rowView(task), {id: 't1', folder: 'choose', actions: ['start'], dismiss: 'ignore', progress: false, pending: false, opens: false});
  task = save(task, [], 2);
  assert.deepEqual([rowView(task).folder, rowView(task).actions, rowView(task).dismiss, rowView(task).progress], [null, [], 'cancel', false]);
  task = move(task, 'fetching', {}, 3);
  assert.deepEqual([rowView(task).dismiss, rowView(task).progress], ['cancel', true]);
  task = move(task, 'importing', {}, 4);
  assert.deepEqual([rowView(task).dismiss, rowView(task).progress, rowView(task).actions], [null, true, []], 'already sent: no cancel offered');
  task = settle(task, {status: 'imported', paper: {id: 'p1', short_id: 'abcdef', title: 'A Paper'}}, 5);
  assert.deepEqual(rowView(task), {id: 't1', folder: 'add', actions: ['update'], dismiss: null, progress: false, pending: false, opens: true}, 'in the library: folder and "检查更新" (r25)');
  assert.equal(statusText(task), t('成功'));
});

test('a failed save keeps its reason and offers retry (with the folder choice) in the same row; a pending decision opens below it', () => {
  const failed = move(save(candidate('t1', URL_A), ['a'], 2), 'failed', {reason: 'forbidden', detail: '403'}, 3);
  assert.deepEqual([rowView(failed).folder, rowView(failed).actions, rowView(failed).dismiss], ['choose', ['retry'], null]);
  assert.match(reasonText(failed), /403/);
  assert.deepEqual(failed.folders, ['a'], 'the chosen folders stay for the retry');
  const {rows} = homeList([failed, ...[2, 3, 4].map(n => ({...candidate('x' + n, `https://x.example/${n}.pdf`), status: 'imported', updated: 1}))]);
  assert.equal(rows[0].id, 't1', 'the newest failure is on the home page with its reason');
  const pending = {...failed, status: 'pending', pending: {kind: 'same_title', title: 'A', papers: [{id: 'p', title: 'A', has_pdf: true}]}};
  assert.deepEqual([rowView(pending).pending, rowView(pending).actions, rowView(pending).dismiss], [true, [], null]);
  assert.equal(rowView({...failed, retryable: false}).folder, null, 'no retry, no folder choice');
});

test('two different tasks with the same file name and title both stay, each with its own row', () => {
  const a = candidate('t1', URL_A, {title: 'Same title'});
  const b = candidate('t2', 'https://mirror.example/content/showPdf.pdf', {title: 'Same title'});
  const importing = move(move(save(b, [], 3), 'fetching', {}, 4), 'importing', {}, 5);
  for (const list of [[a, b], [a, importing], [importing, a]]) {
    const {rows} = homeList(list, [URL_A]);
    assert.deepEqual(ids(rows).sort(), ['t1', 't2']);
    assert.deepEqual(ids(allTasks(list)).sort(), ['t1', 't2']);
  }
});

test('nothing unsaved or failed is dropped: every candidate, pending, running and checked task stays beyond the three recent rows', () => {
  const finished = n => ({...candidate('f' + n, `https://x.example/f${n}.pdf`), status: 'imported', updated: 100 + n});
  const list = [
    candidate('c1', 'https://x.example/c1.pdf'), candidate('c2', 'https://x.example/c2.pdf'),
    {...candidate('p1', 'https://x.example/p1.pdf'), status: 'pending', pending: {kind: 'title', papers: []}, updated: 1},
    {...candidate('q1', 'https://x.example/q1.pdf'), status: 'queued', updated: 2},
    {...candidate('k1', 'https://x.example/k1.pdf'), status: 'failed', reason: 'network', updated: 3},
    finished(1), finished(2), finished(3), finished(4),
  ];
  const {rows, hidden} = homeList(list, ['https://x.example/k1.pdf']);
  for (const id of ['c1', 'c2', 'p1', 'q1', 'k1']) assert.equal(once(rows, id), 1, id);
  assert.equal(rows.length + hidden, list.length);
  assert.deepEqual(ids(rows).slice(0, 3), ['c2', 'c1', 'p1'], 'candidates first, then decisions');
});

test('compact row widths at 320 px: name, folder, short 保存 and ✕ fit on one line; long buttons move under the name', () => {
  const layout = popupLayout();
  assert.equal(layout.actionsBesideName(28 + 4 + 48 + 4 + 28), true, 'folder + 保存/Save + ✕ beside the name');
  assert.equal(layout.actionsBesideName(28 + 4 + 140), false, '"Allow <host> and retry" wraps under the name');
  assert.equal(NAME_MIN, 140);
});

test('popup source: one list, no empty Recent tasks card, short save with its full accessible name, accessible ✕', () => {
  const src = readFileSync(new URL('../../extension/popup.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../../extension/popup.css', import.meta.url), 'utf8');
  const i18n = readFileSync(new URL('../../extension/lib/i18n.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /function (resultsCard|recentCard|resultRow|candidateRow|pickerNode|choiceNode)\b/, 'no second list or in-row picker');
  assert.doesNotMatch(src, /t\('最近任务'\)/, 'no Recent tasks heading or empty card');
  const list = src.slice(src.indexOf('function taskList('), src.indexOf('function connectCard('));
  assert.match(list, /if \(!tasks\.length\) return el\('p', \{class: 'empty'\}, t\('暂无最近的 PDF'\)\)/, 'nothing at all: one short line (r26)');
  assert.match(src, /M\.homeList\(view\.tasks, check\.urls\)/);
  assert.match(src, /'aria-label': t\('保存到文献库'\)[^)]*\)[^\n]*t\('保存'\)/);
  assert.match(src, /const DISMISS = \{ignore: '忽略', cancel: '取消导入', stopCheck: '取消检查'\}/);
  assert.match(src, /class: 'icon dismiss'[^\n]*'aria-label': t\(DISMISS\[rv\.dismiss\]\)/);
  assert.doesNotMatch(src, /t\('未选文件夹，将保存到未分类'\)/, 'no constant 未分类 explanation on the row');
  assert.match(i18n, /'保存': 'Save'/);
  assert.match(i18n, /'取消导入': 'Cancel import'/);
  assert.match(css, /\.name\{[^}]*text-overflow:ellipsis[^}]*white-space:nowrap/, 'one-line name, full name on hover');
});
