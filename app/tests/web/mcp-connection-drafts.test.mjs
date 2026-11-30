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
function setup({connections=[],draftStore={value:null},create,patch,readAdmin}={}){
 let state={enabled:true,available:true,node_available:true,connections:clone(connections)},cursor=0,tree,mounted=true,timerId=0;
 const slots=[],effects=[],timers=new Map(),calls=[],draftWrites=[],localWrites=[],secret='SYNTHETIC-ADMIN-CSRF-NOT-A-REAL-SECRET';
 const react={...React,useState(initial){const i=cursor++;if(!slots[i])slots[i]={value:typeof initial==='function'?initial():initial};return [slots[i].value,value=>{assert.equal(mounted,true,'state writes after unmount');slots[i].value=typeof value==='function'?value(slots[i].value):value;}];},useRef(value){const i=cursor++;return slots[i]??(slots[i]={current:value});},useEffect(callback,deps){const i=cursor++,old=slots[i];if(!old||deps.some((value,index)=>value!==old.deps[index])){slots[i]={deps,cleanup:old?.cleanup};effects.push(()=>{slots[i].cleanup?.();slots[i].cleanup=callback();});}}};
 const fetch=async(path,options={})=>{
  const body=options.body?JSON.parse(options.body):undefined;calls.push({path,method:options.method||'GET',body,headers:options.headers});
  if(path==='/api/mcp/browser-session')return response({csrf:secret});
  assert.equal(options.headers['X-PaperDesk-CSRF'],secret);
  if(path==='/api/mcp/admin')return readAdmin?readAdmin({state,response}):response(state);
  if(path==='/api/mcp/connections'&&options.method==='POST'){
   const result=create?await create(body,{state,setState:next=>{state=next;},response}):null;
   if(result)return result;
   const connection={id:'created-'+state.connections.length,name:body.name,scopes:body.permission==='organize'?['read','organize']:['read'],scope_revision:'scope-new',import_roots:body.import_roots||[],allow_translation:body.allow_translation===true,connected:false};
   state={...state,connections:[...state.connections,connection]};return response(connection);
  }
  if(options.method==='PATCH'){
   const id=decodeURIComponent(path.split('/').at(-1)),prior=state.connections.find(value=>value.id===id);assert.ok(prior);
   if(patch){const answer=await patch(body,{id,prior,state,setState:value=>{state=value;},response});if(answer)return answer;}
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
 return {calls,draftWrites,localWrites,draftStore,settle,render,createForm,changeName,changePermission,roots,translation,html:()=>renderToStaticMarkup(tree),find:predicate=>walk(tree,predicate),submit(){createForm().props.onSubmit({preventDefault(){}});render();},async runTimers(){for(const [id,callback] of [...timers]){timers.delete(id);await callback();}await settle();},setServer(value){state=clone(value);},get state(){return state;},unmount(){for(const slot of slots)slot?.cleanup?.();mounted=false;}};
}
const creates=h=>h.calls.filter(call=>call.path==='/api/mcp/connections'&&call.method==='POST');
const patches=h=>h.calls.filter(call=>call.method==='PATCH');
const existing={id:'existing',name:'Existing client',scopes:['read'],scope_revision:'scope-seen',import_roots:[],allow_translation:false};

const children=node=>React.Children.toArray(node?.props?.children);
const text=node=>node==null||typeof node==='boolean'?'':typeof node==='object'?children(node).map(text).join(''):String(node);
const editForm=h=>h.find(node=>node.type==='form'&&node.props.className!=='mcp-create');
const editField=h=>walk(editForm(h),node=>node.type==='input'&&node.props.type!=='checkbox');
const changeEdit=(h,value)=>{editField(h).props.onChange({target:{value}});h.render();};
const editButton=h=>h.find(node=>node.type==='button'&&text(node)==='编辑');
const retry=h=>h.find(node=>node.type==='button'&&text(node)==='重试');
const closeEdit=h=>walk(editForm(h),node=>node.type==='button'&&text(node)==='关闭');
const connection={...existing,id:'A',name:'A original'};
const B={...existing,id:'B',name:'B original'};
const held={name:'New C',permission:'organize',roots:'/Synthetic/create',translation:true,editing:{id:'A',name:'A pending',permission:'organize',roots:'/Synthetic/edit',translation:true,revision:connection.scope_revision}};
const normal={name:'',permission:'read',roots:'',translation:false,editing:null};
const stateWith=connections=>({enabled:true,available:true,node_available:true,connections});

test('revoked Retry retains original draft identity and values in a selectable local-only view',async()=>{
 let fail=true;
 const draftStore={value:clone(held)},h=setup({connections:[connection,B],draftStore,patch:async(body,{response})=>{if(fail)return response({detail:'MCP连接已在其他入口修改，请重新载入'},409);}});
 await h.settle();await h.runTimers();assert.ok(retry(h));
 h.setServer(stateWith([{...connection,revoked:true,scope_revision:'revoked'},B]));fail=false;
 retry(h).props.onClick();await h.settle();
 assert.deepEqual(draftStore.value,held);
 const retained=h.find(n=>n.props?.['data-connection-id']==='A');assert.ok(retained);
 assert.match(h.html(),/连接已不可用，未保存的编辑已保留，不能应用到此连接/);
 assert.equal(walk(retained,n=>n.type==='input').props.readOnly,true);
 assert.equal(walk(retained,n=>n.type==='textarea').props.value,held.editing.roots);
 assert.equal(walk(retained,n=>n.type==='textarea').props.readOnly,true);
 assert.equal(walk(retained,n=>n.type==='button'&&text(n)==='应用权限'),null);
 assert.equal(patches(h).length,1);assert.equal(h.state.connections.find(x=>x.id==='A').revoked,true);assert.deepEqual(h.state.connections.find(x=>x.id==='B'),B);h.unmount();
 const reopened=setup({connections:[{...connection,revoked:true},B],draftStore});await reopened.settle();assert.ok(reopened.find(n=>n.props?.['data-connection-id']==='A'));assert.deepEqual(draftStore.value,held);assert.equal(patches(reopened).length,0);reopened.unmount();
});

test('a missing connection retains the same draft without rebinding or creating another connection',async()=>{
 const h=setup({connections:[B],draftStore:{value:clone(held)}});await h.settle();assert.ok(h.find(n=>n.props?.['data-connection-id']==='A'));assert.deepEqual(h.draftStore.value,held);await h.runTimers();assert.equal(patches(h).length,0);assert.equal(creates(h).length,0);assert.deepEqual(h.state.connections,[B]);h.unmount();
});

test('a matching successful rename clears only editing and keeps the visible editor and independent C',async()=>{
 const value={...held,editing:{...held.editing,permission:'read',roots:'',translation:false}},h=setup({connections:[connection,B],draftStore:{value:clone(value)}});await h.settle();await h.runTimers();assert.equal(patches(h).length,1);assert.equal(h.draftStore.value.editing,null);assert.deepEqual({...h.draftStore.value,editing:null},{...value,editing:null});assert.ok(editForm(h));
 const permission=walk(editForm(h),n=>n.type==='select');permission.props.onChange({target:{value:'organize'}});h.render();assert.equal(h.draftStore.value.editing.id,'A');assert.equal(h.draftStore.value.editing.name,'A pending');assert.equal(h.draftStore.value.editing.revision,'renamed-revision');assert.deepEqual(h.state.connections.find(x=>x.id==='B'),B);h.unmount();
});

test('name autosave never clears independent unsaved permission, roots or translation edits',async()=>{
 const h=setup({connections:[connection],draftStore:{value:clone(held)}});await h.settle();await h.runTimers();assert.deepEqual(h.draftStore.value,{...held,editing:{...held.editing,revision:'renamed-revision'}});assert.equal(h.state.connections[0].scopes.includes('organize'),false);assert.deepEqual(h.state.connections[0].import_roots,[]);h.unmount();
});

test('a slow matching PATCH keeps a newer name and latest creation input',async()=>{
 const gate=deferred(),value={...normal,editing:{id:'A',name:'A first',permission:'read',roots:'',translation:false,revision:'scope-seen'}};
 const h=setup({connections:[connection],draftStore:{value},patch:async(body,{prior,state,setState,response})=>{await gate.promise;const updated={...prior,name:body.name,scope_revision:'first-saved'};setState({...state,connections:[updated]});return response(updated);}});
 await h.settle();const running=h.runTimers();await Promise.resolve();changeEdit(h,'A newer');h.changeName('C latest');gate.resolve();await running;assert.equal(h.draftStore.value.editing.name,'A newer');assert.equal(h.draftStore.value.editing.revision,'first-saved');assert.equal(h.draftStore.value.name,'C latest');assert.equal(editField(h).props.value,'A newer');h.unmount();
});

test('late successful rename after Close does not reopen the editor',async()=>{
 const gate=deferred(),h=setup({connections:[connection],patch:async(body,{prior,response})=>{await gate.promise;return response({...prior,name:body.name,scope_revision:'late-saved'});}});await h.settle();editButton(h).props.onClick();h.render();changeEdit(h,'A saved after close');const running=h.runTimers();await Promise.resolve();closeEdit(h).props.onClick();h.render();assert.equal(editForm(h),null);gate.resolve();await running;assert.equal(editForm(h),null);assert.equal(h.draftStore.value.editing,null);h.unmount();
});

test('late A PATCH never clears or changes a newer B editing object',async()=>{
 const gate=deferred(),h=setup({connections:[connection,B],patch:async(body,{prior,response})=>{await gate.promise;return response({...prior,name:body.name,scope_revision:'A-late'});}});await h.settle();editButton(h).props.onClick();h.render();changeEdit(h,'A saving');const running=h.runTimers();await Promise.resolve();closeEdit(h).props.onClick();h.render();const bArticle=h.find(n=>n.type==='article'&&text(n).includes('B original'));walk(bArticle,n=>n.type==='button'&&text(n)==='编辑').props.onClick();h.render();changeEdit(h,'B later draft');const before=clone(h.draftStore.value.editing);gate.resolve();await running;assert.deepEqual(h.draftStore.value.editing,before);assert.equal(editField(h).props.value,'B later draft');h.unmount();
});

test('a PATCH503 retains draft and inline Retry can save the same object without touching B',async()=>{
 let attempts=0;const value={...normal,editing:{id:'A',name:'A retry',permission:'read',roots:'',translation:false,revision:'scope-seen'}};
 const h=setup({connections:[connection,B],draftStore:{value},patch:async(body,{response})=>++attempts===1?response({detail:'server unavailable'},503):null});await h.settle();await h.runTimers();assert.equal(h.draftStore.value.editing.name,'A retry');assert.ok(retry(h));retry(h).props.onClick();await h.settle();await h.runTimers();assert.equal(h.state.connections[0].name,'A retry');assert.equal(h.draftStore.value.editing,null);assert.deepEqual(h.state.connections[1],B);assert.equal(creates(h).length,0);h.unmount();
});

test('a late rename200 cannot revive an already observed revoked snapshot or clear its retained input',async()=>{
 const gate=deferred();let attempts=0;
 const h=setup({connections:[connection],draftStore:{value:clone(held)},patch:async(body,{prior,state,setState,response})=>{
  if(++attempts===1)return response({detail:'MCP连接已在其他入口修改，请重新载入'},409);
  const updated={...prior,name:body.name,scope_revision:'saved-before-revoke'};setState({...state,connections:[updated]});await gate.promise;return response(updated);
 }});await h.settle();await h.runTimers();assert.ok(retry(h));changeEdit(h,'A late committed');const writing=h.runTimers();await Promise.resolve();
 h.setServer(stateWith([{...connection,revoked:true,scope_revision:'actual-revoke'}]));retry(h).props.onClick();await h.settle();const retained=clone(h.draftStore.value);
 gate.resolve();await writing;assert.equal(h.state.connections[0].revoked,true);assert.deepEqual(h.draftStore.value,retained);assert.ok(h.find(n=>n.props?.['data-connection-id']==='A'));h.unmount();
});

test('explicit read permission save clears its confirmed hidden roots/translation instead of offering endless Apply',async()=>{
 const organize={...connection,scopes:['read','organize'],import_roots:['/Synthetic/old'],allow_translation:true};
 const value={...held,editing:{id:'A',name:connection.name,permission:'read',roots:'/Synthetic/old',translation:true,revision:connection.scope_revision}};
 const h=setup({connections:[organize,B],draftStore:{value},patch:async(body,{prior,state,setState,response})=>{
  assert.equal(body.permission,'read');assert.equal('import_roots' in body,false);const updated={...prior,name:body.name,scopes:['read'],import_roots:[],allow_translation:false,scope_revision:'read-saved'};setState({...state,connections:state.connections.map(x=>x.id==='A'?updated:x)});return response(updated);
 }});await h.settle();assert.ok(editForm(h));editForm(h).props.onSubmit({preventDefault(){}});await h.settle();assert.equal(h.draftStore.value.editing,null);assert.equal(editForm(h),null);assert.deepEqual({...h.draftStore.value,editing:null},{...held,editing:null});assert.deepEqual(h.state.connections[1],B);assert.equal(patches(h).length,1);h.unmount();
});

test('a matching connection does not retire unknown fields stored beside its pending edit',async()=>{
 const value={...normal,editing:{id:'A',name:connection.name,permission:'read',roots:'',translation:false,revision:connection.scope_revision,unrecognized_input:'keep exact'}};const h=setup({connections:[connection],draftStore:{value:clone(value)}});await h.settle();assert.deepEqual(h.draftStore.value,value);assert.ok(editForm(h));h.unmount();
});
