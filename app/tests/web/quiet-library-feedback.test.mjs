// PM061 developer regression. Executes the current AppShell and reading-status
// handlers at an in-memory API boundary; it is not real browser/independent QA.
import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {libraryEmptyState,paperMatchesLibrary} from '../../web/src/library/libraryEmptyState.js';
import {paperEditSubmission} from '../../web/src/shared/paperEditModel.js';
import {createLibrarySearch,EMPTY_LIBRARY_SEARCH} from '../../web/src/library/librarySearch.js';
import {pageSlice} from '../../web/src/library/libraryList.js';
const require=createRequire(new URL('../../package.json',import.meta.url));
const built=await build({stdin:{contents:"export {AppShell} from './app/AppShell.jsx';export {ReadingStatusMenu} from './library/ReadingStatusMenu.jsx';export {setLanguage,tr} from './shared/i18n.js';",resolveDir:fileURLToPath(new URL('../../web/src/',import.meta.url))},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent',plugins:[{name:'shell-boundaries',setup(b){b.onResolve({filter:/^\.\//},()=>null);b.onResolve({filter:/^\.\.\//},args=>args.importer.endsWith('/app/AppShell.jsx')&&!/shared\/(i18n|apiErrorMessage)(\.js)?$/.test(args.path)?{path:'shell:'+args.path,external:true}:null);}}]});
const clone=value=>structuredClone(value),deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
function* nodes(node){if(Array.isArray(node)){for(const item of node)yield* nodes(item);return;}if(!node||typeof node!=='object'||!node.props)return;yield node;yield* nodes(node.props.children);}
function fixture({language='zh',firstRead=null,kind='shell',write=async()=>{},geometry=null,realSearch=false,papers=null}={}){
 const original=Object.fromEntries(['window','document','localStorage','ResizeObserver'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
 const listeners=new Map(),storage=new Map([['paperdesk.ui.language',language]]),effects=[],slots=[],calls=[],notices=[],portals=[],observers=[],focus=[],timers=new Map();
 const route={kind:'library'},paper={id:'synthetic-paper',filename:'synthetic.pdf',title:'Synthetic paper Ω',status:'unread',tags:[],folder_ids:[],last_read_at:100};
 let data={papers:papers||[clone(paper)],folders:[{id:'folder-one',name:'My folder'}],note_count:2},readFailure=null,writeFailure=null,heldRead=firstRead,tree,dirty=false,cursor=0,timerId=0;
 const searches=[],setTimer=(fn,delay)=>{const id=++timerId;timers.set(id,{fn,delay});return id;},clearTimer=id=>timers.delete(id);
 const listen=(key,fn)=>{if(!listeners.has(key))listeners.set(key,new Set());listeners.get(key).add(fn);};
 const windowValue={innerWidth:geometry?.viewport.width??1280,innerHeight:geometry?.viewport.height??900,location:{pathname:'/',search:'',hash:''},history:{replaceState(){}},scrollTo(){},addEventListener:listen,removeEventListener:(key,fn)=>listeners.get(key)?.delete(fn)};
 const documentValue={visibilityState:'visible',documentElement:{},body:{},querySelector:()=>null,addEventListener:listen,removeEventListener:(key,fn)=>listeners.get(key)?.delete(fn)};
 for(const [key,value] of Object.entries({window:windowValue,document:documentValue,localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,String(value))}}))Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});
 const statusWorkspace={getBoundingClientRect:()=>geometry.workspace};
 const statusAnchor={getBoundingClientRect:()=>geometry.anchor,closest:selector=>selector==='.main-workspace'?statusWorkspace:null,querySelector:()=>({focus(){focus.push('status-select');}})};
 const statusError={getBoundingClientRect:()=>geometry.error,contains:()=>!!geometry.focusOnRetry};
 const statusHint={getBoundingClientRect:()=>geometry.hint||{width:240,height:28}};
 if(geometry)Object.defineProperty(globalThis,'ResizeObserver',{configurable:true,writable:true,value:class{
  constructor(callback){this.callback=callback;this.nodes=[];this.disconnected=false;observers.push(this);}
  observe(node){this.nodes.push(node);}disconnect(){this.disconnected=true;}
 }});
 const effect=(fn,deps)=>{const i=cursor++,previous=slots[i];if(!previous||!deps||deps.some((value,index)=>!Object.is(value,previous.deps?.[index]))){slots[i]={deps,cleanup:previous?.cleanup};effects.push(()=>{slots[i].cleanup?.();slots[i].cleanup=fn();});}};
 const hooks={...React,useState(initial){const i=cursor++;if(!slots[i])slots[i]={state:typeof initial==='function'?initial():initial};return [slots[i].state,next=>{const value=typeof next==='function'?next(slots[i].state):next;if(!Object.is(value,slots[i].state)){slots[i].state=value;dirty=true;}}];},useRef:value=>slots[cursor++]??={current:value},useCallback(fn,deps){const i=cursor++,old=slots[i];if(!old||deps.some((value,j)=>!Object.is(value,old.deps?.[j])))slots[i]={value:fn,deps};return slots[i].value;},useId:()=>`quiet-${cursor++}`,useEffect:effect,useLayoutEffect:effect,useSyncExternalStore(subscribe,getSnapshot){const i=cursor++;if(!slots[i]){slots[i]={state:getSnapshot()};slots[i].cleanup=subscribe(()=>{slots[i].state=getSnapshot();dirty=true;});}return slots[i].state;}};
 const components=new Map(),component=name=>{if(!components.has(name)){const fn=()=>null;Object.defineProperty(fn,'name',{value:name});components.set(name,fn);}return components.get(name);};
 const api=async(path,options={})=>{
  const body=options.body?JSON.parse(options.body):null;calls.push({path,method:options.method||'GET',body});
  if(path.startsWith('/search?q=')){const request={query:decodeURIComponent(path.slice('/search?q='.length)),signal:options.signal,...deferred()};searches.push(request);return request.promise;}
  if(path==='/library'){if(heldRead){const value=heldRead;heldRead=null;return clone(await value.promise);}if(readFailure)throw readFailure;return clone(data);}
  if(path==='/library/identities')return {paper_ids:data.papers.map(p=>p.id)};
  if(path==='/imports/pending')return {items:[]};
  if(path==='/papers/'+paper.id&&options.method==='PATCH'){if(writeFailure)throw writeFailure;data={...data,papers:data.papers.map(p=>p.id===paper.id?{...p,status:body.status}:p)};return clone(data.papers[0]);}
  throw Error('Unexpected in-memory API call '+path);
 };
 const boundary={api,json:(body,method='POST')=>({method,body:JSON.stringify(body)}),statusNames:{all:'All',unread:'Unread',reading:'Reading',done:'Read'},usePaperRoute:()=>({route,openPaper(){},openLibrary(){}}),readColumnPreference:()=>({}),readColumnWidths:()=>({}),librarySidebarLayout:()=>({drawer:false}),beginPaperPreferencesSync:()=>null,migratePaperPreferences:async()=>{},EMPTY_LIBRARY_SEARCH:{query:'',matches:[],status:'idle'},createLibrarySearch:()=>({setQuery(){},dispose(){},submit(){},retry(){}}),libraryEmptyState,paperMatchesLibrary,paperEditSubmission,usePaperMenu:()=>({element:null}),sortPapers:rows=>rows,defaultDirection:()=>'desc',PAGE_SIZES:[25,50,100],pageSlice:(rows,page,size)=>({items:rows.slice((page-1)*size,page*size),page,pages:1,from:1,to:rows.length}),FEATURE_TREE_PATH:'/features'};
 if(realSearch)Object.assign(boundary,{EMPTY_LIBRARY_SEARCH,createLibrarySearch:options=>createLibrarySearch({...options,setTimer,clearTimer}),pageSlice});
 else boundary.createLibrarySearch=({onChange})=>({setQuery(value){onChange({query:value.trim(),status:value.trim()?'ready':'idle',matches:[],error:''});},dispose(){},submit(){},retry(){}});
 const model={exports:{}};
 Function('require','module','exports','setTimeout','clearTimeout','setInterval','clearInterval','requestAnimationFrame','cancelAnimationFrame',built.outputFiles[0].text)(name=>name.endsWith('.css')?{}:name==='react'?hooks:name==='react-dom'?{createPortal:(value,target)=>{portals.push({value,target});return value;}}:name.startsWith('shell:')?new Proxy(boundary,{get:(obj,key)=>key in obj?obj[key]:component(key)}):require(name),model,model.exports,(fn,delay)=>{const id=++timerId;timers.set(id,{fn,delay});return id;},id=>timers.delete(id),()=>++timerId,()=>{},fn=>{fn();return ++timerId;},()=>{});
 const exported=model.exports,props={paper:clone(paper),onChange:write,notify:value=>notices.push(value)};
 function render(){cursor=0;dirty=false;tree=kind==='shell'?exported.AppShell():exported.ReadingStatusMenu(props);if(geometry)for(const node of nodes(tree)){if(node.props.ref&&String(node.props.className||'').startsWith('reading-status-control'))node.props.ref.current=statusAnchor;if(node.props.ref&&node.props.className==='reading-status-error')node.props.ref.current=statusError;if(node.props.ref&&node.props.className==='reading-progress-hint')node.props.ref.current=statusHint;}while(effects.length)effects.shift()();return tree;}
 const find=predicate=>[...nodes(tree)].find(predicate),findAll=predicate=>[...nodes(tree)].filter(predicate),text=node=>typeof node==='string'||typeof node==='number'?String(node):Array.isArray(node)?node.map(text).join(''):React.Children.toArray(node?.props?.children).map(text).join('');
 const settle=async()=>{for(let i=0;i<32;i++){await Promise.resolve();if(dirty)render();}};
 render();
 return {calls,searches,notices,props,render,settle,find,findAll,text,exported,route,components,portals,observers,focus,listeners,body:documentValue.body,
  runTimers(delay){for(const [id,timer] of [...timers])if(timer.delay===delay){timers.delete(id);timer.fn();}},
  emitLayout(type){for(const fn of [...listeners.get(type)||[]])fn();},
  resizeObserved(){for(const observer of observers)if(!observer.disconnected)observer.callback();},
  table:()=>find(n=>n.type===components.get('PaperTable')),
  folders:()=>find(n=>n.type===components.get('FolderTree')),
  alerts:()=>findAll(n=>n.props.role==='alert'),
  retry:()=>find(n=>n.type==='button'&&text(n)===exported.tr('重试')),
  async refresh(){const child=find(n=>n.type===components.get('FolderTree'));assert.ok(child,'folder tree supplies the real shared reload callback');return child.props.reload();},
  setReadFailure(value){readFailure=value;},setWriteFailure(value){writeFailure=value;},holdNextRead(value){heldRead=value;},stored:()=>clone(data),rawErrors:()=>slots.filter(slot=>slot?.state instanceof Error).map(slot=>slot.state),
  changeLanguage(value){exported.setLanguage(value);render();},
  dispose(){for(const slot of slots)slot?.cleanup?.();for(const [key,descriptor] of Object.entries(original)){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}}
 };
}
for(const language of ['zh','en'])test(`initial ${language} library load is quiet; one real failure and Retry recover the same workspace`,async()=>{
 const first=deferred(),f=fixture({language,firstRead:first});
 try{
  assert.equal(f.alerts().length,0);assert.equal(f.table(),undefined);assert.equal(f.folders(),undefined);
  assert.doesNotMatch(f.text(f.find(n=>n.props.className==='workspace-body')),/正在|Loading|Opening|创建第一个|从一篇论文/);
  first.reject(new TypeError('Failed to fetch'));await f.settle();
  assert.equal(f.alerts().length,1);assert.doesNotMatch(f.text(f.alerts()[0]),/Failed to fetch/);assert.equal(f.findAll(n=>n.props.className==='toast').length,0);
  assert.match(f.text(f.alerts()[0]),language==='zh'?/无法读取/:/Could(?: not|n.t) read/);assert.equal(f.retry().props.disabled,false);
  await f.retry().props.onClick();await f.settle();assert.equal(f.alerts().length,0);assert.equal(f.table().props.rows[0].id,'synthetic-paper');assert.equal(f.folders().props.folders[0].name,'My folder');
 }finally{f.dispose();}
});
test('normal refresh, failure, slow Retry and recovery retain content, query, filters, layout and selected IDs',async()=>{
 const f=fixture();try{
  await f.settle();let table=f.table();table.props.setSelected(['synthetic-paper']);
  f.find(n=>n.type==='input'&&n.props.placeholder?.startsWith('搜索')).props.onChange({target:{value:'Synthetic'}});await f.settle();
  f.find(n=>n.type==='button'&&f.text(n)==='未读').props.onClick();await f.settle();
  // Scope changes intentionally clear old selection; make a current-scope selection.
  f.table().props.setSelected(['synthetic-paper']);await f.settle();
  const snapshot=()=>({query:f.find(n=>n.type==='input'&&n.props.placeholder?.startsWith('搜索')).props.value,rows:f.table().props.rows.map(p=>p.id),selected:f.table().props.selected,sort:f.table().props.sort,folder:f.folders().props.folders[0].id});
  const before=snapshot();await f.refresh();await f.settle();assert.deepEqual(snapshot(),before);
  f.setReadFailure(new Error('opaque low-level HTTP error'));await f.refresh();await f.settle();assert.deepEqual(snapshot(),before);assert.equal(f.alerts().filter(n=>n.props.className==='library-read-error').length,1);assert.doesNotMatch(f.text(f.alerts()[0]),/opaque/);
  const slow=deferred();f.setReadFailure(null);f.holdNextRead(slow);const retry=f.retry().props.onClick();await f.settle();assert.deepEqual(snapshot(),before);assert.equal(f.retry().props.disabled,true);assert.equal(f.alerts().length,1);
  slow.resolve(f.stored());await retry;await f.settle();assert.deepEqual(snapshot(),before);assert.equal(f.alerts().length,0);
 }finally{f.dispose();}
});
test('a confirmed PATCH survives the shared GET failure; its Retry reads only and never repeats the write',async()=>{
 const f=fixture();try{
  await f.settle();f.setReadFailure(new TypeError('Failed to fetch'));const result=await f.table().props.onStatus(f.table().props.rows[0],'done');await f.settle();
  assert.equal(result.status,'done');assert.equal(f.table().props.rows[0].status,'done');assert.equal(f.alerts().length,1);assert.equal(f.findAll(n=>n.props.className==='toast').length,0);assert.equal(f.calls.filter(c=>c.method==='PATCH').length,1);
  f.setReadFailure(null);await f.retry().props.onClick();await f.settle();assert.equal(f.table().props.rows[0].status,'done');assert.equal(f.calls.filter(c=>c.method==='PATCH').length,1);assert.equal(f.alerts().length,0);
 }finally{f.dispose();}
});
for(const language of ['zh','en'])test(`failed ${language} status change keeps the last confirmation and retries the same target once, without toast`,async()=>{
 let fail=true;const writes=[],f=fixture({language,kind:'status',write:async value=>{writes.push(value);if(fail)throw new TypeError('Failed to fetch');f.props.paper={...f.props.paper,status:value};}});
 try{
  const selector=()=>f.find(n=>n.type==='select');await selector().props.onChange({target:{value:'done'},stopPropagation(){}});await f.settle();assert.equal(selector().props.value,'unread');assert.equal(f.alerts().length,1);assert.equal(f.notices.length,0);assert.doesNotMatch(f.text(f.alerts()[0]),/Failed to fetch/);
  const requests=writes.length,other=language==='zh'?'en':'zh';f.changeLanguage(other);assert.match(f.text(f.alerts()[0]),other==='zh'?/阅读状态未能保存/:/Could not save the reading status/);assert.equal(writes.length,requests);
  fail=false;await f.retry().props.onClick();await f.settle();assert.deepEqual(writes,['done','done']);assert.equal(selector().props.value,'done');assert.equal(f.alerts().length,0);assert.equal(f.notices.length,0);
 }finally{f.dispose();}
});
test('PATCH failures are not swallowed by the shared read owner and never change a confirmed status',async()=>{
 const f=fixture();try{await f.settle();const failure=Object.assign(new Error('conflict'),{status:409});f.setWriteFailure(failure);const before=f.calls.filter(c=>c.path==='/library').length;await assert.rejects(f.table().props.onStatus(f.table().props.rows[0],'done'),error=>error===failure);await f.settle();assert.equal(f.table().props.rows[0].status,'unread');assert.equal(f.calls.filter(c=>c.path==='/library').length,before);assert.equal(f.alerts().length,0);}finally{f.dispose();}
});

