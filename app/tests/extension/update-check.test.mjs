// "检查更新" on a row in the library (PD-EXT-001 同一网址再次检查更新, HOF-20261119-001 r25), the popup's empty state
// (PD-EXT-002 r26) and the row language (r24): which rows offer the check, the fresh request it starts, its outcome
// labels, that it never starts twice, keep/cancel giving the row back, and every Chinese UI string having English.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {cancel, canCheckUpdate, checkUpdate, createTask, move, resolved, save, settle} from '../../extension/lib/tasks.js';
import {folderMode, pendingChoices, rowView, taskActions} from '../../extension/lib/popup-model.js';
import {pendingText, reasonText, statusText} from '../../extension/lib/labels.js';
import {t} from '../../extension/lib/i18n.js';

const URL_A = 'https://www.cell.com/cancer-cell/pdf/S1535-6108(26)00471-X.pdf';
const PAGE = 'https://www.cell.com/cancer-cell/fulltext/S1535-6108(26)00471-X';
const inLibrary = (status = 'existing', extra = {}) => {
  let task = createTask({url: URL_A, source: 'page', filename: 'PIIS153561082600471X.pdf', title: 'A Cell Paper', venue: 'Cancer Cell', pageUrl: PAGE}, {id: 'req-old-0001', now: 1});
  task = move(save(task, ['f1'], 2), 'fetching', {}, 3);
  task = move(task, 'importing', {}, 4);
  return {...settle(task, {status, paper: {id: 'p1', short_id: 'abcdef', title: 'A Cell Paper'}}, 5), ...extra};
};
const pendingResult = (titleMatch = 'same', papers = [{id: 'p1', short_id: 'abcdef', title: 'A Cell Paper', has_pdf: true, revision: 'r'}]) =>
  ({status: 'pending', pending: {kind: 'same_title', title: 'A Cell Paper', papers, update_of: 'p1', title_match: titleMatch}});

test('only a confirmed library row with a web URL offers "检查更新"', () => {
  for (const status of ['imported', 'existing', 'replaced', 'attached']) {
    assert.equal(canCheckUpdate(inLibrary(status)), true, status);
    assert.ok(taskActions(inLibrary(status)).includes('update'));
  }
  assert.equal(canCheckUpdate(inLibrary('existing', {presence: 'unknown'})), false, 'not while presence cannot be confirmed');
  assert.equal(canCheckUpdate(inLibrary('existing', {paper: null})), false, 'no paper id');
  assert.equal(canCheckUpdate(inLibrary('existing', {url: 'blob:https://x/1'})), false, 'not a fetchable URL');
  assert.equal(canCheckUpdate(createTask({url: URL_A, source: 'response'}, {id: 'req-new-0001'})), false, 'a candidate saves, it does not check');
  assert.deepEqual(taskActions(inLibrary('existing', {presence: 'unknown'})), ['verify']);
});

test('the check is a fresh request for the same URL, page, title and venue, without folders; a second start does nothing', () => {
  const old = inLibrary();
  const {tasks, added} = checkUpdate([old], old.id, {newId: 'req-chk-0001', now: 10});
  assert.notEqual(added.id, old.id);
  assert.deepEqual([added.id, added.status, added.url, added.pageUrl, added.title, added.venue, added.source, added.folders],
    ['req-chk-0001', 'queued', URL_A, PAGE, 'A Cell Paper', 'Cancer Cell', 'page', []]);
  assert.equal(added.update.of, 'p1');
  assert.equal(added.update.previous.id, old.id, 'the row it replaced is kept for keep/cancel');
  assert.deepEqual(tasks.map(task => task.id), ['req-chk-0001'], 'one row: the check takes the row’s place');
  assert.equal(added.reconcile, false);
  // Repeated clicks: the old id is no longer listed, the running check cannot be checked again.
  assert.equal(checkUpdate(tasks, old.id, {newId: 'req-chk-0002'}).added, null);
  assert.equal(checkUpdate(tasks, added.id, {newId: 'req-chk-0003'}).added, null);
  assert.equal(canCheckUpdate(added), false);
  assert.equal(statusText(added), t('正在检查更新'));
  assert.deepEqual([rowView(added).actions, rowView(added).dismiss, folderMode(added)], [[], 'stopCheck', null], 'no folder change, ✕ = cancel check');
});

test('identical bytes kept on a check settle as "文件相同" on that paper and the row can be checked again', () => {
  const {added} = checkUpdate([inLibrary()], 'req-old-0001', {newId: 'req-chk-0001'});
  // PaperDesk offers Replace / Keep for the identical file; Keep answers `existing` for that paper.
  const waiting = settle(move(move(added, 'fetching'), 'importing'), {status: 'pending', pending: {...pendingResult().pending, same_file: true}});
  assert.equal(waiting.pending.sameFile, true);
  const done = resolved(waiting, {status: 'existing', paper: {id: 'p1', short_id: 'abcdef', title: 'A Cell Paper'}}, 'keep');
  assert.equal(statusText(done), t('文件相同'));
  assert.deepEqual(done.update, {of: 'p1'}, 'the replaced row is no longer needed');
  assert.equal(canCheckUpdate(done), true);
  assert.equal(folderMode(done), 'add');
  // The same bytes belonging to another paper are "已在文献库" for that paper, never "文件相同".
  const other = settle(move(move(added, 'fetching'), 'importing'), {status: 'existing', paper: {id: 'p9', short_id: 'zzzzzz', title: 'Other'}});
  assert.equal(statusText(other), t('已在文献库'));
});

