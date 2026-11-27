import {clientRectToNormalized, pageContentBounds, viewRectToStored, viewRotationOf} from './CoordinateAdapter.js';
import {referenceLinkAtTextOffset} from './ReaderBridge.js';
import {rememberSelectionRange} from '../shared/selectionRanges.js';

const textLayerFor = node => (node?.nodeType === 1 ? node : node?.parentElement)?.closest?.('.textLayer');
const pageFor = node => (node?.nodeType === 1 ? node : node?.parentElement)?.closest?.('.page[data-page-number]');

// PDF.js spans are text items, not words. Keep UTF-16 offsets so they can be
// applied directly to DOM Range even for surrogate pairs and combining marks.
export function wordBoundaryAt(text, offset, locale) {
  const value = String(text || '');
  if (!value) return null;
  const at = Math.max(0, Math.min(value.length - 1, Number(offset) || 0));
  if (typeof Intl.Segmenter === 'function') {
    for (const part of new Intl.Segmenter(locale, {granularity:'word'}).segment(value)) {
      if (part.index <= at && at < part.index + part.segment.length) {
        return part.isWordLike ? [part.index, part.index + part.segment.length] : null;
      }
    }
  }
  for (const match of value.matchAll(/[\p{L}\p{N}\p{M}]+(?:['’_-][\p{L}\p{N}\p{M}]+)*/gu)) {
    if (match.index <= at && at < match.index + match[0].length) return [match.index, match.index + match[0].length];
  }
  return null;
}

function textModel(layer) {
  const entries = [];
  let text = '';
  let previous = null;
  // BR comes from PDF.js hasEOL. Search highlighting can wrap text in spans,
  // so walk text nodes rather than using direct span children or their count.
  const walker = layer.ownerDocument.createTreeWalker(layer, 1 | 4);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (node.nodeType === 1) {
      if (node.tagName === 'BR') { text += '\n'; previous = null; }
      continue;
    }
    if (!node.parentElement?.closest('.endOfContent')) {
      // Some producers split adjacent words into separate text items without
      // an explicit space item. Add a separator only across a visible gap on
      // the same horizontal line; never split glyph runs or insert CJK spaces.
      if (previous && /[\p{Script=Latin}\p{N}]$/u.test(text) && /^[\p{Script=Latin}\p{N}]/u.test(node.data)) {
        const left = layer.ownerDocument.createRange(), right = layer.ownerDocument.createRange();
        left.selectNodeContents(previous); right.selectNodeContents(node);
        const a = left.getBoundingClientRect(), b = right.getBoundingClientRect();
        const height = Math.min(a.height, b.height);
        if (height > 0 && Math.abs(a.top-b.top) < height*.2 && b.left-a.right > height*.15 && b.left-a.right < height*2) text += ' ';
      }
      entries.push({node, start:text.length, end:text.length + node.length});
      text += node.data;
      previous = node;
    }
  }
  return {text, entries};
}

function domPoint(model, offset, end = false) {
  const entry = model.entries.find(item => end ? offset > item.start && offset <= item.end : offset >= item.start && offset < item.end)
    || (end ? model.entries.at(-1) : model.entries[0]);
  return entry ? [entry.node, Math.max(0, Math.min(entry.node.length, offset - entry.start))] : null;
}

function pieceRange(range, node) {
  const piece = node.ownerDocument.createRange();
  piece.selectNodeContents(node);
  if (!range.intersectsNode(node)) return null;
  if (range.compareBoundaryPoints(0, piece) > 0) piece.setStart(range.startContainer, range.startOffset);
  if (range.compareBoundaryPoints(2, piece) < 0) piece.setEnd(range.endContainer, range.endOffset);
  return piece.collapsed ? null : piece;
}

// Range rectangles include the browser font's extra ascent/descent. Limit
// those to the official text item's line box, retaining the Range's partial
// word edges. Walk through search-highlight wrappers to the actual text item.
export function textItemRect(rect, node) {
  let item = node.parentElement;
  while (item && !item.classList.contains('textLayer') && !item.style.getPropertyValue('--font-height')) item = item.parentElement;
  if (!item || item.classList.contains('textLayer')) return rect;
  const bounds = item.getBoundingClientRect();
  const left = Math.max(rect.left, bounds.left), top = Math.max(rect.top, bounds.top);
  const right = Math.min(rect.right, bounds.right), bottom = Math.min(rect.bottom, bounds.bottom);
  return {left, top, right, bottom, width:Math.max(0, right-left), height:Math.max(0, bottom-top)};
}

// Capture geometry for exactly the requested character interval. Re-slicing a
// newly appended range therefore cannot highlight the already-selected prefix.
function segmentAtRange(model, page, bounds, rotation, source, first, last) {
  const raw = model.text.slice(first, last);
  const leading = raw.match(/^[\s\u0000]*/u)[0].length, trailing = raw.match(/[\s\u0000]*$/u)[0].length;
  const start = first + leading, end = last - trailing;
  if (end <= start) return null;
  const quote = model.text.slice(start, end).replace(/\u0000/g, '');
  const rects = [];
  for (const entry of model.entries) {
    const from = Math.max(start, entry.start), to = Math.min(end, entry.end);
    if (to <= from) continue;
    const piece = entry.node.ownerDocument.createRange();
    piece.setStart(entry.node, from - entry.start); piece.setEnd(entry.node, to - entry.start);
    for (const rect of piece.getClientRects()) {
      const visible = clientRectToNormalized(textItemRect(rect, entry.node), bounds);
      const normalized = visible && (rotation ? viewRectToStored(visible, rotation) : visible);
      if (normalized && !rects.some(old => old.every((n, i) => Math.abs(n-normalized[i]) < 0.000001))) rects.push(normalized);
    }
  }
  // A delayed selection callback may outlive a recycled PDF.js text layer.
  // Unknown geometry must retain the captured segment rather than drop text.
  if (!rects.length) return undefined;
  const segment = {page, quote, rects};
  return rememberSelectionRange(segment, {source, page, text:model.text, start, end,
    slice:(from, to) => segmentAtRange(model, page, bounds, rotation, source, from, to)});
}

export function selectionSegments(container, selection = container.ownerDocument.getSelection(), source = container) {
  if (!selection?.rangeCount || selection.isCollapsed) return [];
  if (!container.contains(selection.anchorNode) || !container.contains(selection.focusNode)) return [];
  if (!textLayerFor(selection.anchorNode) || !textLayerFor(selection.focusNode)) return [];
  const segments = [];
  // Chromium has one range; Firefox may expose more. Emit each page portion
  // in document order without mutating the browser's active continuous Range.
  for (const page of container.querySelectorAll('.page[data-page-number]')) {
    const layer = page.querySelector('.textLayer');
    if (!layer) continue;
    if (!Array.from({length:selection.rangeCount}, (_, index) => selection.getRangeAt(index)).some(range => range.intersectsNode(layer))) continue;
    // Segment rects are stored coordinates: undo the reader's temporary view rotation (PD-RDR-004).
    const bounds = pageContentBounds(page), model = textModel(layer), rotation = viewRotationOf(page);
    for (let index = 0; index < selection.rangeCount; index++) {
      const range = selection.getRangeAt(index);
      let first = null, last = null;
      for (const entry of model.entries) {
        const piece = pieceRange(range, entry.node);
        if (!piece) continue;
        const start = entry.start + (piece.startContainer === entry.node ? piece.startOffset : 0);
        const end = entry.start + (piece.endContainer === entry.node ? piece.endOffset : entry.node.length);
        first = first === null ? start : Math.min(first, start);
        last = last === null ? end : Math.max(last, end);
      }
      if (first !== null) {
        const segment = segmentAtRange(model, Number(page.dataset.pageNumber), bounds, rotation, source, first, last);
        if (segment) segments.push(segment);
      }
    }
  }
  return segments;
}

/** Delegated bridge: survives PDF.js page/text-layer recycling without rebinding. */
export class SelectionAdapter {
  constructor(options) {
    this.options = options;
    this.container = options.container;
    this.document = this.container.ownerDocument;
    this.listeners = [];
    this.gesture = null;
    this.listen(this.container, 'pointerdown', event => this.start(event));
    this.listen(this.document, 'pointermove', event => {
      if (this.gesture && !this.gesture.moved && Math.hypot(event.clientX-this.gesture.x, event.clientY-this.gesture.y) > 4) {
        this.gesture.moved = true; this.options.onSelectionStart?.();
      }
    });
    this.listen(this.document, 'mouseup', event => this.finish(event));
    this.listen(this.document, 'pointerup', event => { if (event.pointerType !== 'mouse') this.finish(event); });
    this.listen(this.document, 'pointercancel', () => this.cancel());
    this.listen(this.container, 'lostpointercapture', () => this.cancel());
    this.listen(this.document.defaultView, 'blur', () => this.cancel());
    this.listen(this.container, 'keyup', event => {
      if (event.shiftKey && /^(Arrow|Home|End|Page)/.test(event.key)) this.capture(event);
    });
    this.listen(this.container, 'dblclick', event => {
      if (this.options.disabled || event.target.closest('button,a,input,textarea,.annotationLayer,.paperdesk-overlay')) return;
      if (event.target.closest('.textLayer span')) {
        const layer = textLayerFor(event.target);
        if (layer && this.selectWord(event, layer)) this.capture(event);
      } else {
        const page = pageFor(event.target);
        if (page) this.options.onBlank?.({page:Number(page.dataset.pageNumber)});
      }
    });
  }
  listen(target, type, fn) { target.addEventListener(type, fn); this.listeners.push(() => target.removeEventListener(type, fn)); }
  setOptions(options) { this.options = {...this.options, ...options}; if (this.options.disabled) this.cancel(); }
  cancel() { this.gesture = null; this.container.classList.remove('selecting-text'); }
  start(event) {
    if (event.button !== 0 || this.options.disabled) return;
    const layer = textLayerFor(event.target);
    if (event.target.closest('button,a,input,textarea,select,svg,.annotationLayer')) return;
    if (!this.container.contains(event.target) || (layer && !this.container.contains(layer))) return;
    this.gesture = {x:event.clientX, y:event.clientY, layer, moved:false};
    this.container.classList.add('selecting-text');
  }
  capture(event = {}) {
    if (this.options.disabled) return [];
    const segments = selectionSegments(this.container, undefined, this.options.source?.() || this);
    if (segments.length) this.options.onSelection?.(segments, !!(event.ctrlKey || event.metaKey));
    return segments;
  }
  finish(event) {
    const gesture = this.gesture;
    this.cancel();
    if (!gesture || this.options.disabled || event.button !== 0) return;
    if (gesture.moved) { this.capture(event); return; }
    // dblclick owns whole-word selection; its first click never selects a word.
    if (event.detail > 1) return;
    if (gesture.layer && textLayerFor(event.target) === gesture.layer) this.selectWord(event, gesture.layer, true);
    if (!event.ctrlKey && !event.metaKey) {
      this.document.getSelection()?.removeAllRanges();
      this.options.onClearSelection?.();
    }
  }
  selectWord(event, layer, linkOnly = false) {
    const doc = this.document;
    if (!event.target.closest('.textLayer span')) return false;
    const caret = doc.caretPositionFromPoint?.(event.clientX, event.clientY);
    const fallback = !caret && doc.caretRangeFromPoint?.(event.clientX, event.clientY);
    const node = caret?.offsetNode || fallback?.startContainer;
    let offset = caret?.offset ?? fallback?.startOffset;
    if (!node || !layer.contains(node)) return false;
    const model = textModel(layer), entry = model.entries.find(item => item.node === node);
    if (!entry) return false;
    offset += entry.start;
    // Hit testing uses the click's actual character, not an entire text item.
    // At the right half of a glyph the caret can sit just after that glyph.
    if (offset > 0) {
      const before = domPoint(model, offset-1), after = domPoint(model, offset, true);
      if (before && after) {
        const glyph = doc.createRange(); glyph.setStart(...before); glyph.setEnd(...after);
        const hit = Array.from(glyph.getClientRects()).some(r => event.clientX >= r.left && event.clientX <= r.right && event.clientY >= r.top && event.clientY <= r.bottom);
        if (hit) offset--;
      }
    }
    const link = referenceLinkAtTextOffset(model.text, offset, this.options.references || []);
    if (link) { this.options.onLink?.({...link, anchor: event.target.closest('.textLayer span')}); return false; }
    if (linkOnly) return false;
    const word = wordBoundaryAt(model.text, offset);
    if (!word) return false;
    const start = domPoint(model, word[0]), end = domPoint(model, word[1], true);
    if (!start || !end) return false;
    const range = doc.createRange(); range.setStart(...start); range.setEnd(...end);
    const selection = doc.getSelection(); selection.removeAllRanges(); selection.addRange(range);
    return true;
  }
  destroy() { this.cancel(); this.listeners.splice(0).forEach(remove => remove()); }
}