test('a later confirmed status clears its earlier error without another write',async()=>{
 let writes=0;const f=fixture({kind:'status',write:async()=>{writes++;throw Error('response unavailable');}});try{await f.find(n=>n.type==='select').props.onChange({target:{value:'done'},stopPropagation(){}});await f.settle();assert.equal(f.alerts().length,1);f.props.paper={...f.props.paper,status:'done'};f.render();await f.settle();assert.equal(f.alerts().length,0);assert.equal(writes,1);}finally{f.dispose();}
});

// PM064: same original two-read parent-state ordering as QA's baseline. These
// probes keep the transport in memory and do not claim real network/GUI order.
test('newer shared read wins when an older successful refresh returns late',async()=>{
 const f=fixture();try{
  await f.settle();const older=deferred(),newer=deferred(),oldData=f.stored(),newData=clone(oldData);newData.papers[0].status='reading';
  f.holdNextRead(older);const first=f.refresh();f.holdNextRead(newer);const second=f.refresh();
  newer.resolve(newData);await second;await f.settle();assert.equal(f.table().props.rows[0].status,'reading');
  older.resolve(oldData);const superseded=await first;await f.settle();assert.equal(f.table().props.rows[0].status,'reading');assert.equal(superseded.papers[0].status,'reading');assert.equal(f.alerts().length,0);
 }finally{f.dispose();}
});
test('an older failed refresh cannot replace a newer success with an error',async()=>{
 const f=fixture();try{
  await f.settle();const older=deferred(),newer=deferred(),newData=f.stored();newData.papers[0].status='reading';
  f.holdNextRead(older);const first=f.refresh();f.holdNextRead(newer);const second=f.refresh();
  newer.resolve(newData);await second;await f.settle();older.reject(new TypeError('old request failure'));await first;await f.settle();
  assert.equal(f.table().props.rows[0].status,'reading');assert.equal(f.alerts().length,0);assert.equal(f.rawErrors().length,0);
 }finally{f.dispose();}
});
test('an older success cannot clear the current request failure or replace its confirmed rows',async()=>{
 const f=fixture();try{
  await f.settle();const older=deferred(),newer=deferred(),oldData=f.stored(),currentFailure=new Error('current request503');oldData.papers[0].status='done';
  f.holdNextRead(older);const first=f.refresh();f.holdNextRead(newer);const second=f.refresh();
  newer.reject(currentFailure);await second;await f.settle();assert.equal(f.alerts().length,1);assert.equal(f.retry().props.disabled,false);
  older.resolve(oldData);await first;await f.settle();assert.equal(f.alerts().length,1);assert.equal(f.table().props.rows[0].status,'unread');assert.deepEqual(f.rawErrors(),[currentFailure]);assert.equal(f.retry().props.disabled,false);
  await f.retry().props.onClick();await f.settle();assert.equal(f.alerts().length,0);
 }finally{f.dispose();}
});
for(const oldResult of ['success','failure'])test(`older ${oldResult}/finally cannot change a newer pending read's content, error or busy state`,async()=>{
 const f=fixture();try{
  await f.settle();const existingFailure=new Error('last confirmed read error');f.setReadFailure(existingFailure);await f.refresh();await f.settle();assert.deepEqual(f.rawErrors(),[existingFailure]);f.setReadFailure(null);
  const older=deferred(),newer=deferred(),oldData=f.stored();oldData.papers[0].status='done';
  f.holdNextRead(older);const first=f.refresh();f.holdNextRead(newer);const second=f.refresh();await f.settle();assert.equal(f.retry().props.disabled,true);
  if(oldResult==='success')older.resolve(oldData);else older.reject(new Error('superseded failure'));
  await first;await f.settle();assert.equal(f.retry().props.disabled,true);assert.equal(f.table().props.rows[0].status,'unread');assert.deepEqual(f.rawErrors(),[existingFailure]);
  newer.resolve(f.stored());await second;await f.settle();assert.equal(f.alerts().length,0);assert.equal(f.table().props.rows[0].status,'unread');
 }finally{f.dispose();}
});
test('PATCH confirmation and its failed refresh survive an older late GET; Retry remains a read only',async()=>{
 const f=fixture();try{
  await f.settle();const older=deferred(),oldData=f.stored();f.holdNextRead(older);const first=f.refresh();
  const currentFailure=new Error('post-commit GET503');f.setReadFailure(currentFailure);const result=await f.table().props.onStatus(f.table().props.rows[0],'done');await f.settle();
  assert.equal(result.status,'done');assert.equal(f.table().props.rows[0].status,'done');assert.deepEqual(f.rawErrors(),[currentFailure]);
  older.resolve(oldData);await first;await f.settle();assert.equal(f.table().props.rows[0].status,'done');assert.deepEqual(f.rawErrors(),[currentFailure]);assert.equal(f.calls.filter(c=>c.method==='PATCH').length,1);
  f.setReadFailure(null);await f.retry().props.onClick();await f.settle();assert.equal(f.table().props.rows[0].status,'done');assert.equal(f.calls.filter(c=>c.method==='PATCH').length,1);assert.equal(f.alerts().length,0);
 }finally{f.dispose();}
});


