import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';
import React from 'react';

const require=createRequire(new URL('../../package.json',import.meta.url));
const built=await build({stdin:{contents:"export {ActionHint} from './shared/ActionHint.jsx';export {ReadingStatusMenu} from './library/ReadingStatusMenu.jsx';",resolveDir:fileURLToPath(new URL('../../web/src/',import.meta.url))},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent'});

function* nodes(value){
  if(Array.isArray(value)){for(const item of value)yield* nodes(item);return;}
  if(!value||typeof value!=='object'||!value.props)return;
  yield value;yield* nodes(value.props.children);
}
// Execute the actual components and handlers with deterministic timers; only React's hook/browser boundary is replaced.
function harness(name,props){
  const originals=Object.fromEntries(['window','document','setTimeout','clearTimeout'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
  let index=0,nextTimer=1,dirty=false,tree;const slots=[],effects=[],timers=new Map(),listeners=new Map();
  const dom={getBoundingClientRect:()=>({left:10,top:20,width:80,height:30,bottom:50}),closest:()=>null};
  const browser={innerWidth:1280,innerHeight:720,addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(fn);},removeEventListener(type,fn){listeners.get(type)?.delete(fn);}};
  for(const [key,value] of Object.entries({window:browser,document:{...browser,body:{},documentElement:{}},setTimeout:fn=>{const id=nextTimer++;timers.set(id,fn);return id;},clearTimeout:id=>timers.delete(id)}))Object.defineProperty(globalThis,key,{configurable:true,value});
  const effect=(callback,deps)=>{const at=index++,old=slots[at];if(!old||deps.some((value,i)=>!Object.is(value,old.deps[i]))){slots[at]={deps,cleanup:old?.cleanup};effects.push(()=>{old?.cleanup?.();slots[at].cleanup=callback();});}};
  const hooks={...React,
    useRef(value){const at=index++;return slots[at]??(slots[at]={current:value});},
    useState(value){const at=index++;if(!slots[at])slots[at]={value:typeof value==='function'?value():value};return [slots[at].value,value=>{const next=typeof value==='function'?value(slots[at].value):value;if(!Object.is(next,slots[at].value)){slots[at].value=next;dirty=true;}}];},
    useId(){return 'hover-help-'+index++;},useEffect:effect,useLayoutEffect:effect};
  const module={exports:{}};
  Function('require','module','exports',built.outputFiles[0].text)(id=>id==='react'?hooks:id==='react-dom'?{createPortal:value=>value}:require(id),module,module.exports);
  const Component=module.exports[name];
  function render(){
    for(let count=0;count<8;count++){
      dirty=false;index=0;effects.length=0;tree=Component(props);
      for(const node of nodes(tree))if(node.props.ref&&typeof node.props.ref==='object')node.props.ref.current=dom;
      for(const run of effects.splice(0))run();if(!dirty)break;
    }
    return tree;
  }
  function event(values={}){return {pointerType:'mouse',key:'',prevented:false,preventDefault(){this.prevented=true;},stopPropagation(){},...values};}
  render();return {
    get root(){return tree;},get timers(){return timers;},find:predicate=>[...nodes(tree)].find(predicate),
    tooltip:()=>[...nodes(tree)].some(node=>node.props.role==='tooltip'),
    fire(handler,values={}){const e=event(values);tree.props[handler]?.(e);render();return e;},
    flush(){const current=[...timers.values()];timers.clear();for(const fn of current)fn();render();},
    escape(){const e=event({key:'Escape'});for(const fn of [...(listeners.get('keydown')||[])])fn(e);render();},
    destroy(){for(const slot of slots)slot?.cleanup?.();for(const [key,descriptor] of Object.entries(originals)){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}}
  };
}

test('help mounts closed; focus and clicks never start it, mouse movement alone does',()=>{
  let clicked=0,focused=0;
  const h=harness('ActionHint',{label:'Copy',reason:'Keyboard shortcut',children:React.createElement('button',{onClick:()=>clicked++,onFocus:()=>focused++})});
  try{
    assert.equal(h.tooltip(),false);assert.equal(h.root.props.onPointerEnter,undefined);assert.equal(h.root.props.onFocus,undefined);
    const button=h.find(node=>node.type==='button');button.props.onFocus();h.flush();assert.equal(focused,1);assert.equal(h.tooltip(),false);
    assert.ok(button.props['aria-describedby']);assert.ok(h.find(node=>node.props.className==='action-hint-description'));
    h.fire('onClickCapture');button.props.onClick();h.flush();assert.equal(clicked,1);assert.equal(h.tooltip(),false);
    h.fire('onPointerMove');h.fire('onPointerMove');assert.equal(h.timers.size,1);assert.equal(h.tooltip(),false);
    h.flush();assert.equal(h.tooltip(),true);
    h.fire('onClickCapture');assert.equal(h.tooltip(),false);h.flush();assert.equal(h.tooltip(),false,'retained focus does not reopen help');
  }finally{h.destroy();}
});
test('leaving, clicking before the delay, Escape, touch and unmount cancel help',()=>{
  const h=harness('ActionHint',{label:'Copy',children:React.createElement('button')});
  try{
    h.fire('onPointerMove');h.fire('onPointerLeave');h.flush();assert.equal(h.tooltip(),false);
    h.fire('onPointerMove');h.fire('onClickCapture');h.flush();assert.equal(h.tooltip(),false);
    h.fire('onPointerMove');h.fire('onPointerDownCapture');h.fire('onPointerMove',{buttons:1});h.flush();assert.equal(h.tooltip(),false,'holding or dragging never starts delayed help');
    h.fire('onPointerMove',{pointerType:'touch'});h.flush();assert.equal(h.tooltip(),false);
    h.fire('onPointerMove');h.flush();assert.equal(h.tooltip(),true);h.escape();assert.equal(h.tooltip(),false);
    h.fire('onPointerMove');assert.equal(h.timers.size,1);
  }finally{h.destroy();}
  assert.equal(h.timers.size,0);
});
test('reading progress keeps its native keyboard menu and static description without focus help',()=>{
  const h=harness('ReadingStatusMenu',{paper:{id:'a',title:'Synthetic',status:'reading',page:2,pages:5,progress:25},showProgress:true,onChange(){}});
  try{
    const select=h.find(node=>node.type==='select');assert.equal(select.props.onFocus,undefined);assert.ok(select.props['aria-describedby']);
    assert.equal(h.root.props.onPointerEnter,undefined);assert.equal(h.tooltip(),false);
    const key=h.fire('onKeyDown',{key:'ArrowDown'});assert.equal(key.prevented,false,'native keyboard selection stays available');
    h.fire('onPointerMove');h.flush();assert.equal(h.tooltip(),true);
    h.fire('onPointerDown');h.flush();assert.equal(h.tooltip(),false);
    h.fire('onPointerMove',{pointerType:'touch'});h.flush();assert.equal(h.tooltip(),false);
  }finally{h.destroy();}
});
test('note help drops focus-only visibility while ordinary operation focus styling remains',()=>{
  const markdown=readFileSync(new URL('../../web/src/notes/note-markdown.css',import.meta.url),'utf8');
  const controls=readFileSync(new URL('../../web/src/notes/note-controls.css',import.meta.url),'utf8');
  assert.doesNotMatch(markdown,/[^{}]*:focus[^{}]*\.note-format-hint[^{}]*\{/);
  assert.doesNotMatch(controls,/[^{}]*:focus[^{}]*\.note-filter-summary[^{}]*\{/);
  assert.match(markdown,/\.note-markdown-row>button:focus-visible\{background:/);
});
