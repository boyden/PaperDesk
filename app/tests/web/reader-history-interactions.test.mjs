import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

// Exercise component handlers and commit cleanup without installing a browser
// renderer. React elements are real; only hook scheduling, UI/network boundaries
// and local speech are controlled. No implementation is copied into assertions.
const require=createRequire(new URL('../../package.json',import.meta.url));
const key='__paperdeskHistoryTest',previous=globalThis[key];
const previousFetch=globalThis.fetch,draftData=new Map();let draftFailure=false;
globalThis.fetch=async(url,options={})=>{
  assert.match(String(url),/^\/api\/edit-drafts\//,'only the existing same-origin draft API is allowed');
  if(draftFailure)return {ok:false,status:503,json:async()=>({detail:'Draft disk unavailable'})};
  const prior=draftData.get(url)||{revision:0,value:null};
  if(options.method==='PUT'||options.method==='DELETE'){
    const body=JSON.parse(options.body);assert.equal(body.expected_revision,prior.revision);
    draftData.set(url,{revision:prior.revision+1,value:options.method==='PUT'?body.value:null});
  }
  return {ok:true,status:200,json:async()=>structuredClone(draftData.get(url)||prior)};
};
test.after(()=>{globalThis.fetch=previousFetch;});
globalThis[key]={React,api:()=>assert.fail('unexpected request')};
test.after(()=>{if(previous===undefined)delete globalThis[key];else globalThis[key]=previous;});
const built=await build({stdin:{contents:"export {TranslationHistory,historySourceTargets} from './translation/TranslationHistory';export {DictionaryResult} from './translation/DictionaryResult';export {ReaderNavigation} from './reader/ReaderNavigation';",resolveDir:fileURLToPath(new URL('../../web/src',import.meta.url)),loader:'jsx'},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent',plugins:[{name:'component-lifecycle-boundary',setup(builder){
  builder.onResolve({filter:/^react$/},()=>({path:'react',namespace:'controlled'}));
  builder.onResolve({filter:/^(?:\.\.?\/)+shared\/ui$/},()=>({path:'ui',namespace:'controlled'}));
  builder.onLoad({filter:/.*/,namespace:'controlled'},args=>({loader:'js',contents:args.path==='react'?`const R=globalThis.${key}.React;export default R;export const {Children,cloneElement,createElement}=R;export const useState=(...a)=>globalThis.${key}.hooks.state(...a),useRef=(...a)=>globalThis.${key}.hooks.ref(...a),useEffect=(...a)=>globalThis.${key}.hooks.effect(...a),useLayoutEffect=useEffect,useId=()=>"test-id",useSyncExternalStore=(s,g)=>g();`:`import React from 'react';export const api=(...a)=>globalThis.${key}.api(...a);export const json=body=>({body:JSON.stringify(body)});export const Markdown=({text})=>React.createElement('div',null,text);export const Modal=({children})=>React.createElement('div',null,children);export const Empty=({title})=>React.createElement('p',null,title);`}));
}}]});
const module={exports:{}};Function('require','module','exports',built.outputFiles[0].text)(require,module,module.exports);
const {TranslationHistory,historySourceTargets,DictionaryResult,ReaderNavigation}=module.exports;
function lifecycle(Component,initial){
  const slots=[],effects=[];let cursor=0,queued=[],props=initial;
  const hooks={state(initial){const i=cursor++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return [slots[i],value=>{slots[i]=typeof value==='function'?value(slots[i]):value;}];},ref(initial){const i=cursor++;return slots[i]??=( {current:initial});},effect(setup,deps){const i=cursor++,old=effects[i];if(!old||!deps||deps.some((value,index)=>!Object.is(value,old.deps?.[index])))queued.push(()=>{old?.cleanup?.();effects[i]={deps,cleanup:setup()};});}};
  return {render(next=props){props=next;cursor=0;queued=[];globalThis[key].hooks=hooks;const tree=Component(props);for(const commit of queued)commit();return tree;},destroy(){for(const effect of effects)effect?.cleanup?.();}};
}
const nodes=(tree,predicate)=>{const result=[];function visit(node){if(!node||typeof node!=='object')return;if(predicate(node))result.push(node);React.Children.forEach(node.props?.children,visit);}visit(tree);return result;};
const text=node=>typeof node==='string'||typeof node==='number'?String(node):React.Children.toArray(node?.props?.children).map(text).join('');
const button=(tree,label)=>nodes(tree,node=>node.type==='button'&&text(node)===label)[0];
const row=(values={})=>({id:'result',batch:'task',mode:'translate_selection',page:0,source_pages:[2],original:'First\n\nSecond',translated:'译文',source_segments:[{page:2,quote:'First',rects:[[.1,.2,.3,.25]]},{page:2,quote:'Second',rects:[[.4,.7,.6,.75]]}],completeness_known:1,...values});
const historyProps=rows=>({pid:'synthetic',rows,onLocate(){},notify(){},reload:async()=>{},onViewNote(){}});

