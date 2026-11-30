// Popup/task-list decisions (PD-EXT-002): which tasks the home shows, which buttons a row offers, site state.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  allTasks, connectionActions, connectionAddress, connectionView, showsSiteRow, choiceSummary, currentPattern, extensionSettingsUrl, SETTINGS_SECTIONS, currentSite, canAddFolders, checkOutcome, displayName, hasFinished, homeList, opensPaper, pendingChoices, permissionTarget, taskActions, toConfirm,
} from '../../extension/lib/popup-model.js';
import {t} from '../../extension/lib/i18n.js';
import {candidateByline, pendingText, reasonText} from '../../extension/lib/labels.js';

const task = (id, status, extra = {}) => ({id, status, url: `https://allowed.example/${id}.pdf`, filename: id + '.pdf', created: Number(id.replace(/\D/g, '')) || 0, reason: '', paper: null, ...extra});

test('home: unsaved candidates first, then the newest three other tasks; the rest wait behind "查看全部"', () => {
  const tasks = [task('t1', 'imported'), task('t5', 'failed'), task('t3', 'failed'), task('t2', 'existing'), task('t4', 'cancelled'), task('t9', 'discovered')];
  assert.deepEqual(homeList(tasks).rows.map(item => item.id), ['t9', 't5', 't4', 't3']);
  assert.equal(homeList(tasks).hidden, 2);
  assert.deepEqual(allTasks(tasks).map(item => item.id), ['t9', 't5', 't4', 't3', 't2', 't1'], 'the full list has every task once, candidates first');
  assert.deepEqual(homeList([]), {rows: [], hidden: 0});
  assert.equal(homeList(tasks.slice(0, 2)).hidden, 0);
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
  assert.deepEqual(taskActions(task('a', 'deleted')), ['reimport']);
  assert.deepEqual(taskActions(task('a', 'existing', {presence: 'unknown'})), ['verify']);
  assert.equal(opensPaper(task('a', 'imported', {paper: {id:'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'}})), true);
  assert.equal(opensPaper(task('a', 'existing', {paper: {id:'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'}})), true);
  assert.equal(opensPaper(task('a', 'failed', {paper: {id:'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'}})), false);
  assert.equal(opensPaper(task('a', 'imported')), false);
});

test('check this page: found PDFs are rows (waiting, or already in the library by URL) with no notice; otherwise one short line', () => {
  const tasks = [task('t1', 'imported', {paper: {id: 1,  title: 'Deep Paper'}}), task('t2', 'discovered', {title: 'Declared Title'}), task('t3', 'failed')];
  const found = checkOutcome({found: 2, added: 1, urls: ['https://allowed.example/t1.pdf', 'https://allowed.example/t2.pdf'], reason: ''});
  assert.deepEqual([found.status, found.message], ['found', '']);
  assert.deepEqual(homeList(tasks, found.urls).rows.map(item => item.id), ['t2', 't3', 't1']);
  assert.deepEqual(homeList(tasks, found.urls).rows.map(displayName), ['Declared Title', 't3.pdf', 'Deep Paper']);
  assert.equal(displayName(task('x', 'discovered', {filename: 'document.pdf'})), 'PDF');
  assert.equal(displayName(task('x', 'discovered')), 'x.pdf');
  assert.deepEqual([checkOutcome({found: 0, reason: 'none'}).message, checkOutcome({found: 0, reason: 'none'}).urls], ['未发现 PDF', []]);
  assert.deepEqual(checkOutcome({found: 0, reason: 'restricted'}), {status: 'failed', urls: [], message: '此页面无法检查', detail: 'restricted'});
  for (const result of [{found: 0, reason: 'unreadable'}, undefined, {reason: 'error', detail: 'Receiving end does not exist'}]) {
    const outcome = checkOutcome(result);
    assert.equal(outcome.message, '无法读取此页，请刷新后重试。');
    assert.doesNotMatch(outcome.message, /unreadable|error|Receiving/);
  }
  assert.equal(checkOutcome({reason: 'error', detail: 'Receiving end does not exist'}).detail, 'Receiving end does not exist');
});

