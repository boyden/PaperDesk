// Engineering regression for QA A13. The real NoteEditor, i18n store, private
// draft transport, API client and autosave controller run against an in-memory
// HTTP boundary. This is not a browser/service outage or independent QA result.
import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const require=createRequire(new URL('../../package.json',import.meta.url));
const built=await build({stdin:{contents:`export {NoteEditor} from './notes/NoteEditor';export {apiErrorMessage} from './shared/apiErrorMessage';export {api,json} from './shared/ui';export {setLanguage,getLanguage,useLanguage,tr} from './shared/i18n';export {noteEditSubmission,noteRecordAfterWrite} from './notes/noteEditSubmission';`,resolveDir:fileURLToPath(new URL('../../web/src',import.meta.url)),loader:'jsx'},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent'});
const clone=value=>structuredClone(value);
let identity=0;
function editorHarness(initialLanguage='zh',{note:provided,startOffline=false}={}){
  const originals=Object.fromEntries(['window','document','localStorage','fetch'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
  const windowListeners=new Map(),documentListeners=new Map(),stored=new Map([['paperdesk.ui.language',initialLanguage]]),timers=new Map(),slots=[],effects=[];
  const calls=[],patches=[],errors=[];let cursor=0,tree,dirty=false,closed=0,externalUpdates=0,timerId=0,offline=startOffline,mounted=true;
  const id=provided?.id||'network-note-'+(++identity),source=provided?clone(provided):{id,paper_id:'network-paper',kind:'summary',page:1,content:'Original A',tags:[],color:'yellow',quote:'Original source',rects:[],segments:[],geometry:{}};
  let saved=clone(source),draft={revision:0,value:null};
  const listen=(map,key,fn)=>{if(!map.has(key))map.set(key,new Set());map.get(key).add(fn);};
  const win={addEventListener:(key,fn)=>listen(windowListeners,key,fn),removeEventListener:(key,fn)=>windowListeners.get(key)?.delete(fn)};
  const doc={compatMode:'CSS1Compat',documentElement:{lang:''},addEventListener:(key,fn)=>listen(documentListeners,key,fn),removeEventListener:(key,fn)=>documentListeners.get(key)?.delete(fn),querySelector:()=>null};
  const storage={getItem:key=>stored.get(key)??null,setItem:(key,value)=>stored.set(key,String(value))};
  const fetchImpl=async(url,options={})=>{
    const method=options.method||'GET',body=options.body?JSON.parse(options.body):null;calls.push({url,method,body:clone(body)});
    if(offline){const reason=new TypeError('Failed to fetch');errors.push(reason);throw reason;}
    if(url.startsWith('/api/edit-drafts/')){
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
    useState(initial){const i=cursor++;if(!slots[i])slots[i]={state:typeof initial==='function'?initial():initial};return [slots[i].state,value=>{if(!mounted)throw Error('State changed after unmount');slots[i].state=typeof value==='function'?value(slots[i].state):value;dirty=true;}];},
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
    retry(){const button=find(node=>node.type==='button'&&text(node)===api.tr('重试'));assert.ok(button,'real editor Retry exists');button.props.onClick();},
    close(){const button=find(node=>node.type==='button'&&node.props['aria-label']===api.tr('关闭笔记编辑器'));assert.ok(button);button.props.onClick();},
    async flush(){for(const [id,fn] of [...timers]){timers.delete(id);fn();}await settle();},
    setOffline(value){offline=value;},saved:()=>clone(saved),draft:()=>clone(draft),rawStates:()=>slots.filter(slot=>'state' in slot).map(slot=>slot.state),closed:()=>closed,externalUpdates:()=>externalUpdates,
    changeLanguage(value){api.setLanguage(value);if(dirty)render();},
    storageLanguage(value){stored.set('paperdesk.ui.language',value);for(const fn of windowListeners.get('storage')||[])fn({key:'paperdesk.ui.language',newValue:value});if(dirty)render();},
    dispose(){for(const slot of slots)slot?.cleanup?.();mounted=false;timers.clear();for(const [key,descriptor] of Object.entries(originals)){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}},
  };
}
function assertNetworkMessage(h,language){const actual=h.alert();assert.ok(actual,'the actual editor shows its failure');assert.doesNotMatch(actual,/Failed to fetch/);assert.match(actual,language==='zh'?/网络|连接/:/network|connect/i);}

for(const initial of ['zh','en'])test(`same NoteEditor network failure follows ${initial}→${initial==='zh'?'en':'zh'}→${initial} with no execution request`,async()=>{
  const h=editorHarness(initial);
  try{
    await h.settle();assert.equal(h.body().props.disabled,false);h.setOffline(true);h.edit('Latest B while disconnected');await h.flush();assertNetworkMessage(h,initial);
    assert.ok(h.rawStates().includes('Failed to fetch'),'canonical raw error stays in editor state');assert.ok(h.errors.every(reason=>reason.message==='Failed to fetch'&&reason.name==='TypeError'));
    const before=h.calls.length,other=initial==='zh'?'en':'zh',events=h.externalUpdates();h.changeLanguage(other);await h.settle();assertNetworkMessage(h,other);assert.ok(h.externalUpdates()>events);assert.equal(h.calls.length,before);
    h.storageLanguage(initial);await h.settle();assertNetworkMessage(h,initial);assert.equal(h.calls.length,before,'storage-driven rerender must not retry or issue any request');
    assert.equal(h.body().props.value,'Latest B while disconnected');assert.ok(h.rawStates().includes('Failed to fetch'));assert.deepEqual(h.patches,[]);
  }finally{h.dispose();}
});

test('disconnected editor keeps newer B, refuses unsafe close and Retry saves and reopens the same ID',async()=>{
  const h=editorHarness('zh');let saved;
  try{
    await h.settle();h.setOffline(true);h.edit('Earlier B');await h.flush();assertNetworkMessage(h,'zh');
    h.edit('Newest B after network failure Ω 中文');await h.flush();h.close();await h.settle();assert.equal(h.closed(),0);assert.equal(h.body().props.value,'Newest B after network failure Ω 中文');assert.equal(h.saved().content,'Original A');assertNetworkMessage(h,'zh');
    const before=h.calls.length;h.setOffline(false);h.retry();await h.settle();assert.equal(h.alert(),'');assert.equal(h.saved().id,h.source.id);assert.equal(h.saved().content,'Newest B after network failure Ω 中文');
    assert.equal(h.patches.length,1);assert.equal(h.patches[0].id,h.source.id);assert.equal(h.patches[0].body.expected_fields.content,'Original A');assert.equal(h.draft().value,null);assert.ok(h.calls.length>before);
    const read=await h.api.api('/notes?paper_id=network-paper');assert.equal(read.find(note=>note.id===h.source.id).content,'Newest B after network failure Ω 中文');
    h.close();await h.settle();assert.equal(h.closed(),1);assert.equal(h.calls.some(call=>/translation|\/ai\/|connection-test/.test(call.url)),false);saved=h.saved();
  }finally{h.dispose();}
  const reopened=editorHarness('zh',{note:saved});
  try{await reopened.settle();assert.equal(reopened.body().props.value,'Newest B after network failure Ω 中文');assert.equal(reopened.source.id,saved.id);assert.equal(reopened.alert(),'');assert.deepEqual(reopened.patches,[]);}finally{reopened.dispose();}
});

test('an initial draft-load Error remains canonical while the same open editor follows language changes',async()=>{
  const h=editorHarness('en',{startOffline:true});
  try{
    await h.settle();assertNetworkMessage(h,'en');const canonical=h.rawStates().find(value=>value instanceof TypeError&&value.message==='Failed to fetch');assert.ok(canonical,'initial catch retains the actual Error');
    const requests=h.calls.length;h.storageLanguage('zh');await h.settle();assertNetworkMessage(h,'zh');h.changeLanguage('en');await h.settle();assertNetworkMessage(h,'en');assert.equal(h.calls.length,requests);assert.equal(canonical.message,'Failed to fetch');
    h.setOffline(false);h.retry();await h.settle();assert.equal(h.alert(),'');assert.equal(h.body().props.disabled,false);assert.equal(h.body().props.value,'Original A');assert.deepEqual(h.patches,[]);
  }finally{h.dispose();}
});

test('network formatter matches only explicit browser network failures and preserves canonical Error objects',()=>{
  const h=editorHarness('zh');
  try{
    for(const language of ['zh','en']){
      h.changeLanguage(language);
      for(const raw of ['Failed to fetch','Load failed','NetworkError when attempting to fetch resource.']){
        const reason=new TypeError(raw),before={name:reason.name,message:reason.message,stack:reason.stack};const message=h.api.apiErrorMessage(reason);
        assert.notEqual(message,raw);assert.match(message,language==='zh'?/网络|连接/:/network|connect/i);assert.deepEqual({name:reason.name,message:reason.message,stack:reason.stack},before);
      }
      const unknown=new Error('Opaque service detail Ω 用户原文');assert.equal(h.api.apiErrorMessage(unknown),unknown.message);
      const abort=new DOMException('Failed to fetch','AbortError');assert.equal(h.api.apiErrorMessage(abort),'Failed to fetch');
      for(const status of [401,409,503]){const http=Object.assign(new Error('Failed to fetch'),{status,rawMessage:'Failed to fetch'});assert.equal(h.api.apiErrorMessage(http),'Failed to fetch');assert.equal(http.status,status);assert.equal(http.rawMessage,'Failed to fetch');}
      assert.match(h.api.apiErrorMessage(Object.assign(new Error('请求失败 (503)'),{status:503,rawMessage:'请求失败 (503)'})),/503/);
    }
  }finally{h.dispose();}
});