test('same-page noncontiguous history sources retain independent identity and locate the exact second rectangle',()=>{
  const record=row(),located=[],h=lifecycle(TranslationHistory,{...historyProps([record]),onLocate:(...args)=>located.push(args)});
  try{
    const targets=historySourceTargets(record);assert.equal(targets.length,2);assert.notEqual(targets[0].id,targets[1].id);
    const tree=h.render(),locators=nodes(tree,node=>node.type==='button'&&node.props['data-source-segment']);
    assert.equal(locators.length,2);assert.match(text(locators[1]),/片段 2/);locators[1].props.onClick();
    assert.deepEqual(located[0],[2,.7,record.source_segments[1]]);assert.equal(located[0][2],record.source_segments[1]);
    assert.deepEqual(historySourceTargets(row({source_pages:[3],source_segments:[]})),[{id:'result:page:3',page:3,index:null,segment:null}]);
    assert.deepEqual(historySourceTargets(row({source_pages:[],page:0,source_segments:[]})),[]);
  }finally{h.destroy();}
});

test('a deletion tombstone is visible immediately, disables the old task action and retains copy without requests',async()=>{
  let copied='',requests=0;const old=Object.getOwnPropertyDescriptor(globalThis,'navigator');
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{clipboard:{writeText:async value=>{copied=value;}}}});
  globalThis[key].api=()=>{requests++;return Promise.resolve([]);};
  const h=lifecycle(TranslationHistory,historyProps([row({note_id:'old-note',note_deleted:true})]));
  try{
    const tree=h.render(),deleted=button(tree,'关联笔记已删除');assert.ok(deleted);assert.equal(deleted.props.disabled,true);
    assert.equal(nodes(tree,node=>node.type==='button'&&text(node)==='查看笔记').length,0);
    assert.equal(nodes(tree,node=>node.props?.role==='status'&&text(node).includes('仍可复制')).length,1);
    await deleted.props.onClick();await button(tree,'复制').props.onClick();assert.equal(copied,'译文');assert.equal(requests,0);
  }finally{h.destroy();if(old)Object.defineProperty(globalThis,'navigator',old);else delete globalThis.navigator;}
});

test('a cross-page result with a stored nonzero page remains visible on each actual source page in a multi-result batch',()=>{
  const record=row({page:2,source_pages:[2,3],source_segments:[{page:2,quote:'First',rects:[]},{page:3,quote:'Second',rects:[[.2,.6,.4,.7]]}]}),other=row({id:'other',page:2,source_pages:[2],source_segments:[]});
  const locations=[],h=lifecycle(TranslationHistory,{...historyProps([record,other]),onLocate:(...args)=>locations.push(args)});
  try{
    button(h.render(),'来源第 3 页').props.onClick();
    const tree=h.render(),locators=nodes(tree,node=>node.type==='button'&&node.props['data-source-segment']);
    assert.equal(locators.length,2);assert.ok(locators.every(node=>node.props['data-source-segment'].startsWith('result:')));
    assert.equal(locators[1].props['data-source-segment'],'result:segment:1');
    locators[1].props.onClick();assert.deepEqual(locations,[[3,.6,record.source_segments[1]]]);
  }finally{h.destroy();}
});

test('a tombstone arriving after opening the save form prevents submission and preserves the draft',async()=>{
  const oldWindow=globalThis.window;globalThis.window={addEventListener(){},removeEventListener(){}};
  let requests=0;globalThis[key].api=()=>{requests++;return Promise.resolve({id:'new'});};
  const original=row(),props=historyProps([original]),h=lifecycle(TranslationHistory,props);
  try{
    await button(h.render(),'加入摘录笔记').props.onClick();
    let tree=h.render(),area=nodes(tree,node=>node.type==='textarea')[0];area.props.onChange({target:{value:'Edited draft'}});
    tree=h.render({...props,rows:[{...original,note_deleted:1}]});
    const form=nodes(tree,node=>node.type==='form')[0];await form.props.onSubmit({preventDefault(){}});
    tree=h.render();assert.equal(requests,0);assert.equal(nodes(tree,node=>node.type==='textarea')[0].props.value,'Edited draft');
    assert.ok(nodes(tree,node=>node.props?.role==='alert'&&text(node).includes('关联笔记已删除')).length);
  }finally{h.destroy();if(oldWindow===undefined)delete globalThis.window;else globalThis.window=oldWindow;}
});

