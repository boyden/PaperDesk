// Pure helpers for PDF-area gesture zoom. Chrome reports trackpad pinch as
// `wheel` events with ctrlKey=true; Ctrl+mouse wheel arrives the same way.
// Both change zoom in 10-point steps (PD-RDR-008): small pinch deltas are
// accumulated and only a crossed threshold moves one step.
export const GESTURE_MIN_ZOOM = 25, GESTURE_MAX_ZOOM = 400, WHEEL_STEP = 10;
// Accumulated pinch |deltaY| needed for one 10-point step. Chrome sends roughly
// -100 * ln(scale) per pinch event, so 20 is about a 20% physical pinch per step.
// NEEDS TUNING on real trackpads (PD-RDR-008 acceptance).
export const PINCH_STEP_THRESHOLD = 20;
// A pause longer than this ends the gesture and drops residue below the threshold.
// NEEDS TUNING on real hardware together with PINCH_STEP_THRESHOLD.
export const GESTURE_IDLE_MS = 250;

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
export const roundZoom = value => Math.round(value * 100) / 100;

/** 'pinch' (accumulated), 'wheel' (one step per notch) or null when the event is not a zoom gesture. */
export function wheelZoomKind(event) {
  if (!event?.ctrlKey || !Number.isFinite(event.deltaY) || event.deltaY === 0) return null;
  // Line/page-mode deltas and large whole-number pixel deltas are mouse-wheel notches.
  // Trackpad pinch delivers small, usually fractional pixel deltas.
  if (event.deltaMode) return 'wheel';
  return Math.abs(event.deltaY) >= 50 && Number.isInteger(event.deltaY) ? 'wheel' : 'pinch';
}

/**
 * Apply one zoom event to `current` (relative zoom, 100 = fit width).
 * `state` is the previous call's state (or null); `now` is a millisecond clock.
 * Returns {zoom, state}. Each step adds/subtracts 10 points from the current value
 * (144 -> 154 / 134, no snapping to multiples of 10), clamped to min..max.
 * Wheel up / pinch out zooms in. Pinch residue below the threshold is dropped on
 * direction reversal, after GESTURE_IDLE_MS without events and at a zoom limit;
 * a wheel notch is always exactly one step and leaves no residue.
 */
export function gestureZoomStep(current, event, state = null, now = 0, {min = GESTURE_MIN_ZOOM, max = GESTURE_MAX_ZOOM} = {}) {
  const base = clamp(current, min, max);
  const kind = wheelZoomKind(event);
  if (!kind) return {zoom: base, state};
  const direction = event.deltaY < 0 ? 1 : -1;
  let steps = 1, residue = 0;
  if (kind === 'pinch') {
    const carry = state && state.direction === direction && now - state.last <= GESTURE_IDLE_MS ? state.residue : 0;
    const total = carry + Math.abs(event.deltaY);
    steps = Math.floor(total / PINCH_STEP_THRESHOLD);
    residue = total - steps * PINCH_STEP_THRESHOLD;
  }
  const zoom = roundZoom(clamp(base + direction * steps * WHEEL_STEP, min, max));
  if (zoom === (direction > 0 ? max : min)) residue = 0;
  return {zoom, state: {direction, residue, last: now}};
}

/** New scroll offset that keeps the content point under `offset` (pointer, relative to the viewport) fixed. */
export function anchoredScroll(scroll, offset, ratio, maxScroll) {
  if (!Number.isFinite(ratio) || ratio <= 0) return clamp(scroll, 0, Math.max(0, maxScroll));
  return clamp((scroll + offset) * ratio - offset, 0, Math.max(0, maxScroll));
}
