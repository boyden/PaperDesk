import test from 'node:test';
import assert from 'node:assert/strict';
import {createEditAutosave} from '../../web/src/shared/editAutosave.js';
import {createEditDraftStore} from '../../web/src/shared/editDrafts.js';
import {noteEditorDraft,noteEditorDirty,noteEditorValues} from '../../web/src/notes/noteEditorModel.js';
import {noteEditSubmission,noteRecordAfterWrite} from '../../web/src/notes/noteEditSubmission.js';
import {mergeNoteConflict} from '../../web/src/notes/noteConflict.js';

// Two independent page closures share the server only. These stores exercise the
// production transport/revision queue, not the unversioned autosave test store.
const copy=value=>structuredClone(value);
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const failure=(status,message)=>Object.assign(Error(message),{status});
const deferred=()=>{let resolve;const promise=new Promise(yes=>{resolve=yes;});return {promise,resolve};};
const settle=async()=>{for(let n=0;n<40;n++)await Promise.resolve();};
const original={id:'same-note',paper_id:'same-paper',kind:'summary',page:2,
  content:'Original observation',tags:[],color:'yellow',quote:'Original quote',
  rects:[[.1,.2,.3,.04]],segments:[{page:2,quote:'Original quote',rects:[[.1,.2,.3,.04]]}],geometry:{},old_file_anchor:false};

function fixture(initial=original){
  let note=copy(initial),draft={revision:0,value:null},draftFailures=0,noteFailures=0,readFailures=0,clearHook=null,waitWrite=null,waitDraft=null;
  const calls=[],controllers=[];
  const response=(status,body)=>({ok:status<300,status,json:async()=>copy(body)});
  const getDraft=()=>copy(draft);
  const held=(content,base=note)=>({record:copy(base),draft:{...noteEditorDraft(base),content},creation:null});
  function replaceDraft(value){draft={revision:draft.revision+1,value:copy(value)};}
  async function fetchImpl(url,request){
    const method=request.method,body=request.body?JSON.parse(request.body):null;
    const call={method,url,body:copy(body)};calls.push(call);
    if(method==='GET'){call.status=200;return response(200,draft);}
    if(method==='PUT'&&waitDraft){const pending=waitDraft;waitDraft=null;pending.started.resolve();await pending.done.promise;}
    if(method==='PUT'&&draftFailures){draftFailures--;call.status=503;return response(503,{detail:'Synthetic draft503'});}
    if(method==='DELETE'&&clearHook){const fn=clearHook;clearHook=null;fn();}
    if(body.expected_revision!==draft.revision){call.status=409;return response(409,{detail:'Synthetic stale draft revision'});}
    replaceDraft(method==='DELETE'?null:body.value);call.status=200;return response(200,draft);
  }
  function make(record=note){
    const store=createEditDraftStore('note:same-paper:same-note',{fetchImpl});
    const controller=createEditAutosave({record:copy(record),draft:noteEditorDraft(record),store,delay:100000,
      values:(base,value)=>noteEditorValues(base,value,10),dirty:noteEditorDirty,
      read:async()=>{if(readFailures){readFailures--;throw failure(503,'Synthetic note read503');}return copy(note);},
      merge:mergeNoteConflict,
      write:async(values,base)=>{
        const body=base.id?noteEditSubmission(base,values):copy(values),call={method:base.id?'PATCH':'POST',id:base.id,body:copy(body)};calls.push(call);
        if(waitWrite){const pending=waitWrite;waitWrite=null;pending.started.resolve();await pending.done.promise;}
        if(noteFailures){noteFailures--;call.status=503;throw failure(503,'Synthetic note503');}
        if(Object.entries(body.expected_fields||{}).some(([key,value])=>!equal(note[key],value))){call.status=409;throw failure(409,'Synthetic note field conflict');}
        if(!base.id)note={...copy(base),...copy(values),id:'created-note'};
        for(const key of ['content','tags','color','page'])if(key in body)note[key]=copy(body[key]);
        if('content' in body&&typeof note.personal_content==='string')note.personal_content=note.content;
        call.status=200;
        return noteRecordAfterWrite(note,values,{ok:true});
      }});
    controllers.push(controller);return controller;
  }
  return {make,calls,note:()=>copy(note),draft:getDraft,held,replaceDraft,
    editNote(values){note={...note,...copy(values)};},
    failDraft(count=1){draftFailures=count;},failNote(count=1){noteFailures=count;},failRead(count=1){readFailures=count;},
    onClear(fn){clearHook=fn;},slowNextWrite(){waitWrite={started:deferred(),done:deferred()};return waitWrite;},
    slowNextDraft(){waitDraft={started:deferred(),done:deferred()};return waitDraft;},
    dispose(){controllers.forEach(controller=>controller.dispose());}};
}
const edit=(controller,content)=>controller.update({...controller.state().draft,content});
const savedWrites=f=>f.calls.filter(call=>call.method==='PATCH'&&call.status===200);
const assertSource=(f)=>{for(const key of ['id','paper_id','quote','rects','segments','geometry'])assert.deepEqual(f.note()[key],original[key],key);};

