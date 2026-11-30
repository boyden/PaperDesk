import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import * as runtime from '../../web/src/translation/selectionTranslation.js';
const require=createRequire(new URL('../../package.json',import.meta.url));
const codes={};
for(const [name,file] of [['answer','reader/AiChatMessage.jsx'],['selection','translation/SelectionTranslation.jsx']])codes[name]=(await build({entryPoints:[fileURLToPath(new URL('../../web/src/'+file,import.meta.url))],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent',plugins:[{name:'boundaries',setup(b){
 b.onResolve({filter:/(?:shared\/(?:ui|i18n|editDrafts)(?:\.js)?|\/selectionTranslation(?:\.js)?|\/dictionarySession(?:\.js)?)$/},a=>({path:a.path.includes('/ui')?'ui':a.path.includes('/i18n')?'i18n':a.path.includes('/editDrafts')?'drafts':a.path.includes('dictionarySession')?'dictionary':'runtime',external:true}));
}}]})).outputFiles[0].text;
const clone=value=>structuredClone(value),defer=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
function fixture(kind,{held=null,read=async()=>held,write=async()=>{},save=async()=>({note_id:'n1'}),remove=async()=>{}}={}){
 const old={window:globalThis.window,document:globalThis.document,raf:globalThis.requestAnimationFrame,storage:Object.getOwnPropertyDescriptor(globalThis,'localStorage')};
 globalThis.window={innerWidth:1280,innerHeight:900,addEventListener(){},removeEventListener(){}};
 globalThis.document={body:{},documentElement:{},querySelector(){return null;},addEventListener(){},removeEventListener(){}};
 globalThis.requestAnimationFrame=fn=>{fn();return 1;};
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem(){return null;},setItem(){}}});
 const slots=[],effects=[],drafts=[],calls=[],saves=[],deleted=[],queries=[],views=[];let cursor=0,tree,dirty=false,mounted=true,draftLoadsCompleted=0;
 const hooks={...React,
  useState(initial){const i=cursor++;slots[i]??={value:typeof initial==='function'?initial():initial};return [slots[i].value,next=>{assert.ok(mounted,'no late state writes');const value=typeof next==='function'?next(slots[i].value):next;if(!Object.is(value,slots[i].value)){slots[i].value=value;dirty=true;}}];},
  useRef:value=>slots[cursor++]??={current:value},
  useMemo(fn,deps){const i=cursor++,old=slots[i];if(!old||deps.some((v,j)=>v!==old.deps[j]))slots[i]={value:fn(),deps};return slots[i].value;},
  useEffect(fn,deps){const i=cursor++,old=slots[i];if(!old||!deps||deps.some((v,j)=>v!==old.deps?.[j])){slots[i]={deps,cleanup:old?.cleanup};effects.push(()=>{slots[i].cleanup?.();slots[i].cleanup=fn();});}}
 };hooks.useLayoutEffect=hooks.useEffect;
 const Modal=()=>null,model={exports:{}};
 Function('require','module','exports',codes[kind])(name=>name==='react'?hooks:name==='react-dom'?{createPortal:node=>node}:name==='ui'?{api:async(path)=>{calls.push(path);return {status:'unsaved'};},json:(value,method='POST')=>({method,body:JSON.stringify(value)}),Modal,Markdown:()=>null}:name==='i18n'?{tr:value=>value,getLanguage:()=>'zh'}:name==='drafts'?{createEditDraftStore(key){drafts.push(['create',key]);return {async load(){drafts.push(['load',key]);const value=clone(await read());draftLoadsCompleted++;return value;},async write(value){drafts.push(['write',clone(value)]);return write(value);},async clear(){drafts.push(['clear',key]);}};}}:name==='runtime'?{...runtime,startSelectionTranslation(options){queries.push(options);return {cancel(){}};}}:name==='dictionary'?{createDictionarySession(options){queries.push(options);return {select(){},cancel(){},retry(){}};}}:require(name),model,model.exports);
 let props=kind==='answer'?{message:{id:'a1',role:'assistant',content:'Current answer'},onSave:async value=>{saves.push(clone(value));return save(value);},onDelete:async id=>{deleted.push(id);return remove(id);},onViewNote:async id=>views.push(id),children:'Current answer'}:{paperId:'p1',pdfSha:'a'.repeat(64),mode:'translate_selection',engine:'model',selection:{key:'selection',page:1,quote:'Source words',segments:[{page:1,quote:'Source words',rects:[[.1,.2,.3,.04]]}]},containerRef:{current:{querySelector(){return null;}}},noteRows:[],onSave:async value=>{saves.push(clone(value));const result=await save(value);return {id:result.note_id};},onComplete:async()=>{}};
 function render(next={}){props={...props,...next};cursor=0;dirty=false;tree=model.exports[kind==='answer'?'AiChatMessage':'SelectionTranslation'](props);while(effects.length)effects.shift()();}
 const text=node=>typeof node==='string'||typeof node==='number'?String(node):React.Children.toArray(node?.props?.children).map(text).join('');
 function find(predicate){function walk(node){if(!node||typeof node!=='object')return null;if(predicate(node))return node;for(const child of React.Children.toArray(node.props?.children)){const result=walk(child);if(result)return result;}return null;}return walk(tree);}
 async function settle(){for(let i=0;i<16;i++){await new Promise(setImmediate);if(dirty)render();while(effects.length)effects.shift()();}}
 // editDraftKey awaits the real crypto worker, whose completion is not bounded
 // by a count of setImmediate turns when other test files run concurrently.
 async function editorReady(){const deadline=performance.now()+2000;while(performance.now()<deadline){await new Promise(setImmediate);if(dirty)render();while(effects.length)effects.shift()();const area=find(node=>node.type==='textarea');if(draftLoadsCompleted&&area&&!area.props.disabled)return;}assert.fail('Timed out waiting for editing draft load to complete and textarea to unlock');}
 render();
 return {drafts,calls,saves,deleted,queries,views,render,settle,editorReady,find,text,button:label=>find(node=>node.type==='button'&&(text(node)===label||node.props['aria-label']===label)),modal:()=>find(node=>node.type===Modal),header:()=>find(node=>node.type===model.exports.SelectionCardHeader),async result(extra={}){queries.at(-1).onState({status:'success',content:'Current translation',token:'new-token',taskTokens:['new-token'],provider:'current-provider',...extra});await settle();},cleanup(){for(const slot of slots)slot?.cleanup?.();mounted=false;globalThis.window=old.window;globalThis.document=old.document;globalThis.requestAnimationFrame=old.raf;if(old.storage)Object.defineProperty(globalThis,'localStorage',old.storage);else delete globalThis.localStorage;}};
}