test('history active state reaches dictionary results and source/batch switches do not query',()=>{
  let requests=0;globalThis[key].api=()=>{requests++;return Promise.resolve([]);};
  const props=historyProps([row({mode:'dictionary',original:'word'})]),h=lifecycle(TranslationHistory,{...props,active:true});
  try{
    nodes(h.render(),node=>node.type==='select'&&node.props['aria-label']==='历史类型筛选')[0].props.onChange({target:{value:'dictionary'}});
    const visible=h.render(),dictionary=nodes(visible,node=>node.type===DictionaryResult)[0];assert.equal(dictionary.props.active,true);
    const hidden=h.render({...props,active:false});assert.equal(nodes(hidden,node=>node.type===DictionaryResult)[0].props.active,false);
    const returned=h.render({...props,active:true});assert.equal(nodes(returned,node=>node.type===DictionaryResult)[0].props.active,true);assert.equal(requests,0);
  }finally{h.destroy();}
});

test('hiding a mounted dictionary stops its own local utterance immediately and returning does not autoplay or query',()=>{
  const old=globalThis.window,spoken=[],states={cancelled:0},voice={lang:'en-US',localService:true};let requests=0;
  globalThis[key].api=()=>{requests++;assert.fail('speech must not query');};
  globalThis.window={speechSynthesis:{getVoices:()=>[voice],speak:value=>spoken.push(value),cancel(){states.cancelled++;},addEventListener(){},removeEventListener(){}},SpeechSynthesisUtterance:class{constructor(value){this.text=value;}}};
  const props={text:'美 /wɜːrd/\n\nn. 单词',word:'word',active:true},h=lifecycle(DictionaryResult,props);
  try{
    h.render();let tree=h.render(),speak=nodes(tree,node=>node.type==='button'&&node.props.className==='dictionary-speak')[0];assert.ok(speak);
    speak.props.onClick();assert.equal(spoken.length,1);assert.equal(spoken[0].text,'word');
    h.render({...props,active:false});assert.equal(states.cancelled,1);
    tree=h.render({...props,active:true});assert.equal(spoken.length,1);assert.equal(requests,0);
    speak=nodes(tree,node=>node.type==='button'&&node.props.className==='dictionary-speak')[0];assert.equal(speak.props['aria-pressed'],false);
    speak.props.onClick();assert.equal(spoken.length,2);h.destroy();assert.equal(states.cancelled,2);
  }finally{h.destroy();if(old===undefined)delete globalThis.window;else globalThis.window=old;}
});

test('reopening mounted history performs one local reload through the latest callback, not on every render',async()=>{
  const reads=[],props=historyProps([row()]),h=lifecycle(TranslationHistory,{...props,active:false,reload:()=>reads.push('initial')});
  try{
    h.render();h.render({...props,active:true,reload:()=>reads.push('opening')});
    h.render({...props,active:true,reload:()=>reads.push('latest')});await Promise.resolve();await Promise.resolve();
    assert.deepEqual(reads,['latest']);h.render({...props,active:true,reload:()=>reads.push('unrelated render')});await Promise.resolve();assert.deepEqual(reads,['latest']);
  }finally{h.destroy();}
});

test('search navigation exposes each official hit and Enter/ShiftEnter move without hijacking IME confirmation',()=>{
  const hits=Array.from({length:5},(_,index)=>({id:`${index<3?1:index-1}:${index<3?index:0}`,page:index<3?1:index-1,matchIndex:index<3?index:0,ordinal:index+1,selected:index===0,snippet:`Context ${index+1}`}));
  const actions=[],located=[],props={pid:'synthetic',mode:'search',page:1,pages:3,search:'term',results:hits,searchState:{query:'term',current:1,total:5,pending:false},onFindAgain:p=>actions.push(p),onSearchResult:r=>located.push(r)};
  const h=lifecycle(ReaderNavigation,props);
  try{
    let tree=h.render(),input=nodes(tree,node=>node.type==='input')[0];let prevented=0,stopped=0;
    const event=values=>({key:'Enter',preventDefault(){prevented++;},stopPropagation(){stopped++;},...values});
    input.props.onKeyDown(event({isComposing:true}));input.props.onKeyDown(event({keyCode:229}));assert.deepEqual(actions,[]);assert.equal(prevented,0);
    input.props.onKeyDown(event({}));input.props.onKeyDown(event({shiftKey:true}));assert.deepEqual(actions,[false,true]);assert.deepEqual([prevented,stopped],[2,2]);
    const results=nodes(tree,node=>node.type==='button'&&node.props.className?.startsWith('search-result'));
    assert.equal(results.length,5);results[2].props.onClick();assert.equal(located[0],hits[2]);assert.equal(results[0].props['aria-current'],'location');
    tree=h.render({...props,search:'new term'});assert.equal(nodes(tree,node=>node.type==='button'&&node.props.className?.startsWith('search-result')).length,0);
    const controls=nodes(tree,node=>node.type==='button'&&['上一处','下一处'].includes(node.props['aria-label']));assert.ok(controls.every(control=>control.props.disabled));
    nodes(tree,node=>node.type==='input')[0].props.onKeyDown(event({}));assert.equal(actions.length,2);
    tree=h.render({...props,results:[],searchState:{query:'term',current:0,total:0,pending:false}});assert.ok(nodes(tree,node=>node.type==='button'&&['上一处','下一处'].includes(node.props['aria-label'])).every(control=>control.props.disabled));
  }finally{h.destroy();}
});