test('every finished paper with a paper_id has a folder button, on the home rows as in the full list', () => {
  const recent = homeList([task('t1', 'imported', {paper: {id: 1}}), task('t2', 'existing', {paper: {id: 2}}), task('t3', 'imported', {paper: {id: 3}})]).rows;
  assert.deepEqual(recent.map(canAddFolders), [true, true, true]);
  assert.equal(canAddFolders(task('a', 'imported')), false, 'no paper_id, no button');
  for (const status of ['discovered', 'queued', 'fetching', 'importing', 'failed', 'cancelled']) assert.equal(canAddFolders(task('a', status, {paper: {id: 1}})), false);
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

test('settings sections and connection actions: one row with manage and the ⋯ menu when paired (even unreachable), connect when not', () => {
  assert.deepEqual(SETTINGS_SECTIONS.map(section => section.title), ['导入', '站点', 'PaperDesk 连接', '关于']);
  for (const status of ['ok', 'offline']) {
    const actions = connectionActions({paired: true, status});
    assert.equal(actions.primary, 'manage', status + ' is not treated as disconnected');
    assert.deepEqual(actions.menu, ['change', 'disconnect'], 'change connection first, then disconnect (PD-EXT-002 r19)');
  }
  for (const connection of [null, {paired: false}, {paired: true, status: 'revoked'}]) {
    assert.deepEqual(connectionActions(connection).primary, 'connect');
    assert.deepEqual(connectionActions(connection).menu, []);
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

test('restricted browser page: short state in the site row and one full explanation line, no truncation (PD-EXT-002 r13)',async()=>{
  const {readFileSync}=await import('node:fs');
  const src=readFileSync(new URL('../../extension/popup.js',import.meta.url),'utf8');
  const i18n=readFileSync(new URL('../../extension/lib/i18n.js',import.meta.url),'utf8');
  const card=src.slice(src.indexOf('function siteCard()'),src.indexOf('async function runCheck'));
  assert.match(card,/if \(site\.kind === 'restricted'\) return el\('section'/);
  assert.match(card,/t\('受浏览器限制'\)/);
  assert.match(card,/el\('p', \{class: 'fine'\}, t\('扩展不能读取浏览器自带页面。/);
  assert.doesNotMatch(card,/浏览器受限页面，扩展无法读取/);
  assert.match(i18n,/'此页面': 'This page'/);
  assert.doesNotMatch(i18n,/浏览器受限页面/);
});

test('pending decisions stay on the home page and offer only the allowed choices (PD-EXT-001 r15)', () => {
  const one = {kind: 'same_title', title: 'Same', papers: [{id: 'a', title: 'Same', authors: ['X', 'Y', 'Z'], more_authors: true, year: '2020', has_pdf: true, revision: 'r'}]};
  const old = task('t1', 'pending', {pending: one});
  const tasks = [old, task('t5', 'imported'), task('t4', 'existing'), task('t3', 'failed'), task('t2', 'queued')];
  assert.deepEqual(homeList(tasks).rows.map(item => item.id), ['t1', 't5', 't2'], 'pending first; a task in progress is never cut');
  assert.equal(homeList(tasks).hidden, 2);
  assert.deepEqual(toConfirm(tasks), ['t1', 't5', 't4']);
  assert.deepEqual(taskActions(old), []);
  assert.deepEqual(pendingChoices(old), {target: one.papers[0], actions: ['replace', 'keep']});
  const noPdf = {...one, papers: [{...one.papers[0], has_pdf: false}]};
  assert.deepEqual(pendingChoices(task('t1', 'pending', {pending: noPdf})).actions, ['attach', 'keep']);
  const two = {...one, papers: [one.papers[0], {...one.papers[0], id: 'b'}]};
  assert.deepEqual(pendingChoices(task('t1', 'pending', {pending: two})), {target: null, actions: ['choose', 'keep']}, 'never picked automatically');
  assert.equal(pendingChoices(task('t1', 'pending', {pending: two}), 'b').target.id, 'b');
  assert.deepEqual(pendingChoices(task('t1', 'pending', {pending: {...one, papers: []}})).actions, ['import', 'keep']);
  assert.deepEqual(pendingChoices(task('t1', 'pending', {pending: {kind: 'title', reason: 'no_title', suggestion: '', alternatives: [], papers: []}})).actions, ['check', 'cancel']);
  assert.deepEqual(pendingChoices(task('t1', 'imported')).actions, []);
  assert.equal(candidateByline(one.papers[0]), 'X, Y, Z ' + t('等') + ' · 2020');
  assert.equal(pendingText(old).heading, t('文献已在库'));
  assert.equal(pendingText(task('t1', 'pending', {pending: two})).heading, t('有 {0} 篇同标题文献，请选择一篇', 2));
  assert.equal(pendingText(task('t1', 'pending', {pending: {...one, changed: true}, error: 'offline'})).error, t('PaperDesk未运行或无法连接，选择未提交，可重试。'));
  const replaced = task('t1', 'replaced', {paper: {id: 'a',  title: 'Same'}});
  assert.equal(canAddFolders(replaced), true);
  assert.equal(opensPaper(replaced), true);
});

test('r17: the connected address is the paired service origin, never shown unpaired; PaperDesk\'s own page has no site row', () => {
  assert.equal(connectionAddress({paired: true, status: 'ok', server: 'http://127.0.0.1:8421'}), 'http://127.0.0.1:8421');
  assert.equal(connectionAddress({paired: true, status: 'offline', server: 'http://localhost:8421'}), 'http://localhost:8421');
  for (const connection of [null, {paired: false, server: 'http://127.0.0.1:8421'}, {paired: true, status: 'revoked', server: 'http://127.0.0.1:8421'}]) {
    assert.equal(connectionAddress(connection), '');
  }
  const connection = {paired: true, server: 'http://127.0.0.1:8421', status: 'ok'};
  assert.equal(showsSiteRow(currentSite({url: 'http://127.0.0.1:8421/papers/abcdef'}, connection, 'denied')), false);
  for (const url of ['https://www.nature.com/articles/x', 'chrome://extensions', 'http://127.0.0.1:9000/x']) {
    assert.equal(showsSiteRow(currentSite({url}, connection, 'denied')), true, url);
  }
});

test('r17/r19 popup source: own page row removed, status tooltip on hover and focus, one connection row with a ⋯ menu', async () => {
  const {readFileSync} = await import('node:fs');
  const src = readFileSync(new URL('../../extension/popup.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../../extension/popup.css', import.meta.url), 'utf8');
  const i18n = readFileSync(new URL('../../extension/lib/i18n.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /PaperDesk本身/);
  assert.match(src, /if \(!M\.showsSiteRow\(site\)\) return null;/);
  const chip = src.slice(src.indexOf('function statusChip('), src.indexOf('function renderTop('));
  assert.match(chip, /tabindex: address \? '0' : null/);
  assert.match(chip, /'aria-describedby'/);
  assert.match(chip, /'data-tip': address/);
  assert.match(css, /\.chip\[data-tip\]:hover::after/);
  assert.match(css, /\.chip\[data-tip\]:focus::after/);
  const card = src.slice(src.indexOf('function connectionCard()'), src.indexOf('function aboutCard()'));
  assert.doesNotMatch(card, /el\('details'|t\('更多'\)/, 'no separate More expansion row');
  assert.match(card, /'aria-haspopup': 'menu'/);
  assert.match(card, /role: 'menuitem'/);
  assert.match(card, /event\.key === 'Escape'/);
  assert.match(card, /t\('管理'\)/);
  assert.match(i18n, /'管理': 'Manage'/);
  assert.doesNotMatch(src + i18n, /发现PDF后自动导入|setAutoImport|autoImport/);
});

test('r18: the folder choice summary lists the chosen paths; none means 未分类', () => {
  const rows = [{id: 'a', path: 'A'}, {id: 'b', path: 'A / B'}];
  assert.equal(choiceSummary(rows, ['b', 'a']), 'A / B、A');
  assert.equal(choiceSummary(rows, ['gone']), '');
  assert.equal(choiceSummary(rows, []), '');
});
