import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const require=createRequire(new URL('../../package.json',import.meta.url));
const key='__readerOutlineLifecycle',prior=globalThis[key];
globalThis[key]={};
const built=await build({entryPoints:[fileURLToPath(new URL('../../web/src/reader/PdfDocument.jsx',import.meta.url))],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent',plugins:[{name:'outline-lifecycle-boundaries',setup(b){
  b.onResolve({filter:/^react$/},()=>({path:'react',namespace:'controlled'}));
  b.onResolve({filter:/viewer\/(?:PdfViewerHost|OverlayManager|SelectionAdapter|ReaderBridge|InternalLinks)$/},args=>({path:args.path,namespace:'viewer-boundary'}));
  b.onResolve({filter:/shared\/i18n$/},()=>({path:'i18n',namespace:'controlled'}));
  b.onLoad({filter:/.*/,namespace:'viewer-boundary'},()=>({loader:'js',contents:'export const PdfViewerHost=()=>null,OverlayManager=()=>null,Drawing=()=>null,installReferenceLinks=()=>()=>{};export class SelectionAdapter{};export class ReaderBridge{};'}));
  b.onLoad({filter:/.*/,namespace:'controlled'},({path})=>({loader:'js',contents:path==='i18n'?'export const tr=value=>value;':`const H=()=>globalThis.${key}.hooks;export default globalThis.${key}.React;export const forwardRef=fn=>fn,useRef=v=>H().ref(v),useState=v=>H().state(v),useCallback=(fn,d)=>H().callback(fn,d),useEffect=(fn,d)=>H().effect(fn,d),useImperativeHandle=(ref,fn)=>{ref.current=fn();};`}));
}}]});
globalThis[key].React=React;
const mod={exports:{}};Function('require','module','exports',built.outputFiles[0].text)(require,mod,mod.exports);
const {PdfDocument}=mod.exports;
test.after(()=>{if(prior===undefined)delete globalThis[key];else globalThis[key]=prior;});
const tick=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
function fixture(){
  let cursor=0,pending=[];const slots=[],ref={},states=[],requests=[],originalFetch=globalThis.fetch;
  const hooks={
    ref(value){const i=cursor++;return slots[i]??=( {current:value});},
    state(value){const i=cursor++;if(!(i in slots))slots[i]=typeof value==='function'?value():value;return [slots[i],v=>{slots[i]=typeof v==='function'?v(slots[i]):v;}];},
    callback(fn,deps){const i=cursor++,old=slots[i];if(!old||deps.some((v,n)=>!Object.is(v,old.deps[n])))slots[i]={value:fn,deps};return slots[i].value;},
    effect(fn,deps){const i=cursor++,old=slots[i];if(!old||deps.some((v,n)=>!Object.is(v,old.deps[n])))pending.push(()=>{old?.cleanup?.();slots[i]={deps,cleanup:fn()};});},
  };
  globalThis.fetch=(url,options)=>{const response=deferred();requests.push({url,...options,...response});return response.promise;};
  const props={pid:'paper-a',notes:[],figures:[],onLayout:state=>states.push(state)};
  const render=(patch={})=>{Object.assign(props,patch);cursor=0;pending=[];globalThis[key].hooks=hooks;PdfDocument(props,ref);for(const f of pending)f();};
  render();
  return {requests,states,ref,render,destroy(){for(const slot of slots)slot?.cleanup?.();globalThis.fetch=originalFetch;}};
}

test('outline failure retries the same request independently of the PDF instance, and empty requires a successful response',async()=>{
  const f=fixture();try{
    assert.equal(f.requests.length,1);assert.equal(f.states.at(-1).status,'loading');
    f.requests[0].resolve({ok:false,status:503});await tick();
    assert.equal(f.states.at(-1).status,'error');assert.equal(f.states.at(-1).error,'页面目录加载失败');
    f.ref.current.retryLayout();assert.equal(f.requests.length,2);assert.equal(f.requests[0].signal.aborted,true);assert.equal(f.states.at(-1).status,'loading');
    assert.ok(f.requests.every(r=>r.url==='/api/papers/paper-a/pages'),'retry only rereads outline, not PDF bytes or location');
    f.requests[1].resolve({ok:true,json:async()=>({pages:[{page:1}],toc:[]})});await tick();
    assert.deepEqual(f.states.at(-1),{status:'ready',pages:[{page:1}],toc:[]});
  }finally{f.destroy();}
});

test('a late previous-paper outline response cannot replace the active paper after navigation',async()=>{
  const f=fixture();try{
    f.render({pid:'paper-b'});assert.equal(f.requests[0].signal.aborted,true);assert.equal(f.requests.length,2);
    f.requests[1].resolve({ok:true,json:async()=>({pages:[],toc:[[1,'B outline',2]]})});await tick();
    const current=f.states.at(-1);f.requests[0].resolve({ok:true,json:async()=>({pages:[],toc:[[1,'A outline',1]]})});await tick();
    assert.equal(f.states.at(-1),current);assert.equal(current.toc[0][1],'B outline');
  }finally{f.destroy();}
});
