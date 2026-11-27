import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const require=createRequire(new URL('../../package.json',import.meta.url));
const built=await build({entryPoints:[fileURLToPath(new URL('../../web/src/settings/McpSettings.jsx',import.meta.url))],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent',plugins:[{name:'setup-test-private-drafts',setup(builder){builder.onResolve({filter:/\.\.\/shared\/(editDrafts\.js|i18n)$/},args=>({path:args.path.endsWith('editDrafts.js')?'setup-private-drafts':'setup-i18n',external:true}));}}]});
const clone=value=>value==null?value:structuredClone(value);
const response=(body,status=200)=>({ok:status<400,status,json:async()=>clone(body)});
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
const walk=(node,predicate)=>{if(!node||typeof node!=='object')return null;if(predicate(node))return node;if(typeof node.type==='function')return walk(node.type(node.props),predicate);for(const child of React.Children.toArray(node.props?.children)){const found=walk(child,predicate);if(found)return found;}return null;};
function setup({connections=[],draftStore={value:null},create}={}){
 let state={enabled:true,available:true,node_available:true,connections:clone(connections)},cursor=0,tree,mounted=true,timerId=0;
 const slots=[],effects=[],timers=new Map(),calls=[],draftWrites=[],localWrites=[],secret='SYNTHETIC-ADMIN-CSRF-NOT-A-REAL-SECRET';
 const react={...React,useState(initial){const i=cursor++;if(!slots[i])slots[i]={value:typeof initial==='function'?initial():initial};return [slots[i].value,value=>{assert.equal(mounted,true,'state writes after unmount');slots[i].value=typeof value==='function'?value(slots[i].value):value;}];},useRef(value){const i=cursor++;return slots[i]??(slots[i]={current:value});},useEffect(callback,deps){const i=cursor++,old=slots[i];if(!old||deps.some((value,index)=>value!==old.deps[index])){slots[i]={deps,cleanup:old?.cleanup};effects.push(()=>{slots[i].cleanup?.();slots[i].cleanup=callback();});}}};
 const fetch=async(path,options={})=>{
  const body=options.body?JSON.parse(options.body):undefined;calls.push({path,method:options.method||'GET',body,headers:options.headers});
  if(path==='/api/mcp/browser-session')return response({csrf:secret});
  assert.equal(options.headers['X-PaperDesk-CSRF'],secret);
  if(path==='/api/mcp/admin')return response(state);
  if(path==='/api/mcp/connections'&&options.method==='POST'){
   const result=create?await create(body,{state,setState:next=>{state=next;},response}):null;
   if(result)return result;
   const connection={id:'created-'+state.connections.length,name:body.name,scopes:body.permission==='organize'?['read','organize']:['read'],scope_revision:'scope-new',import_roots:body.import_roots||[],allow_translation:body.allow_translation===true,connected:false};
   state={...state,connections:[...state.connections,connection]};return response(connection);
  }
  if(options.method==='PATCH'){
   const id=decodeURIComponent(path.split('/').at(-1)),prior=state.connections.find(value=>value.id===id);assert.ok(prior);
   const connection={...prior,name:body.name,scope_revision:'renamed-revision'};state={...state,connections:state.connections.map(value=>value.id===id?connection:value)};return response(connection);
  }
  assert.fail('unexpected request '+path);
 };
 const module={exports:{}};
 Function('require','module','exports','globalThis','setTimeout','clearTimeout',built.outputFiles[0].text)(name=>name==='react'?react:name==='setup-i18n'?{tr:(value,...args)=>typeof value==='string'?value:value.reduce((text,part,i)=>text+part+(args[i]??''),'')}:name==='setup-private-drafts'?{createEditDraftStore:scope=>{assert.equal(scope,'settings-mcp');return {load:async()=>clone(draftStore.value),write:async value=>{draftWrites.push(clone(value));draftStore.value=clone(value);}};}}:require(name),module,module.exports,{fetch,localStorage:{setItem(...args){localWrites.push(args);}}},callback=>{const id=++timerId;timers.set(id,callback);return id;},id=>timers.delete(id));
 const render=()=>{cursor=0;tree=module.exports.default();while(effects.length)effects.shift()();return tree;};
 const settle=async()=>{for(let i=0;i<16;i++){await Promise.resolve();render();}};
 const createForm=()=>walk(tree,node=>node.type==='form'&&node.props.className==='mcp-create');
 const field=(type)=>walk(createForm(),node=>node.type===type);
 const changeName=value=>{field('input').props.onChange({target:{value}});render();};
 const changePermission=value=>{field('select').props.onChange({target:{value}});render();};
 const roots=()=>walk(createForm(),node=>node.type==='textarea');
 const translation=()=>walk(createForm(),node=>node.type==='input'&&node.props.type==='checkbox');
 render();
 return {calls,draftWrites,localWrites,draftStore,settle,render,createForm,changeName,changePermission,roots,translation,html:()=>renderToStaticMarkup(tree),find:predicate=>walk(tree,predicate),submit(){createForm().props.onSubmit({preventDefault(){}});render();},async runTimers(){for(const [id,callback] of [...timers]){timers.delete(id);await callback();}await settle();},get state(){return state;},unmount(){for(const slot of slots)slot?.cleanup?.();mounted=false;}};
}
const creates=h=>h.calls.filter(call=>call.path==='/api/mcp/connections'&&call.method==='POST');
const patches=h=>h.calls.filter(call=>call.method==='PATCH');
const existing={id:'existing',name:'Existing client',scopes:['read'],scope_revision:'scope-seen',import_roots:[],allow_translation:false};

test('new connection starts read-only; selecting organize reveals unchecked translation and complete authorization before creation',async()=>{
 const h=setup();await h.settle();assert.equal(creates(h).length,0);assert.equal(h.createForm().props.onSubmit instanceof Function,true);assert.equal(h.roots(),null);assert.equal(h.translation(),null);
 h.changeName('  Synthetic client  ');h.changePermission('organize');assert.equal(h.roots().props.value,'');assert.equal(h.translation().props.checked,false);
 const before=h.html();assert.ok(before.indexOf('远程服务会收到原文')<before.indexOf('>新建连接</button>'),'egress is visible before the actual create action');
 h.roots().props.onChange({target:{value:' /Synthetic/one \r\n\n/Synthetic/two with spaces\n'}});h.render();h.translation().props.onChange({target:{checked:true}});h.render();
 h.submit();await h.settle();assert.deepEqual(creates(h).map(call=>call.body),[{name:'Synthetic client',permission:'organize',import_roots:['/Synthetic/one','/Synthetic/two with spaces'],allow_translation:true}]);assert.equal(patches(h).length,0,'creation does not require a second permission edit');assert.equal(h.state.connections.length,1);assert.equal(h.state.connections[0].allow_translation,true);
 assert.equal(h.createForm().props.children[0].props.children[1].props.value,'');assert.equal(h.roots(),null);assert.equal(h.draftStore.value.permission,'read');assert.equal(h.draftStore.value.roots,'');assert.equal(h.draftStore.value.translation,false);assert.deepEqual(h.localWrites,[]);assert.doesNotMatch(JSON.stringify(h.draftWrites)+h.html(),/SYNTHETIC-ADMIN-CSRF/);h.unmount();
});

test('switching to read never sends hidden organize authorization; switching back restores the unsubmitted scope draft',async()=>{
 const h=setup();await h.settle();h.changeName('Read client');h.changePermission('organize');h.roots().props.onChange({target:{value:'/Synthetic/retained'}});h.render();h.translation().props.onChange({target:{checked:true}});h.render();h.changePermission('read');assert.equal(h.roots(),null);assert.equal(h.translation(),null);assert.equal(creates(h).length,0);
 h.changePermission('organize');assert.equal(h.roots().props.value,'/Synthetic/retained');assert.equal(h.translation().props.checked,true);h.changePermission('read');h.submit();await h.settle();assert.deepEqual(creates(h).map(call=>call.body),[{name:'Read client',permission:'read'}]);assert.equal(h.state.connections[0].allow_translation,false);assert.deepEqual(h.state.connections[0].import_roots,[]);assert.equal(patches(h).length,0);h.unmount();
});

test('one pending create blocks a rapid second submit; a failed create refreshes actual connections and retains fields for retry',async()=>{
 const gate=deferred();let attempt=0;
 const h=setup({create:async(body,{state,setState,response})=>{if(++attempt===1){await gate.promise;setState({...state,connections:[existing]});return response({detail:'客户端名称已存在'},409);}return null;}});
 await h.settle();h.changeName('Retry client');h.changePermission('organize');h.roots().props.onChange({target:{value:'/Synthetic/retry'}});h.render();h.translation().props.onChange({target:{checked:true}});h.render();const submit=h.createForm().props.onSubmit;submit({preventDefault(){}});submit({preventDefault(){}});h.render();assert.equal(creates(h).length,1);assert.equal(h.roots().props.disabled,true);
 gate.resolve();await h.settle();assert.match(h.html(),/客户端名称已存在/);assert.match(h.html(),/Existing client/);assert.equal(h.roots().props.value,'/Synthetic/retry');assert.equal(h.translation().props.checked,true);assert.equal(h.draftStore.value.name,'Retry client');assert.equal(creates(h).length,1);
 const callsAfterFailure=h.calls.map(call=>[call.path,call.method]);assert.deepEqual(callsAfterFailure.at(-1),['/api/mcp/admin','GET'],'refresh happens automatically after the failed create');
 h.submit();await h.settle();assert.equal(creates(h).length,2);assert.deepEqual(creates(h)[0].body,creates(h)[1].body);assert.equal(patches(h).length,0);assert.equal(h.state.connections.length,2);assert.equal(h.roots(),null);h.unmount();
});

test('uncreated setup survives private-draft reopen without creating or granting anything on leave',async()=>{
 const privateStore={value:null},first=setup({draftStore:privateStore});await first.settle();first.changeName('Draft client');first.changePermission('organize');first.roots().props.onChange({target:{value:'/Synthetic/private'}});first.render();first.translation().props.onChange({target:{checked:true}});first.render();await first.settle();first.unmount();assert.equal(creates(first).length,0);assert.equal(patches(first).length,0);
 const reopened=setup({draftStore:privateStore});await reopened.settle();assert.match(reopened.html(),/Draft client/);assert.equal(reopened.roots().props.value,'/Synthetic/private');assert.equal(reopened.translation().props.checked,true);assert.equal(creates(reopened).length,0);assert.equal(patches(reopened).length,0);assert.deepEqual(reopened.localWrites,[]);reopened.unmount();
});

test('successful creation clears only setup fields and preserves a separate existing-connection edit draft',async()=>{
 const editing={id:'existing',name:'Existing client',permission:'organize',revision:'scope-seen',roots:'/Synthetic/pending-grant',translation:true};
 const store={value:{name:'New client',permission:'organize',roots:'/Synthetic/new',translation:false,editing}};
 const h=setup({connections:[existing],draftStore:store});await h.settle();h.submit();await h.settle();assert.equal(creates(h).length,1);assert.equal(patches(h).length,0);assert.deepEqual(store.value.editing,editing);assert.equal(store.value.name,'');assert.equal(store.value.permission,'read');assert.equal(store.value.roots,'');assert.equal(store.value.translation,false);assert.match(h.html(),/应用权限/,'the existing unapplied permission edit remains available');h.unmount();
});

test('renaming an existing ID automatically saves its original permission and keeps pending organize scope separate',async()=>{
 const h=setup({connections:[existing]});await h.settle();h.find(node=>node.type==='button'&&React.Children.toArray(node.props.children).includes('编辑')).props.onClick();h.render();
 const edit=()=>h.find(node=>node.type==='form'&&!node.props.className),select=()=>walk(edit(),node=>node.type==='select'),name=()=>walk(edit(),node=>node.type==='input'&&!node.props.type);
 select().props.onChange({target:{value:'organize'}});h.render();walk(edit(),node=>node.type==='textarea').props.onChange({target:{value:'/Synthetic/not-yet-authorized'}});h.render();walk(edit(),node=>node.type==='input'&&node.props.type==='checkbox').props.onChange({target:{checked:true}});h.render();name().props.onChange({target:{value:'Renamed client'}});h.render();assert.equal(patches(h).length,0);await h.runTimers();
 assert.deepEqual(patches(h).map(call=>call.body),[{name:'Renamed client',permission:'read',expected_revision:'scope-seen'}]);assert.equal(patches(h)[0].path,'/api/mcp/connections/existing');assert.equal(h.state.connections[0].id,'existing');assert.deepEqual(h.state.connections[0].scopes,['read']);assert.deepEqual(h.state.connections[0].import_roots,[]);assert.equal(h.state.connections[0].allow_translation,false);assert.equal(h.draftStore.value.editing.roots,'/Synthetic/not-yet-authorized');assert.equal(h.draftStore.value.editing.translation,true);assert.equal(h.draftStore.value.editing.revision,'renamed-revision');assert.equal(creates(h).length,0);h.unmount();
});

test('when a synthetic create reply is lost, refreshing reveals the already created ID and no automatic second creation occurs',async()=>{
 let attempt=0;const saved={...existing,id:'saved-before-response-loss',name:'Lost reply client'};
 const h=setup({create:async(body,{state,setState,response})=>{if(++attempt===1){setState({...state,connections:[saved]});return response({},503);}assert.equal(body.name,saved.name);return response({detail:'客户端名称已存在'},409);}});
 await h.settle();h.changeName(saved.name);h.submit();await h.settle();assert.equal(creates(h).length,1);assert.equal(patches(h).length,0);assert.deepEqual(h.state.connections.map(value=>value.id),[saved.id]);assert.equal((h.html().match(/<strong>Lost reply client<\/strong>/g)||[]).length,1);assert.equal(h.draftStore.value.name,saved.name,'the unconfirmed form is retained, rather than silently discarded');
 h.submit();await h.settle();assert.equal(creates(h).length,2,'only the explicit second submit retries');assert.match(h.html(),/客户端名称已存在/);assert.deepEqual(h.state.connections.map(value=>value.id),[saved.id]);assert.equal(patches(h).length,0);h.unmount();
});
