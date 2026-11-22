// The compact same-title decision (PD-EXT-001 同标题替换界面, HOF-20261119-001 r28): one paper's title shown once (the
// row's name, two lines, expandable), a short heading with "打开", one consequence line that keeps what replacing does,
// "替换 PDF / 不替换"; several papers are told apart by authors and year and one must be chosen; no-PDF, title-differs,
// same-file, changed and failed notes stay.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {decisionLayout, LONG_TITLE, pendingChoices, rowView} from '../../extension/lib/popup-model.js';
import {pendingText} from '../../extension/lib/labels.js';
import {t} from '../../extension/lib/i18n.js';

const TITLE = 'Decoding neutrophil spatial heterogeneity and clinical implications in breast cancer';
const paper = (id, extra = {}) => ({id, short_id: 'abc' + id, title: TITLE, authors: ['Wang L', 'Chen Y'], year: '2025', has_pdf: true, revision: 'r1', ...extra});
const waiting = (pending, extra = {}) => ({id: 't1', status: 'pending', url: 'https://www.cell.com/x.pdf', filename: 'showPdf.pdf', title: '', created: 1, reason: '', paper: null,
  pending: {kind: 'same_title', title: TITLE, ...pending}, ...extra});

test('one paper: its title is the row name (not the file name), with "打开"; nothing else repeats it', () => {
  const task = waiting({papers: [paper('p1')]});
  assert.deepEqual(decisionLayout(task), {name: TITLE, open: task.pending.papers[0], pdfTitle: '', choices: []});
  assert.ok(TITLE.length > LONG_TITLE, 'the real-length title is expandable');
  const text = pendingText(task);
  assert.deepEqual([text.heading, text.detail], [t('文献已在库'), t('替换会删除旧 PDF，笔记位置可能失效。')]);
  assert.deepEqual(pendingChoices(task).actions, ['replace', 'keep']);
  assert.equal(rowView(task).pending, true);
});

test('no PDF on the paper: "添加 PDF" with its own line; several papers: choose one first, told apart by authors and year', () => {
  const noPdf = waiting({papers: [paper('p1', {has_pdf: false})]});
  assert.deepEqual([pendingText(noPdf).detail, pendingChoices(noPdf).actions], [t('这篇文献还没有 PDF，可把此 PDF 添加给它。'), ['attach', 'keep']]);
  const two = waiting({papers: [paper('p1'), paper('p2', {year: '2024'})]}, {title: TITLE});
  const layout = decisionLayout(two);
  assert.deepEqual([layout.name, layout.open, layout.choices.map(p => p.id)], [TITLE, null, ['p1', 'p2']]);
  assert.deepEqual([pendingText(two).heading, pendingText(two).detail], [t('有 {0} 篇同标题文献，请选择一篇', 2), t('替换会删除旧 PDF，笔记位置可能失效。')]);
  assert.deepEqual(pendingChoices(two).actions, ['choose', 'keep'], 'nothing chosen for the user');
  assert.equal(pendingChoices(two, 'p2').target.id, 'p2');
});

test('update check whose PDF title differs (r25): both titles shown, with the note; same title or unknown: one title', () => {
  const differs = waiting({update: true, titleMatch: 'differs', title: 'Neutrophil heterogeneity in breast tumours', papers: [paper('p1')]});
  assert.equal(decisionLayout(differs).pdfTitle, 'Neutrophil heterogeneity in breast tumours');
  assert.equal(pendingText(differs).titleNote, t('PDF 标题与库中文献标题不同，请确认是同一篇后再替换。'));
  assert.equal(pendingText(differs).detail, t('替换会删除旧 PDF，笔记位置可能失效。'));
  assert.equal(decisionLayout(waiting({update: true, titleMatch: 'match', papers: [paper('p1')]})).pdfTitle, '');
  assert.equal(decisionLayout(waiting({update: true, titleMatch: 'unknown', title: '', papers: [paper('p1')]})).pdfTitle, '');
});

test('same file, changed, failed choice and no paper left keep their own lines; a title confirmation has no layout', () => {
  const same = waiting({sameFile: true, papers: [paper('p1')]});
  assert.equal(pendingText(same).heading, t('与库中文件相同'));
  assert.deepEqual(pendingChoices(same).actions, ['replace', 'keep']);
  const changed = pendingText(waiting({changed: true, papers: [paper('p1')]}, {error: 'offline'}));
  assert.deepEqual([changed.changed, changed.error], [t('文献库中的同标题文献已变化，请重新确认。'), t('PaperDesk未运行或无法连接，选择未提交，可重试。')]);
  const gone = waiting({papers: []}, {title: 'From the page'});
  assert.deepEqual([decisionLayout(gone).name, decisionLayout(gone).open, pendingChoices(gone).actions], ['From the page', null, ['import', 'keep']]);
  assert.equal(decisionLayout(waiting({kind: 'title', reason: 'no_title', suggestion: '', alternatives: [], papers: []})), null);
});

test('popup: one compact block, no candidate card or second title, no "待处理" above it; buttons and focus kept', () => {
  const src = readFileSync(new URL('../../extension/popup.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../../extension/popup.css', import.meta.url), 'utf8');
  const block = src.slice(src.indexOf('function pendingBlock('), src.indexOf('function taskRow('));
  assert.doesNotMatch(block, /cand-title|cand-name/, 'the title is not repeated inside the decision');
  assert.match(block, /t\('替换 PDF'\)/);
  assert.match(block, /t\(p\.papers\.length \? '不替换' : '不导入'\)/);
  assert.match(block, /t\('添加 PDF'\)/);
  assert.match(block, /'data-focus': 'pick:'/, 'choosing a paper keeps the keyboard on it');
  assert.match(src, /const status = task\.status !== 'discovered' && !rv\.pending && el\(/, 'no outer status over a decision');
  assert.match(src, /'aria-expanded': String\(open\), 'data-focus': 'title:'/, 'a long title expands in place and keeps focus');
  assert.match(src, /const focusKey = app\.contains\(active\) \? active\.dataset\?\.focus : null;/);
  assert.match(css, /\.name\.two\{[^}]*-webkit-line-clamp:2/);
  assert.doesNotMatch(css, /\.cand\{[^}]*border:1px/, 'no nested candidate cards');
});