test('A02: two opened pages review A/B, save the same ID, leave and reopen both bodies',async t=>{
  const f=fixture();t.after(()=>f.dispose());const a=f.make(),b=f.make();
  await Promise.all([a.restore(),b.restore()]);
  edit(a,'Window A accepted');assert.equal(await a.sync(),true);
  edit(b,'Window B kept input');assert.equal(await b.sync(),false);
  assert.equal(f.note().content,'Window A accepted');assert.equal(b.state().draft.content,'Window B kept input');
  assert.equal(b.state().conflicted,true);assert.equal(await b.inspectConflict(),true);
  assert.equal(b.state().review.current.content,'Window A accepted');assert.equal(b.state().review.mine.content,'Window B kept input');
  assert.match(b.state().draft.content,/Window A accepted/);assert.match(b.state().draft.content,/Window B kept input/);
  assert.equal(await b.resolveConflict(),true);assert.equal(await b.leave(),true);
  const reopened=f.make();await reopened.restore();assert.equal(reopened.state().draft.content,'Window A accepted\n\nWindow B kept input');
  assert.equal(f.draft().value,null);assert.ok(savedWrites(f).every(call=>call.id===original.id));assertSource(f);
});

test('pending A draft is not overwritten by B; both remain in the reviewed same-ID result',async t=>{
  const f=fixture();t.after(()=>f.dispose());const a=f.make(),b=f.make();await Promise.all([a.restore(),b.restore()]);
  edit(a,'Window A not yet submitted');await settle();
  edit(b,'Window B pending');assert.equal(await b.sync(),false);
  assert.equal(f.draft().value.draft.content,'Window A not yet submitted');assert.equal(savedWrites(f).length,0);
  assert.equal(await b.inspectConflict(),true);assert.equal(b.state().review.other.draft.content,'Window A not yet submitted');
  assert.equal(await b.resolveConflict(),true);assert.match(f.note().content,/Window A not yet submitted/);assert.match(f.note().content,/Window B pending/);
  // The original writer cannot subsequently restore its stale pending content.
  assert.equal(await a.sync(),false);assert.equal(a.state().conflicted,true);assert.match(f.note().content,/Window B pending/);assertSource(f);
});

test('queued rapid B edits cannot use a collision read to overwrite the pending A draft',async t=>{
  const f=fixture();t.after(()=>f.dispose());const a=f.make(),b=f.make();await Promise.all([a.restore(),b.restore()]);
  edit(a,'A durable pending input');await settle();
  edit(b,'B first input');edit(b,'B newest input');
  assert.equal(await b.sync(),false);assert.equal(b.state().conflicted,true);assert.equal(b.state().draft.content,'B newest input');
  assert.equal(f.draft().value.draft.content,'A durable pending input');assert.equal(savedWrites(f).length,0);
  const calls=f.calls.length;edit(b,'B newest continuation');await settle();assert.equal(f.calls.length,calls);
  assert.equal(f.draft().value.draft.content,'A durable pending input');
  assert.equal(await b.inspectConflict(),true);assert.equal(await b.resolveConflict(),true);
  assert.match(f.note().content,/A durable pending input/);assert.match(f.note().content,/B newest continuation/);
});