test('viewing and directly saving an answer never initializes or reads its unopened editing draft',async()=>{
 const f=fixture('answer',{read:async()=>{throw Error('unopened draft unavailable');}});
 try{await f.settle();assert.deepEqual(f.drafts,[]);assert.equal(f.button('存为笔记').props.disabled,false);await f.button('存为笔记').props.onClick();await f.settle();assert.deepEqual(f.saves,[{}]);assert.deepEqual(f.drafts,[]);assert.ok(f.button('查看笔记'));}finally{f.cleanup();}
});
test('Edit restores only that answer draft, retains actual edited input, and saving uses it',async()=>{
 const f=fixture('answer',{held:{content:'My held interpretation'}});
 try{await f.settle();f.button('编辑').props.onClick();await f.settle();assert.deepEqual(f.drafts.slice(0,2),[['create','ai-note:a1'],['load','ai-note:a1']]);let area=f.find(n=>n.type==='textarea');assert.equal(area.props.value,'My held interpretation');area.props.onChange({target:{value:'Edited final interpretation'}});await f.settle();await f.button('存为笔记').props.onClick();await f.settle();assert.deepEqual(f.saves,[{edited_content:'Edited final interpretation'}]);assert.equal(f.drafts.at(-1)[0],'clear');}finally{f.cleanup();}
});
test('a draft read failure is limited to Edit; closing it allows the original answer to be saved',async()=>{
 const f=fixture('answer',{read:async()=>{throw Error('draft503');}});
 try{await f.settle();f.button('编辑').props.onClick();await f.settle();assert.equal(f.find(n=>n.type==='textarea').props.disabled,true);assert.equal(f.button('存为笔记').props.disabled,true);await f.modal().props.onClose();await f.settle();assert.equal(f.modal(),null);assert.equal(f.button('存为笔记').props.disabled,false);await f.button('存为笔记').props.onClick();await f.settle();assert.deepEqual(f.saves,[{}]);assert.equal(f.drafts.filter(x=>x[0]==='load').length,1);assert.equal(f.drafts.some(x=>x[0]==='clear'),false);}finally{f.cleanup();}
});
test('a failed draft read retries the same editor without executing or saving a result',async()=>{
 let failed=true;const f=fixture('answer',{read:async()=>{if(failed)throw Error('draft503');return {content:'Recovered input'};}});
 try{await f.settle();f.button('编辑').props.onClick();await f.settle();failed=false;f.button('重试').props.onClick();await f.settle();assert.equal(f.find(n=>n.type==='textarea').props.value,'Recovered input');assert.equal(f.saves.length,0);assert.equal(f.calls.length,1,'only saved-note association was read');}finally{f.cleanup();}
});
test('a saved user question uses the existing one confirmation, keeps its ID, and retries failures',async()=>{
 let failed=true;const f=fixture('answer',{remove:async()=>{if(failed)throw Error('delete503');}});
 try{f.render({message:{id:'q-one',role:'user',content:'Repeated question'},children:'Repeated question'});await f.settle();f.button('删除这个问题').props.onClick();await f.settle();assert.deepEqual(f.deleted,[]);f.button('取消').props.onClick();await f.settle();assert.deepEqual(f.deleted,[]);f.button('删除这个问题').props.onClick();await f.settle();await f.button('删除').props.onClick();await f.settle();assert.deepEqual(f.deleted,['q-one']);assert.ok(f.button('重试'));failed=false;await f.button('重试').props.onClick();await f.settle();assert.deepEqual(f.deleted,['q-one','q-one']);assert.deepEqual(f.drafts,[]);}finally{f.cleanup();}
});
test('selection query and direct save do not read, wait for, or clear an unopened editing draft',async()=>{
 const f=fixture('selection',{held:{content:'Private earlier input'},read:async()=>{throw Error('unopened draft503');}});
 try{await f.settle();assert.equal(f.queries.length,1);assert.deepEqual(f.drafts,[]);await f.result();assert.equal(f.header().props.saveDisabled,false);await f.header().props.onSave();await f.settle();assert.equal(f.saves[0].content,'Current translation');assert.equal(f.saves[0].task_token,'new-token');assert.deepEqual(f.drafts,[]);}finally{f.cleanup();}
});
test('dictionary queries do not initialize a private editing draft',async()=>{
 const f=fixture('selection');try{f.render({mode:'dictionary'});await f.settle();assert.ok(f.queries.length>=1);assert.deepEqual(f.drafts,[]);}finally{f.cleanup();}
});
test('selection Edit restores the held content together with its real result identity',async()=>{
 const state={status:'success',content:'Earlier returned text',token:'old-token',taskTokens:['old-token'],provider:'original-provider'};
 const f=fixture('selection',{held:{content:'My pending edited text',state,baseline:state.content}});
 try{await f.settle();await f.result();f.button('编辑译文').props.onClick();await f.editorReady();const area=f.find(n=>n.type==='textarea');assert.equal(area.props.value,'My pending edited text');assert.equal(f.header().props.service,'original-provider');assert.equal(f.header().props.saveDisabled,false);await f.header().props.onSave();await f.settle();assert.equal(f.saves[0].content,'My pending edited text');assert.equal(f.saves[0].task_token,'old-token');assert.equal(f.drafts.at(-1)[0],'clear');assert.equal(f.queries.length,1);}finally{f.cleanup();}
});
test('selection draft failure and retry never execute another translation or clear visible result',async()=>{
 let failed=true;const f=fixture('selection',{read:async()=>{if(failed)throw Error('draft503');return null;}});
 try{await f.settle();await f.result();f.button('编辑译文').props.onClick();await f.settle();assert.equal(f.find(n=>n.type==='textarea').props.disabled,true);assert.equal(f.header().props.saveDisabled,true);assert.equal(f.queries.length,1);failed=false;await f.button('重试').props.onClick();await f.settle();assert.equal(f.find(n=>n.type==='textarea').props.value,'Current translation');assert.equal(f.queries.length,1);assert.equal(f.saves.length,0);}finally{f.cleanup();}
});
test('closing selection Edit before a slow restore does not let its late reply replace the viewed result',async()=>{
 const pending=defer(),f=fixture('selection',{read:()=>pending.promise});
 try{await f.settle();await f.result();f.button('编辑译文').props.onClick();await f.settle();f.button('完成').props.onClick();await f.settle();pending.resolve({content:'Old unsaved input',state:{content:'Old output',token:'old-token'}});await f.settle();assert.equal(f.find(n=>n.type==='textarea'),null);await f.header().props.onSave();await f.settle();assert.equal(f.saves[0].content,'Current translation');assert.equal(f.saves[0].task_token,'new-token');}finally{f.cleanup();}
});
