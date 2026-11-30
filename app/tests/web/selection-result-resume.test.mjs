import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {build} from 'esbuild';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import * as runtime from '../../web/src/translation/selectionTranslation.js';
const require=createRequire(new URL('../../package.json',import.meta.url));
const source=new URL('../../web/src/translation/SelectionTranslation.jsx',import.meta.url);
const code=(await build({stdin:{contents:readFileSync(source,'utf8'),resolveDir:fileURLToPath(new URL('../../web/src/translation/',import.meta.url)),loader:'jsx'},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent',plugins:[{name:'boundaries',setup(b){b.onResolve({filter:/(?:shared\/(?:ui|i18n|editDrafts)(?:\.js)?|\/selectionTranslation(?:\.js)?)$/},a=>({path:a.path.includes('/ui')?'ui':a.path.includes('/i18n')?'i18n':a.path.includes('/editDrafts')?'drafts':'runtime',external:true}));}}]})).outputFiles[0].text;
const sha='a'.repeat(64),segments=[{page:1,quote:'Original selected evidence.',rects:[[.1,.2,.3,.04]]}],selection={key:'stable-anchor',page:1,quote:segments[0].quote,segments,rects:segments[0].rects};
const row=(extra={})=>({id:'result-original',paper_id:'p1',batch:'task-original',mode:'translate_selection',source_segments:segments,anchor_sha:sha,translated:'Original returned translation',created:1,source_provider:'ollama',provider_label:'Original local model',model:'original-model',completed:1,total:1,partial:false,...extra});
const heldState={status:'success',token:'task-original',taskTokens:['task-original'],content:'Original returned translation',rows:[row()],provider:'Original local model',logicalEngine:'model'};
function fixture({rows=[row()],held={content:'My retained A',state:heldState,baseline:heldState.content},startImmediately=false,read,save,retry=()=>{},resolve=async()=>({key:null}),paperId='p1',pdfSha=sha,sourceSelection=selection}={}){
 const prior={window:globalThis.window,document:globalThis.document,raf:globalThis.requestAnimationFrame,storage:Object.getOwnPropertyDescriptor(globalThis,'localStorage')};
 globalThis.window={innerWidth:1280,innerHeight:900,addEventListener(){},removeEventListener(){}};globalThis.document={body:{},documentElement:{},querySelector(){return null;},addEventListener(){},removeEventListener(){}};globalThis.requestAnimationFrame=()=>1;Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem(){return null;},setItem(){}}});
 const slots=[],effects=[],drafts=[],jobs=[],saves=[],views=[];let cursor=0,dirty=false,tree,mounted=true,value=structuredClone(held);
 const hooks={...React,useState(initial){const i=cursor++;slots[i]??={value:typeof initial==='function'?initial():initial};return [slots[i].value,next=>{assert.ok(mounted);const v=typeof next==='function'?next(slots[i].value):next;if(!Object.is(v,slots[i].value)){slots[i].value=v;dirty=true;}}];},useRef:v=>slots[cursor++]??={current:v},useMemo(fn,deps){const i=cursor++,old=slots[i];if(!old||deps.some((d,j)=>d!==old.deps[j]))slots[i]={value:fn(),deps};return slots[i].value;},useEffect(fn,deps){const i=cursor++,old=slots[i];if(!old||!deps||deps.some((d,j)=>d!==old.deps?.[j])){slots[i]={deps,cleanup:old?.cleanup};effects.push(()=>{slots[i].cleanup?.();slots[i].cleanup=fn();});}}};hooks.useLayoutEffect=hooks.useEffect;
 const model={exports:{}};Function('require','module','exports',code)(n=>n==='react'?hooks:n==='react-dom'?{createPortal:v=>v}:n==='ui'?{api:async path=>{if(path.includes('/selection-edit-draft/'))return resolve(path);throw Error('Unexpected API call');},json:(body,method='POST')=>({method,body:JSON.stringify(body)}),Markdown:()=>null}:n==='i18n'?{tr:v=>v}:n==='drafts'?{createEditDraftStore:key=>{drafts.push(['create',key]);return {async load(){drafts.push(['load',key]);return read?read(key):structuredClone(value);},async write(v){drafts.push(['write',key]);value=structuredClone(v);},async clear(){drafts.push(['clear',key]);value=null;}};}}:n==='runtime'?{...runtime,startSelectionTranslation(options){jobs.push(options);return {cancel(){}};}}:require(n),model,model.exports);
 let props={paperId,pdfSha,selection:sourceSelection,mode:'translate_selection',engine:'model',translationRows:rows,startImmediately,containerRef:{current:{querySelector(){return null;}}},onSave:async note=>{saves.push(structuredClone(note));return save?save(note):{id:'note-original'};},onClose(){},onHistoryRetry:retry,onViewNote:id=>views.push(id)};
 function render(next={}){props={...props,...next};cursor=0;dirty=false;tree=model.exports.SelectionTranslation(props);while(effects.length)effects.shift()();}
 const text=n=>typeof n==='string'?n:React.Children.toArray(n?.props?.children).map(text).join('');
 function find(check){function walk(n){if(!n||typeof n!=='object')return null;if(check(n))return n;for(const child of React.Children.toArray(n.props?.children)){const result=walk(child);if(result)return result;}return null;}return walk(tree);}
 async function settle(){for(let i=0;i<24;i++){await new Promise(setImmediate);if(dirty)render();while(effects.length)effects.shift()();}}
 async function editorReady(){const until=performance.now()+3000;while(performance.now()<until){await settle();const area=find(n=>n.type==='textarea');if(area&&!area.props.disabled)return area;}assert.fail('Expected restored editor to become ready');}
 render();return {jobs,drafts,saves,views,render,settle,editorReady,find,button:label=>find(n=>n.type==='button'&&(text(n)===label||n.props['aria-label']===label)),header:()=>find(n=>n.type===model.exports.SelectionCardHeader),held:()=>value,cleanup(){for(const slot of slots)slot?.cleanup?.();mounted=false;globalThis.window=prior.window;globalThis.document=prior.document;globalThis.requestAnimationFrame=prior.raf;if(prior.storage)Object.defineProperty(globalThis,'localStorage',prior.storage);else delete globalThis.localStorage;}};
}
test('reopening an exact existing result exposes Edit without generating or reading unopened drafts',async()=>{
 for(const startImmediately of [false,true]){const f=fixture({startImmediately});try{await f.settle();assert.ok(f.button('编辑译文'));assert.equal(f.jobs.length,0);assert.deepEqual(f.drafts,[]);assert.equal(f.header().props.service,'Original local model');await f.header().props.onSave();await f.settle();assert.equal(f.saves[0].task_token,'task-original');assert.equal(f.saves[0].content,'Original returned translation');assert.deepEqual(f.drafts,[]);}finally{f.cleanup();}}
});
test('failed explicit save, big draft and close/reopen resume retain original task with zero generation',async()=>{
 let failed=true;const save=async()=>{if(failed)throw Error('save503');return {id:'note-original'};};let f=fixture({save}),held;
 try{await f.settle();f.button('编辑译文').props.onClick();let area=await f.editorReady();assert.equal(area.props.value,'My retained A');const body='B'.repeat(75639);area.props.onChange({target:{value:body}});await f.settle();await f.header().props.onSave();await f.settle();assert.equal(f.saves[0].task_token,'task-original');assert.equal(f.find(n=>n.type==='textarea').props.value,body);assert.equal(f.jobs.length,0);held=structuredClone(f.held());}finally{f.cleanup();}
 f=fixture({save,held});try{await f.settle();assert.deepEqual(f.drafts,[]);f.button('编辑译文').props.onClick();const area=await f.editorReady();assert.equal(area.props.value,'B'.repeat(75639));failed=false;await Promise.all([f.header().props.onSave(),f.header().props.onSave()]);await f.settle();assert.equal(f.saves.length,1);assert.equal(f.saves[0].task_token,'task-original');assert.deepEqual(f.saves[0].segments,segments);assert.equal(f.saves[0].content.length,75639);assert.equal(f.jobs.length,0);assert.equal(f.held(),null);assert.equal(f.header().props.saved,true);}finally{f.cleanup();}
});
test('history failures retry only the existing read; its late success restores without automatic execution',async()=>{
 let retries=0;const f=fixture({rows:null,startImmediately:true,retry:()=>retries++});try{await f.settle();assert.equal(f.jobs.length,0);f.render({historyError:'history503'});await f.settle();assert.ok(f.button('重新读取结果'));f.button('重新读取结果').props.onClick();assert.equal(retries,1);assert.equal(f.jobs.length,0);f.render({translationRows:[row()],historyError:''});await f.settle();assert.ok(f.button('编辑译文'));assert.equal(f.jobs.length,0);assert.deepEqual(f.drafts,[]);}finally{f.cleanup();}
});
test('draft failure is isolated to active Edit and retries do not generate or clear original result',async()=>{
 let failed=true;const f=fixture({read:async()=>{if(failed)throw Error('draft503');return {content:'Retained input',state:heldState};}});try{await f.settle();f.button('编辑译文').props.onClick();await f.settle();assert.equal(f.header().props.saveDisabled,true);assert.equal(f.jobs.length,0);failed=false;await f.button('重试').props.onClick();const area=await f.editorReady();assert.equal(area.props.value,'Retained input');assert.equal(f.jobs.length,0);assert.equal(f.saves.length,0);}finally{f.cleanup();}
});
test('saved and deleted task associations reopen without duplicate save; explicit retranslation still executes once',async()=>{
 const f=fixture({rows:[row({note_id:'note-original'})]});try{await f.settle();assert.equal(f.header().props.saved,true);f.header().props.onSave();assert.deepEqual(f.views,['note-original']);assert.equal(f.saves.length,0);f.button('重新翻译').props.onClick();await f.settle();assert.equal(f.jobs.length,1);assert.deepEqual(f.drafts,[]);}finally{f.cleanup();}
 const d=fixture({rows:[row({note_deleted:true,deleted_note_id:'note-deleted'})]});try{await d.settle();assert.equal(d.header().props.saveState,'deleted');await d.header().props.onSave();await d.settle();assert.equal(d.saves[0].recreate,true);assert.equal(d.saves[0].deleted_note_id,'note-deleted');assert.equal(d.saves[0].task_token,'task-original');assert.equal(d.jobs.length,0);}finally{d.cleanup();}
});
test('matching uses exact source coordinates, current PDF and task mode, never same-text guesses',()=>{
 const result=extra=>runtime.selectionHistoryResult([row(extra)],selection,{paperId:'p1',pdfSha:sha});
 assert.equal(result({source_segments:[{...segments[0],rects:[[.4,.2,.3,.04]]}]}),null);assert.equal(result({old_file:true}),null);assert.equal(result({anchor_sha:'b'.repeat(64)}),null);assert.equal(result({paper_id:'p2'}),null);assert.equal(result({mode:'dictionary'}),null);assert.equal(result({source_segments:[]}),null);
 const partial=runtime.selectionHistoryResult([row(),row({batch:'new-partial',id:'r2',created:2,partial:true,completed:1,total:2,translated:'Partial original'})],selection,{paperId:'p1',pdfSha:sha});assert.equal(partial.token,'new-partial');assert.equal(partial.partial,true);assert.equal(partial.completed,1);assert.equal(partial.total,2);assert.deepEqual(partial.rows.map(r=>r.id),['r2']);
});
test('native sub-pixel reselection reuses the original result without rewriting its source',()=>{
 const original=[[.1209972841708572,.13209716451132658,.5641959587974514,.013073005852099768],[.1209972841708572,.14999656700804373,.5790707640078077,.013073005852099768]];
 const reselected=[[.1209972841708572,.13209715961125243,.5641959587974514,.013073005852099768],[.1209972841708572,.14999656210796958,.5790707640078077,.013073005852099768]];
 const stored=row({source_segments:[{...segments[0],rects:original}]}),before=structuredClone(stored);
 const selected={...selection,segments:[{...segments[0],rects:reselected}],rects:reselected};
 const result=runtime.selectionHistoryResult([stored],selected,{paperId:'p1',pdfSha:sha});
 assert.equal(result?.token,'task-original');assert.deepEqual(result.rows[0].source_segments,before.source_segments);assert.deepEqual(stored,before);
 assert.deepEqual(result.sourceSelection.segments,before.source_segments);
});
test('same-source geometry keeps different positions, extents, pages and PDFs distinct',()=>{
 const origin={page:1,quote:selection.quote,rects:[[0,0,.3,.04]]};
 const stored=row({source_segments:[origin]});
 const matches=(rect,extra={})=>runtime.selectionHistoryResult([stored],{...selection,...extra,segments:[{...origin,...extra,rects:[rect]}]},{paperId:'p1',pdfSha:sha});
 for(let axis=0;axis<4;axis++){
  const tiny=[...origin.rects[0]];tiny[axis]+=1e-8;assert.equal(matches(tiny)?.token,'task-original');
  const shifted=[...origin.rects[0]];shifted[axis]+=.1;assert.equal(matches(shifted),null);
 }
 assert.equal(matches([.000001,0,.3,.04])?.token,'task-original');assert.equal(matches([.005,0,.3,.04]),null,'same text shifted to another glyph start is not merged, even with strong overlap');assert.equal(matches([NaN,0,.3,.04]),null);assert.equal(matches([0,Infinity,.3,.04]),null);
 assert.equal(matches(origin.rects[0],{page:2}),null);assert.equal(matches(origin.rects[0],{quote:'Another source'}),null);
 for(const rects of [null,undefined,[],[null],[{}],[1],[[0,0,.3]]])assert.equal(runtime.selectionHistoryResult([row({source_segments:[{...origin,rects}]})],selection,{paperId:'p1',pdfSha:sha}),null);
 assert.equal(runtime.selectionHistoryResult([row({source_segments:[null]})],selection,{paperId:'p1',pdfSha:sha}),null);
});
test('actual native 100 to 110 text-layer extents reuse the original source without four-axis equality',()=>{
 const original=[[.1209972841708572,.13209715471117825,.5641959587974514,.013073005852099768],[.1209972841708572,.14999657680819203,.5790707640078077,.013073005852099768]];
 const zoomed=[[.12099725760481804,.13209917934119259,.5593813723506469,.013070705073772497],[.12099725760481804,.14999793876834336,.5741065633722384,.013070705073772497]];
 const stored=row({source_segments:[{...segments[0],rects:original}]});
 const selected={...selection,rects:zoomed,segments:[{...segments[0],rects:zoomed}]},before=structuredClone(stored);
 const result=runtime.selectionHistoryResult([stored],selected,{paperId:'p1',pdfSha:sha});
 assert.equal(result?.token,'task-original');assert.deepEqual(result.sourceSelection.segments,before.source_segments);assert.deepEqual(stored,before);
 assert.equal(runtime.selectionHistoryResult([stored],{...selected,segments:[{...selected.segments[0],rects:zoomed.map(rect=>[rect[0]+.01,...rect.slice(1)])}]},{paperId:'p1',pdfSha:sha}),null);
});
test('an unconfirmed PDF anchor cannot be automatically matched as the current file',()=>{
 for(const anchor_sha of [null,undefined,''])assert.equal(runtime.selectionHistoryResult([row({anchor_sha})],selection,{paperId:'p1',pdfSha:sha}),null);
 assert.equal(runtime.selectionHistoryResult([row()],selection,{paperId:'p1'}),null);
});
test('numeric drift resumes the original private key only on Edit and saves the original result coordinates',async()=>{
 const reselected={...selection,key:'new-native-key',rects:[[.1,.2000000049,.3,.04]],segments:[{...segments[0],rects:[[.1,.2000000049,.3,.04]]}]};
 let lookups=0;const key='selection:p1:reliable-original-key';
 const f=fixture({sourceSelection:reselected,held:{content:'Original private input',state:{...heldState,sourceSelection:selection}},resolve:async path=>{lookups++;assert.equal(path,'/papers/p1/selection-edit-draft/result-original');return {key};}});
 try{await f.settle();assert.equal(f.jobs.length,0);assert.equal(lookups,0);assert.deepEqual(f.drafts,[]);f.button('编辑译文').props.onClick();const area=await f.editorReady();assert.equal(area.props.value,'Original private input');assert.equal(lookups,1);assert.deepEqual(f.drafts.slice(0,2),[['create',key],['load',key]]);await f.header().props.onSave();await f.settle();assert.deepEqual(f.saves[0].segments,segments);assert.deepEqual(f.saves[0].rects,segments[0].rects);assert.equal(f.saves[0].task_token,'task-original');assert.equal(f.jobs.length,0);}finally{f.cleanup();}
});
test('a failed original-key lookup stays within Edit and Retry never generates or guesses another draft',async()=>{
 let failed=true;const key='selection:p1:reliable-original-key';
 const f=fixture({resolve:async()=>{if(failed)throw Error('lookup503');return {key};}});
 try{await f.settle();f.button('编辑译文').props.onClick();await f.settle();assert.equal(f.header().props.saveDisabled,true);assert.deepEqual(f.drafts,[]);assert.equal(f.jobs.length,0);failed=false;await f.button('重试').props.onClick();await f.editorReady();assert.deepEqual(f.drafts.slice(0,2),[['create',key],['load',key]]);assert.equal(f.jobs.length,0);assert.equal(f.saves.length,0);}finally{f.cleanup();}
});
test('leaving Edit before original-key lookup returns ignores its late response',async()=>{
 let release;const pending=new Promise(resolve=>{release=resolve;});
 const f=fixture({resolve:()=>pending});try{await f.settle();f.button('编辑译文').props.onClick();await f.settle();f.button('完成').props.onClick();await f.settle();release({key:'selection:p1:original-key'});await f.settle();assert.equal(f.find(n=>n.type==='textarea'),null);assert.deepEqual(f.drafts,[]);assert.equal(f.jobs.length,0);await f.header().props.onSave();await f.settle();assert.equal(f.saves[0].content,'Original returned translation');}finally{f.cleanup();}
});
test('late history updates do not replace a viewed original or mix its private draft into a newer task',async()=>{
 const f=fixture();try{await f.settle();f.render({translationRows:[row({batch:'newer-task',created:2,translated:'A different later result'})]});await f.settle();assert.equal(f.jobs.length,0);f.button('编辑译文').props.onClick();await f.editorReady();await f.header().props.onSave();await f.settle();assert.equal(f.saves[0].task_token,'task-original');assert.equal(f.saves[0].content,'My retained A');assert.deepEqual(f.saves[0].task_tokens,['task-original']);}finally{f.cleanup();}
});
test('an empty successful history read permits the normal action; a restored partial can explicitly retranslate its full source',async()=>{
 const f=fixture({rows:null,startImmediately:true});try{await f.settle();assert.equal(f.jobs.length,0);f.render({translationRows:[]});await f.settle();assert.equal(f.jobs.length,1);}finally{f.cleanup();}
 const p=fixture({rows:[row({partial:true,completed:1,total:2})]});try{await p.settle();assert.equal(p.header().props.partial,true);assert.equal(p.button('重试缺失段落'),null);assert.equal(p.jobs.length,0);p.button('重新翻译').props.onClick();await p.settle();assert.equal(p.jobs.length,1);assert.deepEqual(p.jobs[0].selection.segments,segments);assert.equal(p.jobs[0].expectedIdentity,undefined);}finally{p.cleanup();}
});
test('closing while history is pending cancels deferred execution; late history and reopening cannot generate',async()=>{
 const f=fixture({rows:null,startImmediately:true});try{await f.settle();f.render({closed:true,hidden:true});await f.settle();f.render({translationRows:[]});await f.settle();assert.equal(f.jobs.length,0);f.render({closed:false,hidden:false});await f.settle();assert.equal(f.jobs.length,0);assert.ok(f.button('翻译'));f.button('翻译').props.onClick();await f.settle();assert.equal(f.jobs.length,1);}finally{f.cleanup();}
});
test('closing an already-issued uncertain request preserves its existing read-result recovery',async()=>{
 const f=fixture({rows:[],startImmediately:true});try{await f.settle();assert.equal(f.jobs.length,1);f.jobs[0].onState({status:'error',error:'Execution status unknown',recoverable:true,uncertain:true});await f.settle();f.render({closed:true,hidden:true});await f.settle();f.render({closed:false,hidden:false});await f.settle();assert.ok(f.button('重新读取结果'));assert.equal(f.jobs.length,1);assert.equal(f.button('翻译'),null);}finally{f.cleanup();}
});