test('a domain-only expected_fields409 cannot overwrite A even with a valid draft revision',async t=>{
  const f=fixture();t.after(()=>f.dispose());const b=f.make();await b.restore();
  f.editNote({content:'A saved through another entry',tags:['remote']});edit(b,'B local body');
  assert.equal(await b.sync(),false);assert.ok(f.calls.some(call=>call.method==='PATCH'&&call.status===409));
  assert.equal(await b.inspectConflict(),true);assert.equal(await b.resolveConflict(),true);
  assert.equal(f.note().content,'A saved through another entry\n\nB local body');assert.deepEqual(f.note().tags,['remote']);assertSource(f);
});

test('a pending draft already equal to saved A is included once in the merge',async t=>{
  const f=fixture();t.after(()=>f.dispose());const b=f.make();await b.restore();
  f.replaceDraft(f.held('Saved A',original));f.editNote({content:'Saved A'});edit(b,'Local B');
  assert.equal(await b.sync(),false);assert.equal(await b.inspectConflict(),true);
  assert.equal(b.state().draft.content,'Saved A\n\nLocal B');assert.equal(await b.resolveConflict(),true);
  assert.equal(f.note().content,'Saved A\n\nLocal B');
});

test('a third draft change after review requires another review and preserves all inputs',async t=>{
  const f=fixture();t.after(()=>f.dispose());const b=f.make();await b.restore();
  f.editNote({content:'Saved A'});edit(b,'Local B');await b.sync();await b.inspectConflict();
  f.replaceDraft(f.held('Third pending C'));
  assert.equal(await b.resolveConflict(),false);assert.equal(b.state().conflicted,true);assert.equal(b.state().review,null);
  assert.equal(f.note().content,'Saved A');assert.equal(f.draft().value.draft.content,'Third pending C');assert.match(b.state().draft.content,/Local B/);
  assert.equal(await b.inspectConflict(),true);assert.equal(await b.resolveConflict(),true);
  for(const body of ['Saved A','Local B','Third pending C'])assert.ok(f.note().content.includes(body),body);assertSource(f);
});

test('a third note change after review still uses CAS and cannot be silently replaced',async t=>{
  const f=fixture();t.after(()=>f.dispose());const b=f.make();await b.restore();f.editNote({content:'Saved A'});
  edit(b,'Local B');await b.sync();await b.inspectConflict();f.editNote({content:'New saved C'});
  assert.equal(await b.resolveConflict(),false);assert.equal(f.note().content,'New saved C');assert.equal(b.state().conflicted,true);
  assert.equal(await b.inspectConflict(),true);assert.equal(await b.resolveConflict(),true);
  for(const body of ['Saved A','Local B','New saved C'])assert.ok(f.note().content.includes(body),body);assertSource(f);
});

test('stale cleanup409 leaves another pending draft intact and does not trap the committed editor',async t=>{
  const f=fixture();t.after(()=>f.dispose());const a=f.make();await a.restore();edit(a,'Committed A');
  f.onClear(()=>f.replaceDraft(f.held('Another pending B')));
  assert.equal(await a.sync(),true);assert.equal(await a.leave(),true);assert.equal(f.note().content,'Committed A');
  assert.equal(f.draft().value.draft.content,'Another pending B');assert.ok(f.calls.some(call=>call.method==='DELETE'&&call.status===409));
  edit(a,'New A input');assert.equal(await a.sync(),false);assert.equal(f.draft().value.draft.content,'Another pending B');assertSource(f);
});

