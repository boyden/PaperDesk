// The folder pop-over of a task row (PD-EXT-002 r22): opens at once in a loading state, one at a time and bound to one
// task; closes when its task changes; stays inside the 320 px popup and next to its button; Tab wraps inside it; and the
// popup source wires Esc, outside presses and focus return.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {folderMode, nextFocus, POPOVER_WIDTH, POPUP_MAX_HEIGHT, POPUP_WIDTH, popoverPlacement, popoverStays, togglePopover} from '../../extension/lib/popup-model.js';

const task = (id, status, extra = {}) => ({id, status, url: `https://x.example/${id}.pdf`, created: 1, reason: '', paper: null, ...extra});

test('which folder button a row has: choose before saving or retrying, add for a finished paper, none otherwise', () => {
  assert.equal(folderMode(task('a', 'discovered')), 'choose');
  assert.equal(folderMode(task('a', 'failed', {reason: 'network'})), 'choose');
  assert.equal(folderMode(task('a', 'cancelled')), 'choose');
  assert.equal(folderMode(task('a', 'failed', {retryable: false})), null);
  assert.equal(folderMode(task('a', 'imported', {paper: {id: 'p'}})), 'add');
  assert.equal(folderMode(task('a', 'existing', {paper: {id: 'p'}})), 'add');
  for (const status of ['queued', 'fetching', 'importing', 'pending', 'kept', 'deleted']) assert.equal(folderMode(task('a', status)), null, status);
  assert.equal(folderMode(task('a', 'imported')), null, 'no paper_id, no folder button');
});

test('a click opens the pop-over at once in "loading" (before PaperDesk answers); the same button closes it; another task replaces it', () => {
  const imported = task('t1', 'imported', {paper: {id: 'p1'}});
  const open = togglePopover(null, imported);
  assert.deepEqual([open.taskId, open.kind, open.paperId, open.status, open.state], ['t1', 'add', 'p1', 'loading', null]);
  assert.equal(togglePopover(open, imported), null, 'second click closes');
  const other = togglePopover(open, task('t2', 'discovered'));
  assert.deepEqual([other.taskId, other.kind, other.paperId, other.status], ['t2', 'choose', null, 'loading']);
  assert.equal(togglePopover(null, task('t3', 'importing')), null);
});

test('the pop-over closes when its task is gone, changes state or now names another paper; it stays across plain refreshes', () => {
  const choose = togglePopover(null, task('t1', 'discovered'));
  assert.equal(popoverStays(choose, [task('t1', 'discovered')]), true);
  assert.equal(popoverStays(choose, [task('t1', 'queued')]), false, 'saved meanwhile: the choice is closed');
  assert.equal(popoverStays(choose, []), false);
  const add = togglePopover(null, task('t2', 'imported', {paper: {id: 'p2'}}));
  assert.equal(popoverStays(add, [task('t2', 'existing', {paper: {id: 'p2'}})]), true);
  assert.equal(popoverStays(add, [task('t2', 'imported', {paper: {id: 'other'}})]), false, 'never adds folders to another paper');
  assert.equal(popoverStays(add, [task('t2', 'deleted')]), false);
  assert.equal(popoverStays(null, []), false);
});

test('placement: under the button, right-aligned, kept inside the 320 px popup; above only when there is no room below', () => {
  const button = {left: 250, right: 278, top: 100, bottom: 128};
  const below = popoverPlacement(button, 220);
  assert.equal(below.above, false);
  assert.equal(below.top, 132);
  assert.equal(below.width, POPOVER_WIDTH);
  assert.equal(below.left, 278 - POPOVER_WIDTH);
  assert.ok(below.left >= 8 && below.left + below.width <= POPUP_WIDTH - 8);
  assert.equal(below.minBodyHeight, 132 + 220 + 8, 'the popup grows so the whole box is visible');
  // A button near the left edge: still inside, never cut off.
  const left = popoverPlacement({left: 10, right: 38, top: 100, bottom: 128}, 100);
  assert.equal(left.left, 8);
  // Near the bottom of a full-height popup: opens upwards with the room above as its limit.
  const low = popoverPlacement({left: 250, right: 278, top: 520, bottom: 548}, 300);
  assert.equal(low.above, true);
  assert.equal(low.top, 520 - 4 - 300);
  assert.equal(low.minBodyHeight, 0);
  // A long folder list taller than any room: capped, and the list scrolls inside.
  const tall = popoverPlacement(button, 5000);
  assert.equal(tall.maxHeight, POPUP_MAX_HEIGHT - 128 - 4 - 8);
  assert.equal(tall.minBodyHeight, POPUP_MAX_HEIGHT);
  // A narrower window than the popup's target width: the box narrows with it.
  const narrow = popoverPlacement({left: 200, right: 228, top: 50, bottom: 78}, 100, {width: 240});
  assert.deepEqual([narrow.width, narrow.left], [224, 8]);
});

