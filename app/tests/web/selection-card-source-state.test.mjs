import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const require=createRequire(new URL('../../package.json',import.meta.url));
const built=await build({entryPoints:[fileURLToPath(new URL('../../web/src/translation/SelectionTranslation.jsx',import.meta.url))],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent'});

// Exercise the real component's callbacks and dependency-driven state updates.
// Hooks and the portal/DOM surface are synthetic; this is not browser evidence.
function fixture(mode='translate_selection'){
  const previous={window:globalThis.window,document:globalThis.document,fetch:globalThis.fetch,storage:Object.getOwnPropertyDescriptor(globalThis,'localStorage')};
  let index=0,tree,dirty=false;
  const slots=[],pending=[],calls={provider:0,note:0,locate:0,complete:0};
  const state=value=>{const at=index++;if(!slots[at])slots[at]={value:typeof value==='function'?value():value};return [slots[at].value,next=>{const value=typeof next==='function'?next(slots[at].value):next;if(!Object.is(value,slots[at].value)){slots[at].value=value;dirty=true;}}];};
  const ref=value=>slots[index++]??=( {current:value} );
  const memo=(fn,deps)=>{const at=index++;if(!slots[at]||deps.some((value,i)=>!Object.is(value,slots[at].deps[i])))slots[at]={value:fn(),deps};return slots[at].value;};
  const effect=(fn,deps)=>{const at=index++,prior=slots[at];if(!prior||deps?.some((value,i)=>!Object.is(value,prior.deps?.[i]))){slots[at]={deps,cleanup:prior?.cleanup};pending.push(()=>{slots[at].cleanup?.();slots[at].cleanup=fn();});}};
  globalThis.window={addEventListener(){},removeEventListener(){}};
  globalThis.document={body:{},documentElement:{},compatMode:'CSS1Compat',querySelector(){return null;},addEventListener(){},removeEventListener(){}};
  globalThis.fetch=()=>{calls.provider++;throw Error('source viewing must not query');};
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem(){return null;},setItem(){}}});
  const module={exports:{}};
  Function('require','module','exports',built.outputFiles[0].text)(name=>name==='react'?{...React,useState:state,useRef:ref,useMemo:memo,useEffect:effect,useLayoutEffect:effect}:name==='react-dom'?{createPortal:children=>children}:require(name),module,module.exports);
  const api=module.exports;
  let props={paperId:'synthetic',paperTitle:'Synthetic paper',mode,engine:'synthetic',startImmediately:false,selection:{key:'first',quote:'first\nunknown',segments:[{page:3,quote:'first',rects:[[.1,.2,.3,.04]]},{page:null,quote:'unknown',rects:[]}]},containerRef:{current:{querySelector(){return null;}}},onSave(){calls.note++;},onLocate(){calls.locate++;},onComplete(){calls.complete++;}};
  const render=()=>{index=0;dirty=false;tree=api.SelectionTranslation(props);};
  const flush=()=>{for(let n=0;n<12&&(pending.length||dirty);n++){pending.splice(0).forEach(fn=>fn());if(dirty)render();}};
  const walk=(node,predicate)=>{if(!node||typeof node!=='object')return null;if(predicate(node))return node;for(const child of React.Children.toArray(node.props?.children)){const found=walk(child,predicate);if(found)return found;}return null;};
  const find=predicate=>walk(tree,predicate),header=()=>find(node=>node.type===api.SelectionCardHeader),source=()=>find(node=>node.type===api.SelectionSourceDetails);
  render();flush();
  const seedResult=(extra={})=>{slots.find(slot=>slot?.value?.status).value={status:'success',content:'Saved synthetic result',token:'existing-task',...extra};render();flush();};
  const cleanup=()=>{for(const slot of slots)slot?.cleanup?.();globalThis.window=previous.window;globalThis.document=previous.document;globalThis.fetch=previous.fetch;if(previous.storage)Object.defineProperty(globalThis,'localStorage',previous.storage);else delete globalThis.localStorage;};
  return {find,header,source,calls,render,flush,seedResult,change(next){props={...props,...next};render();flush();},cleanup};
}

test('both card types open and fold the existing source snapshot without queries, note writes or navigation',()=>{
  for(const mode of ['dictionary','translate_selection']){
    const f=fixture(mode);try{
      assert.equal(f.header().props.sourceOpen,false);assert.equal(f.source(),null);
      f.header().props.onSource();f.render();f.flush();
      assert.equal(f.header().props.sourceOpen,true);assert.deepEqual(f.source().props.source.segments.map(s=>s.page),[3,null]);
      assert.equal(f.source().props.source.paperTitle,'Synthetic paper');
      f.source().props.onClose();f.render();f.flush();assert.equal(f.source(),null);
      assert.deepEqual(f.calls,{provider:0,note:0,locate:0,complete:0});
    }finally{f.cleanup();}
  }
});

test('opening source retains an edited translation draft; accepted new selection or paper resets the source expansion',()=>{
  const f=fixture();try{
    f.seedResult();f.find(node=>node.props?.className==='selection-translation-edit-action').props.children.props.onClick();f.render();f.flush();
    f.find(node=>node.type==='textarea').props.onChange({target:{value:'My retained translation draft'}});f.render();f.flush();
    for(let n=0;n<2;n++){f.header().props.onSource();f.render();f.flush();assert.equal(f.find(node=>node.type==='textarea').props.value,'My retained translation draft');}
    f.header().props.onSource();f.render();f.flush();assert.ok(f.source());
    f.change({selection:{key:'next',quote:'new source',segments:[{page:8,quote:'new source',rects:[]}]}});
    assert.equal(f.header().props.sourceOpen,false);assert.equal(f.source(),null);
    f.header().props.onSource();f.render();f.flush();assert.equal(f.source().props.source.segments[0].page,8);
    f.change({paperId:'another-paper'});assert.equal(f.source(),null);
    f.header().props.onSource();f.render();f.flush();f.change({mode:'dictionary'});assert.equal(f.source(),null);
    assert.deepEqual(f.calls,{provider:0,note:0,locate:0,complete:0});
  }finally{f.cleanup();}
});


test('partial card saves directly, then a removed existing note enables one explicit new save with deleted id',async()=>{
  const f=fixture('translate_selection'),saved=[];
  try{
    f.change({noteRows:[],onSave:async note=>{saved.push(note);return {id:saved.length===1?'first-note':'second-note'};}});
    f.seedResult({partial:true,completed:1,total:2});
    await f.header().props.onSave();f.render();f.flush();
    assert.equal(saved.length,1);assert.equal(saved[0].kind,'excerpt');assert.equal(saved[0].recreate,undefined);
    f.change({noteRows:[{id:'first-note'}]});assert.equal(f.header().props.saved,true);
    f.change({noteRows:[]});assert.equal(f.header().props.saved,false);
    await f.header().props.onSave();f.render();f.flush();
    assert.equal(saved.length,2);assert.equal(saved[1].recreate,true);assert.equal(saved[1].deleted_note_id,'first-note');
  }finally{f.cleanup();}
});
