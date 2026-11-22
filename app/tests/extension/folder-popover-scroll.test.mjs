// Folder pop-over scrolling (PD-EXT-002 文件夹选择框滚动, HOF-20261119-001 r27): the list is the only scroller with a
// real scrollbar, keeps its position and the keyboard across ticks, expands and refreshes, and the pop-over is fitted
// into the popup's actual height so the last folder and the buttons stay visible when the popup cannot grow.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {POPUP_MAX_HEIGHT, popoverPlacement} from '../../extension/lib/popup-model.js';

const src = readFileSync(new URL('../../extension/popup.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../extension/popup.css', import.meta.url), 'utf8');
const slice = (from, to) => src.slice(src.indexOf(from), src.indexOf(to));

test('placement within a popup that stayed short (350 px): the whole box fits, the list scrolls inside it', () => {
  const button = {left: 186, right: 214, top: 126, bottom: 154};
  const tree = 420;  // about the 60-folder tree measured in Chrome (title, search, list, buttons)
  const wanted = popoverPlacement(button, tree);
  assert.equal(wanted.minBodyHeight, Math.ceil(158 + tree + 8), 'it still asks the popup to grow');
  assert.ok(wanted.minBodyHeight <= POPUP_MAX_HEIGHT);
  const fitted = popoverPlacement(button, tree, {maxHeight: 350});
  assert.equal(fitted.above, false);
  assert.equal(fitted.maxHeight, 350 - 154 - 4 - 8);
  assert.ok(fitted.top + Math.min(tree, fitted.maxHeight) <= 350 - 8, 'bottom edge (buttons) inside the visible popup');
});

test('no usable room on either side of the button (a short popup): it covers the button and uses the whole height', () => {
  const button = {left: 186, right: 214, top: 176, bottom: 204};
  const roomy = popoverPlacement(button, 420, {maxHeight: 350, need: 120});
  assert.deepEqual([roomy.over, roomy.above, roomy.top, roomy.maxHeight], [false, true, 8, 176 - 4 - 8], 'the larger side when that is enough');
  const tight = popoverPlacement(button, 420, {maxHeight: 350, need: 213});
  assert.deepEqual([tight.over, tight.top, tight.maxHeight, tight.minBodyHeight], [true, 8, 350 - 16, 0]);
  assert.equal(popoverPlacement(button, 100, {maxHeight: 350, need: 213}).over, false, 'a short tree that fits stays next to it');
  const place = src.slice(src.indexOf('function placePop('), src.indexOf('/** The folder button of a row'));
  assert.match(place, /Math\.min\(list\.scrollHeight, M\.POPOVER_MIN_LIST\)/);
});

test('drawPop keeps the list scroll position (except for a new search) and the focused control without jumping', () => {
  const draw = slice('function drawPop(', 'function revealInList(');
  assert.match(draw, /const scrolled = oldList && pop\.drawnQuery === pop\.query \? oldList\.scrollTop : 0;/);
  assert.ok(draw.indexOf('placePop();') < draw.indexOf('list.scrollTop = scrolled'), 'restored after placing (its final height)');
  assert.match(draw, /again\.focus\(\{preventScroll: true\}\)/);
  assert.match(draw, /revealInList\(list, again\)/);
  assert.match(draw, /else if \(again\) \{ pop\.heldKey = key; box\.focus\(\); \}/, '"加入" disabled while saving gets the keyboard back after a failure');
  assert.match(draw, /onwheel: event => \{ if \(!event\.target\.closest\?\.\('\.ftree'\)\) event\.preventDefault\(\); \}/);
});

test('placePop measures without lifting the height cap and fits the popup\'s real height', () => {
  const place = slice('function placePop(', '/** The folder button of a row');
  assert.doesNotMatch(place, /maxHeight: 'none'/, 'lifting the cap reset the list to its top on every redraw and refresh');
  assert.match(place, /list\.scrollHeight - list\.clientHeight/);
  assert.match(place, /maxHeight: Math\.min\(M\.POPUP_MAX_HEIGHT, window\.innerHeight\)/);
  assert.match(src, /window\.addEventListener\('resize', \(\) => placePop\(\)\)/, 're-fitted once the popup has grown');
});

test('a press on the scrollbar keeps the keyboard; the list scrolls alone with a classic scrollbar and stops at its ends', () => {
  assert.match(src, /class: 'ftree', onmousedown: event => \{ if \(event\.target === event\.currentTarget\) event\.preventDefault\(\); \}/);
  assert.match(css, /\.ftree\{[^}]*overflow-y:auto;overscroll-behavior:contain/);
  assert.match(css, /\.ftree::-webkit-scrollbar\{width:10px\}/);
  assert.match(css, /\.popover\{[^}]*overflow:hidden/);
});
