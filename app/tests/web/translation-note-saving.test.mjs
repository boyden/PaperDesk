import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const require=createRequire(new URL('../../package.json',import.meta.url));
const code=(await build({entryPoints:[fileURLToPath(new URL('../../web/src/translation/TranslationHistory.jsx',import.meta.url))],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent',plugins:[{name:'boundaries',setup(b){b.onResolve({filter:/(?:shared\/(ui|i18n)(?:\.js)?|\/TranslationReading|\/DictionaryResult)$/},a=>({path:a.path.includes('/ui')?'ui':a.path.includes('/i18n')?'i18n':'reading',external:true}));}}]})).outputFiles[0].text;
const row=(extra={})=>({id:'r1',batch:'t1',mode:'translate_page',page:1,source_pages:[1],completeness_known:true,partial:true,original:'Actual source',translated:'Available result',source_provider:'provider',target:'zh',...extra});
const defer=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
function fixture({rows=[row()],request=async()=>({id:'n1'}),reload=async()=>{},onNoteSaved=async()=>{}}={}){
 const slots=[],effects=[],calls=[],views=[],notices=[],writes=[];let cursor=0,tree,mounted=true,props={pid:'p1',rows,notify:m=>notices.push(m),reload,onNoteSaved,onViewNote:async id=>views.push(id)};
 const hooks={...React,useState(initial){const i=cursor++;slots[i]??={value:typeof initial==='function'?initial():initial};return [slots[i].value,next=>{writes.push(mounted);slots[i].value=typeof next==='function'?next(slots[i].value):next;}];},useRef(value){return slots[cursor++]??={current:value};},useEffect(fn,deps){const i=cursor++,old=slots[i];if(!old||!deps||deps.some((x,j)=>x!==old.deps?.[j])){slots[i]={deps,cleanup:old?.cleanup};effects.push(()=>{slots[i].cleanup?.();slots[i].cleanup=fn();});}}};
 const More=()=>null,Reading=()=>null,Modal=()=>null,module={exports:{}};
 Function('require','module','exports',code)(n=>n==='react'?hooks:n==='ui'?{api:async(path,options)=>{calls.push({path,body:options?.body?JSON.parse(options.body):undefined});return request(path,options);},json:body=>({method:'POST',body:JSON.stringify(body)}),Modal,Markdown:()=>null}:n==='i18n'?{tr:value=>value,getLanguage:()=>'zh'}:n==='reading'?{TranslationReading:Reading,ResultMore:More,DictionaryResult:()=>null}:require(n),module,module.exports);
 const render=(next={})=>{props={...props,...next};cursor=0;tree=module.exports.TranslationHistory(props);while(effects.length)effects.shift()();};
 const text=n=>typeof n==='string'||typeof n==='number'?String(n):React.Children.toArray(n?.props?.children).map(text).join('');
 const find=predicate=>{function walk(n){if(!n||typeof n!=='object')return null;if(predicate(n))return n;for(const child of React.Children.toArray(n.props?.children)){const v=walk(child);if(v)return v;}return null;}return walk(tree);};
 const settle=async()=>{for(let i=0;i<12;i++){await Promise.resolve();render();}};render();
 return {calls,views,notices,writes,render,settle,find,button:label=>find(n=>n.type==='button'&&text(n)===label),reading:()=>find(n=>n.type===Reading),modal:()=>find(n=>n.type===Modal),unmount(){for(const s of slots)s?.cleanup?.();mounted=false;}};
}
test('one-click partial save: one POST, no draft GET or modal, double click single-flight and same-note view',async()=>{
 const reply=defer(),f=fixture({request:()=>reply.promise});await f.settle();const click=f.button('保存已有部分').props.onClick,a=click(),b=click();f.render();assert.equal(f.calls.length,1);assert.deepEqual(f.calls[0],{path:'/notes',body:{paper_id:'p1',task_token:'t1',history_result_id:'r1',kind:'excerpt',content:'Available result'}});assert.equal(f.modal(),null);assert.equal(f.button('保存中…').props.disabled,true);reply.resolve({id:'n1'});await Promise.all([a,b]);await f.settle();await f.button('查看笔记').props.onClick();assert.deepEqual(f.views,['n1']);assert.equal(f.calls.length,1);f.unmount();
});
test('unknown defaults ordinary note; paragraph action directly saves chosen text in original result identity',async()=>{
 const f=fixture({rows:[row({mode:'unknown',page:null,source_pages:[],completeness_known:false,partial:false})]});await f.settle();f.find(n=>n.type==='select'&&n.props['aria-label']==='历史类型筛选').props.onChange({target:{value:'unknown'}});await f.settle();await f.button('存为笔记').props.onClick();assert.equal(f.calls[0].body.kind,'summary');assert.equal(f.modal(),null);f.unmount();const g=fixture();await g.settle();await g.reading().props.onNote('Chosen paragraph');assert.equal(g.calls[0].body.content,'Chosen paragraph');assert.equal(g.calls[0].body.kind,'excerpt');assert.equal(g.modal(),null);g.unmount();
});
test('deleted cache becomes explicit Save and sends the current deleted id',async()=>{
 const f=fixture();await f.settle();await f.button('保存已有部分').props.onClick();await f.settle();f.render({rows:[row({note_deleted:true,deleted_note_id:'n1',note_id:null})]});await f.settle();assert.equal(f.button('查看笔记'),null);await f.button('存为笔记').props.onClick();assert.equal(f.calls[1].body.recreate,true);assert.equal(f.calls[1].body.deleted_note_id,'n1');f.unmount();
});
test('unknown reply retries frozen original body, never upgrades a late deleted state to recreate',async()=>{
 let n=0;const f=fixture({request:async()=>{if(++n===1)throw Error('reply503');return {id:'n1'};}});await f.settle();await f.button('保存已有部分').props.onClick();f.render({rows:[row({note_deleted:true,deleted_note_id:'n1'})]});await f.settle();await f.button('重试').props.onClick();assert.deepEqual(f.calls[0],f.calls[1]);assert.equal(f.calls[1].body.recreate,undefined);f.unmount();
});
test('history refresh failure after successful save stays saved and does not offer repeat write as recovery',async()=>{
 const f=fixture({reload:async()=>{throw Error('read503');}});await f.settle();await f.button('保存已有部分').props.onClick();await f.settle();assert.ok(f.button('查看笔记'));assert.equal(f.button('重试'),null);assert.deepEqual(f.notices,['笔记已保存，历史暂未刷新']);assert.equal(f.calls.length,1);f.unmount();
});
test('history saves and explicit recreations refresh the note list; failed list reads retry without a second POST',async()=>{
 let reads=0,fail=true;const f=fixture({onNoteSaved:async()=>{reads++;if(fail)throw Error('list503');}});
 await f.settle();await f.button('保存已有部分').props.onClick();await f.settle();assert.equal(reads,1);assert.ok(f.button('查看笔记'));assert.ok(f.button('重试刷新'));assert.equal(f.calls.length,1);
 fail=false;await f.button('重试刷新').props.onClick();await f.settle();assert.equal(reads,2);assert.equal(f.calls.length,1);assert.equal(f.button('重试刷新'),null);
 f.render({rows:[row({note_deleted:true,deleted_note_id:'n1'})]});await f.settle();await f.button('存为笔记').props.onClick();await f.settle();assert.equal(reads,3);assert.equal(f.calls.length,2);assert.equal(f.calls[1].body.recreate,true);f.unmount();
});
test('old-paper and unmounted replies cannot update new paper or release its save lock',async()=>{
 const old=defer(),current=defer();let n=0;const f=fixture({request:()=>++n===1?old.promise:current.promise});await f.settle();const a=f.button('保存已有部分').props.onClick();f.render({pid:'p2',rows:[row({id:'r2',batch:'t2'})]});await f.settle();const b=f.button('保存已有部分').props.onClick();f.render();old.resolve({id:'old'});await a;await f.settle();assert.ok(f.button('保存中…'));assert.equal(f.button('查看笔记'),null);const count=f.writes.length;f.unmount();current.resolve({id:'new'});await b;assert.equal(f.writes.length,count);
});