test('changed bytes ask Replace / Keep for that paper; keep and cancel give the row back; a vanished paper leaves keep only', () => {
  const old = inLibrary();
  const {added} = checkUpdate([old], old.id, {newId: 'req-chk-0001'});
  const importing = move(move(added, 'fetching'), 'importing');
  const waiting = settle(importing, pendingResult());
  assert.equal(waiting.status, 'pending');
  assert.deepEqual(pendingChoices(waiting), {target: waiting.pending.papers[0], actions: ['replace', 'keep']});
  assert.equal(pendingText(waiting).titleNote, '');
  // Title differs or unreadable: still that paper, with the note.
  const differs = settle(importing, pendingResult('differs'));
  assert.equal(pendingText(differs).titleNote, t('PDF 标题与库中文献标题不同，请确认是同一篇后再替换。'));
  assert.deepEqual(pendingChoices(differs).actions, ['replace', 'keep']);
  assert.equal(pendingText(settle(importing, pendingResult('unknown'))).titleNote, t('未能识别 PDF 的标题，请确认是同一篇后再替换。'));
  // The paper was deleted meanwhile: never "import as new".
  const gone = settle(importing, pendingResult('same', []));
  assert.deepEqual(pendingChoices(gone).actions, ['keep']);
  // Keep: the old row with its id, status and folders' paper, plus a note.
  const kept = resolved(waiting, {status: 'discarded'}, 'keep');
  assert.deepEqual([kept.id, kept.status, kept.paper.id, kept.updateNote], [old.id, 'existing', 'p1', 'kept']);
  assert.equal(reasonText(kept), t('已保留文献库中的版本，未替换。'));
  assert.equal(canCheckUpdate(kept), true);
  // Replace confirmed by the user: replaced, on that paper.
  const replaced = resolved(waiting, {status: 'replaced', paper: {id: 'p1', short_id: 'abcdef', title: 'A Cell Paper'}}, 'replace');
  assert.deepEqual([replaced.status, replaced.paper.id, replaced.update], ['replaced', 'p1', {of: 'p1'}]);
  // Cancel while queued/fetching, or ✕ on a failed check: the row comes back; retry keeps it a check.
  assert.equal(cancel(added).id, old.id);
  assert.equal(cancel(move(added, 'fetching')).status, 'existing');
  const failed = move(move(added, 'fetching'), 'failed', {reason: 'forbidden', detail: '403'});
  assert.deepEqual([rowView(failed).actions, rowView(failed).dismiss, folderMode(failed)], [['retry'], 'stopCheck', null]);
  assert.equal(cancel(failed).id, old.id);
  const again = save(failed, []);
  assert.deepEqual([again.status, again.update.of, again.folders], ['queued', 'p1', []]);
  // An ordinary candidate's ✕ still just cancels.
  assert.equal(cancel(createTask({url: URL_A, source: 'response'}, {id: 'req-new-0001'})).status, 'cancelled');
});

