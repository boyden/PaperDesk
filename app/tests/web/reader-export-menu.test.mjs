import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';

const require=createRequire(new URL('../../package.json',import.meta.url));
const saved=new Map(['localStorage','window','document','fetch'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
const windowListeners=new Map(),documentListeners=new Map(),network=[];
function events(map){return {addEventListener(type,fn){if(!map.has(type))map.set(type,new Set());map.get(type).add(fn);},removeEventListener(type,fn){map.get(type)?.delete(fn);}};}
const selection={text:'Synthetic PDF selected text'},pdfFocus={name:'PDF'},documentStub={...events(documentListeners),body:{},activeElement:pdfFocus};
const windowStub={...events(windowListeners),innerWidth:320,innerHeight:240,open(){network.push('window.open');assert.fail('menu opened a window');}};
for(const [key,value] of Object.entries({localStorage:{getItem(){return null;}},window:windowStub,document:documentStub,fetch(){network.push('fetch');assert.fail('menu requested a download itself');}}))Object.defineProperty(globalThis,key,{configurable:true,value});
documentStub.documentElement={};
test.after(()=>{for(const [key,descriptor] of saved)if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];});
const output=await build({entryPoints:[fileURLToPath(new URL('../../web/src/reader/ReaderExportMenu.jsx',import.meta.url))],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent'});
function load(react=React,portal){const module={exports:{}};Function('require','module','exports',output.outputFiles[0].text)(name=>name==='react'?react:name==='react-dom'&&portal?{createPortal:portal}:require(name),module,module.exports);return module.exports;}
const {ReaderExportMenu,readerExportMenuPosition}=load();

test('closed SSR has one named export trigger, no download links, and makes no requests',()=>{
  const html=renderToStaticMarkup(React.createElement(ReaderExportMenu,{paperId:'abcdef'}));
  assert.equal((html.match(/<button /g)||[]).length,1);assert.match(html,/aria-label="导出" aria-haspopup="menu" aria-expanded="false"/);
  assert.doesNotMatch(html,/<a |role="menu"|data-reader-export-menu-open="true"/);assert.deepEqual(network,[]);
});
test('the trigger is the export icon alone, named 导出 with a hover/focus hint, and never a download link (PD-RDR-002)',()=>{
  const html=renderToStaticMarkup(React.createElement(ReaderExportMenu,{paperId:'abcdef'}));
  const button=html.slice(html.indexOf('<button '),html.indexOf('</button>')+9);
  assert.match(html,/^<div class="reader-export-menu"><span class="action-hint-anchor"[^>]*><button /,'wrapped in the shared hover/focus hint');
  assert.match(button,/class="icon-btn reader-export-trigger"/);assert.match(button,/aria-label="导出"/);assert.doesNotMatch(button,/ title=/);
  assert.equal((button.match(/<svg /g)||[]).length,1,'one icon, no chevron');assert.match(button,/lucide-download/);
  assert.doesNotMatch(button.replace(/<[^>]+>/g,''),/\S/,'no visible text');assert.doesNotMatch(html,/<a /);
  const source=readFileSync(new URL('../../web/src/reader/ReaderExportMenu.jsx',import.meta.url),'utf8');
  assert.match(source,/<ActionHint label="导出" placement="below"><button ref=\{trigger\}/);assert.doesNotMatch(source,/ChevronDown/);
});
test('menu geometry stays inside narrow, short and offset visual viewports',()=>{
  for(const bounds of [{left:0,top:0,width:1440,height:900},{left:0,top:0,width:320,height:160},{left:20,top:40,width:160,height:100}]){
    const position=readerExportMenuPosition({top:bounds.top+30,bottom:bounds.top+60,right:bounds.left+bounds.width},bounds,{height:180});
    assert.ok(position.left>=bounds.left);assert.ok(position.top>=bounds.top);assert.ok(position.left+position.width<=bounds.left+bounds.width);
    assert.ok(position.top+Math.min(180,position.maxHeight)<=bounds.top+bounds.height);
  }
});

function harness(){
  let cursor=0,dirty=false,node,popupNode;const slots=[],pending=[],portals=[],props={paperId:'abcdef'};
  function state(value){const i=cursor++;if(!slots[i])slots[i]={value:typeof value==='function'?value():value};return [slots[i].value,value=>{const next=typeof value==='function'?value(slots[i].value):value;if(!Object.is(next,slots[i].value)){slots[i].value=next;dirty=true;}}];}
  function effect(fn,deps){const i=cursor++,prior=slots[i];if(!prior||deps.some((value,at)=>!Object.is(value,prior.deps[at]))){const next={deps,cleanup:prior?.cleanup};slots[i]=next;pending.push(()=>{next.cleanup?.();next.cleanup=fn();});}}
  const Component=load({...React,useState:state,useRef(value){const i=cursor++;return slots[i]??(slots[i]={current:value});},useId(){cursor++;return 'synthetic-export-menu';},useEffect:effect,useLayoutEffect:effect},(value,host)=>{portals.push(host);return value;}).ReaderExportMenu;
  const items=Array.from({length:5},(_,index)=>({index,focus(){documentStub.activeElement=this;},scrollIntoView(){}}));
  const trigger={focus(){documentStub.activeElement=this;},getBoundingClientRect:()=>({top:20,bottom:48,right:300})},root={contains:target=>target===trigger},popup={contains:target=>target===popup||items.includes(target),getBoundingClientRect:()=>({height:180}),querySelectorAll:()=>items};
  function render(){
    let iterations=0;do{assert.ok(iterations++<10,'effect host did not settle');dirty=false;cursor=0;pending.length=0;node=Component(props);node.props.ref.current=root;
      const children=React.Children.toArray(node.props.children);children[0].props.children.props.ref.current=trigger;popupNode=children.find(child=>child.props?.role==='menu');if(popupNode)popupNode.props.ref.current=popup;
      for(const fn of pending.splice(0))fn();
    }while(dirty);return node;
  }
  function event(values={}){return {button:0,detail:1,target:trigger,isComposing:false,defaultPrevented:false,stopped:0,preventDefault(){this.defaultPrevented=true;},stopPropagation(){this.stopped++;},stopImmediatePropagation(){this.stopped++;},...values};}
  function call(target,handler,values={}){const e=event(values);target.props[handler](e);render();return e;}
  function dispatch(map,type,values={}){const e=event(values);for(const fn of [...(map.get(type)||[])])fn(e);render();return e;}
  function destroy(){for(const slot of slots)slot?.cleanup?.();}
  documentStub.activeElement=pdfFocus;render();return {render,props,items,trigger,destroy,call,dispatch,get portalHost(){return portals.at(-1);},get node(){return node;},get button(){return React.Children.toArray(node.props.children)[0].props.children;},get popup(){return popupNode;}};
}
test('pointer opening preserves PDF selection and focus, exposes four native links, the reviewed annotated PDF item and both markers',t=>{
  const h=harness();t.after(h.destroy);const down=h.call(h.button,'onPointerDown');assert.equal(down.defaultPrevented,true);
  h.call(h.button,'onClick');assert.equal(documentStub.activeElement,pdfFocus);assert.equal(selection.text,'Synthetic PDF selected text');
  assert.equal(h.node.props['data-reader-export-menu-open'],'true');assert.equal(h.popup.props['data-reader-export-menu-open'],'true');assert.equal(h.popup.props.style.visibility,'visible');
  const items=React.Children.toArray(h.popup.props.children),links=items.filter(item=>item.type==='a');assert.equal(items.length,5);
  assert.deepEqual(links.map(link=>link.props.href),['original','md','html','bib'].map(key=>'/api/papers/abcdef/export/'+key));
  assert.deepEqual(links.map(link=>link.props.children),['原始 PDF','Markdown 笔记','分享笔记 HTML','BibTeX 引用']);
  assert.equal(items[3].type,'button');assert.equal(items[3].props.href,undefined);assert.deepEqual(items[3].props.children,['带标注的 PDF','…']);
  assert.ok(items.every(item=>item.props.role==='menuitem'&&item.props.tabIndex===-1));assert.deepEqual(network,[]);
  h.call(h.button,'onClick');assert.equal(h.popup,undefined);assert.equal(documentStub.activeElement,h.trigger);assert.deepEqual(network,[]);
});
test('keyboard opening focuses first or last only after placement; arrows wrap and Home/End select edges',t=>{
  const h=harness();t.after(h.destroy);let e=h.call(h.button,'onKeyDown',{key:'ArrowDown'});assert.equal(e.defaultPrevented,true);assert.equal(e.stopped,1);assert.equal(documentStub.activeElement,h.items[0]);
  h.call(h.popup,'onKeyDown',{key:'ArrowUp'});assert.equal(documentStub.activeElement,h.items[4]);h.call(h.popup,'onKeyDown',{key:'ArrowDown'});assert.equal(documentStub.activeElement,h.items[0]);
  h.call(h.popup,'onKeyDown',{key:'End'});assert.equal(documentStub.activeElement,h.items[4]);h.call(h.popup,'onKeyDown',{key:'Home'});assert.equal(documentStub.activeElement,h.items[0]);
  h.call(h.popup,'onKeyDown',{key:'Tab'});assert.equal(h.popup,undefined);assert.equal(documentStub.activeElement,h.trigger);
  h.call(h.button,'onKeyDown',{key:'ArrowUp'});assert.equal(documentStub.activeElement,h.items[4]);
});
test('Enter/Space click semantics open at the first item and Tab closes without entering the PDF',t=>{
  const h=harness();t.after(h.destroy);h.call(h.button,'onClick',{detail:0});assert.equal(documentStub.activeElement,h.items[0]);
  const e=h.call(h.popup,'onKeyDown',{key:'Tab',shiftKey:true});assert.equal(e.defaultPrevented,true);assert.equal(e.stopped,1);assert.equal(documentStub.activeElement,h.trigger);assert.equal(h.popup,undefined);
});
test('capture Escape closes only the menu, returns focus, and leaves PDF selection and requests untouched',t=>{
  const h=harness();t.after(h.destroy);h.call(h.button,'onKeyDown',{key:'ArrowDown'});const e=h.dispatch(windowListeners,'keydown',{key:'Escape'});
  assert.equal(e.defaultPrevented,true);assert.equal(e.stopped,1);assert.equal(h.popup,undefined);assert.equal(documentStub.activeElement,h.trigger);assert.equal(selection.text,'Synthetic PDF selected text');assert.deepEqual(network,[]);
});
test('IME keys are never consumed, and inside pointer events do not count as outside clicks',t=>{
  const h=harness();t.after(h.destroy);let e=h.call(h.button,'onKeyDown',{key:'ArrowDown',isComposing:true});assert.equal(e.defaultPrevented,false);assert.equal(h.popup,undefined);
  h.call(h.button,'onKeyDown',{key:'ArrowDown'});e=h.call(h.popup,'onKeyDown',{key:'End',isComposing:true});assert.equal(e.defaultPrevented,false);assert.equal(documentStub.activeElement,h.items[0]);
  e=h.dispatch(windowListeners,'keydown',{key:'Escape',isComposing:true});assert.equal(e.defaultPrevented,false);assert.ok(h.popup);
  h.dispatch(documentListeners,'pointerdown',{target:h.items[2]});assert.ok(h.popup);
  e=h.call(h.popup,'onPointerDown');assert.equal(e.defaultPrevented,true);assert.equal(selection.text,'Synthetic PDF selected text');
});
test('outside click closes and restores trigger without requesting or downloading',t=>{
  const h=harness();t.after(h.destroy);h.call(h.button,'onClick');h.dispatch(documentListeners,'pointerdown',{target:pdfFocus});assert.equal(h.popup,undefined);assert.equal(documentStub.activeElement,h.trigger);assert.deepEqual(network,[]);
});
test('activation prevents navigation; HTTP errors stay outside the closed menu and middle activation also uses controlled fetch',async t=>{
  const priorFetch=globalThis.fetch,priorLocation=Object.getOwnPropertyDescriptor(globalThis,'location'),requests=[];
  Object.defineProperty(globalThis,'location',{configurable:true,value:{origin:'http://127.0.0.1:8421'}});
  Object.defineProperty(globalThis,'fetch',{configurable:true,value:async(url,options)=>{requests.push({url,options});return new Response('{"detail":"同源校验拒绝"}',{status:403,headers:{'content-type':'application/json'}});}});
  t.after(()=>{Object.defineProperty(globalThis,'fetch',{configurable:true,value:priorFetch});if(priorLocation)Object.defineProperty(globalThis,'location',priorLocation);else delete globalThis.location;});
  const h=harness();t.after(h.destroy);h.call(h.button,'onClick');let link=React.Children.toArray(h.popup.props.children)[0];const e=h.call(link,'onClick');assert.equal(e.defaultPrevented,true);assert.equal(h.popup,undefined);
  await new Promise(resolve=>setImmediate(resolve));h.render();
  const feedback=React.Children.toArray(h.node.props.children).find(child=>child.props.state?.status==='error');assert.ok(feedback);assert.equal(feedback.props.state.message,'同源校验拒绝');
  assert.equal(selection.text,'Synthetic PDF selected text');assert.equal(documentStub.activeElement,h.trigger);
  h.call(h.button,'onClick');link=React.Children.toArray(h.popup.props.children)[1];h.call(link,'onAuxClick',{button:2});assert.ok(h.popup);assert.equal(h.call(link,'onAuxClick',{button:1}).defaultPrevented,true);assert.equal(h.popup,undefined);
  await new Promise(resolve=>setImmediate(resolve));assert.equal(requests.length,2);assert.ok(requests.every(r=>r.options.credentials==='same-origin'&&r.options.redirect==='error'));assert.deepEqual(network,[]);
});
test('a different paper resets the menu closed and changes only later native link identity',t=>{
  const h=harness();t.after(h.destroy);h.call(h.button,'onClick');h.props.paperId='ghijkl';h.render();assert.equal(h.popup,undefined);h.call(h.button,'onClick');
  assert.ok(React.Children.toArray(h.popup.props.children).filter(item=>item.type==='a').every(link=>link.props.href.startsWith('/api/papers/ghijkl/export/')));assert.deepEqual(network,[]);
});
test('annotated PDF item closes the menu and opens the export list instead of downloading directly',t=>{
  const h=harness();t.after(h.destroy);h.call(h.button,'onClick');const item=React.Children.toArray(h.popup.props.children)[3];h.call(item,'onClick');
  assert.equal(h.popup,undefined);assert.equal(documentStub.activeElement,h.trigger);
  const review=React.Children.toArray(h.node.props.children).find(child=>child.props?.paperId==='abcdef'&&child.props.onClose);assert.ok(review,'export list dialog requested');
  review.props.onClose();h.render();assert.equal(React.Children.toArray(h.node.props.children).find(child=>child.props?.onClose),undefined);
  h.call(h.button,'onClick');React.Children.toArray(h.popup.props.children)[3].props.onClick();h.render();h.props.paperId='ghijkl';h.render();
  assert.equal(React.Children.toArray(h.node.props.children).find(child=>child.props?.onClose),undefined,'a different paper drops the previous paper list');assert.deepEqual(network,[]);
});


test('the same export popup targets the native fullscreen root and returns to body after leaving fullscreen',t=>{
  const root={id:'synthetic-fullscreen-reader'};documentStub.fullscreenElement=root;
  const h=harness();t.after(()=>{h.destroy();delete documentStub.fullscreenElement;});
  h.call(h.button,'onClick');assert.equal(h.portalHost,root);assert.equal(h.popup.props.style.visibility,'visible');
  h.call(h.button,'onClick');delete documentStub.fullscreenElement;h.call(h.button,'onClick');assert.equal(h.portalHost,documentStub.body);
  assert.deepEqual(network,[],'switching host does not request or download');
});