test('an explicit open request focuses and selects the search input once, keeps the query, and waits while the panel is hidden (PD-RDR-011)',()=>{
  const props={pid:'synthetic',mode:'search',page:1,pages:3,search:'term',results:[],searchState:{query:'term',current:0,total:0,pending:false},focusRequest:0};
  const h=lifecycle(ReaderNavigation,props),calls=[];
  try{
    let tree=h.render();const input=nodes(tree,node=>node.type==='input')[0];
    input.props.ref.current={focus:()=>calls.push('focus'),select:()=>calls.push('select')};
    tree=h.render({...props,focusRequest:1});assert.deepEqual(calls,['focus','select']);
    assert.equal(nodes(tree,node=>node.type==='input')[0].props.value,'term','the previous query stays');
    h.render({...props,focusRequest:1});assert.equal(calls.length,2,'the same request is not repeated on re-render');
    h.render({...props,focusRequest:2,hidden:true});assert.equal(calls.filter(c=>c==='select').length,1,'no focus while hidden');
    h.render({...props,focusRequest:2,hidden:false});assert.equal(calls.filter(c=>c==='select').length,2,'focus once the panel opens');
  }finally{h.destroy();}
});

test('translation-first layout: one compact type selector, page switch only for several source pages, complete status not repeated',()=>{
  const single=row(),h=lifecycle(TranslationHistory,historyProps([single]));
  try{
    let tree=h.render();
    const type=nodes(tree,node=>node.type==='select'&&node.props['aria-label']==='历史类型筛选');assert.equal(type.length,1);
    assert.deepEqual(nodes(type[0],node=>node.type==='option').map(node=>node.props.value),['translation','dictionary','all','unknown']);
    assert.equal(nodes(tree,node=>node.props?.className==='translation-pages').length,0,'one source page: no page switch');
    assert.equal(nodes(tree,node=>String(node.props?.className||'').startsWith('history-state')).length,0,'complete status is not repeated');
    const article=nodes(tree,node=>node.type==='article')[0],kids=React.Children.toArray(article.props.children).filter(Boolean);
    const order=kids.map(node=>node.props.className||node.type);assert.ok(order.indexOf('translation-result')<order.indexOf('history-original'),'result before original');
    const original=nodes(tree,node=>node.type==='details'&&node.props.className==='history-original')[0];assert.ok(!original.props.open,'original collapsed by default');
    assert.equal(nodes(tree,node=>node.type==='button'&&node.props['data-source-segment']).length,2);
  }finally{h.destroy();}
  const partial=lifecycle(TranslationHistory,historyProps([row({completeness_known:0,partial:true,completed:1,total:3,source_pages:[2,3],page:2})]));
  try{const tree=partial.render();assert.ok(nodes(tree,node=>String(node.props?.className||'').startsWith('history-state')&&text(node).includes('未完成')).length);}
  finally{partial.destroy();}
});

// PD-REF-003 翻译历史与旧来源: a result of a replaced PDF keeps its old page as history, is marked 旧文件, offers no
// location in the current file, and exports as text instead of pairing with the new file's pages.
test('a translation result of a replaced PDF is marked old file and never located in the current PDF',()=>{
  const located=[],notices=[],h=lifecycle(TranslationHistory,{...historyProps([row({old_file:true})]),onLocate:(...args)=>located.push(args),notify:message=>notices.push(message)});
  try{
    const tree=h.render();
    assert.equal(nodes(tree,node=>node.type==='button'&&node.props['data-source-segment']).length,0,'no locate targets');
    const locate=button(tree,'定位原文');assert.equal(locate.props.disabled,true);assert.equal(locate.props.title,'来自替换前的旧 PDF，不能在当前文件中定位');
    assert.equal(nodes(tree,node=>node.props?.className==='note-old-file'&&text(node)==='旧文件').length,1);
    assert.match(text(tree),/来源第 2 页/,'the old page stays visible as history');
    assert.ok(button(tree,'导出原文与结果TXT'),'old tasks export as text');
    assert.deepEqual(located,[]);
    const current=lifecycle(TranslationHistory,historyProps([row()])).render();
    assert.equal(nodes(current,node=>node.type==='button'&&node.props['data-source-segment']).length,2,'current results still locate');
    assert.equal(nodes(current,node=>node.props?.className==='note-old-file').length,0);
  }finally{h.destroy();}
});


