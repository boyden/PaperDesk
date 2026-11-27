import test from 'node:test';
import assert from 'node:assert/strict';
import {wheelZoomKind, gestureZoomStep, anchoredScroll, PINCH_STEP_THRESHOLD as T, GESTURE_IDLE_MS} from '../../web/src/viewer/GestureZoom.js';

const wheel = (deltaY, extra = {}) => ({ctrlKey: true, deltaMode: 0, deltaY, ...extra});
// Feed events [deltaY, time] in order; returns the final zoom and every intermediate zoom.
function run(start, events, state = null) {
  let zoom = start; const seen = [];
  for (const [deltaY, now] of events) ({zoom, state} = gestureZoomStep(zoom, wheel(deltaY), state, now)), seen.push(zoom);
  return {zoom, seen, state};
}

test('wheel without ctrlKey never zooms', () => {
  assert.equal(wheelZoomKind({ctrlKey: false, deltaY: -120, deltaMode: 0}), null);
  assert.equal(gestureZoomStep(150, {ctrlKey: false, deltaY: -120, deltaMode: 0}).zoom, 150);
  assert.equal(wheelZoomKind(wheel(0)), null);
});

test('mouse wheel notches step exactly 10 points each', () => {
  assert.equal(wheelZoomKind(wheel(-100)), 'wheel');
  assert.equal(wheelZoomKind(wheel(-3, {deltaMode: 1})), 'wheel');
  assert.equal(gestureZoomStep(100, wheel(-100)).zoom, 110);
  assert.equal(gestureZoomStep(100, wheel(120)).zoom, 90);
  assert.equal(gestureZoomStep(100, wheel(-3, {deltaMode: 1})).zoom, 110);
});

test('pinch jitter below the threshold changes nothing', () => {
  assert.equal(wheelZoomKind(wheel(-2.5)), 'pinch');
  const jitter = run(144, [[-3, 0], [2, 10], [-4, 20], [3, 30], [-1.5, 40]]);
  assert.deepEqual(jitter.seen, [144, 144, 144, 144, 144]);
  const slow = run(144, [[-(T - 1), 0]]);
  assert.equal(slow.zoom, 144);
});

test('pinch crossing the threshold moves one 10-point step from 144 without snapping', () => {
  const out = run(144, [[-T / 2, 0], [-T / 2 - 0.1, 16]]);
  assert.deepEqual(out.seen, [144, 154]);
  assert.equal(run(144, [[T / 2, 0], [T / 2 + 0.1, 16]]).zoom, 134);
});

test('a large or sustained gesture steps several times, residue carries within the gesture', () => {
  assert.equal(run(100, [[-(3 * T + 1.5), 0]]).zoom, 130);
  const sustained = run(100, Array.from({length: 10}, (_, i) => [-T * 0.6, i * 16]));
  assert.equal(sustained.zoom, 160); // 6T accumulated
});

test('reversing direction clears residue', () => {
  // 0.9T outward then 0.9T inward: without clearing the second half would cancel; with clearing neither steps.
  const out = run(144, [[-T * 0.9, 0], [T * 0.9, 16]]);
  assert.equal(out.zoom, 144);
  // Old outward residue must not help the new inward direction, nor come back after reversing again.
  assert.equal(run(144, [[-T * 0.9, 0], [T * 0.2, 16], [-T * 0.2, 32]]).zoom, 144);
});

test('idle timeout ends the gesture and drops residue', () => {
  assert.equal(run(144, [[-T * 0.9, 0], [-T * 0.2, GESTURE_IDLE_MS + 1]]).zoom, 144);
  assert.equal(run(144, [[-T * 0.9, 0], [-T * 0.2, GESTURE_IDLE_MS - 1]]).zoom, 154);
});

test('zoom is clamped to 25-400 and residue at a limit is dropped', () => {
  assert.equal(gestureZoomStep(395, wheel(-100)).zoom, 400);
  assert.equal(gestureZoomStep(27, wheel(100)).zoom, 25);
  assert.equal(gestureZoomStep(25, wheel(-100)).zoom, 35);
  assert.equal(gestureZoomStep(35, wheel(100)).zoom, 25);
  let zoom = 100;
  for (let i = 0; i < 200; i++) zoom = gestureZoomStep(zoom, wheel(-100)).zoom;
  assert.equal(zoom, 400);
  const atMax = run(400, [[-T * 5.5, 0]]);
  assert.equal(atMax.zoom, 400); assert.equal(atMax.state.residue, 0);
  const atMin=run(25,[[T*.9,0],[T*.2,16]]);
  assert.equal(atMin.zoom,25);assert.equal(atMin.state.residue,0);
  assert.equal(run(atMin.zoom,[[-T,32]],atMin.state).zoom,35,'reversing from the new lower limit does not carry pinch residue');
});

test('fit width (100) leaves to a manual value and manual can return to 100', () => {
  const manual = gestureZoomStep(100, wheel(-100)).zoom;
  assert.equal(manual, 110);
  assert.equal(gestureZoomStep(manual, wheel(100)).zoom, 100);
});

test('anchor keeps the point under the pointer fixed and clamps to scroll bounds', () => {
  // One pinch step 144 -> 154: the content point under the pointer keeps its screen offset.
  const ratio = 154 / 144, next = anchoredScroll(200, 100, ratio, 5000);
  assert.ok(Math.abs(next + 100 - (200 + 100) * ratio) < 1e-9);
  assert.equal(anchoredScroll(10, 300, 0.5, 5000), 0);
  assert.equal(anchoredScroll(4900, 100, 2, 5000), 5000);
  assert.equal(anchoredScroll(50, 100, 2, -20), 0);
  assert.equal(anchoredScroll(50, 100, NaN, 500), 50);
});
