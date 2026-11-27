// HOF-20261122-013 r2/r3 / PD-AI-007: the translation panel's scope and engine menus (CompactMenu). Opening, moving and
// choosing never send a request or change settings; Esc and an outside press close and hand focus back to the name.
// React elements are real; hook scheduling, refs and the few DOM calls the menu makes are controlled (no browser renderer).
import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const require=createRequire(new URL('../../package.json',import.meta.url));
const key='__paperdeskMenuTest',previous=globalThis[key];
const calls=[];
globalThis[key]={React,api:async path=>{calls.push(path);return path==='/settings'?settings:[];}};
test.after(()=>{if(previous===undefined)delete globalThis[key];else globalThis[key]=previous;});
const built=await build({stdin:{contents:"export {CompactMenu,CompactMenuItems} from './translation/CompactMenu';export {compactMenuPosition} from './translation/compactMenuModel';export {TranslationPanel} from './translation/TranslationPanel';export {setLanguage} from './shared/i18n';",resolveDir:fileURLToPath(new URL('../../web/src',import.meta.url)),loader:'jsx'},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent',plugins:[{name:'menu-lifecycle-boundary',setup(builder){
  builder.onResolve({filter:/^react(-dom)?$/},args=>({path:args.path,namespace:'controlled'}));
  builder.onResolve({filter:/^(?:\.\.?\/)+shared\/ui$/},()=>({path:'ui',namespace:'controlled'}));
  builder.onLoad({filter:/.*/,namespace:'controlled'},args=>({loader:'js',contents:args.path==='react'?`const R=globalThis.${key}.React;export default R;export const {Children,cloneElement,createElement,Fragment}=R;export const useState=(...a)=>globalThis.${key}.hooks.state(...a),useRef=(...a)=>globalThis.${key}.hooks.ref(...a),useEffect=(...a)=>globalThis.${key}.hooks.effect(...a),useLayoutEffect=useEffect,useId=()=>"menu-id",useMemo=f=>f(),useCallback=f=>f,useSyncExternalStore=(s,g)=>g();`
    :args.path==='react-dom'?'export const createPortal=node=>node;'
    :`import React from 'react';export const api=(...a)=>globalThis.${key}.api(...a);export const json=body=>({body:JSON.stringify(body)});export const Markdown=({text})=>React.createElement('div',null,text);export const Modal=({children})=>React.createElement('div',null,children);export const Empty=({title})=>React.createElement('p',null,title);`}));
}}]});
const module={exports:{}};Function('require','module','exports',built.outputFiles[0].text)(require,module,module.exports);
const {CompactMenu,CompactMenuItems,compactMenuPosition,TranslationPanel,setLanguage}=module.exports;
const settings={translation_provider:'microsoft',translation_engines:{microsoft:{name:'微软翻译',available:true},youdao_dict:{name:'有道词典',dictionary:true},deepl:{name:'DeepL',available:true},tencent:{name:'腾讯翻译',available:false,disabled_reason:'尚未配置密钥'}}};

