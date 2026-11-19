import test from 'node:test';
import assert from 'node:assert/strict';
import {wheelZoomKind, wheelZoomTarget, anchoredScroll} from '../web/src/viewer/GestureZoom.js';

const wheel = (deltaY, extra = {}) => ({ctrlKey: true, deltaMode: 0, deltaY, ...extra});

test('wheel without ctrlKey never zooms', () => {
  assert.equal(wheelZoomKind({ctrlKey: false, deltaY: -120, deltaMode: 0}), null);
  assert.equal(wheelZoomTarget(150, {ctrlKey: false, deltaY: -120, deltaMode: 0}), 150);
  assert.equal(wheelZoomKind(wheel(0)), null);
});

test('pinch is smooth and mouse wheel is stepwise', () => {
  assert.equal(wheelZoomKind(wheel(-2.5)), 'pinch');
  assert.equal(wheelZoomKind(wheel(-100)), 'wheel');
  assert.equal(wheelZoomKind(wheel(-3, {deltaMode: 1})), 'wheel');
  const smooth = wheelZoomTarget(100, wheel(-2.5));
  assert.ok(smooth > 100 && smooth < 110 && smooth !== Math.round(smooth));
  assert.ok(wheelZoomTarget(100, wheel(2.5)) < 100);
  assert.equal(wheelZoomTarget(100, wheel(-100)), 110);
  assert.equal(wheelZoomTarget(100, wheel(120)), 90);
});

test('zoom is clamped to 40-400 and rapid events cannot overshoot', () => {
  assert.equal(wheelZoomTarget(395, wheel(-100)), 400);
  assert.equal(wheelZoomTarget(42, wheel(100)), 40);
  let zoom = 100;
  for (let i = 0; i < 200; i++) zoom = wheelZoomTarget(zoom, wheel(-100));
  assert.equal(zoom, 400);
  for (let i = 0; i < 200; i++) zoom = wheelZoomTarget(zoom, wheel(100));
  assert.equal(zoom, 40);
});

test('fit width (100) leaves to a manual value and manual can return to 100', () => {
  const manual = wheelZoomTarget(100, wheel(-100));
  assert.notEqual(manual, 100);
  assert.equal(wheelZoomTarget(manual, wheel(100)), 100);
});

test('anchor keeps the point under the pointer fixed and clamps to scroll bounds', () => {
  const next = anchoredScroll(200, 100, 1.5, 5000);
  assert.equal(next + 100, (200 + 100) * 1.5);
  assert.equal(anchoredScroll(10, 300, 0.5, 5000), 0);
  assert.equal(anchoredScroll(4900, 100, 2, 5000), 5000);
  assert.equal(anchoredScroll(50, 100, 2, -20), 0);
  assert.equal(anchoredScroll(50, 100, NaN, 500), 50);
});