for(const language of ['zh','en'])test(`status ${language} error uses measured workspace, updates after wrapping/scroll/resize, and cleans observers`,async()=>{
 let fail=true;const writes=[],geometry={viewport:{width:320,height:720},workspace:{left:44,right:320,top:0,bottom:720},anchor:{left:250,top:309.5,bottom:337.5},error:{width:280,height:36},focusOnRetry:true};
 const f=fixture({language,kind:'status',geometry,write:async value=>{writes.push(value);if(fail)throw new TypeError('Failed to fetch');f.props.paper={...f.props.paper,status:value};}});
 try{
  const selector=()=>f.find(n=>n.type==='select');await selector().props.onChange({target:{value:'done'},stopPropagation(){}});await f.settle();
  let alert=f.alerts()[0];assert.equal(alert.props.style.maxWidth,260);assert.ok(alert.props.style.left>=52);assert.equal(selector().props.value,'unread');
  assert.ok(f.portals.length);assert.equal(f.portals.at(-1).target,f.body);assert.ok(f.observers.at(-1).nodes.length===3);
  geometry.workspace={left:73,right:390,top:0,bottom:720};window.innerWidth=390;
  geometry.anchor={left:350,top:680,bottom:708};geometry.error={width:280,height:90};f.emitLayout('resize');await f.settle();
  alert=f.alerts()[0];assert.ok(alert.props.style.left>=81);assert.ok(alert.props.style.left+alert.props.style.maxWidth<=382);assert.ok(alert.props.style.top+90<=712);
  geometry.error.height=160;f.resizeObserved();await f.settle();assert.ok(f.alerts()[0].props.style.top+160<=712);
  geometry.anchor={left:100,top:220,bottom:248};f.emitLayout('scroll');await f.settle();assert.equal(f.alerts()[0].props.style.top,252);
  assert.deepEqual(writes,['done'],'layout never repeats the failed request');
  fail=false;await f.retry().props.onClick();await f.settle();assert.deepEqual(writes,['done','done']);assert.equal(selector().props.value,'done');assert.equal(f.alerts().length,0);assert.deepEqual(f.focus,['status-select']);
  assert.equal(f.listeners.get('scroll')?.size||0,0);assert.equal(f.listeners.get('resize')?.size||0,0);assert.ok(f.observers.every(observer=>observer.disconnected));
 }finally{f.dispose();}
});