// A minimal document: listeners, focus and boxes are the only DOM surface the menu touches.
function environment(){
  const target=()=>{const listeners=[];return {addEventListener(type,fn,capture){listeners.push({type,fn,capture:Boolean(capture)});},removeEventListener(type,fn,capture){const i=listeners.findIndex(l=>l.type===type&&l.fn===fn&&l.capture===Boolean(capture));if(i>=0)listeners.splice(i,1);},
    dispatch(type,event){const e={defaultPrevented:false,stopped:false,preventDefault(){this.defaultPrevented=true;},stopPropagation(){this.stopped=true;},stopImmediatePropagation(){this.stopped=true;},...event};for(const l of listeners.filter(l=>l.type===type)){l.fn(e);if(e.stopped)break;}return e;},
    listening:(type,capture)=>listeners.filter(l=>l.type===type&&(capture===undefined||l.capture===capture)).length};};
  const body={name:'body'},doc={...target(),body,activeElement:body},win={...target(),innerWidth:1200,innerHeight:800};
  const box=(left,top,width,height)=>({left,top,width,height,right:left+width,bottom:top+height});
  const element=(name,rect)=>({name,rect,isConnected:true,getBoundingClientRect(){return this.rect;},getClientRects(){return [this.rect];},closest(){return null;},contains(target){return target===this||target?.parent===this;},focus(){doc.activeElement=this;}});
  const saved={document:globalThis.document,window:globalThis.window};
  globalThis.document=doc;globalThis.window=win;
  return {doc,win,box,element,restore(){globalThis.document=saved.document;globalThis.window=saved.window;}};
}
// Renders one component with controlled hooks; before effects commit, object refs and callback refs receive fake nodes.
function mount(Component,initial,nodeFor){
  const slots=[],effects=[];let cursor=0,queued=[],props=initial,dirty=false;
  const hooks={state(value){const i=cursor++;if(!(i in slots))slots[i]=typeof value==='function'?value():value;return [slots[i],next=>{const value=typeof next==='function'?next(slots[i]):next;if(!Object.is(value,slots[i]))dirty=true;slots[i]=value;}];},ref(value){const i=cursor++;return slots[i]??=({current:value});},effect(setup,deps){const i=cursor++,old=effects[i];if(!old||!deps||deps.some((value,index)=>!Object.is(value,old.deps?.[index])))queued.push(()=>{old?.cleanup?.();effects[i]={deps,cleanup:setup()};});}};
  function attach(node){
    if(Array.isArray(node)){node.forEach(attach);return;}
    if(!node||typeof node!=='object')return;
    if(node.type===CompactMenuItems){attach(node.type(node.props));return;}
    const ref=node.props?.ref;
    if(ref){const fake=nodeFor(node);if(fake){if(typeof ref==='function')ref(fake);else ref.current=fake;}}
    React.Children.forEach(node.props?.children,attach);
  }
  // Like React, state set while committing (layout effects) renders again before the result is returned.
  function once(){cursor=0;queued=[];dirty=false;globalThis[key].hooks=hooks;const tree=Component(props);attach(tree);for(const commit of queued)commit();return tree;}
  return {render(next=props){props=next;let tree=once();for(let i=0;dirty&&i<5;i++)tree=once();return tree;},destroy(){for(const effect of effects)effect?.cleanup?.();}};
}
const find=(tree,predicate)=>{const out=[];(function visit(node){if(Array.isArray(node)){node.forEach(visit);return;}if(!node||typeof node!=='object')return;if(node.type===CompactMenuItems){visit(node.type(node.props));return;}if(predicate(node))out.push(node);React.Children.forEach(node.props?.children,visit);})(tree);return out;};
const text=node=>typeof node==='string'||typeof node==='number'?String(node):Array.isArray(node)?node.map(text).join(''):node?.type===CompactMenuItems?text(node.type(node.props)):React.Children.toArray(node?.props?.children).map(text).join('');
const key_=k=>({key:k,preventDefault(){},stopPropagation(){}});

function menuFixture(props={}){
  const env=environment(),chosen=[],nodes=new Map();
  const items=[{id:'',name:'使用设置中的默认引擎'},{id:'deepl',name:'DeepL',available:true},{id:'tencent',name:'腾讯翻译',available:false,reason:'尚未配置密钥'}];
  const nodeFor=node=>{const id=node.props.role==='menu'?'#menu':node.props['aria-haspopup']?'#trigger':node.key;if(!nodes.has(id))nodes.set(id,env.element(id,id==='#trigger'?env.box(900,100,90,28):env.box(0,0,200,90)));return nodes.get(id);};
  const initial={items,selected:'deepl',onSelect:id=>chosen.push(id),menuLabel:'本次翻译引擎',className:'translate-engine',label:'翻译引擎：DeepL',children:'DeepL',...props};
  const h=mount(CompactMenu,initial,nodeFor);
  const parts=tree=>({trigger:find(tree,n=>n.props?.['aria-haspopup']==='menu')[0],menu:find(tree,n=>n.props?.role==='menu')[0],rows:find(tree,n=>n.props?.role==='menuitemradio')});
  return {env,h,chosen,nodes,parts,items,initial};
}