test('identical bytes (the user always gets Replace): "与库中文件相同" with Replace PDF / Keep existing; each choice settles the row', () => {
  const sameFile = (extra = {}) => ({status: 'pending', pending: {kind: 'same_title', title: 'A Cell Paper', same_file: true,
    papers: [{id: 'p1', short_id: 'abcdef', title: 'A Cell Paper', authors: ['A. Author'], year: '2026', has_pdf: true, revision: 'r1'}], ...extra}});
  let task = createTask({url: URL_A, source: 'page', filename: 'PIIS153561082600471X.pdf', title: 'A Cell Paper', pageUrl: PAGE}, {id: 'req-same-0001', now: 1});
  task = move(move(save(task, ['f1'], 2), 'fetching', {}, 3), 'importing', {}, 4);
  const waiting = settle(task, sameFile());
  assert.deepEqual([waiting.status, waiting.pending.sameFile, waiting.pending.update], ['pending', true, false]);
  assert.equal(statusText(waiting), t('待处理'));
  const text = pendingText(waiting);
  assert.deepEqual([text.heading, text.detail, text.changed, text.titleNote],
    [t('与库中文件相同'), t('替换不会改动 PDF 内容和笔记，只把来源更新为此网页；不替换则保持原样。'), '', '']);
  assert.deepEqual(pendingChoices(waiting), {target: waiting.pending.papers[0], actions: ['replace', 'keep']}, 'no import, no title step');
  assert.equal(rowView(waiting).pending, true);
  assert.equal(pendingText(settle(task, sameFile({changed: true}))).changed, t('文献库中的文献已变化，请重新确认。'));
  // Replace PDF: PaperDesk records `replaced` without writing bytes; the row says so.
  const replaced = resolved(waiting, {status: 'replaced', paper: {id: 'p1', short_id: 'abcdef', title: 'A Cell Paper'}}, 'replace');
  assert.deepEqual([replaced.status, replaced.identical, replaced.pending], ['replaced', true, null]);
  assert.equal(statusText(replaced), t('已替换 PDF'));
  assert.equal(reasonText(replaced), t('与库中文件相同：PDF 内容和笔记未改动，来源已更新为此网页。'));
  // Keep existing: "已在文献库" as before (PaperDesk answers `existing`), and the row offers folders and a check.
  const kept = resolved(waiting, {status: 'existing', paper: {id: 'p1', short_id: 'abcdef', title: 'A Cell Paper'}}, 'keep');
  assert.deepEqual([kept.status, kept.identical, statusText(kept), reasonText(kept)], ['existing', undefined, t('已在文献库'), '']);
  assert.deepEqual([folderMode(kept), canCheckUpdate(kept)], ['add', true]);
  // A different-bytes replace is never marked identical.
  const normal = resolved(settle(task, {status: 'pending', pending: {kind: 'same_title', title: 'A Cell Paper', papers: sameFile().pending.papers}}),
    {status: 'replaced', paper: {id: 'p1', short_id: 'abcdef', title: 'A Cell Paper'}}, 'replace');
  assert.equal(normal.identical, undefined);
  // The owning paper vanished: import (PaperDesk fetches and judges it again) or keep; an update check keeps only keep.
  const gone = settle(task, sameFile({papers: []}));
  assert.deepEqual([pendingText(gone).heading, pendingChoices(gone).actions], [t('文献库中的这篇文献已不存在'), ['import', 'keep']]);
  assert.equal(resolved(gone, {status: 'unknown'}, 'import').status, 'queued');
  assert.deepEqual(pendingChoices(settle(task, sameFile({papers: [], update_of: 'p1'}))).actions, ['keep']);
  // The popup does not repeat the PDF title above the one paper of a same-file wait.
  const src = readFileSync(new URL('../../extension/popup.js', import.meta.url), 'utf8');
  assert.match(src, /if \(!p\.update && !p\.sameFile\) box\.append\(el\('p', \{class: 'cand-title'/);
});

test('popup: the check is a compact icon with its accessible name; one short empty line; worker sends update_of without folders', () => {
  const src = readFileSync(new URL('../../extension/popup.js', import.meta.url), 'utf8');
  const worker = readFileSync(new URL('../../extension/background.js', import.meta.url), 'utf8');
  const client = readFileSync(new URL('../../extension/lib/paperdesk.js', import.meta.url), 'utf8');
  assert.match(src, /update: \(\) => el\('button', \{type: 'button', class: 'icon update', title: t\('检查更新'\), 'aria-label': t\('检查更新'\)[^\n]*\n[^\n]*act\(\{type: 'checkUpdate', id: task\.id\}\)/);
  assert.match(src, /t\('暂无最近的 PDF'\)/);
  assert.doesNotMatch(src, /打开或下载PDF后，可在这里选择保存到文献库/, 'the long empty sentence is gone (r26)');
  assert.match(worker, /task\.update \? \[\] : task\.folders \|\| \[\][^\n]*task\.update\?\.of \|\| ''/);
  assert.match(client, /form\.append\('update_of', updateOf\)/);
  // r24: a fixed 320 px body (no viewport-relative cap that can collapse the rows) and short buttons that never shrink.
  const css = readFileSync(new URL('../../extension/popup.css', import.meta.url), 'utf8');
  assert.match(css, /\nbody\{margin:0;width:320px;min-height/);
  assert.doesNotMatch(css, /\nbody\{[^}]*max-width:100%/);
  assert.match(css, /\.task-head>\.acts\{flex:0 0 auto;/);
});

test('every Chinese UI string the popup, labels and worker use has an English text (r24: "Save" in English)', () => {
  const files = ['popup.js', 'lib/labels.js', 'lib/popup-model.js', 'background.js', 'lib/sites.js', 'lib/folder-picker.js'];
  const src = files.map(file => readFileSync(new URL('../../extension/' + file, import.meta.url), 'utf8')).join('\n');
  const i18n = readFileSync(new URL('../../extension/lib/i18n.js', import.meta.url), 'utf8');
  const keys = new Set([...i18n.matchAll(/'([^']+)':\s*'/g)].map(match => match[1]));
  const used = new Set([...src.matchAll(/t\('([^']+)'/g)].map(match => match[1]));
  for (const match of src.matchAll(/:\s*'([^'\x00-\x7f][^']*)'/g)) used.add(match[1]);
  const missing = [...used].filter(text => /[一-鿿]/.test(text) && !keys.has(text));
  assert.deepEqual(missing, []);
  assert.match(i18n, /'保存': 'Save'/);
  assert.match(i18n, /'暂无最近的 PDF': 'No recent PDFs'/);
  assert.match(i18n, /'检查更新': 'Check for update'/);
  assert.match(i18n, /'文件相同': 'Same file'/);
});