test('unmounting a failed status control removes its layout listeners and size observers',async()=>{
 const geometry={viewport:{width:320,height:360},workspace:{left:57,right:320,top:0,bottom:360},anchor:{left:260,top:280,bottom:308},error:{width:247,height:64}};
 const f=fixture({kind:'status',geometry,write:async()=>{throw Error('failed');}});
 try{await f.find(n=>n.type==='select').props.onChange({target:{value:'done'},stopPropagation(){}});await f.settle();assert.ok(f.observers.some(observer=>!observer.disconnected));}
 finally{f.dispose();}
 assert.equal(f.listeners.get('scroll')?.size||0,0);assert.equal(f.listeners.get('resize')?.size||0,0);assert.ok(f.observers.every(observer=>observer.disconnected));
});


test('progress hover retains300ms/zero-write semantics and shares workspace bounds, scroll and Escape cleanup',async()=>{
 const writes=[],geometry={viewport:{width:320,height:720},workspace:{left:44,right:320,top:0,bottom:720},anchor:{left:250,top:309.5,bottom:337.5},error:{width:260,height:36},hint:{width:240,height:28}};
 const f=fixture({kind:'status',geometry,write:async status=>writes.push(status)});
 try{
  f.props.showProgress=true;f.render();const anchor=()=>f.find(n=>String(n.props.className||'').startsWith('reading-status-control'));
  anchor().props.onPointerMove({buttons:0,pointerType:'mouse'});f.runTimers(299);await f.settle();assert.equal(f.find(n=>n.props.role==='tooltip'),undefined);
  f.runTimers(300);await f.settle();let hint=f.find(n=>n.props.role==='tooltip');assert.ok(hint);assert.ok(hint.props.style.left>=52);assert.equal(hint.props.style.maxWidth,240);
  geometry.workspace={left:101,right:320,top:0,bottom:720};f.emitLayout('resize');await f.settle();hint=f.find(n=>n.props.role==='tooltip');assert.equal(hint.props.style.maxWidth,203);assert.ok(hint.props.style.left>=109);
  geometry.hint.height=80;geometry.anchor={left:290,top:680,bottom:708};f.resizeObserved();await f.settle();assert.ok(f.find(n=>n.props.role==='tooltip').props.style.top+80<=712);
  f.emitLayout('scroll');await f.settle();assert.equal(f.find(n=>n.props.role==='tooltip'),undefined);
  anchor().props.onPointerMove({buttons:0,pointerType:'mouse'});f.runTimers(300);await f.settle();assert.ok(f.find(n=>n.props.role==='tooltip'));
  anchor().props.onKeyDown({key:'Escape',stopPropagation(){}});await f.settle();assert.equal(f.find(n=>n.props.role==='tooltip'),undefined);
  assert.deepEqual(writes,[]);assert.equal(f.calls.length,0);assert.ok(f.observers.every(observer=>observer.disconnected));
 }finally{f.dispose();}
});