test('the name opens a floating menu; current row ticked and focused, unavailable row shows its reason',()=>{
  const {env,h,nodes,parts}=menuFixture();
  try{
    let p=parts(h.render());
    assert.equal(p.trigger.props['aria-expanded'],false);assert.equal(p.menu,undefined,'closed: nothing rendered below the name');
    p.trigger.props.onClick();p=parts(h.render());
    assert.equal(p.trigger.props['aria-expanded'],true);assert.equal(p.trigger.props['aria-controls'],p.menu.props.id);
    assert.equal(p.menu.props['aria-label'],'本次翻译引擎');
    assert.match(p.menu.props.className,/dictionary-menu-popup/,'same popup as the dictionary source menu (position:fixed, out of the sidebar flow)');
    assert.deepEqual(p.rows.map(r=>[r.key,r.props['aria-checked'],r.props['aria-disabled']]),[['',false,false],['deepl',true,false],['tencent',false,true]]);
    assert.deepEqual(p.rows.map(r=>Boolean(find(r,n=>n.props?.className==='dictionary-menu-check')[0].props.children)),[false,true,false],'only the current row carries the tick');
    assert.equal(text(find(p.rows[2],n=>n.type==='small')[0]),'尚未配置密钥');
    assert.equal(p.rows[2].props.title,'尚未配置密钥');
    assert.equal(env.doc.activeElement,nodes.get('deepl'),'focus lands on the current row');
    assert.equal(p.menu.props.style.visibility,'visible');
    assert.deepEqual([p.menu.props.style.left,p.menu.props.style.top],[900,134],'opens under the name, from its left edge');
  }finally{h.destroy();env.restore();}
});

test('arrows, Home and End move through every row (unavailable included); Esc closes and returns focus to the name',()=>{
  const {env,h,nodes,parts,chosen}=menuFixture();
  try{
    parts(h.render()).trigger.props.onClick();let p=parts(h.render());
    p.menu.props.onKeyDown(key_('ArrowDown'));p=parts(h.render());assert.equal(env.doc.activeElement,nodes.get('tencent'));
    p.menu.props.onKeyDown(key_('ArrowDown'));p=parts(h.render());assert.equal(env.doc.activeElement,nodes.get(''),'wraps');
    p.menu.props.onKeyDown(key_('End'));p=parts(h.render());assert.equal(env.doc.activeElement,nodes.get('tencent'));
    p.menu.props.onKeyDown(key_('Home'));p=parts(h.render());assert.equal(env.doc.activeElement,nodes.get(''));
    p.menu.props.onKeyDown(key_('Escape'));p=parts(h.render());
    assert.equal(p.menu,undefined);assert.equal(env.doc.activeElement,nodes.get('#trigger'));assert.deepEqual(chosen,[]);
    // Esc from anywhere in the page closes as well, and the listeners are removed on close.
    p.trigger.props.onKeyDown(key_('ArrowUp'));p=parts(h.render());assert.equal(env.doc.activeElement,nodes.get('tencent'),'ArrowUp on the name opens at the last row');
    // Esc anywhere is caught first, in the window's capture phase, so the selection card or reader never also act on it.
    assert.equal(env.win.listening('keydown',true),1);
    const esc=env.win.dispatch('keydown',{key:'Escape'});p=parts(h.render());assert.ok(esc.defaultPrevented&&esc.stopped);
    assert.equal(p.menu,undefined);assert.equal(env.doc.activeElement,nodes.get('#trigger'));
    assert.equal(env.win.listening('keydown'),0);assert.equal(env.doc.listening('pointerdown'),0);
    // Tab leaves the menu closed, focus back on the name so the browser moves on from there.
    p.trigger.props.onClick();p=parts(h.render());p.menu.props.onKeyDown(key_('Tab'));p=parts(h.render());
    assert.equal(p.menu,undefined);assert.equal(env.doc.activeElement,nodes.get('#trigger'));
  }finally{h.destroy();env.restore();}
});

