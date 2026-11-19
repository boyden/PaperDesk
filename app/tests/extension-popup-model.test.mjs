// Popup/task-list decisions (PD-EXT-002): which tasks the home shows, which buttons a row offers, site state.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  allTasks, connectionActions, connectionView, currentPattern, extensionSettingsUrl, SETTINGS_SECTIONS, currentSite, hasFinished, hiddenCount, opensPaper, pendingCandidates, permissionTarget, recentTasks, taskActions,
} from '../extension/lib/popup-model.js';
import {reasonText} from '../extension/lib/labels.js';

const task = (id, status, extra = {}) => ({id, status, url: `https://allowed.example/${id}.pdf`, filename: id + '.pdf', created: Number(id.replace(/\D/g, '')) || 0, reason: '', paper: null, ...extra});

test('home shows the newest three tasks; the rest wait behind "查看全部"; page candidates are listed apart', () => {
  const tasks = [task('t1', 'imported'), task('t5', 'queued'), task('t3', 'failed'), task('t2', 'existing'), task('t4', 'fetching'), task('t9', 'discovered')];
  assert.deepEqual(recentTasks(tasks).map(item => item.id), ['t5', 't4', 't3']);
  assert.equal(hiddenCount(tasks), 2);
  assert.deepEqual(allTasks(tasks).map(item => item.id), ['t5', 't4', 't3', 't2', 't1']);
  assert.deepEqual(pendingCandidates(tasks).map(item => item.id), ['t9']);
  assert.deepEqual(recentTasks([]), []);
  assert.equal(hiddenCount(tasks.slice(0, 2)), 0);
  assert.equal(hasFinished([task('t1', 'queued')]), false);
  assert.equal(hasFinished([task('t1', 'cancelled')]), true);
});

test('row actions: retry on failed, cancel on queued/fetching, import on candidates, nothing on success; success opens the paper', () => {
  assert.deepEqual(taskActions(task('a', 'discovered')), ['start', 'cancel']);
  assert.deepEqual(taskActions(task('a', 'queued')), ['cancel']);
  assert.deepEqual(taskActions(task('a', 'fetching')), ['cancel']);
  assert.deepEqual(taskActions(task('a', 'importing')), []);
  assert.deepEqual(taskActions(task('a', 'failed', {reason: 'network'})), ['retry']);
  assert.deepEqual(taskActions(task('a', 'failed', {reason: 'generated', retryable: false})), []);
  assert.deepEqual(taskActions(task('a', 'imported')), []);
  assert.equal(opensPaper(task('a', 'imported', {paper: {short_id: 'abc'}})), true);
  assert.equal(opensPaper(task('a', 'existing', {paper: {short_id: 'abc'}})), true);
  assert.equal(opensPaper(task('a', 'failed', {paper: {short_id: 'abc'}})), false);
  assert.equal(opensPaper(task('a', 'imported')), false);
});

test('a PDF on an unauthorized host names that host, offers authorizing exactly it, then retry', () => {
  const failed = task('x', 'failed', {reason: 'no_permission', url: 'https://cdn.other.example:8443/files/x.pdf'});
  assert.deepEqual(permissionTarget(failed), {host: 'cdn.other.example:8443', pattern: 'https://cdn.other.example/*'});
  assert.deepEqual(taskActions(failed), ['allow', 'retry']);
  assert.match(reasonText(failed), /cdn\.other\.example:8443/);
  assert.equal(permissionTarget(task('x', 'failed', {reason: 'network'})), null);
  assert.equal(permissionTarget(task('x', 'queued', {reason: 'no_permission'})), null);
});

test('connection view: four states named 已连接 / 未连接 / 暂时无法连接 / 连接已撤销', () => {
  assert.deepEqual([connectionView(null), connectionView({paired: false})].map(v => [v.key, v.text]), [['unpaired', '未连接'], ['unpaired', '未连接']]);
  assert.deepEqual([connectionView({paired: true, status: 'revoked'}), connectionView({paired: true, status: 'unpaired'})].map(v => [v.key, v.text]),
    [['lost', '连接已撤销'], ['lost', '连接已撤销']]);
  assert.deepEqual(connectionView({paired: true, status: 'offline'}), {key: 'offline', text: '暂时无法连接', kind: 'warn'});
  assert.deepEqual(connectionView({paired: true, status: 'ok'}), {key: 'ok', text: '已连接', kind: 'ok'});
});

test('settings sections and connection actions: manage when paired (even unreachable), connect when not', () => {
  assert.deepEqual(SETTINGS_SECTIONS.map(section => section.title), ['导入', '站点', 'PaperDesk 连接', '关于']);
  for (const status of ['ok', 'offline']) {
    const actions = connectionActions({paired: true, status});
    assert.equal(actions.primary, 'manage', status + ' is not treated as disconnected');
    assert.deepEqual(actions.more, ['change', 'disconnect']);
  }
  for (const connection of [null, {paired: false}, {paired: true, status: 'revoked'}]) {
    assert.deepEqual(connectionActions(connection).primary, 'connect');
    assert.deepEqual(connectionActions(connection).more, []);
  }
  assert.equal(extensionSettingsUrl('http://127.0.0.1:8421'), 'http://127.0.0.1:8421/?view=settings&section=extension');
});

test('current site: one action that depends on the browser permission; restricted and own pages have none', () => {
  const connection = {paired: true, server: 'http://127.0.0.1:8421', status: 'ok'};
  assert.deepEqual(currentSite({url: 'https://www.nature.com/articles/x'}, connection, 'denied'), {host: 'www.nature.com', kind: 'denied', action: 'allow'});
  assert.deepEqual(currentSite({url: 'https://www.nature.com/articles/x'}, connection, 'allowed'), {host: 'www.nature.com', kind: 'allowed', action: 'allowed'});
  assert.equal(currentSite({url: 'chrome://extensions'}, connection, 'denied').kind, 'restricted');
  assert.equal(currentSite({}, connection, 'denied').kind, 'restricted');
  assert.equal(currentSite({url: 'http://localhost:8421/papers/1'}, connection, 'denied').kind, 'own');
  assert.equal(currentSite({url: 'http://127.0.0.1:9000/x'}, null, 'denied').action, 'allowed');
  assert.equal(currentPattern({url: 'https://www.nature.com/articles/x'}), 'https://www.nature.com/*');
  assert.equal(currentPattern({url: 'chrome://extensions'}), '');
});
