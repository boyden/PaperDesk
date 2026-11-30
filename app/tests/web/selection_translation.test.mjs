import assert from 'node:assert/strict';
import test from 'node:test';
import {createSelectionNoteSaver,placeSelectionTranslation,remainingSelection,combineSelectionResults,prepareSelectionRequest,runSelectionRequest,selectionNote,snapshotSelection,startSelectionTranslation,selectionRequestIdentity,selectionAttemptState} from '../../web/src/translation/selectionTranslation.js';
const selection={key:'selection-a',page:2,quote:'First paragraph.\n\nSecond paragraph.',rects:[[.1,.2,.3,.05]],segments:[{page:2,quote:'First paragraph.',rects:[[.1,.2,.3,.05]]},{page:3,quote:'Second paragraph.',rects:[[.2,.3,.4,.06]]}]};
const preview={engine:'translation',remote:true,token:'token-a',payload:{requests:[{},{}]},review:{complete:true,service:'Microsoft',sections:[{text:selection.quote}]}};
const rows=[{batch:'old',translated:'Do not display this',created:0},{batch:'token-a',translated:'Second translation',created:2},{batch:'token-a',translated:'First translation',created:1}];
function fakeRequest(overrides={}){const calls=[];const request=async(path,body,signal)=>{calls.push({path,body,signal});if(path==='/translation/preview')return overrides.preview||preview;if(path.endsWith('/run'))return overrides.response||{completed:2,total:2,partial:false};return overrides.rows||rows;};return {request,calls};}
function scheduler(){let id=0;const tasks=new Map();return {schedule(fn,ms){tasks.set(++id,{fn,ms});return id;},cancelSchedule(id){tasks.delete(id);},async fire(ms){for(const [id,item] of tasks){if(item.ms===ms){tasks.delete(id);await item.fn();return;}}},tasks};}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('a temporary engine is part of the prepared selection snapshot',async()=>{
  const fake=fakeRequest();await prepareSelectionRequest('paper',selection,fake.request,{engine:'deepl'});
  assert.equal(fake.calls[0].body.translation_provider,'deepl');
});
test('history read failure can recover without a second translation execution',async()=>{
  const timer=scheduler(),states=[],fake=fakeRequest();let reads=0;
  const request=async(path,body,signal)=>{if(path.endsWith('/translations')&&reads++===0)throw new Error('read failed');return fake.request(path,body,signal);};
  const job=startSelectionTranslation({paperId:'paper',selection,request,onState:s=>states.push(s),...timer});
  await timer.fire(400);await job.send('Send');
  assert.equal(states.at(-1).recoverable,true);assert.equal(states.at(-1).uncertain,false);
  await job.read();assert.equal(states.at(-1).status,'success');
  assert.equal(fake.calls.filter(c=>c.path.endsWith('/run')).length,1);job.cancel();
});
test('a lost execution response is explicitly unknown and rereading still never executes again',async()=>{
  const timer=scheduler(),states=[],fake=fakeRequest();let executions=0;
  const request=async(path,body,signal)=>{if(path.endsWith('/run')){executions++;throw new Error('connection lost');}return fake.request(path,body,signal);};
  const job=startSelectionTranslation({paperId:'paper',selection,request,onState:s=>states.push(s),...timer});
  await timer.fire(400);await job.send('Send');assert.equal(states.at(-1).uncertain,true);
  await job.read();assert.equal(states.at(-1).status,'success');assert.equal(executions,1);job.cancel();
});
test('preparing is local; the explicit selection action runs only its immutable token',async()=>{
 for(const mode of ['translate_selection']){
  const {request,calls}=fakeRequest();const prepared=await prepareSelectionRequest('paper',selection,request,{mode});
  assert.equal(calls.length,1);assert.equal(calls[0].body.mode,mode);assert.equal(calls[0].body.automatic_selection,undefined);assert.deepEqual(calls[0].body.segments,selection.segments);
  const result=await runSelectionRequest('paper',prepared,request);
  assert.deepEqual(calls[1].body,{token:'token-a',action:'translate_selection'});assert.equal(result.content,'First translation\n\nSecond translation');
 }
});
test('the unified dictionary card queries directly on opening and on retry, with no Send state',async()=>{
 const word={key:'word',page:2,quote:'Prognostic',rects:[],segments:[{page:2,quote:'Prognostic',rects:[]}]};
 for(const token of ['dictionary-first','dictionary-retry']){
  const timer=scheduler(),states=[],fake=fakeRequest({preview:{...preview,token,payload:{requests:[{}]},review:{complete:true,kind:'dictionary',query:word.quote,service:'Youdao Dictionary',sections:[{text:word.quote}]}},rows:[{batch:token,translated:'英 /prɒɡˈnɒstɪk/\n\nadj. 预后的',created:1}],response:{completed:1,total:1}});
  const job=startSelectionTranslation({paperId:'paper',selection:word,mode:'dictionary',request:fake.request,onState:s=>states.push(s),...timer});
  await timer.fire(400);
  assert.equal(states.some(s=>s.status==='confirm'),false);
  assert.equal(states.at(-1).status,'success');
  assert.match(states.at(-1).content,/预后的/);
  assert.deepEqual(fake.calls.filter(c=>c.path.endsWith('/run')).map(c=>c.body),[{token,action:'lookup'}]);
  await job.send('Send');assert.equal(fake.calls.filter(c=>c.path.endsWith('/run')).length,1);
  job.cancel();
 }
});
test('local model uses the same immutable selection action',async()=>{
 const {request,calls}=fakeRequest({preview:{...preview,engine:'ai',remote:false},rows:[rows[2]],response:{}});
 const prepared=await prepareSelectionRequest('paper',selection,request);const result=await runSelectionRequest('paper',prepared,request);
 assert.equal(calls[1].path,'/ai/run');assert.deepEqual(calls[1].body,{token:'token-a',action:'translate_selection'});assert.equal(result.content,'First translation');
});
test('missing review, empty text and over-20k code points cannot run',async()=>{
 for(const value of [{quote:''},{quote:'x'.repeat(20001)},{quote:'short',segments:[{page:1,quote:'x'.repeat(20001),rects:[]}]}]){
  let calls=0;await assert.rejects(prepareSelectionRequest('paper',value,async()=>{calls++;}));assert.equal(calls,0);
 }
 const {request}=fakeRequest({preview:{token:'a',remote:true}});await assert.rejects(prepareSelectionRequest('paper',selection,request));
 const valid=fakeRequest();await prepareSelectionRequest('paper',{page:1,quote:'🧪'.repeat(20000)},valid.request);assert.equal(valid.calls.length,1);
});
test('400ms debounce can be cancelled without preparing or sending',async()=>{
 const timer=scheduler(),states=[],fake=fakeRequest();const job=startSelectionTranslation({paperId:'paper',selection,request:fake.request,onState:s=>states.push(s),...timer});
 job.cancel();await timer.fire(400);assert.equal(fake.calls.length,0);assert.deepEqual(states.map(s=>s.status),['waiting']);
});
test('explicit remote selection executes directly and repeat activation never runs twice',async()=>{
 const timer=scheduler(),fake=fakeRequest(),states=[];const job=startSelectionTranslation({paperId:'paper',selection,request:fake.request,onState:s=>states.push(s),...timer});
 await timer.fire(400);assert.equal(fake.calls.filter(c=>c.path.endsWith('/run')).length,1);assert.equal(states.at(-1).status,'success');assert.equal(states.some(s=>s.status==='confirm'),false);
 await Promise.all([job.send('Send'),job.send('Send')]);assert.equal(fake.calls.filter(c=>c.path.endsWith('/run')).length,1);assert.equal(states.at(-1).status,'success');assert.equal(timer.tasks.size,0);
});
test('late old preview cannot send or change UI after selection cancellation',async()=>{
 const timer=scheduler(),states=[];let resolve;const job=startSelectionTranslation({paperId:'paper',selection,request:()=>new Promise(r=>{resolve=r;}),onState:s=>states.push(s),...timer});
 const pending=timer.fire(400);job.cancel();const count=states.length;resolve(preview);await pending;await job.send('Send');assert.equal(states.length,count);
});
test('cancelling in flight prevents result fetch and late reopening',async()=>{
 const timer=scheduler(),calls=[],states=[];let resolveRun;const job=startSelectionTranslation({paperId:'paper',selection,request:async path=>{calls.push(path);if(path.endsWith('/preview'))return preview;if(path.endsWith('/run'))return new Promise(r=>{resolveRun=r;});throw Error('must not fetch');},onState:s=>states.push(s),...timer});
 const pending=timer.fire(400);await tick();job.cancel();resolveRun({completed:2,total:2});await pending;assert.equal(calls.length,2);assert.equal(states.some(s=>s.status==='success'),false);
});
test('timeout aborts and ignores a late response',async()=>{
 const timer=scheduler(),states=[];let resolve;const job=startSelectionTranslation({paperId:'paper',selection,request:()=>new Promise(r=>{resolve=r;}),onState:s=>states.push(s),...timer});
 const pending=timer.fire(400);await timer.fire(60000);assert.equal(states.at(-1).status,'error');resolve(preview);await pending;assert.equal(states.at(-1).status,'error');job.cancel();
});
test('partial or missing persisted chunks cannot be saved as a complete result',async()=>{
 for(const overrides of [{response:{partial:true,completed:1,total:2},rows:[rows[2]]},{rows:[rows[2]]}]){
  const fake=fakeRequest(overrides),result=await runSelectionRequest('paper',preview,fake.request,{approval:'Send'});assert.equal(result.partial,true);assert.equal(selectionNote(selection,result).content,result.content);assert.equal(result.partial,true);
 }
 const fake=fakeRequest({rows:[rows[0]]});await assert.rejects(runSelectionRequest('paper',preview,fake.request,{approval:'Send'}));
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

test('offscreen selection hides the card',()=>assert.equal(placeSelectionTranslation(null,{left:0,right:800,top:100,bottom:600}),null));

test('partial retry sends only missing passages and merges them with prior results',async()=>{
 const fullPreview={...preview,pages:[2,3],payload:{requests:[{page:2},{page:3}]},review:{...preview.review,sections:[{text:'First paragraph.'},{text:'Second paragraph.'}]}};
 const fake=fakeRequest({response:{partial:true,completed:1,total:2},rows:[rows[2]]});
 const first=await runSelectionRequest('paper',fullPreview,fake.request,{approval:'Send'});
 const remaining=remainingSelection(selection,first);assert.equal(remaining.quote,'Second paragraph.');assert.equal(remaining.page,3);assert.deepEqual(remaining.rects,selection.segments[1].rects);
 const combined=combineSelectionResults(first,{rows:[rows[1]],content:'Second translation',completed:1,total:1,partial:false});assert.equal(combined.partial,false);assert.equal(combined.completed,2);assert.equal(combined.content,'First translation\n\nSecond translation');
});
test('a complete model retry replaces its truncated output instead of appending both versions',()=>{
 const previous={rows:[{batch:'truncated',page:2,original:'First paragraph.',translated:'half',partial:1}],completed:0,total:1};
 const next={rows:[{batch:'complete',page:2,original:'First paragraph.',translated:'full',partial:0}],completed:1,total:1,partial:false};
 const combined=combineSelectionResults(previous,next,selection);
 assert.equal(combined.content,'full');assert.equal(combined.partial,false);assert.deepEqual(combined.rows.map(row=>row.batch),['complete']);assert.deepEqual(combined.taskTokens,['truncated','complete']);
});
test('recovered passages return to source order, including selections appended in reverse page order',()=>{
 const source={segments:[{page:3,quote:'third page'},{page:1,quote:'first page'}]};
 const combined=combineSelectionResults({rows:[{page:1,original:'first page',translated:'one'}],completed:1,total:2},{rows:[{page:3,original:'third page',translated:'three'}],completed:1,total:1,partial:false},source);
 assert.equal(combined.content,'three\n\none');
});

test('unknown source pages remain unknown and cannot silently query or save against PDF page one',async()=>{
 const snapshot=snapshotSelection({quote:'word',page:0,segments:[{page:0,quote:'word',rects:[]}]});assert.equal(snapshot.page,null);assert.equal(snapshot.segments[0].page,0);
 let calls=0;await assert.rejects(prepareSelectionRequest('paper',snapshot,async()=>{calls++;}),/来源页码未知/);assert.equal(calls,0);
});

test('partial retries reject a changed service or target before execution and retain the original result source',async()=>{
 const previous={partial:true,content:'Kept partial translation',provider:'Original service',preview,requestIdentity:selectionRequestIdentity(preview),rows:[rows[2]],completed:1,total:2,pending:[{page:3,quote:'remaining'}]};
 const timer=scheduler(),fake=fakeRequest({preview:{...preview,review:{...preview.review,target:'Changed language'}}}),states=[];
 const job=startSelectionTranslation({paperId:'paper',selection,expectedIdentity:previous.requestIdentity,request:fake.request,onState:value=>states.push(selectionAttemptState(previous,value,selection)),...timer});await timer.fire(400);
 assert.equal(fake.calls.filter(c=>c.path.endsWith('/run')).length,0);assert.equal(states.at(-1).status,'error');assert.match(states.at(-1).error,/设置发生变化/);assert.equal(states.at(-1).content,previous.content);assert.equal(states.at(-1).provider,previous.provider);assert.equal(states.at(-1).preview,preview);assert.equal(states.at(-1).partial,true);job.cancel();
});