test('an outside press closes; focus returns to the name unless the press focused something else; inside presses stay open',async()=>{
  const {env,h,nodes,parts}=menuFixture();
  try{
    parts(h.render()).trigger.props.onClick();let p=parts(h.render());
    env.doc.dispatch('pointerdown',{target:nodes.get('#menu')});p=parts(h.render());assert.ok(p.menu,'a press inside the menu keeps it open');
    env.doc.dispatch('pointerdown',{target:nodes.get('#trigger')});p=parts(h.render());assert.ok(p.menu,'the name itself toggles on click instead');
    env.doc.dispatch('pointerdown',{target:{name:'pdf page'}});p=parts(h.render());
    assert.equal(p.menu,undefined,'outside press closes');
    env.doc.activeElement=env.doc.body;// the focused row unmounted; the page took no focus
    await new Promise(resolve=>setTimeout(resolve,0));
    assert.equal(env.doc.activeElement,nodes.get('#trigger'),'focus returns to the name');
    p.trigger.props.onClick();p=parts(h.render());
    const field={name:'note field'};env.doc.dispatch('pointerdown',{target:field});env.doc.activeElement=field;h.render();
    await new Promise(resolve=>setTimeout(resolve,0));
    assert.equal(env.doc.activeElement,field,'a press that focused another control keeps it');
  }finally{h.destroy();env.restore();}
});

test('choosing: unavailable does nothing, the current row only closes, another row is reported once and closes',()=>{
  const {env,h,nodes,parts,chosen}=menuFixture();
  try{
    parts(h.render()).trigger.props.onClick();let p=parts(h.render());
    p.rows[2].props.onClick();p=parts(h.render());assert.ok(p.menu,'unavailable row keeps the menu open with its reason');assert.deepEqual(chosen,[]);
    p.rows[1].props.onClick();p=parts(h.render());assert.equal(p.menu,undefined);assert.deepEqual(chosen,[],'same engine: no change');
    assert.equal(env.doc.activeElement,nodes.get('#trigger'));
    p.trigger.props.onClick();p=parts(h.render());p.rows[0].props.onClick();p=parts(h.render());
    assert.deepEqual(chosen,[''],'the settings default is a real choice (empty id)');assert.equal(p.menu,undefined);
  }finally{h.destroy();env.restore();}
});

test('a disabled name never opens; disabling an open menu closes it',()=>{
  const {env,h,parts,initial}=menuFixture();
  try{
    let p=parts(h.render());p.trigger.props.onClick();p=parts(h.render());assert.ok(p.menu);
    h.render({...initial,disabled:true});p=parts(h.render());
    assert.equal(p.menu,undefined);assert.equal(p.trigger.props.disabled,true);
    p.trigger.props.onClick();p=parts(h.render());assert.equal(p.menu,undefined);
  }finally{h.destroy();env.restore();}
});

test('placement: under the name from its left edge, shifted in at the right edge, flipped above near the bottom',()=>{
  const bounds={left:0,top:0,width:1200,height:800};
  assert.deepEqual(compactMenuPosition({left:900,right:990,top:100,bottom:128},bounds,{width:200,height:90}),{left:900,top:134,width:200,maxHeight:320});
  assert.equal(compactMenuPosition({left:1100,right:1180,top:100,bottom:128},bounds,{width:200,height:90}).left,988,'stays 12px inside the window');
  assert.equal(compactMenuPosition({left:900,right:990,top:760,bottom:788},bounds,{width:200,height:90}).top,664,'flips above the name');
  class Rect{constructor(left,top,width,height){Object.assign(this,{l:left,t:top,w:width,h:height});}get left(){return this.l;}get top(){return this.t;}get right(){return this.l+this.w;}get bottom(){return this.t+this.h;}get width(){return this.w;}get height(){return this.h;}}
  assert.deepEqual(compactMenuPosition(new Rect(1153,110,99,28),bounds,new Rect(0,0,189,320)),{left:999,top:144,width:189,maxHeight:320},'a real DOMRect (prototype getters) places the menu under the name');
  const narrow=compactMenuPosition({left:300,right:380,top:40,bottom:68},{left:0,top:0,width:320,height:400},{width:280,height:120});
  assert.ok(narrow.left>=12&&narrow.left+narrow.width<=308);
});

