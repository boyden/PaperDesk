// Engineering regression for QA A14. The real NoteEditor, i18n store, private
// draft transport, API client and autosave controller run against an in-memory
// HTTP boundary. This is not a browser/service outage or independent QA result.
import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {writeFileSync} from 'node:fs';

const require=createRequire(new URL('../../package.json',import.meta.url));
const built=await build({stdin:{contents:`export {NoteEditor} from './notes/NoteEditor';export {apiErrorMessage} from './shared/apiErrorMessage';export {api,json} from './shared/ui';export {setLanguage,getLanguage,useLanguage,tr} from './shared/i18n';export {noteEditSubmission,noteRecordAfterWrite} from './notes/noteEditSubmission';`,resolveDir:process.env.NOTE_EDITOR_TEST_SOURCE||fileURLToPath(new URL('../../web/src',import.meta.url)),loader:'jsx'},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent'});
const clone=value=>structuredClone(value);
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
let identity=0;
function editorHarness(initialLanguage='zh',{note:provided,startOffline=false,heldDraft=null}={}){
  const originals=Object.fromEntries(['window','document','localStorage','fetch'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
  const windowListeners=new Map(),documentListeners=new Map(),stored=new Map([['paperdesk.ui.language',initialLanguage]]),timers=new Map(),slots=[],effects=[];
  const calls=[],patches=[],errors=[];let cursor=0,tree,dirty=false,closed=0,externalUpdates=0,timerId=0,offline=startOffline,mounted=true,lateWrites=0;
  const id=provided?.id||'network-note-'+(++identity),source=provided?clone(provided):{id,paper_id:'network-paper',kind:'summary',page:1,content:'Original A',tags:[],color:'yellow',quote:'Original source',rects:[],segments:[],geometry:{}};
  let saved=clone(source),draft={revision:0,value:clone(heldDraft)},readDelay=null;
  const listen=(map,key,fn)=>{if(!map.has(key))map.set(key,new Set());map.get(key).add(fn);};
  const win={addEventListener:(key,fn)=>listen(windowListeners,key,fn),removeEventListener:(key,fn)=>windowListeners.get(key)?.delete(fn)};
  const doc={compatMode:'CSS1Compat',documentElement:{lang:''},addEventListener:(key,fn)=>listen(documentListeners,key,fn),removeEventListener:(key,fn)=>documentListeners.get(key)?.delete(fn),querySelector:()=>null};
  const storage={getItem:key=>stored.get(key)??null,setItem:(key,value)=>stored.set(key,String(value))};
  const fetchImpl=async(url,options={})=>{
    const method=options.method||'GET',body=options.body?JSON.parse(options.body):null;calls.push({url,method,body:clone(body)});
    if(offline){const reason=new TypeError('Failed to fetch');errors.push(reason);throw reason;}
    if(url.startsWith('/api/edit-drafts/')){
      if(method==='GET'&&readDelay){const pending=readDelay;readDelay=null;await pending;}
      if(method!=='GET'){
        if(body.expected_revision!==draft.revision)return new Response(JSON.stringify({detail:'此编辑内容已在另一窗口变化，请保留当前输入并重新打开核对'}),{status:409});
        draft={revision:draft.revision+1,value:method==='DELETE'?null:clone(body.value)};
      }
      return new Response(JSON.stringify(draft),{status:200});
    }
    if(url==='/api/notes/'+id&&method==='PATCH'){
      patches.push({id,body:clone(body)});
      for(const [key,value] of Object.entries(body.expected_fields||{}))if(JSON.stringify(value)!==JSON.stringify(saved[key]))return new Response(JSON.stringify({detail:'笔记已被其他入口修改，请保留草稿并重新核对：'+key}),{status:409});
      for(const key of ['content','tags','color','page'])if(key in body)saved[key]=clone(body[key]);
      return new Response(JSON.stringify({ok:true}),{status:200});
    }
    if(url==='/api/notes?paper_id=network-paper')return new Response(JSON.stringify([saved]),{status:200});
    throw Error('Unexpected test request '+method+' '+url);
  };
  for(const [key,value] of Object.entries({window:win,document:doc,localStorage:storage,fetch:fetchImpl}))Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});
  function effect(callback,deps){const i=cursor++,previous=slots[i];if(!previous||!deps||deps.some((value,index)=>value!==previous.deps?.[index])){slots[i]={deps,cleanup:previous?.cleanup};effects.push(()=>{slots[i].cleanup?.();slots[i].cleanup=callback();});}}
  const react={...React,
    useState(initial){const i=cursor++;if(!slots[i])slots[i]={state:typeof initial==='function'?initial():initial};return [slots[i].state,value=>{if(!mounted){lateWrites++;return;}slots[i].state=typeof value==='function'?value(slots[i].state):value;dirty=true;}];},
    useRef(value){const i=cursor++;return slots[i]??(slots[i]={current:value});},useEffect:effect,useLayoutEffect:effect,
    useSyncExternalStore(subscribe,getSnapshot){const i=cursor++;if(!slots[i]){const slot={snapshot:getSnapshot()};slots[i]=slot;slot.cleanup=subscribe(()=>{slot.snapshot=getSnapshot();externalUpdates++;dirty=true;});}return slots[i].snapshot;},
  };
  const module={exports:{}};
  Function('require','module','exports','setTimeout','clearTimeout',built.outputFiles[0].text)(name=>name==='react'?react:name==='dompurify'?{sanitize:value=>value}:require(name),module,module.exports,fn=>{const id=++timerId;timers.set(id,fn);return id;},id=>timers.delete(id));
  const api=module.exports;
  const props={note:clone(source),pages:3,paperId:source.paper_id,onClose:()=>{closed++;},onSave:async(values,record)=>api.noteRecordAfterWrite(record,values,await api.api('/notes/'+record.id,api.json(api.noteEditSubmission(record,values),'PATCH')))};
  // Mirrors the existing AppShell/ReaderPage language subscription. No new
  // subscription requirement is imposed on the leaf editor by this harness.
  function render(){cursor=0;dirty=false;api.useLanguage();tree=api.NoteEditor(props);while(effects.length)effects.shift()();return tree;}
  const find=predicate=>{const walk=node=>{if(!node||typeof node!=='object')return null;if(predicate(node))return node;for(const child of React.Children.toArray(node.props?.children)){const found=walk(child);if(found)return found;}return null;};return walk(tree);};
  const text=node=>typeof node==='string'||typeof node==='number'?String(node):React.Children.toArray(node?.props?.children).map(text).join('');
  const settle=async()=>{for(let n=0;n<100;n++){await Promise.resolve();if(dirty)render();}};
  render();
  return {api,calls,patches,errors,source,settle,render,find,text,
    alert:()=>{const element=find(node=>node.props?.role==='alert');return element?text(element):'';},
    body:()=>find(node=>node.type==='textarea'&&node.props.className==='note-editor'),
    edit(content){const element=this.body();element.props.onChange({target:{value:content}});render();},
    retry(){const button=find(node=>node.type==='button'&&text(node)===api.tr('重试'));assert.ok(button,'real editor Retry exists');if(button.props.disabled)return false;button.props.onClick();return true;},
    retryButton:()=>find(node=>node.type==='button'&&text(node)===api.tr('重试')),
    delayNextRead(promise){readDelay=promise;},
    close(){const button=find(node=>node.type==='button'&&node.props['aria-label']===api.tr('关闭笔记编辑器'));assert.ok(button);button.props.onClick();},
    async flush(){for(const [id,fn] of [...timers]){timers.delete(id);fn();}await settle();},
    setOffline(value){offline=value;},saved:()=>clone(saved),draft:()=>clone(draft),rawStates:()=>slots.filter(slot=>'state' in slot).map(slot=>slot.state),closed:()=>closed,externalUpdates:()=>externalUpdates,lateWrites:()=>lateWrites,
    changeLanguage(value){api.setLanguage(value);if(dirty)render();},
    storageLanguage(value){stored.set('paperdesk.ui.language',value);for(const fn of windowListeners.get('storage')||[])fn({key:'paperdesk.ui.language',newValue:value});if(dirty)render();},
    unmount(){if(!mounted)return;for(const slot of slots)slot?.cleanup?.();mounted=false;timers.clear();},
    dispose(){this.unmount();for(const [key,descriptor] of Object.entries(originals)){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}},
  };
}
test('initial draft failure keeps the original body locked but its actual Retry is available after reconnect',async()=>{
  const h=editorHarness('zh',{startOffline:true});
  try{
    await h.settle();const first=h.calls.length,button=h.retryButton();h.setOffline(false);const clicked=h.retry();await h.settle();
    const result={source:process.env.NOTE_EDITOR_TEST_SOURCE||'current workspace',kind:'actual component handlers with native disabled-button dispatch semantics; synthetic HTTP',disabled:button.props.disabled,reconnectedClickDispatched:clicked,initialRequestCount:first,requestCountAfterReconnect:h.calls.length,body:h.body().props.value,inputDisabled:h.body().props.disabled};
    if(process.env.NOTE_INITIAL_BASELINE)writeFileSync(process.env.NOTE_INITIAL_BASELINE,JSON.stringify(result,null,2)+'\n');
    assert.equal(button.props.disabled,false);assert.equal(clicked,true);assert.equal(h.body().props.disabled,false);assert.equal(h.body().props.value,'Original A');
  }finally{h.dispose();}
});

test('same-dialog retry loads the retained draft before unlocking input, then saves and reopens the same note',async()=>{
  const note={id:'initial-load-existing-note',paper_id:'network-paper',kind:'summary',page:1,content:'Original A',tags:[],color:'yellow',quote:'Original source',rects:[],segments:[],geometry:{}};
  const held={record:clone(note),draft:{content:'Retained B from previous session Ω',tags:'retained-tag',color:'blue',page:'1',kind:'summary'},creation:null};
  const h=editorHarness('zh',{note,startOffline:true,heldDraft:held});let saved;
  try{
    await h.settle();assert.equal(h.body().props.value,'Original A');assert.equal(h.body().props.disabled,true);assert.ok(h.alert());assert.equal(h.retryButton().props.disabled,false);assert.deepEqual(h.patches,[]);
    h.setOffline(false);assert.equal(h.retry(),true);await h.settle();
    assert.equal(h.calls.filter(call=>call.method==='GET'&&call.url.startsWith('/api/edit-drafts/')).length,2);assert.equal(h.body().props.disabled,false);assert.equal(h.body().props.value,held.draft.content);assert.equal(h.saved().content,'Original A');assert.deepEqual(h.patches,[]);
    h.edit('Newest B after recovered draft');await h.flush();assert.equal(h.saved().content,'Newest B after recovered draft');assert.equal(h.saved().id,note.id);assert.equal(h.patches.length,1);assert.equal(h.patches[0].id,note.id);assert.equal(h.patches[0].body.expected_fields.content,'Original A');
    assert.deepEqual(h.saved().tags,['retained-tag']);assert.equal(h.saved().color,'blue');assert.equal(h.saved().quote,note.quote);assert.equal(h.draft().value,null);h.close();await h.settle();assert.equal(h.closed(),1);saved=h.saved();
  }finally{h.dispose();}
  const reopened=editorHarness('en',{note:saved});
  try{await reopened.settle();assert.equal(reopened.body().props.value,'Newest B after recovered draft');assert.equal(reopened.body().props.disabled,false);assert.deepEqual(reopened.patches,[]);assert.equal(reopened.source.id,note.id);}finally{reopened.dispose();}
});

test('repeated initial-load failures stay retryable in English and Chinese without language-triggered requests',async()=>{
  const h=editorHarness('en',{startOffline:true});
  try{
    await h.settle();assert.equal(h.retryButton().props.disabled,false);assert.match(h.alert(),/connect|network/i);assert.doesNotMatch(h.alert(),/Failed to fetch/);assert.equal(h.body().props.disabled,true);
    const calls=h.calls.length;h.storageLanguage('zh');await h.settle();assert.match(h.alert(),/网络|连接/);assert.equal(h.calls.length,calls);assert.equal(h.retryButton().props.disabled,false);
    assert.equal(h.retry(),true);await h.settle();assert.equal(h.calls.length,calls+1);assert.equal(h.retryButton().props.disabled,false);assert.equal(h.body().props.value,'Original A');assert.equal(h.body().props.disabled,true);
    const afterFailure=h.calls.length;h.changeLanguage('en');await h.settle();assert.match(h.alert(),/connect|network/i);assert.equal(h.calls.length,afterFailure);assert.equal(h.retryButton().props.disabled,false);
    h.setOffline(false);assert.equal(h.retry(),true);await h.settle();assert.equal(h.body().props.disabled,false);assert.equal(h.body().props.value,'Original A');assert.equal(h.alert(),'');assert.deepEqual(h.patches,[]);
  }finally{h.dispose();}
});

test('an actually pending retry keeps the body locked and cannot dispatch another draft read',async()=>{
  const h=editorHarness('zh',{startOffline:true}),load=deferred();
  try{
    await h.settle();h.setOffline(false);h.delayNextRead(load.promise);assert.equal(h.retry(),true);h.render();await h.settle();
    assert.equal(h.body().props.disabled,true);assert.equal(h.body().props.value,'Original A');
    const requests=h.calls.length,retry=h.retryButton();if(retry){assert.equal(retry.props.disabled,true);assert.equal(h.retry(),false);}
    await h.settle();assert.equal(h.calls.length,requests);assert.deepEqual(h.patches,[]);
    load.resolve();await h.settle();assert.equal(h.body().props.disabled,false);assert.equal(h.body().props.value,'Original A');assert.equal(h.alert(),'');assert.equal(h.calls.length,requests);
  }finally{load.resolve();h.dispose();}
});

test('closing a failed initial load is safe and does not delete or write the unread retained draft',async()=>{
  const note={id:'failed-load-close',paper_id:'network-paper',kind:'summary',page:1,content:'Original A',tags:[],color:'yellow',quote:'Original source',rects:[],segments:[],geometry:{}};
  const held={record:clone(note),draft:{content:'Retained B must remain',tags:'',color:'yellow',page:'1',kind:'summary'},creation:null};
  const h=editorHarness('zh',{note,startOffline:true,heldDraft:held});
  try{
    await h.settle();const requests=h.calls.length;h.close();await h.settle();assert.equal(h.closed(),1);assert.equal(h.calls.length,requests);assert.equal(h.saved().content,'Original A');assert.equal(h.draft().value.draft.content,'Retained B must remain');assert.deepEqual(h.patches,[]);
  }finally{h.dispose();}
});

test('closing during an initial retry ignores late success or failure without writing or discarding input',async()=>{
  for(const lateFailure of [false,true]){
    const h=editorHarness('en',{startOffline:true}),load=deferred();
    try{
      await h.settle();h.setOffline(false);h.delayNextRead(load.promise);h.retry();h.render();await h.settle();const requests=h.calls.length;
      h.close();await h.settle();assert.equal(h.closed(),1);h.unmount();
      lateFailure?load.reject(new TypeError('Failed to fetch')):load.resolve();await h.settle();
      assert.equal(h.calls.length,requests);assert.deepEqual(h.patches,[]);assert.equal(h.saved().content,'Original A');assert.equal(h.lateWrites(),0);
    }finally{load.resolve();h.dispose();}
  }
});
