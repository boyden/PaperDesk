// Folder selection model (PD-EXT-002): confirmed vs pending vs failed, read-only confirmed rows, two tasks never mix.
import test from 'node:test';
import assert from 'node:assert/strict';
import {allAdded, applyRead, canSubmit, confirmedFolders, failSave, openPicker, rowState, startSave, toggle, treeRows, visibleRows} from '../../extension/lib/folder-picker.js';

const folders = [
  {id: 'a', name: 'A', parent_id: null}, {id: 'b', name: 'B', parent_id: null}, {id: 'c', name: 'C', parent_id: 'b'},
  {id: 'd', name: 'C', parent_id: 'a'},
];
const read = (paperId, ids, list = folders) => ({paper: {id: paperId}, folders: list, folder_ids: ids});

test('tree rows keep full paths so same-named folders stay distinguishable; search flattens, collapse hides children', () => {
  assert.deepEqual(treeRows(folders).map(row => row.path), ['A', 'A / C', 'B', 'B / C']);
  assert.deepEqual(visibleRows(folders).map(row => row.id), ['a', 'b']);
  assert.deepEqual(visibleRows(folders, {expanded: new Set(['b'])}).map(row => row.id), ['a', 'b', 'c']);
  assert.deepEqual(visibleRows(folders, {query: 'c'}).map(row => row.path), ['A / C', 'B / C']);
});

test('already-confirmed folders are read-only; new ticks are pending and can be unticked; Add needs a new tick', () => {
  let picker = openPicker('t1', read('p1', ['a']));
  assert.equal(rowState(picker, 'a'), 'confirmed');
  assert.equal(canSubmit(picker), false);
  assert.equal(toggle(picker, 'a'), picker);  // no removal from the extension
  picker = toggle(toggle(picker, 'b'), 'c');
  assert.deepEqual([rowState(picker, 'b'), rowState(picker, 'c'), rowState(picker, 'd')], ['pending', 'pending', 'none']);
  assert.equal(canSubmit(picker), true);
  picker = toggle(picker, 'c');
  assert.deepEqual(picker.pending, ['b']);
  assert.equal(toggle(picker, 'missing'), picker);
});

test('success confirms A+B+C from the fresh read; pending never counts as confirmed before that', () => {
  let picker = toggle(toggle(openPicker('t1', read('p1', ['a'])), 'b'), 'c');
  picker = startSave(picker);
  assert.deepEqual(picker.confirmed, ['a']);          // still only A while the request is in flight
  assert.equal(canSubmit(picker), false);
  assert.equal(toggle(picker, 'd'), picker);          // no edits while saving
  picker = applyRead(picker, read('p1', ['a', 'b', 'c', 'e']));  // e was added from another entry point meanwhile
  assert.deepEqual(picker.confirmed, ['a', 'b', 'c', 'e']);
  assert.deepEqual(picker.pending, []);
  assert.equal(picker.status, 'idle');
});

test('failure shows no confirmation, keeps the pending ticks and allows a retry', () => {
  let picker = startSave(toggle(toggle(openPicker('t1', read('p1', ['a'])), 'b'), 'c'));
  picker = failSave(picker, '所选文件夹已在PaperDesk中删除');
  assert.deepEqual(picker.confirmed, ['a']);
  assert.deepEqual(picker.pending, ['b', 'c']);
  assert.equal(picker.status, 'failed');
  assert.equal(canSubmit(picker), true);
  // A target deleted meanwhile drops out of the pending ticks when the picker is refreshed from PaperDesk.
  picker = applyRead(picker, read('p1', ['a'], folders.filter(folder => folder.id !== 'c')));
  assert.deepEqual(picker.pending, ['b']);
});

test('two tasks open at once never mix paper_ids', () => {
  const one = toggle(openPicker('t1', read('p1', ['a'])), 'b');
  const two = openPicker('t2', read('p2', []));
  assert.equal(applyRead(one, read('p2', ['a', 'b', 'c'])), one);   // an answer about p2 is ignored by p1's picker
  assert.equal(applyRead(two, read('p1', ['a'])), two);
  assert.deepEqual(confirmedFolders(applyRead(two, read('p2', ['c']))).map(row => row.path), ['B / C']);
  assert.deepEqual(one.confirmed, ['a']);
});

test('the choice before saving starts from the user\'s earlier ticks, drops vanished folders and confirms nothing (r18)', async () => {
  const F = await import('../../extension/lib/folder-picker.js');
  const folders = [{id: 'a', name: 'A', parent_id: null}, {id: 'b', name: 'B', parent_id: 'a'}];
  const choice = F.choicePicker('t1', folders, ['b', 'gone']);
  assert.deepEqual(choice.pending, ['b']);
  assert.equal(choice.dropped, 1);
  assert.deepEqual(choice.confirmed, []);
  const ticked = F.toggle(choice, 'a');
  assert.deepEqual(ticked.pending, ['b', 'a']);
  assert.deepEqual(F.toggle(ticked, 'b').pending, ['a']);
  assert.equal(F.toggle(ticked, 'unknown'), ticked);
  assert.equal(F.rowState(ticked, 'a'), 'pending');
  assert.deepEqual(F.choicePicker('t1', [], []).pending, []);
});

test('the pop-over may close only when PaperDesk confirms every folder that save asked for (HOF-20261122-016)', () => {
  const sent = startSave(toggle(toggle(openPicker('t1', read('p1', ['a'])), 'b'), 'c'));
  assert.equal(allAdded(sent, {ok: true, ...read('p1', ['a', 'b', 'c'])}), true);
  assert.equal(allAdded(sent, {ok: true, ...read('p1', ['a', 'b'])}), false, 'c still exists but not confirmed: stays open');
  assert.equal(allAdded(sent, {ok: true, ...read('p1', ['a', 'b'], folders.filter(folder => folder.id !== 'c'))}), true, 'c deleted meanwhile: nothing to retry, closes');
  assert.equal(allAdded(sent, {ok: true, ...read('p2', ['a', 'b', 'c'])}), false, 'an answer about another paper');
  assert.equal(allAdded(sent, {ok: false, error: 'offline'}), false);
  assert.equal(allAdded(sent, undefined), false);
});