test('in the panel, choosing an engine or a scope sends nothing and leaves the settings unchanged',async()=>{
  setLanguage('zh');
  const env=environment(),asked=[],guarded=[];const before=JSON.stringify(settings);
  const h=mount(TranslationPanel,{pid:'synthetic',rows:[],page:3,ask:(...a)=>asked.push(a),notify(){},reload:async()=>{},settingsOverride:settings,onTaskChange:commit=>{guarded.push(1);commit();}},()=>null);
  const menus=tree=>['translate-scope','translate-engine'].map(className=>find(tree,n=>n.type===CompactMenu&&n.props.className===className)[0]);
  try{
    let tree=h.render();await new Promise(resolve=>setTimeout(resolve,0));
    const reads=calls.length;assert.ok(calls.every(path=>path==='/settings'||path==='/papers/synthetic/translation-jobs'||path==='/papers/synthetic/remote-translations'),'only the panel\'s existing reads');
    let [scope,engine]=menus(tree);
    assert.equal(engine.props.selected,'microsoft');assert.equal(engine.props.label,'翻译引擎：微软翻译');
    engine.props.onSelect('deepl');[scope,engine]=menus(tree=h.render());
    assert.equal(engine.props.label,'翻译引擎：DeepL');assert.equal(engine.props.selected,'deepl');
    scope.props.onSelect('full');[scope,engine]=menus(tree=h.render());
    assert.equal(scope.props.label,'翻译范围：全文');assert.equal(scope.props.selected,'full');
    assert.equal(calls.length,reads,'choosing sends no request');assert.deepEqual(asked,[]);
    assert.equal(JSON.stringify(settings),before,'settings untouched');assert.equal(guarded.length,2,'both go through the existing task-change guard');
  }finally{h.destroy();env.restore();}
});

test('a selection that ends keeps the 选区 scope, blocks 翻译 with the re-select hint, and the menu lists only 本页/全文',()=>{
  setLanguage('zh');
  const env=environment();
  const props={pid:'synthetic',rows:[],page:3,ask(){},notify(){},reload:async()=>{},settingsOverride:settings};
  const h=mount(TranslationPanel,{...props,selection:{quote:'cells',key:'k1'}},()=>null);
  const view=tree=>({scope:find(tree,n=>n.type===CompactMenu)[0],translate:find(tree,n=>n.type==='button'&&/^翻译$/.test(text(n)))[0],hint:find(tree,n=>n.props?.className==='translate-hint')[0]});
  try{
    let v=view(h.render());
    assert.equal(v.scope.props.selected,'selection');assert.deepEqual(v.scope.props.items.map(i=>i.id),['selection','page','full']);
    assert.equal(v.translate.props.disabled,false);assert.equal(v.hint,undefined);
    v=view(h.render({...props,selection:null}));
    assert.equal(v.scope.props.selected,'selection','never switched silently');assert.equal(v.scope.props.label,'翻译范围：选区');
    assert.deepEqual(v.scope.props.items.map(i=>i.id),['page','full'],'no greyed 选区 row');
    assert.equal(v.translate.props.disabled,true);assert.equal(text(v.hint),'重新选择文字后显示译文。');assert.equal(v.hint.props.role,'status');
    v.scope.props.onSelect('page');v=view(h.render());
    assert.equal(v.scope.props.label,'翻译范围：本页 · 3');assert.equal(v.translate.props.disabled,false);assert.equal(v.hint,undefined);
  }finally{h.destroy();env.restore();}
});


