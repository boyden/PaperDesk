import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {selectionSourceSnapshot,selectionSaveReason} from '../../web/src/translation/selectionCardModel.js';
const require=createRequire(new URL('../../package.json',import.meta.url));
const storageDescriptor=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem(){return null;},setItem(){}}});
test.after(()=>{if(storageDescriptor)Object.defineProperty(globalThis,'localStorage',storageDescriptor);else delete globalThis.localStorage;});
const output=await build({stdin:{contents:"export {SelectionTranslation,SelectionCardHeader,SelectionSourceDetails,canHandleSelectionEscape} from './translation/SelectionTranslation.jsx';export {setLanguage} from './shared/i18n.js';",resolveDir:fileURLToPath(new URL('../../web/src/',import.meta.url))},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent',plugins:[{name:'ssr-portal-surface',setup(build){build.onResolve({filter:/^react-dom$/},()=>({path:'portal',namespace:'synthetic-surface'}));build.onLoad({filter:/.*/,namespace:'synthetic-surface'},()=>({contents:'export const createPortal = children => children;'}));}}]});
const module={exports:{}};Function('require','module','exports',output.outputFiles[0].text)(require,module,module.exports);
const {SelectionTranslation,SelectionCardHeader,SelectionSourceDetails,canHandleSelectionEscape,setLanguage}=module.exports;
const render=(C,props)=>renderToStaticMarkup(React.createElement(C,props));
const text=html=>html.replace(/<[^>]*>/g,'').trim();
const buttons=html=>[...html.matchAll(/<button\b[^>]*>[\s\S]*?<\/button>/g)].map(m=>m[0]);
const never=()=>{throw Error('passive layout performed an action');};
const engines={youdao:{name:'有道词典',available:true,remote:true}};
const base={dictionary:true,sourceEngine:'youdao',dictionaryEngines:engines,text:'A real synthetic definition',onSelect:never,onCopy:never,onSave:never,onClose:never,onMaximize:never,onReset:never,onSource:never};

test('compact dictionary header shows its source once and four action icons without category or locality text',()=>{
  const html=render(SelectionCardHeader,base);
  assert.equal(text(html),'有道词典');assert.equal(buttons(html).length,5);assert.match(html,/selection-header-drag-space/);
  for(const label of ['复制','存入生词笔记','更多操作','关闭选区卡片'])assert.ok(html.includes('aria-label="'+label+'"'));
  assert.doesNotMatch(html,/>查词<|>译文<|联网|本机|<footer|到翻译面板|恢复默认位置/);
});
test('translation header retains a readable long source and no duplicate source or persistent action copy',()=>{
  const service='A very long actual translation service name';const html=render(SelectionCardHeader,{...base,dictionary:false,service});
  assert.equal(text(html),service);assert.equal(buttons(html).length,4);assert.match(html,/selection-service" tabindex="0"/);
  assert.doesNotMatch(html,/>复制<|>加入摘录笔记<|>译文</);
});
test('saved header exposes editing the saved note; saving and incomplete states keep meaningful disabled reasons',()=>{
  const saved=render(SelectionCardHeader,{...base,saved:true,saveState:'saved'});assert.match(saved,/aria-label="查看笔记"/);assert.match(saved,/lucide-check/);
  const saving=render(SelectionCardHeader,{...base,saveState:'saving'});assert.match(saving,/lucide-loader-circle/);assert.match(saving,/正在保存…/);
  const partial=render(SelectionCardHeader,{...base,partial:true});assert.match(partial,/保存已有部分/);assert.doesNotMatch(partial,/重新翻译后保存/);
  const empty=render(SelectionCardHeader,{...base,text:'  '});assert.match(empty,/还没有可复制的结果/);assert.match(empty,/还没有可保存的结果/);
});
test('save reasons cover idle, loading, incomplete and ready results without declaring a false saved state',()=>{
  assert.equal(selectionSaveReason({text:'result'}),'');assert.equal(selectionSaveReason({text:'result',partial:true}),'');
  assert.equal(selectionSaveReason({text:'',working:true}),'请等待查询完成后保存');assert.equal(selectionSaveReason({text:'result',saving:true}),'正在保存…');
});
test('English compact header keeps source text, names each icon and omits always-visible category/locality',()=>{
  setLanguage('en');try{const html=render(SelectionCardHeader,base);assert.equal(text(html),'Youdao Dictionary');assert.match(html,/aria-label="Copy"/);assert.doesNotMatch(text(html),/Remote|DictionaryDictionary|Save/);}finally{setLanguage('zh');}
});
test('source snapshot clones original per-page fragments; unknown page never borrows another fragment or current PDF page',()=>{
  const raw={quote:'word one\nword two',page:99,current_page:88,segments:[{page:3,quote:'word one',rects:[[.1,.2,.3,.04]]},{page:null,quote:'word two',rects:[[.5,.5,.1,.1]]},{page:7,quote:'page only',rects:[]}]};
  const source=selectionSourceSnapshot('Synthetic title',raw);assert.deepEqual(source.segments.map(s=>s.page),[3,null,7]);assert.deepEqual(source.segments[1].rects,[]);
  raw.segments[0].rects[0][0]=.9;assert.equal(source.segments[0].rects[0][0],.1);raw.quote='changed';assert.equal(source.quote,'word one\nword two');
});
test('invalid coordinates fall back only to their own reliable page and absent pages remain explicitly unknown',()=>{
  const source=selectionSourceSnapshot('',{quote:'word',segments:[{page:4,rects:[[0,0,2,1],[.1,.1,.2,.2]]},{page:0},{page:-1},{page:''},{page:1.5}]});
  assert.deepEqual(source.segments.map(s=>s.page),[4,null,null,null,null]);assert.deepEqual(source.segments[0].rects,[[.1,.1,.2,.2]]);
  assert.equal(selectionSourceSnapshot('',{quote:'word'}).segments[0].page,null);
});
test('expanded source presents paper and each original fragment; only unknown-page location is disabled',()=>{
  const source=selectionSourceSnapshot('Synthetic paper',{quote:'first\nunknown\nthird',segments:[{page:3,quote:'first',rects:[[.1,.2,.3,.04]]},{page:null,quote:'unknown'},{page:7,quote:'third',rects:[]}]});
  const html=render(SelectionSourceDetails,{source,onLocate:never,onClose:never}),locations=buttons(html).filter(button=>button.includes('定位原文'));
  assert.match(html,/Synthetic paper/);assert.match(html,/第 3 页/);assert.match(html,/页码未知/);assert.match(html,/第 7 页/);
  assert.equal(locations.length,3);assert.doesNotMatch(locations[0],/disabled/);assert.match(locations[1],/disabled/);assert.doesNotMatch(locations[2],/disabled/);
  assert.match(html,/无可靠坐标，仅定位到来源页/);assert.match(html,/来源页码未知，无法定位/);
});
// PM014/r8 replaces r6's always-present translation Original summary. Both
// kinds now share the existing optional source details, without removing idle.
test('r8 default dictionary and translation bodies omit original/metadata rows while retaining the idle action',()=>{
  const props={paperId:'synthetic',paperTitle:'Synthetic paper',selection:{key:'one',quote:'word',page:null,segments:[{page:null,quote:'word',rects:[]}]},engine:'youdao',containerRef:{current:{}},onClose:never,onSave:never,dictionaryEngines:engines};
  const dictionary=render(SelectionTranslation,{...props,mode:'dictionary'});
  assert.match(dictionary,/dictionary-query/);assert.doesNotMatch(dictionary,/selection-translation-original|selection-translation-meta|selection-source-details|<footer/);
  const translation=render(SelectionTranslation,{...props,mode:'translate_selection',startImmediately:false});
  assert.match(translation,/selection-idle-action/);assert.doesNotMatch(translation,/selection-translation-original|selection-source-details|页码未知|第 null 页|第 0 页|<footer/);
});


test('Escape closes only the top note popover and leaves the underlying query card intact',()=>{
  const event={key:'Escape'},clear={querySelector:()=>null};
  assert.equal(canHandleSelectionEscape(event,false,clear),true);
  const notes={querySelector:selector=>selector.includes('[data-note-popover-open="true"]')?{}:null};
  assert.equal(canHandleSelectionEscape(event,false,notes),false);
  assert.equal(canHandleSelectionEscape({...event,defaultPrevented:true},false,clear),false);
  assert.equal(canHandleSelectionEscape({...event,isComposing:true},false,clear),false);
  assert.equal(canHandleSelectionEscape(event,true,clear),false);
  assert.equal(canHandleSelectionEscape({key:'Enter'},false,clear),false);
});