test('cancelled review retains both bodies durably, closes and reopens without accepting the merge',async t=>{
  const f=fixture();t.after(()=>f.dispose());const a=f.make(),b=f.make();await Promise.all([a.restore(),b.restore()]);
  edit(a,'Pending A');await settle();edit(b,'Pending B');await b.sync();await b.inspectConflict();
  // UI cancel only hides review: it must not accept a merge, discard B, or write A.
  const writes=savedWrites(f).length;assert.equal(await b.leave(),true);assert.equal(savedWrites(f).length,writes);
  for(const body of ['Pending A','Pending B'])assert.ok(f.draft().value.draft.content.includes(body));
  assert.ok(f.draft().value.review);b.dispose();
  const reopened=f.make();await reopened.restore();assert.equal(reopened.state().conflicted,true);assert.ok(reopened.state().review);
  assert.equal(await reopened.sync(),false);assert.equal(savedWrites(f).length,writes);assert.equal(f.note().content,original.content);
  assert.equal(await reopened.inspectConflict(),true);assert.match(reopened.state().review.mine.content,/Pending B/);
  assert.equal(await reopened.resolveConflict(),true);assert.equal(await reopened.leave(),true);assert.match(f.note().content,/Pending A/);assert.match(f.note().content,/Pending B/);
});

test('failed conflict read preserves local B and retries the same conflict',async t=>{
  const f=fixture();t.after(()=>f.dispose());const b=f.make();await b.restore();f.editNote({content:'Saved A'});edit(b,'Kept B');await b.sync();f.failRead();
  assert.equal(await b.inspectConflict(),false);assert.equal(b.state().draft.content,'Kept B');assert.equal(b.state().conflicted,true);assert.equal(f.note().content,'Saved A');
  assert.equal(await b.inspectConflict(),true);assert.equal(await b.resolveConflict(),true);assert.match(f.note().content,/Kept B/);
});

test('slow merge save serializes later typing without replacing it with the earlier reply',async t=>{
  const f=fixture();t.after(()=>f.dispose());const b=f.make();await b.restore();f.editNote({content:'Saved A'});edit(b,'Local B');await b.sync();await b.inspectConflict();
  const slow=f.slowNextWrite(),saving=b.resolveConflict();await slow.started.promise;
  edit(b,b.state().draft.content+'\nNewest input');slow.done.resolve();assert.equal(await saving,true);
  assert.ok(f.note().content.includes('Saved A'));assert.ok(f.note().content.includes('Local B'));assert.ok(f.note().content.includes('Newest input'));
  assert.equal(f.note().content,b.state().draft.content);assert.equal(await b.leave(),true);assert.equal(f.draft().value,null);assertSource(f);
});

test('draft503 during reviewed save keeps both inputs and retry can complete the same note',async t=>{
  const f=fixture();t.after(()=>f.dispose());const b=f.make();await b.restore();f.editNote({content:'Saved A'});edit(b,'Local B');await b.sync();await b.inspectConflict();f.failDraft();
  assert.equal(await b.resolveConflict(),false);assert.equal(f.note().content,'Saved A');assert.equal(b.state().conflicted,true);
  assert.match(b.state().draft.content,/Saved A/);assert.match(b.state().draft.content,/Local B/);
  assert.equal(await b.leave(),true,'the earlier reviewed draft is already durably retained');assert.ok(f.draft().value.review);
  assert.equal(f.draft().value.draft.content,'Saved A\n\nLocal B');
  assert.equal(await b.resolveConflict(),true);assert.equal(await b.leave(),true);assert.match(f.note().content,/Local B/);assertSource(f);
});

test('new input in a cancelled review cannot leave safely while its draft fails to persist',async t=>{
  const f=fixture();t.after(()=>f.dispose());const b=f.make();await b.restore();f.editNote({content:'Saved A'});edit(b,'Local B');await b.sync();await b.inspectConflict();
  f.failDraft(5);f.failNote(5);edit(b,b.state().draft.content+'\nNewest review input');
  assert.equal(await b.leave(),false);assert.match(b.state().draft.content,/Newest review input/);
  assert.equal(f.draft().value.draft.content,'Saved A\n\nLocal B');assert.equal(f.note().content,'Saved A');
  f.failDraft(0);f.failNote(0);assert.equal(await b.inspectConflict(),true);assert.equal(await b.leave(),true);
  const reopened=f.make();await reopened.restore();assert.match(reopened.state().draft.content,/Newest review input/);assert.equal(reopened.state().conflicted,true);
  assert.equal(await reopened.resolveConflict(),true);assert.match(f.note().content,/Newest review input/);assertSource(f);
});