test('service menu commands manage settings through the draft guard and restore the saved default without requests',async()=>{
  setLanguage('zh');const env=environment(),guarded=[],navigated=[],asked=[];
  env.win.location={assign:url=>navigated.push(url)};
  const original=JSON.stringify(settings);
  const h=mount(TranslationPanel,{pid:'synthetic',rows:[],page:3,ask:(...args)=>asked.push(args),notify(){},reload:async()=>{},settingsOverride:settings,onTaskChange:commit=>{guarded.push(commit);}},()=>null);
  const menu=(tree,name)=>find(tree,n=>n.type===CompactMenu&&n.props.className===name)[0];
  try{
    let tree=h.render();await new Promise(resolve=>setTimeout(resolve,0));const reads=calls.length;
    assert.deepEqual(menu(tree,'translate-engine').props.items.map(item=>item.id),['microsoft','deepl','manage']);
    menu(tree,'translate-engine').props.onSelect('deepl');assert.equal(guarded.length,1);
    assert.equal(menu(h.render(),'translate-engine').props.selected,'microsoft','unconfirmed dirty-task switch leaves the service intact');
    guarded.shift()();tree=h.render();assert.equal(menu(tree,'translate-engine').props.selected,'deepl');
    menu(tree,'translate-options').props.onSelect('reset');guarded.shift()();tree=h.render();
    assert.equal(menu(tree,'translate-engine').props.selected,'microsoft');assert.equal(menu(tree,'translate-options'),undefined);
    menu(tree,'translate-engine').props.onSelect('manage');assert.deepEqual(navigated,[],'navigation waits for the same draft guard');
    guarded.shift()();assert.deepEqual(navigated,['/?view=settings&section=translation']);
    assert.equal(calls.length,reads);assert.deepEqual(asked,[]);assert.equal(JSON.stringify(settings),original);
  }finally{h.destroy();env.restore();}
});

test('a missing configured default never silently selects a different service, and a no-service state offers configuration',()=>{
  setLanguage('zh');const env=environment();
  const unavailable={...settings,translation_provider:'tencent'},props={pid:'synthetic',rows:[],page:3,ask(){throw Error('must not send');},notify(){},reload:async()=>{},settingsOverride:unavailable};
  const h=mount(TranslationPanel,props,()=>null);
  try{
    let tree=h.render(),engine=find(tree,n=>n.type===CompactMenu&&n.props.className==='translate-engine')[0];
    assert.equal(engine.props.selected,'tencent');assert.equal(find(tree,n=>n.type==='button'&&text(n)==='翻译')[0].props.disabled,true);
    tree=h.render({...props,settingsOverride:{translation_provider:'tencent',translation_engines:{tencent:settings.translation_engines.tencent}}});tree=h.render();
    assert.equal(find(tree,n=>n.type==='button'&&text(n)==='配置翻译服务').length,1);
    assert.equal(find(tree,n=>n.type===CompactMenu&&n.props.className==='translate-engine').length,0);
  }finally{h.destroy();env.restore();}
});

test('command items are menuitem actions without a radio tick and execute once through the same menu lifecycle',()=>{
  const command={id:'manage',name:'管理翻译服务…',type:'command'};
  const {env,h,nodes,parts,chosen}=menuFixture({items:[{id:'deepl',name:'DeepL'},command]});
  try{
    parts(h.render()).trigger.props.onClick();let tree=h.render();
    const row=find(tree,n=>n.props?.role==='menuitem')[0];assert.equal(row.props['aria-checked'],undefined);
    assert.equal(text(row),'管理翻译服务…');row.props.onClick();tree=h.render();
    assert.equal(parts(tree).menu,undefined);assert.deepEqual(chosen,['manage']);assert.equal(env.doc.activeElement,nodes.get('#trigger'));
  }finally{h.destroy();env.restore();}
});
