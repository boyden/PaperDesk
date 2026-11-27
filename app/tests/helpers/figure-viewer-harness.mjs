import React from 'react';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const require=createRequire(new URL('../../package.json',import.meta.url));
export async function figureViewerHarness(options={}){
  const built=await build({entryPoints:[fileURLToPath(new URL('../../web/src/reader/FigureViewer.jsx',import.meta.url))],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent'});
  let cursor=0,tree,closed=0;
  const slots=[],effects=[],listeners=new Map(),documentListeners=new Map(),stageListeners=new Map(),writes=[];
  const hookState=value=>{const index=cursor++;if(!slots[index])slots[index]={value:typeof value==='function'?value():value};return [slots[index].value,next=>{slots[index].value=typeof next==='function'?next(slots[index].value):next;}];};
  const hookRef=value=>{const index=cursor++;return (slots[index]??={current:value});};
  const effect=(callback,deps)=>{const index=cursor++,old=slots[index];if(!old||deps?.some((v,i)=>v!==old.deps?.[i])){slots[index]={deps,cleanup:old?.cleanup};effects.push(()=>{slots[index].cleanup?.();slots[index].cleanup=callback();});}};
  const hookReact={...React,useState:hookState,useRef:hookRef,useEffect:effect,useLayoutEffect:effect};
  const previous={window:globalThis.window,document:globalThis.document,ResizeObserver:globalThis.ResizeObserver,storage:Object.getOwnPropertyDescriptor(globalThis,'localStorage')};
  const stage={clientWidth:480,clientHeight:300,getBoundingClientRect:()=>({left:100,top:120,width:stage.clientWidth,height:stage.clientHeight}),setPointerCapture(){},addEventListener:(name,fn)=>stageListeners.set(name,fn),removeEventListener:name=>stageListeners.delete(name)};
  const dialog={contains:node=>node?.inside===true,focus(){document.activeElement={inside:true};}};
  const menuRoot={contains:node=>node?.menuInside===true};
  const menuTrigger={focus(){document.activeElement={inside:true,menuTrigger:true};}};
  const image={naturalWidth:1200,naturalHeight:800};
  globalThis.window={innerWidth:1200,innerHeight:900,addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:name=>listeners.delete(name)};
  globalThis.document={activeElement:{focus(){}},body:{},documentElement:{},addEventListener:(name,fn)=>documentListeners.set(name,fn),removeEventListener:name=>documentListeners.delete(name)};
  globalThis.ResizeObserver=class{constructor(fn){this.fn=fn;stage.resize=fn;}observe(){}disconnect(){}};
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem(){return null;},setItem(key,value){writes.push([key,JSON.parse(value)]);}}});
  const module={exports:{}};
  Function('require','module','exports',built.outputFiles[0].text)(name=>name==='react'?hookReact:require(name),module,module.exports);
  const walk=(node,predicate)=>{if(!node||typeof node!=='object')return null;if(predicate(node))return node;for(const child of React.Children.toArray(node.props?.children)){const found=walk(child,predicate);if(found)return found;}return null;};
  const render=(next={})=>{options={...options,...next};cursor=0;tree=module.exports.FigureViewer({figure:{id:'figure',page:2,label:'Figure 1'},src:'/synthetic.png',onClose(){closed++;},onPin(){},onLocate(){},...options});walk(tree,node=>{const ref=node.props?.ref;if(ref&&typeof ref==='object')ref.current=node.type==='section'?dialog:node.type==='img'?image:node.props.className==='figure-window-menu-anchor'?menuRoot:node.props['aria-label']==='图表窗口操作'&&node.type==='button'?menuTrigger:stage;return false;});return tree;};
  const find=predicate=>walk(tree,predicate);
  const byClass=name=>find(node=>String(node.props?.className||'').split(' ').includes(name));
  const event=values=>({button:0,pointerId:1,clientX:200,clientY:200,target:{inside:true,closest(){return null;}},currentTarget:{setPointerCapture(){},hasPointerCapture(){return true;},releasePointerCapture(){}},preventDefault(){},stopPropagation(){},...values});
  const flushEffects=()=>{let n=0;while(effects.length&&n++<10){effects.splice(0).forEach(fn=>fn());render();}};
  const cleanup=()=>{for(const slot of slots)slot?.cleanup?.();globalThis.window=previous.window;globalThis.document=previous.document;globalThis.ResizeObserver=previous.ResizeObserver;if(previous.storage)Object.defineProperty(globalThis,'localStorage',previous.storage);else delete globalThis.localStorage;};
  render();
  return {render,find,byClass,event,flushEffects,listeners,documentListeners,stageListeners,writes,stage,get closed(){return closed;},cleanup};
}
