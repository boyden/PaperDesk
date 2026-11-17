import assert from 'node:assert/strict';
import test from 'node:test';
import {createSelectionNoteSaver,placeSelectionTranslation,runSelectionTranslation,selectionNote,snapshotSelection,startSelectionTranslation} from '../web/src/selectionTranslation.js';
const selection={key:'selection-a',page:2,quote:'First paragraph.\n\nSecond paragraph.',rects:[[.1,.2,.3,.05]],segments:[{page:2,quote:'First paragraph.',rects:[[.1,.2,.3,.05]]},{page:3,quote:'Second paragraph.',rects:[[.2,.3,.4,.06]]}]};
const preview={engine:'translation',remote:true,selection_action:true,token:'token-a',payload:{requests:[{},{}]},review:{service:'公开翻译'}};
const rows=[{batch:'old',translated:'Do not display this',created:0},{batch:'token-a',translated:'第二段译文',created:2},{batch:'token-a',translated:'第一段译文',created:1}];
function fakeRequest(overrides={}){const calls=[];const request=async(path,body,signal)=>{calls.push({path,body,signal});if(path==='/translation/preview')return overrides.preview||preview;if(path.endsWith('/run'))return overrides.response||{completed:2,total:2,partial:false};return overrides.rows||rows;};return {request,calls};}
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('selection preview sends the immutable geometry and only its batch becomes the result',async()=>{
 const {request,calls}=fakeRequest();const result=await runSelectionTranslation('paper',selection,request);
 assert.equal(calls[0].path,'/translation/preview');assert.equal(calls[0].body.automatic_selection,true);assert.equal(calls[0].body.mode,'translate_selection');assert.deepEqual(calls[0].body.segments,selection.segments);
 assert.deepEqual(calls[1].body,{token:'token-a',action:'translate_selection'});assert.equal(calls[2].path,'/papers/paper/translations');
 assert.equal(result.content,'第一段译文\n\n第二段译文');assert.equal(result.partial,false);
});
test('local model uses ai/run with the selection action',async()=>{
 const {request,calls}=fakeRequest({preview:{token:'token-a',selection_action:true,remote:false},response:{content:'not used'},rows:[rows[2]]});
 const result=await runSelectionTranslation('paper',selection,request);
 assert.equal(calls[1].path,'/ai/run');assert.equal(calls[1].body.action,'translate_selection');assert.equal(result.content,'第一段译文');
});
test('remote model and an unapproved auto token never reach run',async()=>{
 for(const value of [{token:'a',selection_action:true,remote:true},{...preview,selection_action:false}]){
  const {request,calls}=fakeRequest({preview:value});await assert.rejects(runSelectionTranslation('paper',selection,request));assert.equal(calls.length,1);
 }
});
test('empty or over-20k selection is rejected before any request',async()=>{
 for(const value of [{quote:''},{quote:'x'.repeat(20001)},{quote:'short',segments:[{page:1,quote:'x'.repeat(20001),rects:[]}]}]){
  let calls=0;await assert.rejects(runSelectionTranslation('paper',value,async()=>{calls++;}));assert.equal(calls,0);
 }
});
test('cancelling the 400ms debounce sends nothing even if its queued callback fires',async()=>{
 let callback,delay,cleared=false,calls=0;const states=[];
 const job=startSelectionTranslation({paperId:'paper',selection,request:async()=>{calls++;},onState:s=>states.push(s),schedule:(fn,ms)=>{callback=fn;delay=ms;return 7;},cancelSchedule:id=>{assert.equal(id,7);cleared=true;}});
 assert.equal(delay,400);assert.equal(calls,0);job.cancel();await callback();assert.equal(calls,0);assert.equal(cleared,true);assert.deepEqual(states.map(s=>s.status),['waiting']);
});
test('old preview ignores abort but cannot run or overwrite a newer result',async()=>{
 let oldResolve,oldStart,newStart,oldRun=0;const states=[],completed=[];
 const old=startSelectionTranslation({paperId:'paper',selection,request:path=>{if(path.endsWith('/preview'))return new Promise(resolve=>{oldResolve=resolve;});oldRun++;return Promise.resolve({});},onState:s=>states.push(s),onComplete:r=>completed.push(r),schedule:fn=>{oldStart=fn;},cancelSchedule:()=>{}});
 const oldPending=oldStart();old.cancel();
 const {request}=fakeRequest();startSelectionTranslation({paperId:'paper',selection:{...selection,key:'selection-b'},request,onState:s=>states.push(s),onComplete:r=>completed.push(r),schedule:fn=>{newStart=fn;},cancelSchedule:()=>{}});
 await newStart();oldResolve(preview);await oldPending;assert.equal(oldRun,0);assert.equal(states.at(-1).key,'selection-b');assert.equal(states.filter(s=>s.status==='success').length,1);assert.equal(completed.length,1);
});
test('cancelling after run begins prevents loading result rows and complete callbacks',async()=>{
 let start,resolveRun;const calls=[],states=[];const job=startSelectionTranslation({paperId:'paper',selection,request:async path=>{calls.push(path);if(path.endsWith('/preview'))return preview;if(path.endsWith('/run'))return new Promise(resolve=>{resolveRun=resolve;});throw new Error('must not load rows');},onState:s=>states.push(s),schedule:fn=>{start=fn;},cancelSchedule:()=>{}});
 const pending=start();await tick();job.cancel();resolveRun({completed:2,total:2});await pending;
 assert.equal(calls.length,2);assert.equal(states.some(s=>s.status==='success'),false);
});
test('partial translation remains visible but cannot silently become a complete note',async()=>{
 const {request}=fakeRequest({response:{partial:true,completed:1,total:2},rows:[rows[2]]});
 const result=await runSelectionTranslation('paper',selection,request);assert.equal(result.partial,true);assert.equal(result.completed,1);assert.equal(result.total,2);
 assert.throws(()=>selectionNote(selection,result),/尚未完整/);
});
test('missing persisted chunks are partial even if the run response claims success',async()=>{
 const {request}=fakeRequest({rows:[rows[2]]});const result=await runSelectionTranslation('paper',selection,request);assert.equal(result.partial,true);assert.equal(result.completed,1);assert.equal(result.total,2);
});
test('empty persisted results fail instead of using mixed original/translation response text',async()=>{
 const {request}=fakeRequest({rows:[rows[0]]});await assert.rejects(runSelectionTranslation('paper',selection,request),/没有收到译文/);
});
test('edited note preserves all source pages and rectangles and snapshots are independent',()=>{
 const snapshot=snapshotSelection(selection),note=selectionNote(snapshot,{content:'original output'},'  edited output  ');
 assert.equal(note.kind,'excerpt');assert.equal(note.content,'edited output');assert.equal(note.quote,selection.quote);assert.deepEqual(note.segments,selection.segments);assert.deepEqual(note.rects,selection.rects);
 note.segments[0].rects[0][0]=.9;assert.equal(selection.segments[0].rects[0][0],.1);assert.equal(snapshot.segments[0].rects[0][0],.1);
});
test('double click and later repeated save create one note, failed saves can retry',async()=>{
 const saver=createSelectionNoteSaver();let calls=0;const save=async()=>{calls++;return {id:'note'};};
 await Promise.all([saver.save('a',{},save),saver.save('a',{},save)]);await saver.save('a',{},save);assert.equal(calls,1);
 await assert.rejects(saver.save('b',{},async()=>{throw new Error('offline');}));await saver.save('b',{},save);assert.equal(calls,2);
});
test('placement stays within narrow and large readers and avoids selection toolbar',()=>{
 for(const bounds of [{left:20,top:100,right:1000,bottom:850},{left:0,top:80,right:360,bottom:650}]){
  const toolbar={left:bounds.left+12,top:280,right:bounds.right-12,bottom:330},anchor={left:80,top:340,right:280,bottom:400},height=300;
  const p=placeSelectionTranslation(anchor,bounds,{height},toolbar),bottom=p.top+Math.min(height,p.maxHeight);
  assert.ok(p.left>=bounds.left);assert.ok(p.left+p.width<=bounds.right);assert.ok(p.top>=bounds.top);assert.ok(bottom<=bounds.bottom);
  assert.ok(p.left+p.width<=toolbar.left||p.left>=toolbar.right||bottom<=toolbar.top||p.top>=toolbar.bottom);
 }
});
