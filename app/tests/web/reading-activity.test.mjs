import test from 'node:test';
import assert from 'node:assert/strict';
import {installReadingActivity} from '../../web/src/viewer/ReadingActivity.js';

// The native-event boundary is stubbed. These objects describe browser-delivered
// trusted events; Event()/dispatchEvent() cannot create that trust in a browser.
function fixture() {
  const handlers = new Map(), activities = [], documentHandlers = new Map();
  const root = {ownerDocument: {addEventListener(name,fn){documentHandlers.set(name,fn);},removeEventListener(name,fn){if(documentHandlers.get(name)===fn)documentHandlers.delete(name);}}, classList: {contains: name => name === 'pdf-pan-mode' && root.pan},
    addEventListener(name, fn) { handlers.set(name, fn); },
    removeEventListener(name, fn) { if (handlers.get(name) === fn) handlers.delete(name); }};
  const plain = {closest: () => null}, control = {closest: () => ({})};
  const stop = installReadingActivity(root, type => activities.push(type));
  const emit = (type, values = {}) => handlers.get(type)?.({type, target: plain, isTrusted: true, button: 0, buttons: 1, ...values});
  return {root, handlers, activities, documentHandlers, emit, control, stop};
}

test('layout scroll and programmatic events cannot establish reading activity; trusted wheel excludes zoom and controls', () => {
  const f = fixture();
  for (const type of ['scroll', 'resize', 'pagesinit', 'pagerendered']) f.emit(type);
  f.emit('wheel', {isTrusted: false, deltaY: 10});
  f.emit('wheel', {ctrlKey: true, deltaY: 10});
  f.emit('wheel', {metaKey: true, deltaY: 10});
  f.emit('wheel', {deltaX: 0, deltaY: 0});
  f.emit('wheel', {target: f.control, deltaY: 10});
  assert.deepEqual(f.activities, []);
  f.emit('wheel', {deltaY: 10}); f.emit('wheel', {deltaX: -20});
  assert.deepEqual(f.activities, ['scroll', 'scroll']);
  f.stop(); assert.equal(f.handlers.size, 0);
});

test('touch requires a trusted single finger movement, excluding taps, canceled and pinch gestures', () => {
  const f = fixture(), point = (x, y, identifier = 1) => ({identifier, clientX: x, clientY: y});
  f.emit('touchmove', {touches: [point(10, 0)]});
  f.emit('touchstart', {touches: [point(0, 0)]});
  f.emit('touchmove', {touches: [point(2, 0)]});
  assert.deepEqual(f.activities, []);
  f.emit('touchmove', {touches: [point(12, 0)]});
  f.emit('touchcancel'); f.emit('touchmove', {touches: [point(30, 0)]});
  f.emit('touchstart', {touches: [point(0, 0), point(1, 1, 2)]});
  f.emit('touchmove', {touches: [point(30, 0), point(1, 1, 2)]});
  f.emit('touchstart', {isTrusted: false, touches: [point(0, 0)]});
  f.emit('touchmove', {touches: [point(30, 0)]});
  assert.deepEqual(f.activities, ['scroll']); f.stop();
});

test('PDF keyboard navigation excludes editing, selection shortcuts, composition and canceled commands', () => {
  const f = fixture();
  for (const values of [{key: 'PageDown', target: f.control}, {key: 'ArrowDown', shiftKey: true},
    {key: 'Home', ctrlKey: true}, {key: 'End', metaKey: true}, {key: ' ', altKey: true},
    {key: 'PageUp', isComposing: true}, {key: 'ArrowDown', defaultPrevented: true}, {key: 'z'},
    {key: 'PageDown', isTrusted: false}]) f.emit('keydown', values);
  assert.deepEqual(f.activities, []);
  for (const key of ['PageDown', 'PageUp', 'ArrowDown', 'Home', 'End', ' ']) f.emit('keydown', {key});
  assert.deepEqual(f.activities, Array(6).fill('navigate')); f.stop();
});

test('pan counts movement rather than blank pointerdown and cancellation ends the gesture', () => {
  const f = fixture();
  f.emit('pointerdown', {pointerId: 1, clientX: 0, clientY: 0});
  f.emit('pointermove', {pointerId: 1, clientX: 20, clientY: 0});
  f.root.pan = true;
  f.emit('pointerdown', {pointerId: 1, clientX: 0, clientY: 0});
  f.emit('pointermove', {pointerId: 1, clientX: 2, clientY: 0});
  f.emit('pointermove', {pointerId: 2, clientX: 20, clientY: 0});
  assert.deepEqual(f.activities, []);
  f.emit('pointermove', {pointerId: 1, clientX: 20, clientY: 0});
  f.emit('pointercancel'); f.emit('pointermove', {pointerId: 1, clientX: 40, clientY: 0});
  assert.deepEqual(f.activities, ['scroll']); f.stop();
});

test('only trusted PDF annotation-layer links count, leaving unrelated clicks silent', () => {
  const f = fixture(), target = {closest: selector => selector === '.annotationLayer a' ? {} : null};
  f.emit('click'); f.emit('click', {target, isTrusted: false}); f.emit('click', {target, button: 2});
  assert.deepEqual(f.activities, []); f.emit('click', {target});
  assert.deepEqual(f.activities, ['navigate']); f.stop();
});


test('a scrollbar gesture saves changed PDF scroll only, never an idle or layout-only scroll', () => {
  const f=fixture();Object.assign(f.root,{scrollHeight:2000,clientHeight:600,scrollWidth:700,clientWidth:700,offsetWidth:716,offsetHeight:600,scrollTop:0,scrollLeft:0,getBoundingClientRect:()=>({left:0,top:0,right:716,bottom:600})});
  f.emit('scroll');f.emit('pointerdown',{target:f.root,clientX:710,clientY:200});f.emit('scroll');assert.deepEqual(f.activities,[]);
  f.root.scrollTop=160;f.emit('scroll');assert.deepEqual(f.activities,['scroll']);f.documentHandlers.get('pointerup')();f.root.scrollTop=300;f.emit('scroll');assert.deepEqual(f.activities,['scroll']);
  f.emit('pointerdown',{target:f.root,clientX:710,clientY:200,isTrusted:false});f.root.scrollTop=400;f.emit('scroll');assert.deepEqual(f.activities,['scroll']);f.stop();
});