test('typing during a slow reviewed draft write is retained before the domain write and can reopen',async t=>{
  const f=fixture();t.after(()=>f.dispose());const b=f.make();await b.restore();f.editNote({content:'Saved A'});edit(b,'Local B');await b.sync();await b.inspectConflict();
  const slow=f.slowNextDraft(),saving=b.resolveConflict();await slow.started.promise;
  edit(b,b.state().draft.content+'\nNew while staging');slow.done.resolve();assert.equal(await saving,true);
  assert.equal(f.note().content,'Saved A\n\nLocal B\nNew while staging');assert.equal(await b.leave(),true);
  const reopened=f.make();await reopened.restore();assert.equal(reopened.state().draft.content,f.note().content);assertSource(f);
});

test('another writer during a slow review stage cannot be overwritten by queued review edits',async t=>{
  const f=fixture();t.after(()=>f.dispose());const b=f.make();await b.restore();f.editNote({content:'Saved A'});edit(b,'Local B');await b.sync();
  const slow=f.slowNextDraft(),reviewing=b.inspectConflict();await slow.started.promise;
  edit(b,b.state().draft.content+'\nNewest B in review');f.replaceDraft(f.held('Third pending C'));slow.done.resolve();
  assert.equal(await reviewing,false);assert.equal(b.state().conflicted,true);assert.equal(b.state().review,null);
  assert.equal(await b.leave(),false);assert.equal(f.draft().value.draft.content,'Third pending C');assert.equal(f.note().content,'Saved A');
  assert.match(b.state().draft.content,/Newest B in review/);assert.equal(await b.inspectConflict(),true);assert.equal(await b.resolveConflict(),true);
  for(const body of ['Saved A','Local B','Newest B in review','Third pending C'])assert.ok(f.note().content.includes(body),body);assertSource(f);
});

test('note503 after durable merge supports leave/reopen and same-ID retry without data loss',async t=>{
  const f=fixture();t.after(()=>f.dispose());const b=f.make();await b.restore();f.editNote({content:'Saved A'});edit(b,'Local B');await b.sync();await b.inspectConflict();f.failNote(2);
  assert.equal(await b.resolveConflict(),false);assert.equal(f.note().content,'Saved A');assert.equal(await b.leave(),true);await settle();
  assert.match(f.draft().value.draft.content,/Saved A/);assert.match(f.draft().value.draft.content,/Local B/);
  const reopened=f.make();await reopened.restore();assert.equal(await reopened.sync(),true);assert.equal(f.note().content,'Saved A\n\nLocal B');
  assert.ok(savedWrites(f).every(call=>call.id===original.id));assertSource(f);
});

test('draft and note503 together leave latest input visible and never claim unsafe close succeeded',async t=>{
  const f=fixture();t.after(()=>f.dispose());const b=f.make();await b.restore();f.failDraft(5);f.failNote(5);edit(b,'Latest B not durable');
  assert.equal(await b.sync(),false);assert.equal(await b.leave(),false);assert.equal(b.state().draft.content,'Latest B not durable');assert.equal(f.note().content,original.content);
  f.failDraft(0);f.failNote(0);edit(b,'Latest B after recovery');assert.equal(await b.sync(),true);assert.equal(await b.leave(),true);assert.equal(f.note().content,'Latest B after recovery');assertSource(f);
});

test('field merge retains independent changes and submits only dirty fields against current values',()=>{
  const base={...original,quote:'',rects:[],segments:[],tags:['base']},mine={...noteEditorDraft(base),tags:'base, Local',color:'pink',page:'3'};
  const current={...base,content:'Remote body',tags:['base','Remote'],color:'blue',page:4};
  const next=mergeNoteConflict(base,mine,current,null);
  assert.equal(next.content,'Remote body','unchanged local body follows the current saved body');
  assert.equal(next.tags,'base, Remote, Local');assert.equal(next.color,'pink');assert.equal(next.page,'3');
  const patch=noteEditSubmission(current,noteEditorValues(current,next,10));
  assert.deepEqual(patch,{tags:['base','Remote','Local'],color:'pink',page:3,
    expected_fields:{tags:['base','Remote'],color:'blue',page:4}});
  assert.equal(patch.content,undefined);assert.deepEqual(base.tags,['base']);
});

