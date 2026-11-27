import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';

const require=createRequire(new URL('../../package.json',import.meta.url));
const storageDescriptor=Object.getOwnPropertyDescriptor(globalThis,'localStorage'),windowDescriptor=Object.getOwnPropertyDescriptor(globalThis,'window');
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem(){return null;},setItem(){assert.fail('a handle wrote storage directly');}}});
const listeners=new Map(),fakeWindow={addEventListener(type,handler){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(handler);},removeEventListener(type,handler){listeners.get(type)?.delete(handler);}};
Object.defineProperty(globalThis,'window',{configurable:true,value:fakeWindow});
test.after(()=>{for(const [key,descriptor] of [['localStorage',storageDescriptor],['window',windowDescriptor]])if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];});
const output=await build({entryPoints:[fileURLToPath(new URL('../../web/src/reader/ReaderPanelResizer.jsx',import.meta.url))],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',logLevel:'silent'});
function load(react){const module={exports:{}};Function('require','module','exports',output.outputFiles[0].text)(name=>name==='react'?react:require(name),module,module.exports);return module.exports.ReaderPanelResizer;}
const Resizer=load(React);

test('a visible handle has separator semantics, bounds, target and a keyboard stop; hidden panels return no gutter',()=>{
  for(const side of ['left','right']){
    const html=renderToStaticMarkup(React.createElement(Resizer,{side,layout:'docked',width:side==='left'?228:360,min:180,max:436}));
    assert.match(html,/role="separator" tabindex="0" aria-orientation="vertical"/);assert.match(html,/aria-valuemin="180" aria-valuemax="436"/);
    assert.match(html,new RegExp('aria-controls="'+(side==='left'?'reader-document-navigation':'reader-workspace-side')+'"'));
    assert.match(html,new RegExp('aria-label="'+(side==='left'?'调整左目录宽度':'调整右内容栏宽度')+'"'));
    assert.match(html,new RegExp('aria-valuenow="'+(side==='left'?228:360)+'"'));
  }
  for(const layout of ['closed','hidden'])assert.equal(renderToStaticMarkup(React.createElement(Resizer,{side:'left',layout,width:228,min:180,max:304})), '');
});

// A minimal hook/effect host exercises actual callbacks without a browser or
// PDF/backend. Real geometry, scrolling, draft and anchor checks remain browser work.
function harness(side='left',layout='docked'){
  let index=0,node,props,display=side==='left'?228:360;const slots=[],pending=[],previews=[],commits=[],cancels=[],captured=new Set();
  const target={focusCalls:0,focus(){this.focusCalls++;},setPointerCapture:id=>captured.add(id),hasPointerCapture:id=>captured.has(id),releasePointerCapture:id=>captured.delete(id)};
  const hooks={...React,
    useRef(value){const i=index++;return slots[i]??(slots[i]={current:value});},
    useState(value){const i=index++;if(!slots[i])slots[i]={value:typeof value==='function'?value():value};return [slots[i].value,value=>{slots[i].value=typeof value==='function'?value(slots[i].value):value;}];},
    useLayoutEffect(effect,deps){const i=index++,previous=slots[i];if(!previous||deps.some((value,at)=>!Object.is(value,previous.deps[at]))){const next={deps,cleanup:previous?.cleanup};slots[i]=next;pending.push(()=>{next.cleanup?.();next.cleanup=effect();});}}
  };
  const Component=load(hooks);
  props={side,layout,width:display,min:side==='left'?180:280,max:side==='left'?304:436,
    onPreview(value){previews.push(value);props.width=value;},onCommit(value){commits.push(value);props.width=value??display;},onCancel(){cancels.push(true);props.width=display;}};
  function render(){index=0;pending.length=0;node=Component(props);if(node)node.props.ref.current=target;for(const run of pending.splice(0))run();return node;}
  function event(values={}){return {button:0,pointerId:1,clientX:100,currentTarget:target,prevented:0,stopped:0,preventDefault(){this.prevented++;},stopPropagation(){this.stopped++;},stopImmediatePropagation(){this.stopped++;},...values};}
  function call(name,values){const e=event(values);node.props[name](e);render();return e;}
  function dispatch(type,values){const e=event(values);for(const handler of [...(listeners.get(type)||[])])handler(e);render();return e;}
  function destroy(){for(const slot of slots)slot?.cleanup?.();}
  render();return {call,dispatch,destroy,render,props,target,captured,previews,commits,cancels,get node(){return node;}};
}

test('left drag widens rightward and clamps without committing before matching pointer release',t=>{
  const h=harness();t.after(h.destroy);const down=h.call('onPointerDown');assert.equal(down.prevented,1);assert.equal(down.stopped,1);assert.equal(h.target.focusCalls,1);assert.equal(h.captured.has(1),true);
  h.call('onPointerMove',{clientX:120});assert.deepEqual(h.previews,[248]);assert.deepEqual(h.commits,[]);
  h.call('onPointerMove',{clientX:1000});assert.equal(h.props.width,304);assert.equal(h.node.props['aria-valuenow'],304);
  h.call('onPointerUp',{pointerId:2});assert.deepEqual(h.commits,[]);assert.equal(h.captured.has(1),true);
  h.call('onPointerUp');assert.deepEqual(h.commits,[304]);assert.equal(h.captured.size,0);assert.equal(h.cancels.length,0);
});
test('right drag widens leftward and contracts rightward, with bounded commit',t=>{
  const h=harness('right');t.after(h.destroy);h.call('onPointerDown');h.call('onPointerMove',{clientX:80});assert.equal(h.props.width,380);
  h.call('onPointerMove',{clientX:2000});assert.equal(h.props.width,280);h.call('onPointerUp');assert.deepEqual(h.commits,[280]);
});
for(const type of ['pointercancel','lostpointercapture','blur','resize','Escape'])test(type+' cancels the gesture, restores its start display, and saves nothing',t=>{
  const h=harness();t.after(h.destroy);h.call('onPointerDown');h.call('onPointerMove',{clientX:150});assert.equal(h.props.width,278);
  if(type==='pointercancel')h.call('onPointerCancel');else if(type==='lostpointercapture')h.call('onLostPointerCapture');else if(type==='Escape'){
    const e=h.dispatch('keydown',{key:'Escape'});assert.equal(e.prevented,1);assert.equal(e.stopped,1);
  }else h.dispatch(type);
  assert.equal(h.props.width,228);assert.deepEqual(h.commits,[]);assert.equal(h.cancels.length,1);assert.equal(h.captured.size,0);
  h.call('onPointerUp');assert.deepEqual(h.commits,[]);
});
test('another pointer and IME Escape do not take over or cancel the active resize',t=>{
  const h=harness();t.after(h.destroy);h.call('onPointerDown');h.call('onPointerMove',{pointerId:2,clientX:1000});h.call('onPointerCancel',{pointerId:2});
  h.dispatch('keydown',{key:'Escape',isComposing:true});assert.equal(h.cancels.length,0);assert.equal(h.props.width,228);
  h.call('onPointerMove',{clientX:120});h.call('onPointerUp');assert.deepEqual(h.commits,[248]);
});
test('keyboard arrows follow screen direction at 8px or Shift32px and cannot bubble into PDF navigation',t=>{
  const left=harness(),right=harness('right');t.after(left.destroy);t.after(right.destroy);
  let e=left.call('onKeyDown',{key:'ArrowRight'});assert.equal(e.prevented,1);assert.equal(e.stopped,1);assert.deepEqual(left.commits,[236]);
  left.call('onKeyDown',{key:'ArrowLeft',shiftKey:true});assert.deepEqual(left.commits,[236,204]);
  right.call('onKeyDown',{key:'ArrowLeft'});right.call('onKeyDown',{key:'ArrowRight',shiftKey:true});assert.deepEqual(right.commits,[368,336]);
  left.call('onKeyDown',{key:'End'});left.call('onKeyDown',{key:'ArrowRight'});assert.equal(left.props.width,304);
  left.call('onKeyDown',{key:'Home'});left.call('onKeyDown',{key:'ArrowLeft'});assert.equal(left.props.width,180);
});
test('double click resets only the chosen side through the existing preference callback',t=>{
  const left=harness(),right=harness('right');t.after(left.destroy);t.after(right.destroy);
  left.call('onDoubleClick');assert.deepEqual(left.commits,[null]);assert.deepEqual(right.commits,[]);
  right.call('onDoubleClick');assert.deepEqual(right.commits,[null]);assert.deepEqual(left.commits,[null]);
});
test('drawer resize uses the same gesture without changing mode, and hiding cancels unfinished display',t=>{
  const h=harness('left','drawer');t.after(h.destroy);assert.match(h.node.props.className,/is-drawer/);
  h.props.max=300;h.render();h.call('onPointerDown');h.call('onPointerMove',{clientX:900});assert.equal(h.props.width,300);assert.equal(h.props.layout,'drawer');
  h.props.layout='hidden';h.render();assert.equal(h.node,null);assert.equal(h.props.width,228);assert.equal(h.cancels.length,1);assert.deepEqual(h.commits,[]);
});
test('HOF-20261121-015: a press without a width change, or a key at the limit, never replaces the saved width',t=>{
  // The displayed width may be one a temporarily narrow window cut below the preference; only a real change commits.
  const h=harness();t.after(h.destroy);
  h.call('onPointerDown');h.call('onPointerUp');assert.deepEqual(h.commits,[]);assert.equal(h.cancels.length,1);assert.equal(h.captured.size,0);
  h.call('onPointerDown');h.call('onPointerMove',{clientX:140});h.call('onPointerMove',{clientX:100});h.call('onPointerUp');
  assert.deepEqual(h.commits,[],'dragged back to where it started');assert.equal(h.cancels.length,2);
  h.props.width=304;h.render();h.call('onKeyDown',{key:'ArrowRight'});h.call('onKeyDown',{key:'End'});assert.deepEqual(h.commits,[]);
  h.call('onKeyDown',{key:'ArrowLeft'});assert.deepEqual(h.commits,[296]);
});

for(const side of ['left','right'])test(side+' boundary responds immediately when reversing an overdrag, then can be grabbed again',t=>{
  const h=harness(side),direction=side==='left'?1:-1;t.after(h.destroy);
  // Actual limits in a 1280 px workspace with 228 / 360 px neighbors and both 8 px gutters.
  h.props.max=side==='left'?904:1036;h.render();
  h.call('onPointerDown',{clientX:100});
  h.call('onPointerMove',{clientX:100+direction*1500});assert.equal(h.props.width,h.props.max);
  h.call('onPointerMove',{clientX:100+direction*1700});assert.equal(h.props.width,h.props.max);
  h.call('onPointerMove',{clientX:100+direction*1692});assert.equal(h.props.width,h.props.max-8,'the first reverse movement moves the handle');
  h.call('onPointerMove',{clientX:100+direction*1700});assert.equal(h.props.width,h.props.max);
  h.call('onPointerUp');assert.deepEqual(h.commits,[h.props.max]);
  h.call('onPointerDown',{clientX:500});h.call('onPointerMove',{clientX:500-direction*40});
  assert.equal(h.props.width,h.props.max-40);h.call('onPointerUp');assert.deepEqual(h.commits,[h.props.max,h.props.max-40]);
  h.call('onKeyDown',{key:side==='left'?'ArrowLeft':'ArrowRight'});assert.equal(h.props.width,h.props.max-48);
});

test('fractional widths keep the ARIA value inside the same geometric bounds',t=>{
  const h=harness('right');t.after(h.destroy);h.props.max=919.636363636;h.props.width=h.props.max;h.render();
  assert.equal(h.node.props['aria-valuenow'],h.node.props['aria-valuemax']);
});

test('keyboard resize and reset capture the PDF position before committing geometry',t=>{
  const h=harness('right'),starts=[];t.after(h.destroy);
  h.props.onResizeStart=()=>starts.push(h.props.width);h.render();
  h.call('onKeyDown',{key:'End'});assert.deepEqual(starts,[360]);assert.equal(h.props.width,436);
  h.call('onDoubleClick');assert.deepEqual(starts,[360,436]);assert.deepEqual(h.commits,[436,null]);
});