test('r7 paragraph note keeps the original result identity and full verified source, never invents a paragraph anchor',async()=>{
  const original=row({translated:'第一段。\n\n第二段。'}),requests=[];
  globalThis[key].api=async(path,options)=>{requests.push([path,JSON.parse(options.body)]);return {id:'paragraph-note'};};
  const h=lifecycle(TranslationHistory,historyProps([original]));
  try{
    let tree=h.render();const reading=nodes(tree,node=>node.type?.name==='TranslationReading')[0];
    assert.ok(reading);assert.equal(reading.props.text,original.translated);
    await reading.props.onNote('第二段。');tree=h.render();
    assert.match(text(tree),/未推定逐段对应位置/);assert.match(text(tree),/First/);assert.match(text(tree),/Second/);
    const editor=nodes(tree,node=>node.type==='textarea')[0];assert.equal(editor.props.value,'第二段。');
    await nodes(tree,node=>node.type==='form')[0].props.onSubmit({preventDefault(){}});
    assert.equal(requests.length,1);assert.deepEqual(requests[0],['/notes',{paper_id:'synthetic',task_token:original.batch,history_result_id:original.id,kind:'excerpt',content:'第二段。'}]);
    assert.ok(button(h.render(),'查看笔记'),'paragraph save shares the one result note');
  }finally{h.destroy();}
});


test('B0 closing an edited uncollected history result retains its private draft without creating a note',async()=>{
  let created=0;globalThis[key].api=async()=>{created++;return {id:'unexpected'};};
  const props=historyProps([row({id:'draft-retained-result'})]),h=lifecycle(TranslationHistory,props);
  try{
    await button(h.render(),'加入摘录笔记').props.onClick();
    let tree=h.render(),area=nodes(tree,node=>node.type==='textarea')[0];
    assert.equal(area.props.disabled,false);area.props.onChange({target:{value:'Retained edited translation'}});
    tree=h.render();assert.equal(nodes(tree,node=>node.props?.role==='alertdialog').length,0);
    await button(tree,'关闭').props.onClick();assert.equal(nodes(h.render(),node=>node.type==='textarea').length,0);
    await button(h.render(),'加入摘录笔记').props.onClick();
    assert.equal(nodes(h.render(),node=>node.type==='textarea')[0].props.value,'Retained edited translation');
    assert.equal(created,0,'draft writes do not collect a result or execute a provider');
  }finally{h.destroy();}
});

test('B0 a draft read failure does not replace held text with an empty draft or create a note',async()=>{
  let created=0;globalThis[key].api=async()=>{created++;return {};};
  const props=historyProps([row({id:'draft-read-failure'})]),h=lifecycle(TranslationHistory,props);
  try{
    draftFailure=true;await button(h.render(),'加入摘录笔记').props.onClick();
    let tree=h.render();assert.equal(nodes(tree,node=>node.type==='textarea')[0].props.disabled,true);
    assert.ok(nodes(tree,node=>node.props?.role==='alert'&&text(node).includes('Draft disk unavailable')).length);
    assert.equal(created,0);
    draftFailure=false;await button(tree,'重试').props.onClick();
    tree=h.render();assert.equal(nodes(tree,node=>node.type==='textarea')[0].props.disabled,false);assert.equal(created,0);
  }finally{draftFailure=false;h.destroy();}
});


test('saved translation opens the associated note reading callback without creating or editing a note',async()=>{
  let requests=0;const viewed=[];globalThis[key].api=()=>{requests++;throw Error('view must not resave the result');};
  const h=lifecycle(TranslationHistory,{...historyProps([row({note_id:'same-saved-note'})]),onViewNote:id=>viewed.push(id)});
  try{await button(h.render(),'查看笔记').props.onClick();assert.deepEqual(viewed,['same-saved-note']);assert.equal(requests,0);assert.equal(nodes(h.render(),node=>node.type==='textarea').length,0);}
  finally{h.destroy();}
});
