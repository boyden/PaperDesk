import test from 'node:test';
import assert from 'node:assert/strict';
import {createEditAutosave,editDraftKey} from '../../web/src/shared/editAutosave.js';
import {noteEditorDraft,noteEditorDirty,noteEditorValues} from '../../web/src/notes/noteEditorModel.js';
const deferred=()=>{let resolve;const promise=new Promise(yes=>{resolve=yes;});return {promise,resolve};};
function heldStore(value=null){return {value,async load(){return structuredClone(this.value);},async write(next){this.value=structuredClone(next);return this.value;},async clear(){this.value=null;}};}
function setup({record={id:'note-a',paper_id:'paper-a',content:'old',kind:'summary',page:1,tags:[],color:'yellow',rects:[],segments:[]},store=heldStore(),write=async(body,source)=>({...source,...body,id:source.id||'new-note'}),sessionKey=''}={}){
  const controller=createEditAutosave({record,draft:noteEditorDraft(record),store,write,values:(source,draft)=>noteEditorValues(source,draft,10),dirty:noteEditorDirty,delay:100000,sessionKey});return {controller,store};
}
const edit=(controller,content)=>controller.update({...controller.state().draft,content});
test('opening notes without an actual edit creates nothing',async()=>{
  let count=0;for(const record of [{id:'a',content:'existing'},{paper_id:'p',page:1,kind:'summary',content:''}]){const {controller}=setup({record,write:async()=>{count++;}});await controller.restore();await controller.sync();assert.equal(await controller.leave(),true);controller.dispose();}assert.equal(count,0);
});
test('serial writes preserve the newest input and create a new note only once',async()=>{
  const first=deferred(),started=deferred(),calls=[];
  const {controller}=setup({record:{paper_id:'p',draft_key:'stable-token',page:1,kind:'summary',content:''},write:async(body,source)=>{calls.push({body,source});if(calls.length===1){started.resolve();await first.promise;}return {...source,...body,id:'created-once'};}});
  edit(controller,'first');const running=controller.sync();await started.promise;edit(controller,'newest');first.resolve();await running;
  assert.equal(calls.length,2);assert.equal(calls[0].source.id,undefined);assert.equal(calls[1].source.id,'created-once');assert.equal(calls[1].body.content,'newest');assert.equal(controller.state().record.content,'newest');controller.dispose();
});
test('close can continue after durable retention while the note write is slow',async()=>{
  const slow=deferred(),started=deferred();const {controller,store}=setup({write:async(body,source)=>{started.resolve();await slow.promise;return {...source,...body};}});
  edit(controller,'latest');const running=controller.sync();await started.promise;assert.equal(await controller.leave(),true);assert.equal(store.value.draft.content,'latest');slow.resolve();await running;assert.equal(store.value,null);controller.dispose();
});
test('failed draft and note writes do not pretend that close is safe',async()=>{
  const store={async load(){return null;},async write(){throw Error('disk full');},async clear(){}};
  const {controller}=setup({store,write:async()=>{throw Error('offline');}});edit(controller,'still here');assert.equal(await controller.leave(),false);assert.equal(controller.state().draft.content,'still here');assert.ok(controller.state().error);controller.dispose();
});
test('a failed note write survives reopen and retries the original ID',async()=>{
  const store=heldStore(),first=setup({store,write:async()=>{throw Error('offline');}});edit(first.controller,'recover me');assert.equal(await first.controller.sync(),false);assert.equal(await first.controller.leave(),true);first.controller.dispose();
  const calls=[],reopened=setup({store,write:async(body,source)=>{calls.push({body,source});return {...source,...body};}});await reopened.controller.restore();assert.equal(reopened.controller.state().draft.content,'recover me');await reopened.controller.sync();assert.equal(calls[0].source.id,'note-a');assert.equal(calls[0].body.content,'recover me');assert.equal(store.value,null);reopened.controller.dispose();
});
test('invalid input survives leaving without overwriting the valid note',async()=>{
  let writes=0;const {controller,store}=setup({write:async()=>{writes++;}});controller.update({...controller.state().draft,page:'99'});assert.equal(await controller.sync(),false);assert.equal(await controller.leave(),true);assert.equal(store.value.draft.page,'99');assert.equal(controller.state().record.page,1);assert.equal(writes,0);controller.dispose();
});
test('IME input is retained without submitting a half word',async()=>{
  const calls=[],{controller,store}=setup({write:async(body,source)=>{calls.push(body.content);return {...source,...body};}});controller.composition(true);edit(controller,'拼');await controller.sync();assert.equal(calls.length,0);assert.equal(await controller.leave(),true);assert.equal(store.value.draft.content,'拼');edit(controller,'拼音');controller.composition(false);await controller.sync();assert.deepEqual(calls,['拼音']);controller.dispose();
});
test('draft restoration cannot remove the current server old-PDF warning',async()=>{
  const store=heldStore({record:{id:'note-a',content:'old',old_file_anchor:false,page:1},draft:{content:'pending',tags:'',color:'yellow',page:'1',kind:'summary'}});
  const {controller}=setup({record:{id:'note-a',old_file_anchor:true,content:'old'},store});await controller.restore();assert.equal(controller.state().record.old_file_anchor,true);controller.dispose();
});
test('draft identity is stable and contains no source text',async()=>{
  const key=await editDraftKey('note-new:p:',{quote:'private quoted text',page:2});assert.match(key,/^note-new:p:[a-f0-9]{64}$/);assert.equal(key,await editDraftKey('note-new:p:',{quote:'private quoted text',page:2}));assert.notEqual(key,await editDraftKey('note-new:p:',{quote:'other',page:2}));
});

