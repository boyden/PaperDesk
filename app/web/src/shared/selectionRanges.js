// Ephemeral text-layer evidence for the current PDF selection. These DOM offsets
// and slicing callbacks never enter a note, translation request or browser store.
const ranges = new WeakMap();
const sources = new WeakMap();
let nextSource = 1;

export function rememberSelectionRange(segment, range) {
  if (!segment || !range?.source || !['object','function'].includes(typeof range.source) || typeof range.text !== 'string'
    || !Number.isSafeInteger(range.start) || !Number.isSafeInteger(range.end)
    || range.start < 0 || range.end <= range.start || range.end > range.text?.length || typeof range.slice !== 'function') return segment;
  ranges.set(segment, range);
  return segment;
}

export const selectionRange = segment => ranges.get(segment);

const samePage = (a, b) => a && b && a.source === b.source && a.page === b.page && a.text === b.text;

/** Only incoming, still-mounted DOM ranges are sliced; old retained geometry stays unchanged. */
export function uncoveredSelectionParts(segment, selected) {
  const range = ranges.get(segment);
  if (!range) return [segment];
  let spans = [[range.start, range.end]];
  for (const old of selected) {
    const covered = ranges.get(old);
    if (!samePage(range, covered)) continue;
    spans = spans.flatMap(([start, end]) => covered.end <= start || covered.start >= end ? [[start, end]]
      : [[start, Math.min(end, covered.start)], [Math.max(start, covered.end), end]].filter(([a, b]) => b > a));
  }
  if (spans.length === 1 && spans[0][0] === range.start && spans[0][1] === range.end) return [segment];
  const parts = spans.map(([start, end]) => range.slice(start, end));
  return parts.some(part => part === undefined) ? [segment] : parts.filter(Boolean);
}

export function sameSelectionSegment(a, b) {
  const first = ranges.get(a), second = ranges.get(b);
  if (first && second && (!samePage(first, second) || first.start !== second.start || first.end !== second.end)) return false;
  return JSON.stringify(a) === JSON.stringify(b);
}

export function selectionRangeKey(segment) {
  const range = ranges.get(segment);
  if (!range) return null;
  if (!sources.has(range.source)) sources.set(range.source, nextSource++);
  return [sources.get(range.source), range.page, range.start, range.end];
}
