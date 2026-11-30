import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import * as runtime from '../../web/src/translation/selectionTranslation.js';
const require=createRequire(new URL('../../package.json',import.meta.url));
const code=(await build({entryPoints:[fileURLToPath(new URL('../../web/src/translation/SelectionTranslation.jsx',import.meta.url))],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent',plugins:[{name:'transport-boundaries',setup(b){b.onResolve({filter:/\/(selectionTranslation\.js|editDrafts)$/},a=>({path:a.path.endsWith('editDrafts')?'drafts':'runtime',external:true}));}}]})).outputFiles[0].text;
const flushMicrotasks=async()=>{for(let i=0;i<15;i++)await Promise.resolve();};
function fixture(write=async()=>({id:'n1'})){
  const old={window:globalThis.window,document:globalThis.document,fetch:globalThis.fetch,storage:Object.getOwnPropertyDescriptor(globalThis,'localStorage')};
  const slots=[],effects=[],jobs=[],writes=[],links=[],views=[];let cursor=0,dirty=false,tree,props;
  const hooks={...React,useState(initial){const i=cursor++;slots[i]??={value:typeof initial==='function'?initial():initial};return [slots[i].value,next=>{const v=typeof next==='function'?next(slots[i].value):next;if(!Object.is(v,slots[i].value)){slots[i].value=v;dirty=true;}}];},useRef:v=>slots[cursor++]??={current:v},useMemo(fn,deps){const i=cursor++,s=slots[i];if(!s||deps.some((d,j)=>!Object.is(d,s.deps[j])))slots[i]={value:fn(),deps};return slots[i].value;},useEffect(fn,deps){const i=cursor++,s=slots[i];if(!s||deps.some((d,j)=>!Object.is(d,s.deps?.[j]))){slots[i]={deps,cleanup:s?.cleanup};effects.push(()=>{slots[i].cleanup?.();slots[i].cleanup=fn();});}}};hooks.useLayoutEffect=hooks.useEffect;
  globalThis.window={addEventListener(){},removeEventListener(){}};
  globalThis.document={body:{},documentElement:{},compatMode:'CSS1Compat',querySelector(){return null;},addEventListener(){},removeEventListener(){}};
  globalThis.fetch=async(path,options)=>{assert.equal(path,'/api/notes/n1/translation-tasks');assert.equal(options.method,'PATCH');const body=JSON.parse(options.body);links.push(body);try{return Response.json(await write({...body,existing_note_id:'n1'}));}catch(e){return Response.json({detail:e.message},{status:e.status||503});}};
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem(){return null;},setItem(){}}});
  const module={exports:{}};
  Function('require','module','exports',code)(n=>n==='react'?hooks:n==='react-dom'?{createPortal:v=>v}:n==='drafts'?{createEditDraftStore:()=>({load:async()=>null,write:async()=>{},clear:async()=>{}})}:n==='runtime'?{...runtime,startSelectionTranslation(options){jobs.push(options);return {cancel(){}};}}:require(n),module,module.exports);
  props={paperId:'p',pdfSha:'a'.repeat(64),mode:'translate_selection',engine:'model',selection:{key:'selection',page:1,quote:'Original selected evidence.',segments:[{page:1,quote:'Original selected evidence.',rects:[[.1,.2,.3,.04]]}]},containerRef:{current:{querySelector(){return null;}}},noteRows:[],onSave:async note=>{writes.push(note);return write(note);},onViewNote:id=>views.push(id),onComplete:async()=>{}};
  function render(next={}){props={...props,...next};cursor=0;dirty=false;tree=module.exports.SelectionTranslation(props);}
  async function settle(){for(let i=0;i<20;i++){await new Promise(setImmediate);await flushMicrotasks();while(effects.length)effects.shift()();if(dirty)render();}}
  function find(check){const walk=n=>{if(!n||typeof n!=='object')return null;if(check(n))return n;for(const c of React.Children.toArray(n.props?.children)){const v=walk(c);if(v)return v;}return null;};return walk(tree);}
  const text=n=>typeof n==='string'?n:React.Children.toArray(n?.props?.children).map(text).join('');
  function result(token,partial){return {token,taskTokens:[token],rows:[{batch:token,page:1,original:'Original selected evidence.',translated:partial?'Partial':'Complete',partial}],content:partial?'Partial':'Complete',partial,completed:partial?0:1,total:1,pending:partial?[{page:1,quote:'Original selected evidence.'}]:[],requestIdentity:'same',logicalEngine:'model'};}
  render();
  return {writes,links,views,jobs,render,settle,header:()=>find(n=>n.type===module.exports.SelectionCardHeader),button:label=>find(n=>n.type==='button'&&text(n)===label),async emit(token,partial){const r=result(token,partial),job=jobs.at(-1);job.onState({status:partial?'partial':'success',...r});await job.onComplete(r);await settle();},cleanup(){for(const s of slots)s?.cleanup?.();globalThis.window=old.window;globalThis.document=old.document;globalThis.fetch=old.fetch;if(old.storage)Object.defineProperty(globalThis,'localStorage',old.storage);else delete globalThis.localStorage;}};
}
test('saved partial retry inherits View and synchronizes the full chain without replacing the saved note',async()=>{
  const f=fixture();try{await f.settle();await f.emit('first-task',true);await f.header().props.onSave();await f.settle();f.render({noteRows:[{id:'n1'}]});await f.settle();f.button('重试缺失段落').props.onClick();await f.settle();await f.emit('retry-task',false);
    assert.equal(f.header().props.saved,true);assert.equal(f.writes.length,1);assert.deepEqual(f.links[0].task_tokens,['first-task','retry-task']);f.header().props.onSave();assert.deepEqual(f.views,['n1']);assert.equal(f.writes.length,1);
    f.render({noteRows:[]});await f.settle();assert.equal(f.header().props.saved,false);await f.header().props.onSave();await f.settle();assert.equal(f.writes.length,2);assert.equal(f.writes[1].recreate,true);assert.equal(f.writes[1].deleted_note_id,'n1');
  }finally{f.cleanup();}
});
test('association failure keeps original note view and explicit retry sends no new provider execution',async()=>{
  let failed=true;const f=fixture(async note=>{if(note.existing_note_id&&failed)throw Error('association503');return {id:'n1'};});try{await f.settle();await f.emit('first-task',true);await f.header().props.onSave();await f.settle();f.button('重试缺失段落').props.onClick();await f.settle();await f.emit('retry-task',false);
    assert.equal(f.header().props.saved,true);assert.ok(f.button('重试'));const jobs=f.jobs.length,request=f.links[0];failed=false;await f.button('重试').props.onClick();await f.settle();assert.equal(f.jobs.length,jobs);assert.deepEqual(f.links[1],request);assert.equal(f.writes.length,1);assert.equal(f.button('重试'),null);assert.equal(f.header().props.saved,true);
  }finally{f.cleanup();}
});
test('confirmed deleted association clears stale View and permits only one explicit recreation of the full result',async()=>{
 const f=fixture(async note=>{if(note.existing_note_id)throw Object.assign(Error('deleted'),{status:404});return {id:note.recreate?'n2':'n1'};});
 try{await f.settle();await f.emit('first-task',true);await f.header().props.onSave();await f.settle();f.button('重试缺失段落').props.onClick();await f.settle();await f.emit('retry-task',false);
   assert.equal(f.header().props.saved,false);assert.equal(f.header().props.saveState,'deleted');assert.equal(f.button('重试'),null);assert.equal(f.writes.length,1);assert.equal(f.links.length,1);
   const jobs=f.jobs.length,save=f.header().props.onSave;await Promise.all([save(),save()]);await f.settle();assert.equal(f.writes.length,2);assert.equal(f.writes[1].recreate,true);assert.equal(f.writes[1].deleted_note_id,'n1');assert.deepEqual(f.writes[1].task_tokens,['first-task','retry-task']);assert.equal(f.writes[1].content,'Complete');assert.equal(f.jobs.length,jobs);f.header().props.onSave();assert.deepEqual(f.views,['n2']);
 }finally{f.cleanup();}
});