test('a lost first-create response replays the frozen request before applying newer text',async()=>{
  const store=heldStore(),calls=[],receipts=new Map();let dropped=false;
  const write=async(body,record)=>{calls.push({body:structuredClone(body),record:structuredClone(record)});if(!record.id){const old=receipts.get(record.draft_key);if(old)assert.deepEqual(body,old.body,'the token must always replay the identical create payload');else receipts.set(record.draft_key,{body:structuredClone(body),id:'created-once'});if(!dropped){dropped=true;throw Error('response lost');}return {...record,...body,id:'created-once'};}return {...record,...body};};
  const first=setup({record:{paper_id:'p',draft_key:'same-creation-token',page:1,kind:'summary',content:''},store,write});edit(first.controller,'first request');assert.equal(await first.controller.sync(),false);first.controller.composition(true);edit(first.controller,'continued after lost reply');assert.equal(await first.controller.leave(),true);first.controller.dispose();
  const reopened=setup({record:{paper_id:'p',draft_key:'new-ui-token',page:1,kind:'summary',content:''},store,write});await reopened.controller.restore();await reopened.controller.sync();assert.equal(calls.length,3);assert.equal(calls[1].body.content,'first request');assert.equal(calls[2].record.id,'created-once');assert.equal(calls[2].body.content,'continued after lost reply');assert.equal(receipts.size,1);reopened.controller.dispose();
});
test('reopening during a slow write reuses the same queue and cannot clear a newer draft',async()=>{
  const wait=deferred(),started=deferred(),store=heldStore(),calls=[];
  const first=setup({store,sessionKey:'one-open-note',write:async(body,source)=>{calls.push(body.content);started.resolve();await wait.promise;return {...source,...body};}});edit(first.controller,'first');const running=first.controller.sync();await started.promise;assert.equal(await first.controller.leave(),true);first.controller.dispose();
  const second=setup({store,sessionKey:'one-open-note',write:async(body,source)=>{calls.push(body.content);return {...source,...body};}});assert.equal(second.controller,first.controller);await second.controller.restore();edit(second.controller,'second');wait.resolve();await running;assert.deepEqual(calls,['first','second']);assert.equal(second.controller.state().record.content,'second');assert.equal(store.value,null);second.controller.dispose();
});
test('reopened editor receives newest pending input rather than the first restore snapshot',async()=>{
  const wait=deferred(),started=deferred(),store=heldStore();
  const first=setup({store,sessionKey:'reopened-current-ui',write:async(body,source)=>{started.resolve();await wait.promise;return {...source,...body};}});
  await first.controller.restore();edit(first.controller,'pending latest text');const running=first.controller.sync();await started.promise;
  first.controller.dispose();
  const second=setup({store,sessionKey:'reopened-current-ui'}),seen=[];
  const unsubscribe=second.controller.subscribe(value=>seen.push(value.draft.content));
  const restored=await second.controller.restore();
  assert.equal(restored.draft.content,'pending latest text');assert.equal(seen.at(-1),'pending latest text');assert.ok(!seen.includes('old'));
  unsubscribe();wait.resolve();await running;second.controller.dispose();
});