// PM120: actual AppShell + production search runner, at a deferred read-only API
// boundary. These traces establish ordering, not browser or large-library speed.
const searchInput=f=>f.find(n=>n.type==='input'&&n.props.placeholder?.includes(f.exported.tr('搜索标题、作者、标签或全文内容…')));
async function enterSearch(f,value){searchInput(f).props.onChange({target:{value}});await f.settle();searchInput(f).props.onKeyDown({key:'Enter',preventDefault(){}});await f.settle();}
test('PM120 retains confirmed rows during full-text-only pending query and quietly commits new results',async()=>{
 const f=fixture({realSearch:true});try{
  await f.settle();const original=f.table().props.rows.map(p=>p.id);
  const query='full text only '+ 'long untruncated Ω '.repeat(30);
  await enterSearch(f,query);assert.equal(f.searches.length,1);assert.equal(f.searches[0].query,query.trim());
  assert.deepEqual(f.table()?.props.rows.map(p=>p.id),original,'a pending non-metadata match must retain confirmed rows');
  assert.doesNotMatch(f.text(f.find(n=>n.props.className==='workspace-body')),/正在搜索正文|Searching full text/);
  f.searches[0].resolve(['synthetic-paper']);await f.settle();assert.deepEqual(f.table().props.rows.map(p=>p.id),original);
 }finally{f.dispose();}
});
test('PM120 rows/count/page are one confirmed snapshot until replacement; result selection resets',async()=>{
 const papers=Array.from({length:120},(_,i)=>({id:'paper-'+i,filename:'p.pdf',title:'Paper '+i,last_read_at:100,status:'unread',tags:[],folder_ids:[]}));
 const f=fixture({realSearch:true,papers});try{
  await f.settle();const pager=()=>f.find(n=>n.type===f.components.get('Pagination'));
  pager().props.onPage(3);await f.settle();assert.equal(pager().props.page,3);assert.equal(f.table().props.rows[0].id,'paper-100');
  f.table().props.setSelected(['paper-100']);await f.settle();await enterSearch(f,'notes only');
  assert.equal(pager().props.total,120);assert.equal(pager().props.page,3);assert.equal(pager().props.from,101);assert.equal(f.table().props.rows[0].id,'paper-100');assert.deepEqual(f.table().props.selected,[]);
  pager().props.onPage(2);await f.settle();assert.equal(pager().props.page,2);assert.equal(f.table().props.rows[0].id,'paper-50');
  f.table().props.setSelected(['paper-50']);await f.settle();f.searches[0].resolve(['paper-99','paper-100']);await f.settle();
  assert.equal(pager().props.total,2);assert.equal(pager().props.page,1);assert.equal(pager().props.from,1);assert.deepEqual(f.table().props.rows.map(p=>p.id),['paper-99','paper-100']);assert.deepEqual(f.table().props.selected,[]);
 }finally{f.dispose();}
});
test('PM120 failure keeps latest query and confirmed content; language changes do not search; Retry reads once',async()=>{
 const f=fixture({realSearch:true});try{
  await f.settle();await enterSearch(f,'body-only');
  const failure=Object.assign(new Error('Request failed (503)'),{rawMessage:'请求失败 (503)',status:503});
  f.searches[0].reject(failure);await f.settle();assert.equal(f.table().props.rows[0].id,'synthetic-paper');assert.equal(searchInput(f).props.value,'body-only');assert.equal(f.alerts().length,1);assert.match(f.text(f.alerts()[0]),/请求失败.*503/);
  const before=f.calls.length;f.changeLanguage('en');await f.settle();assert.match(f.text(f.alerts()[0]),/Request failed.*503/);assert.equal(f.calls.length,before);
  f.changeLanguage('zh');await f.settle();assert.match(f.text(f.alerts()[0]),/请求失败.*503/);assert.equal(f.calls.length,before);
  f.retry().props.onClick();await f.settle();assert.equal(f.searches.length,2);assert.equal(f.searches[1].query,'body-only');assert.equal(f.table().props.rows[0].id,'synthetic-paper');
  f.searches[1].resolve([]);await f.settle();assert.equal(f.alerts().length,0);assert.equal(f.table(),undefined);assert.equal(f.find(n=>n.type===f.components.get('Empty')).props.title,'没有找到匹配的文献');
  assert.equal(f.calls.filter(c=>c.method!=='GET').length,0);
 }finally{f.dispose();}
});
test('PM120 only the current held search gets a delayed input busy icon; fast/clear never show a body phase',async()=>{
 const f=fixture({realSearch:true});try{
  await f.settle();await enterSearch(f,'fast body');assert.equal(f.find(n=>n.props['aria-label']==='正在搜索'),undefined);
  f.searches[0].resolve(['synthetic-paper']);await f.settle();f.runTimers(600);await f.settle();assert.equal(f.find(n=>n.props['aria-label']==='正在搜索'),undefined);
  await enterSearch(f,'slow body');assert.equal(f.find(n=>n.props['aria-label']==='正在搜索'),undefined);f.runTimers(600);await f.settle();assert.ok(f.find(n=>n.props['aria-label']==='正在搜索'));assert.equal(f.find(n=>n.props.className==='library-results').props['aria-busy'],true);
  f.find(n=>n.type==='button'&&n.props['aria-label']==='清除搜索').props.onClick();await f.settle();assert.equal(searchInput(f).props.value,'');assert.equal(f.find(n=>n.props['aria-label']==='正在搜索'),undefined);assert.equal(f.find(n=>n.props.className==='library-results').props['aria-busy'],false);
  f.searches[1].reject(new Error('late failed search'));await f.settle();assert.equal(f.alerts().length,0);assert.equal(f.table().props.rows[0].id,'synthetic-paper');assert.equal(f.searches[1].signal.aborted,true);
 }finally{f.dispose();}
});
test('PM120 late A success/error cannot replace B, and changing scope never retains foreign rows',async()=>{
 const papers=[{id:'a',filename:'a.pdf',title:'First',last_read_at:10,status:'unread',tags:[],folder_ids:[]},{id:'b',filename:'b.pdf',title:'Second',last_read_at:10,status:'done',tags:[],folder_ids:['folder-one']}];
 for(const outcome of ['success','failure']){
  const f=fixture({realSearch:true,papers});try{
   await f.settle();await enterSearch(f,'alpha');await enterSearch(f,'beta');
   f.searches[1].resolve(['b']);await f.settle();assert.deepEqual(f.table().props.rows.map(p=>p.id),['b']);
   outcome==='success'?f.searches[0].resolve(['a']):f.searches[0].reject(new Error('old A failure'));await f.settle();assert.deepEqual(f.table().props.rows.map(p=>p.id),['b']);assert.equal(f.alerts().length,0);
   await enterSearch(f,'gamma');f.find(n=>n.type==='button'&&f.text(n)==='未读').props.onClick();await f.settle();assert.equal(f.table(),undefined,'pending data from the old status scope must disappear');
   f.searches[2].resolve(['a','b']);await f.settle();assert.deepEqual(f.table().props.rows.map(p=>p.id),['a']);
   f.folders().props.onNavigate('folder:folder-one');await f.settle();assert.equal(searchInput(f).props.value,'');assert.deepEqual(f.table().props.rows.map(p=>p.id),['b']);
  }finally{f.dispose();}
 }
});
test('PM120 IME keeps input editable without dispatch until composition ends; Enter229 is not submit',async()=>{
 const f=fixture({realSearch:true});try{
  await f.settle();searchInput(f).props.onChange({target:{value:'old queued text'}});await f.settle();
  searchInput(f).props.onCompositionStart();searchInput(f).props.onChange({target:{value:'论文内容'}});await f.settle();
  searchInput(f).props.onKeyDown({key:'Enter',isComposing:true,keyCode:229,preventDefault(){assert.fail('composition Enter was consumed');}});
  searchInput(f).props.onKeyDown({key:'Enter',nativeEvent:{isComposing:true},keyCode:13,preventDefault(){assert.fail('native composition Enter was consumed');}});
  f.runTimers(250);f.runTimers(600);await f.settle();assert.equal(f.searches.length,0);assert.equal(searchInput(f).props.value,'论文内容');assert.equal(f.find(n=>n.props['aria-label']==='正在搜索'),undefined);
  searchInput(f).props.onCompositionEnd({currentTarget:{value:'论文内容'}});await f.settle();f.runTimers(250);await f.settle();
  assert.equal(f.searches.length,1);assert.equal(f.searches[0].query,'论文内容');f.searches[0].resolve(['synthetic-paper']);await f.settle();assert.equal(f.table().props.rows[0].id,'synthetic-paper');
 }finally{f.dispose();}
});
test('PM120 leaving during composition without compositionEnd does not suppress later ordinary search',async()=>{
 const f=fixture({realSearch:true});try{
  await f.settle();searchInput(f).props.onCompositionStart();searchInput(f).props.onChange({target:{value:'未完成'}});await f.settle();
  f.folders().props.onNavigate('settings');await f.settle();assert.equal(searchInput(f),undefined);
  f.folders().props.onNavigate('recent');await f.settle();assert.equal(searchInput(f).props.value,'');
  searchInput(f).props.onChange({target:{value:'normal text'}});await f.settle();f.runTimers(250);await f.settle();assert.equal(f.searches.length,1);assert.equal(f.searches[0].query,'normal text');f.searches[0].resolve([]);await f.settle();
 }finally{f.dispose();}
});
test('PM120 pending confirmed page2 can navigate back to page1 even though next-query page already reset',async()=>{
 const papers=Array.from({length:65},(_,i)=>({id:'paper-'+i,filename:'p.pdf',title:'Paper '+i,last_read_at:100,status:'unread',tags:[],folder_ids:[]}));
 const f=fixture({realSearch:true,papers});try{
  await f.settle();const pager=()=>f.find(n=>n.type===f.components.get('Pagination'));
  pager().props.onPage(2);await f.settle();assert.equal(pager().props.page,2);assert.equal(f.table().props.rows.length,15);
  await enterSearch(f,'new body only');assert.equal(pager().props.page,2);
  pager().props.onPage(1);await f.settle();assert.equal(pager().props.page,1);assert.equal(f.table().props.rows.length,50);assert.equal(f.table().props.rows[0].id,'paper-0');
  f.searches[0].resolve(['paper-64']);await f.settle();assert.equal(pager().props.page,1);assert.equal(pager().props.total,1);
 }finally{f.dispose();}
});