test('Tab moves around the pop-over and wraps; Shift+Tab goes backwards; with nothing focusable it stays on the box', () => {
  assert.equal(nextFocus(0, 3), 1);
  assert.equal(nextFocus(2, 3), 0);
  assert.equal(nextFocus(0, 3, true), 2);
  assert.equal(nextFocus(-1, 3), 0, 'from the box itself (loading) to its first control');
  assert.equal(nextFocus(-1, 3, true), 2);
  assert.equal(nextFocus(-1, 0), -1);
});

test('popup source: the pop-over lives in its own layer, takes focus, closes on Esc / outside press with focus back on its button', () => {
  const src = readFileSync(new URL('../../extension/popup.js', import.meta.url), 'utf8');
  const html = readFileSync(new URL('../../extension/popup.html', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../../extension/popup.css', import.meta.url), 'utf8');
  assert.match(html, /<div id="pop-layer"><\/div>/);
  const toggle = src.slice(src.indexOf('function togglePop('), src.indexOf('async function loadPop('));
  assert.ok(toggle.indexOf('drawPop({focus: true})') < toggle.indexOf('loadPop(task, next)'), 'drawn (loading) before PaperDesk is asked');
  const draw = src.slice(src.indexOf('function drawPop('), src.indexOf('function placePop('));
  assert.match(draw, /role: 'dialog'/);
  assert.match(draw, /event\.key === 'Escape'[^\n]*closePop\(true\)/);
  assert.match(draw, /event\.key === 'Tab'/);
  assert.match(src, /'aria-haspopup': 'dialog'/);
  assert.match(src, /addEventListener\('pointerdown'[\s\S]{0,200}closePop\(/);
  const close = src.slice(src.indexOf('function closePop('), src.indexOf('async function savePop('));
  assert.match(close, /if \(refocus\) anchor\?\.focus\(\)/);
  assert.doesNotMatch(close, /render\(\)/, 'closing does not redraw the list under a press on another button');
  assert.match(css, /\.popover\{position:fixed/);
  assert.match(css, /\.ftree\{[^}]*overflow-y:auto/);
});

test('a fully confirmed add closes the pop-over and returns focus to its folder button; a failure keeps it open (HOF-20261122-016)', () => {
  const src = readFileSync(new URL('../../extension/popup.js', import.meta.url), 'utf8');
  const save = src.slice(src.indexOf('async function savePop('), src.indexOf('const doneMark'));
  const ok = save.slice(save.indexOf('if (F.allAdded(sent, result))'));
  assert.ok(ok.indexOf('render()') < ok.indexOf('closePop(true)'), 'the row is redrawn first, then the keyboard goes back to the new button');
  assert.match(ok, /closePop\(true\);\s*return;/);
  assert.match(save, /F\.failSave\(entry\.state, result\?\.detail/, 'a failure keeps the pop-over, ticks and scroll');
  assert.match(save, /部分未加入/);
});

test('task rows carry no ✓ next to the folder button; the pop-over still marks confirmed folders (HOF-20261122-020 r2)', () => {
  const src = readFileSync(new URL('../../extension/popup.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../../extension/popup.css', import.meta.url), 'utf8');
  const button = src.slice(src.indexOf('function folderButton('), src.indexOf('// Task rows'));
  assert.doesNotMatch(button, /doneMark\(\)/);
  assert.match(button, /'aria-label': label/);
  assert.doesNotMatch(css, /\.folder \.ok-mark/);
  assert.match(src.slice(src.indexOf('function folderTree('), src.indexOf('function popBody(')), /mode === 'confirmed' && doneMark\(\)/);
});
