import test from 'node:test';
import assert from 'node:assert/strict';
import {deletionReceipt,removeDeletedNote,restoreDeletedNote,undoNoteDeletion,createNoteDeleteRunner} from '../../web/src/notes/noteDeletion.js';
import {groupReviewNotes,reviewPage,filterReviewNotes} from '../../web/src/notes/noteReviewModel.js';
const note={id:'same-note',paper_id:'paper/no-pdf',kind:'vocabulary',page:0,content:'Saved meaning',tags:['one','two'],created:1};
test('one delete removes all same-ID projections without touching other notes or filter context; undo restores the same ID once',()=>{
  const notes=[note,{id:'other',paper_id:'other',kind:'summary',content:'Keep',tags:[],created:2}],prefs={section:'notes',kind:'all',group:'tags',order:'desc',size:20};
  assert.equal(groupReviewNotes(notes,prefs).flatMap(group=>group.rows).filter(row=>row.id===note.id).length,2);
  const removed=removeDeletedNote([...notes,note],note.id);assert.deepEqual(removed,[notes[1]]);
  assert.equal(groupReviewNotes(removed,prefs).flatMap(group=>group.rows).some(row=>row.id===note.id),false);
  const restored=restoreDeletedNote(removed,note);assert.equal(restored.filter(row=>row.id===note.id).length,1);
  assert.equal(filterReviewNotes(restored,{...prefs,tag:'one'})[0].id,note.id);
  assert.equal(reviewPage(Array.from({length:41},(_,id)=>({id})),{page:2,size:20}).page,2);
  assert.equal(prefs.group,'tags');
});
test('undo posts the exact delete history receipt and does not apply a later history operation',async()=>{
  const receipt=deletionReceipt(note,{note_id:note.id,paper_id:note.paper_id,history_seq:42}),calls=[];
  const changed=async(path,options)=>{calls.push([path,JSON.parse(options.body)]);throw Error('历史顶层已变化');};
  await assert.rejects(undoNoteDeletion(receipt,changed),/历史顶层/);
  assert.deepEqual(calls,[['/papers/paper%2Fno-pdf/history/undo',{expected_seq:42}]]);
  assert.equal(receipt.note.id,'same-note');assert.equal(receipt.seq,42);
  assert.equal(await undoNoteDeletion(receipt,async()=>({undo:1})).then(r=>r.undo),1);
});
test('missing or mismatched receipts do not claim a safe undo or send an unguarded history request',async()=>{
  for(const response of [{ok:true},{note_id:'another',paper_id:note.paper_id,history_seq:42},{note_id:note.id,paper_id:note.paper_id,history_seq:-1}]){
    const receipt=deletionReceipt(note,response);assert.equal(receipt.seq,null);
    await assert.rejects(undoNoteDeletion(receipt,()=>assert.fail('unsafe undo')),/未执行撤销/);
  }
});
test('double delete dispatches one request and failures release the lock without removing a card',async()=>{
  const runner=createNoteDeleteRunner();let calls=0,release;const notes=[note];
  const action=()=>{calls++;return new Promise(resolve=>{release=resolve;});};
  const a=runner.run(action),b=runner.run(action);assert.equal(a,b);await Promise.resolve();assert.equal(calls,1);release();await a;
  await assert.rejects(runner.run(async()=>{throw Error('disk full');}),/disk full/);
  assert.deepEqual(notes,[note]);assert.equal(await runner.run(async()=>true),true);
});