test('AI conflict review shows personal bodies but CAS compares complete raw stored content',async t=>{
  const provenance={answer_id:'same-answer',question:'完整原问题 Ω 中文',answer:'Original generated answer',
    source:{status:'known',pages:[2,3],segments:copy(original.segments),figures:[{label:'图 1',image:'data:image/png;base64,c3ludGhldGlj'}]}};
  const ai={...original,content:'Legacy raw wrapper O\n\n> hidden historical footer',personal_content:'Old personal body',ai_source:provenance};
  const f=fixture(ai);t.after(()=>f.dispose());const b=f.make();await b.restore();
  const rawA='Latest raw wrapper A\n\n> preserved historical source wrapper';
  const visibleA='Saved A **中文**\n\n![图](data:image/png;base64,QQ==)',visibleB='Local B Ω\n\n$\\alpha_1$';
  f.editNote({content:rawA,personal_content:visibleA});edit(b,visibleB);assert.equal(await b.sync(),false);
  assert.equal(await b.inspectConflict(),true);assert.equal(b.state().review.current.content,rawA);
  assert.equal(b.state().draft.content,visibleA+'\n\n'+visibleB);assert.equal(await b.resolveConflict(),true);
  const accepted=savedWrites(f).at(-1);
  assert.equal(accepted.body.expected_fields.content,rawA,'projected personal text must never be the CAS baseline');
  assert.equal(accepted.body.content,visibleA+'\n\n'+visibleB);assert.equal(accepted.id,ai.id);
  assert.deepEqual(f.note().ai_source,provenance);assert.equal(f.note().personal_content,visibleA+'\n\n'+visibleB);
  const reopened=f.make();await reopened.restore();assert.equal(reopened.state().draft.content,visibleA+'\n\n'+visibleB);
  for(const key of ['id','paper_id','quote','rects','segments','geometry'])assert.deepEqual(f.note()[key],ai[key],key);
});

test('a newly created editor gains same-ID conflict recovery without another create',async t=>{
  const fresh={...original,id:undefined,draft_key:'new-creation-token',content:'',quote:'',rects:[],segments:[]};
  const f=fixture(fresh);t.after(()=>f.dispose());const editor=f.make();await editor.restore();
  edit(editor,'Created original body');assert.equal(await editor.sync(),true);assert.equal(editor.state().record.id,'created-note');
  assert.equal(f.calls.filter(call=>call.method==='POST').length,1);
  f.editNote({content:'Other window A after creation'});edit(editor,'Same editor B after creation');
  assert.equal(await editor.sync(),false);assert.equal(editor.state().conflicted,true);assert.equal(await editor.inspectConflict(),true);
  assert.equal(await editor.resolveConflict(),true);assert.equal(await editor.leave(),true);
  assert.equal(f.note().content,'Other window A after creation\n\nSame editor B after creation');assert.equal(f.note().id,'created-note');
  assert.equal(f.calls.filter(call=>call.method==='POST').length,1);assert.ok(savedWrites(f).every(call=>call.id==='created-note'));
});

test('restoring an old review cannot remove the current old-PDF warning',async t=>{
  const f=fixture();t.after(()=>f.dispose());const b=f.make();await b.restore();
  f.editNote({content:'Saved A'});edit(b,'Pending B');await b.sync();await b.inspectConflict();
  assert.equal(f.draft().value.review.current.old_file_anchor,false);assert.equal(await b.leave(),true);b.dispose();
  f.editNote({old_file_anchor:true});const reopened=f.make();await reopened.restore();
  assert.equal(reopened.state().record.old_file_anchor,true);assert.equal(reopened.state().review.current.old_file_anchor,true);
  assert.equal(await reopened.resolveConflict(),true);assert.equal(reopened.state().record.old_file_anchor,true);assert.equal(f.note().old_file_anchor,true);
  assert.equal(f.note().content,'Saved A\n\nPending B');
});
