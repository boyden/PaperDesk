// Pure helpers for PDF-area gesture zoom. Chrome reports trackpad pinch as
// `wheel` events with ctrlKey=true; Ctrl+mouse wheel arrives the same way.
export const GESTURE_MIN_ZOOM = 40, GESTURE_MAX_ZOOM = 400, WHEEL_STEP = 10, PINCH_SENSITIVITY = 0.01;

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
export const roundZoom = value => Math.round(value * 100) / 100;

/** 'pinch' (smooth), 'wheel' (stepwise) or null when the event is not a zoom gesture. */
export function wheelZoomKind(event) {
  if (!event?.ctrlKey || !Number.isFinite(event.deltaY) || event.deltaY === 0) return null;
  // Line/page-mode deltas and large whole-number pixel deltas are mouse-wheel notches.
  // Trackpad pinch delivers small, usually fractional pixel deltas.
  if (event.deltaMode) return 'wheel';
  return Math.abs(event.deltaY) >= 50 && Number.isInteger(event.deltaY) ? 'wheel' : 'pinch';
}

/** Next relative zoom (100 = fit width) after one event, clamped. Wheel up/pinch out zooms in. */
export function wheelZoomTarget(current, event, {min = GESTURE_MIN_ZOOM, max = GESTURE_MAX_ZOOM} = {}) {
  const kind = wheelZoomKind(event);
  if (!kind) return clamp(current, min, max);
  const next = kind === 'wheel'
    ? current + (event.deltaY < 0 ? WHEEL_STEP : -WHEEL_STEP)
    : current * Math.exp(-clamp(event.deltaY, -100, 100) * PINCH_SENSITIVITY);
  return roundZoom(clamp(next, min, max));
}

/** New scroll offset that keeps the content point under `offset` (pointer, relative to the viewport) fixed. */
export function anchoredScroll(scroll, offset, ratio, maxScroll) {
  if (!Number.isFinite(ratio) || ratio <= 0) return clamp(scroll, 0, Math.max(0, maxScroll));
  return clamp((scroll + offset) * ratio - offset, 0, Math.max(0, maxScroll));
}
