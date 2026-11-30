import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
const require=createRequire(new URL('../../package.json',import.meta.url));
const storageDescriptor=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem(){return null;},setItem(){assert.fail('MCP settings must not persist secrets');}}});
test.after(()=>{if(storageDescriptor)Object.defineProperty(globalThis,'localStorage',storageDescriptor);else delete globalThis.localStorage;});
const built=await build({entryPoints:[fileURLToPath(new URL('../../web/src/settings/McpSettings.jsx',import.meta.url))],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent'});
const load=(react=React)=>{const module={exports:{}};Function('require','module','exports',built.outputFiles[0].text)(name=>name==='react'?react:require(name),module,module.exports);return module.exports;};
const {default:McpSettings,createMcpAdminClient,copyMcpConfiguration,importRootsFromText,mcpNameSubmission,MCP_READ_TOOLS,MCP_READER_TOOLS,MCP_WRITE_TOOLS,MCP_TASK_TOOLS,MCP_IMPORT_TOOLS,MCP_TRANSLATION_TOOLS}=load();
const response=(body,status=200)=>({ok:status<400,status,json:async()=>body});

test('fresh admin client only creates the browser session explicitly and sends its CSRF on every admin call',async()=>{
  const calls=[],client=createMcpAdminClient(async(path,options)=>{calls.push([path,options]);return response(path.endsWith('browser-session')?{csrf:'memory-only-csrf'}:{enabled:false,connections:[]});});
  assert.deepEqual(calls,[]);await assert.rejects(client.request('/mcp/admin'),/管理会话/);assert.deepEqual(calls,[]);
  await client.initialize();await client.request('/mcp/admin');await client.request('/mcp/admin',{method:'PUT',body:{enabled:true}});
  assert.deepEqual(calls.map(([path])=>path),['/api/mcp/browser-session','/api/mcp/admin','/api/mcp/admin']);
  assert.equal(calls[0][1].body,undefined);assert.equal(calls[0][1].method,'POST');
  for(const [,options] of calls.slice(1)){assert.equal(options.headers['X-PaperDesk-CSRF'],'memory-only-csrf');assert.equal(options.credentials,'same-origin');assert.equal(options.cache,'no-store');assert.equal(options.headers.Authorization,undefined);}
  assert.equal(calls[2][1].body,'{"enabled":true}');
});
test('configuration is fetched only by explicit copy and a successful clipboard write returns no retained secret',async()=>{
  const calls=[],secret='synthetic-secret-not-real',configuration={command:'/node with spaces/node',args:['/app with spaces/server.mjs'],env:{PAPERDESK_MCP_TOKEN:secret}};
  const client={request:async(path,options)=>{calls.push([path,options]);return {client_type:'generic_stdio',configuration};}};
  assert.equal(calls.length,0);let copied='';const result=await copyMcpConfiguration(client,'id/one',async text=>{copied=text;});
  assert.deepEqual(result,{copied:true});assert.equal(copied,JSON.stringify(configuration,null,2));
  assert.deepEqual(calls,[['/mcp/connections/id%2Fone/configuration',{method:'POST',body:{}}]]);
  assert.equal(JSON.stringify(result).includes(secret),false);
  const manual=await copyMcpConfiguration(client,'id',async()=>{throw Error('clipboard denied');});
  assert.equal(manual.copied,false);assert.equal(JSON.parse(manual.text).env.PAPERDESK_MCP_TOKEN,secret);
});
test('error responses never echo arbitrary secret-bearing server text and preserve known CAS guidance',async()=>{
  let fail=false,detail='MCP连接已在其他入口修改，请重新载入';
  const client=createMcpAdminClient(async()=>fail?response({detail},409):response({csrf:'csrf'}));
  await client.initialize();fail=true;await assert.rejects(client.request('/mcp/connections/id',{method:'PATCH',body:{name:'Renamed',expected_revision:'seen'}}),/其他入口修改/);
  detail='Bearer THIS_IS_A_SYNTHETIC_SECRET';await assert.rejects(client.request('/mcp/admin'),error=>!error.message.includes('SYNTHETIC_SECRET'));
});
test('initial SSR neither enables nor creates anything; the tool list is in the closed help once AI connections are allowed (QA A24)',()=>{
  const loading=renderToStaticMarkup(React.createElement(McpSettings));
  assert.doesNotMatch(loading,/<select|type="checkbox"|PAPERDESK_MCP_TOKEN|<textarea|永久在线状态|<details/);
  let index=0;const component=load({...React,useEffect(){},useRef:value=>({current:value}),useState:value=>[index++===0?{enabled:true,available:true,node_available:true,connections:[]}:typeof value==='function'?value():value,()=>{}]}).default;
  const html=renderToStaticMarkup(React.createElement(component));
  assert.match(html,/已交付读取、阅读器控制、本地整理（资料、文件夹、笔记、默认来源）、导出与取消任务、从允许目录导入PDF，以及单独允许后由AI发起的翻译任务。/);
  assert.match(html,/翻译任务工具（需“整理资料”权限，并在连接里勾选允许AI发起翻译任务；本机与远程服务都直接执行，不再在PaperDesk点Send）/);
  // Tool lists and stdio details live only inside the closed help disclosure.
  const help=html.slice(html.indexOf('<details class="mcp-help">'));
  assert.ok(help.startsWith('<details class="mcp-help"><summary>工具清单与客户端配置说明</summary>'));assert.doesNotMatch(help,/<details[^>]* open/);
  assert.match(help,/通用 stdio 提供 command、args、env/);
  for(const name of [...MCP_READ_TOOLS,...MCP_TRANSLATION_TOOLS])assert.ok(help.includes(name));
  assert.equal(MCP_READ_TOOLS.length,16);assert.equal(MCP_READER_TOOLS.length,5);assert.equal(MCP_WRITE_TOOLS.length,9);assert.deepEqual(MCP_TASK_TOOLS,['paperdesk_export','paperdesk_cancel_operation']);assert.deepEqual(MCP_IMPORT_TOOLS,['paperdesk_import_pdf']);
  assert.deepEqual(MCP_TRANSLATION_TOOLS,['paperdesk_prepare_translation','paperdesk_execute_translation','paperdesk_retry_translation']);
  for(const name of [...MCP_READ_TOOLS,...MCP_READER_TOOLS,...MCP_WRITE_TOOLS,...MCP_TASK_TOOLS,...MCP_IMPORT_TOOLS,...MCP_TRANSLATION_TOOLS])assert.ok(help.includes(name));
  assert.doesNotMatch(html,/PAPERDESK_MCP_TOKEN|<textarea|永久在线状态/);
});
test('loaded UI labels a past protocol test honestly, disables revoked configuration and shows last tool call separately',()=>{
  const state={enabled:true,available:true,node_available:true,connections:[{id:'active',name:'Synthetic client',connected:true,scope_revision:'a',scopes:['read','organize'],import_roots:['/Synthetic/papers'],allow_translation:true,last_call:1730000000,last_error:''},{id:'revoked',scopes:['read'],name:'Revoked client',revoked:true,connected:false,scope_revision:'b'}]};
  let index=0;const component=load({...React,useEffect(){},useRef:value=>({current:value}),useState:value=>[index++===0?state:typeof value==='function'?value():value,()=>{}]}).default;
  const html=renderToStaticMarkup(React.createElement(component));
  assert.match(html,/协议测试通过/);assert.match(html,/最近工具调用：/);assert.match(html,/已撤销/);assert.match(html,/允许导入的目录：<span class="mcp-roots"><code>\/Synthetic\/papers<\/code><\/span>/);assert.equal((html.match(/允许导入的目录：/g)||[]).length,1);assert.match(html,/翻译任务：已允许AI发起/);assert.equal((html.match(/翻译任务：/g)||[]).length,1);assert.match(html,/权限：读取、控制并整理资料/);
  assert.doesNotMatch(html,/>已连接<|PAPERDESK_MCP_TOKEN/);assert.equal((html.match(/<select/g)||[]).length,1);assert.match(html,/<option value="read" selected="">读取与阅读器控制<\/option><option value="organize">读取、控制并整理资料<\/option>/);
  assert.equal((html.match(/disabled=""/g)||[]).length,1); // only the empty create; revoked connections have no actions
  // HOF-20261120-015: active connections first; revoked ones only in a collapsed history, one line each, record kept.
  assert.ok(html.indexOf('Synthetic client')<html.indexOf('<details class="mcp-revoked"><summary>已撤销的连接（1）</summary>'));
  assert.match(html,/<li class="mcp-revoked-row"><strong title="Revoked client">Revoked client<\/strong><span class="mcp-state is-revoked">连接已撤销<\/span><small>读取与阅读器控制 · 最近工具调用：尚无工具调用<\/small><\/li>/);
  assert.equal((html.match(/<article class="mcp-connection">/g)||[]).length,1,'the revoked connection has no full card');
  // PD-MCP-001 r5 hierarchy: status and toggle, connections, then the create form and its button first,
  // with the selected permission's short impact (incl. client/model processing) visible under the select;
  // full capabilities, egress and setup steps follow in a closed disclosure, then the tool help.
  const at=text=>{const index=html.indexOf(text);assert.ok(index>=0,text);return index;};
  const order=['role="switch" checked=""','允许 AI 连接','已有连接','Synthetic client','<h4 id="mcp-create-title">新建连接','<form class="mcp-create"','aria-describedby="mcp-permission-impact"','<p id="mcp-permission-impact" class="fineprint mcp-permission-impact">所选权限只读取资料并控制已打开的阅读器，不修改资料。客户端可读取授权资料，其模型可能处理这些内容。</p>','>新建连接</button>','<details class="mcp-create-details"><summary>权限详情、可能外发的内容与配置步骤</summary>','可读取文献信息、页文','另可直接修改资料字段','可能离开本机的内容','远程服务会收到原文','创建后点“复制连接配置”','<details class="mcp-help">','paperdesk_list_papers'].map(at);
  assert.deepEqual(order,[...order].sort((a,b)=>a-b));
  const create=html.slice(at('<h4 id="mcp-create-title">'),at('<details class="mcp-create-details">'));
  assert.doesNotMatch(create,/可读取文献信息|可能离开本机的内容|<dl|info-box/);
  assert.doesNotMatch(html,/<details[^>]* open/);
  assert.doesNotMatch(html,/请先启用MCP连接|下一步：|重新载入|>重试</,'reloading is only a 重试 after a failure');
  // Switching the create permission changes the one-line impact; the read line disappears.
  index=0;const organize=renderToStaticMarkup(React.createElement(load({...React,useEffect(){},useRef:value=>({current:value}),useState:value=>{const i=index++;return [i===0?state:i===6?'organize':typeof value==='function'?value():value,()=>{}];}}).default));
  assert.match(organize,/<option value="organize" selected="">/);
  assert.match(organize,/<p id="mcp-permission-impact" class="fineprint mcp-permission-impact">所选权限另可直接修改资料字段、文件夹和笔记。客户端可读取授权资料，其模型可能处理这些内容。<\/p>/);
  assert.doesNotMatch(organize,/所选权限只读取资料/);
});
test('the connection just created shows its copy-and-test next step beside it until it passes a test',()=>{
  const state={enabled:true,available:true,node_available:true,connections:[{id:'new',name:'New client',connected:false,scope_revision:'a',scopes:['read']},{id:'old',name:'Old client',connected:false,scope_revision:'b',scopes:['read']}]};
  let index=0;const component=load({...React,useEffect(){},useRef:value=>({current:value}),useState:value=>{const i=index++;return [i===0?state:i===10?'new':typeof value==='function'?value():value,()=>{}];}}).default;
  const html=renderToStaticMarkup(React.createElement(component));
  assert.equal((html.match(/下一步：点“复制连接配置”，在AI客户端中粘贴并启动，再点“测试连接”。/g)||[]).length,1);
  assert.ok(html.indexOf('New client')<html.indexOf('下一步：')&&html.indexOf('下一步：')<html.indexOf('Old client'));
});
test('QA A24: with AI connections off the page is the one-line purpose and one 允许 AI 连接 switch; list, form and help wait',()=>{
  let index=0;const component=load({...React,useEffect(){},useRef:value=>({current:value}),useState:value=>[index++===0?{enabled:false,available:true,node_available:true,connections:[]}:typeof value==='function'?value():value,()=>{}]}).default;
  const html=renderToStaticMarkup(React.createElement(component));
  const positions=['<h3>AI 连接</h3><p>让信任的本机AI客户端读取资料','<label class="mcp-master"><input type="checkbox" role="switch"','允许 AI 连接'].map(text=>html.indexOf(text));
  assert.ok(positions.every(position=>position>=0));assert.deepEqual(positions,[...positions].sort((a,b)=>a-b));
  assert.doesNotMatch(html,/checked=""|已有连接|尚无连接|<form|<details|<select|请先启用MCP连接|重新载入|MCP未启用|启用MCP/);
  assert.doesNotMatch(html,/disabled=""/,'nothing greyed out');
  // Connections that already exist (here a revoked one) stay listed while off, so their record and history are reachable.
  index=0;const kept=load({...React,useEffect(){},useRef:value=>({current:value}),useState:value=>[index++===0?{enabled:false,available:true,node_available:true,connections:[{id:'old',name:'Old client',revoked:true,scopes:['read'],scope_revision:'r'}]}:typeof value==='function'?value():value,()=>{}]}).default;
  const withHistory=renderToStaticMarkup(React.createElement(kept));
  assert.match(withHistory,/已有连接[^]*<details class="mcp-revoked"><summary>已撤销的连接（1）<\/summary>/);assert.doesNotMatch(withHistory,/<form|mcp-help/);
});
test('edit and revoke handlers submit their observed revision and the chosen permission; a failed re-test clears the prior passed status',async()=>{
  const initial={id:'active',name:'Client',connected:true,scope_revision:'observed-revision',last_error:''};
  const make=(editing=null,failTest=false)=>{
    const values=[{enabled:true,available:true,node_available:true,connections:[{...initial}]},false,'','','','','read',editing,null,null],calls=[];
    let stateIndex=0,refIndex=0,tree;
    const api={request:async(path,options)=>{calls.push([path,options]);if(path.endsWith('/test')&&failTest)throw Error('MCP protocol test failed');if(path==='/mcp/admin')return values[0];return {...initial,name:'Renamed',scope_revision:'new-revision',revoked:path.endsWith('/revoke')};}};
    const refs=[{current:api},{current:false},{current:true},{current:values[0].connections},{current:0}];
    const component=load({...React,useEffect(){},useRef:value=>{const at=refIndex++;if(!refs[at])refs[at]={current:at===6?{name:'',permission:'read',editing}:value};return refs[at];},useState:value=>{const index=stateIndex++;return [values[index],next=>{values[index]=typeof next==='function'?next(values[index]):next;}];}}).default;
    const render=()=>{stateIndex=0;refIndex=0;tree=component();};
    const walk=(node,predicate)=>{if(!node||typeof node!=='object')return null;if(predicate(node))return node;if(typeof node.type==='function')return walk(node.type(node.props),predicate);for(const child of React.Children.toArray(node.props?.children)){const found=walk(child,predicate);if(found)return found;}return null;};
    render();return {calls,values,render,find:predicate=>walk(tree,predicate)};
  };
  const rename=make({id:'active',name:'Renamed',permission:'organize',revision:'observed-revision',roots:'  /Synthetic/a \r\n\n/Synthetic/b\n',translation:false});
  // The translation permission is an explicit checkbox of the organize edit form, unticked unless the user ticks it.
  const checkbox=()=>rename.find(node=>node.type==='input'&&node.props.type==='checkbox'&&node.props.role!=='switch');
  assert.equal(checkbox().props.checked,false);
  checkbox().props.onChange({target:{checked:true}});rename.render();assert.equal(checkbox().props.checked,true);
  rename.find(node=>node.type==='form'&&!node.props.className).props.onSubmit({preventDefault(){}});
  for(let n=0;n<12;n++)await Promise.resolve();
  assert.deepEqual(rename.calls[0],['/mcp/connections/active',{method:'PATCH',body:{name:'Renamed',permission:'organize',expected_revision:'observed-revision',import_roots:['/Synthetic/a','/Synthetic/b'],allow_translation:true}}]);
  const narrow=make({id:'active',name:'Client',permission:'read',revision:'observed-revision',roots:'/Synthetic/a',translation:true});
  assert.equal(narrow.find(node=>node.type==='input'&&node.props.type==='checkbox'&&node.props.role!=='switch'),null);
  narrow.find(node=>node.type==='form'&&!node.props.className).props.onSubmit({preventDefault(){}});
  for(let n=0;n<12;n++)await Promise.resolve();
  assert.deepEqual(narrow.calls[0],['/mcp/connections/active',{method:'PATCH',body:{name:'Client',permission:'read',expected_revision:'observed-revision'}}]);
  const revoke=make();await revoke.find(node=>node.type==='button'&&React.Children.toArray(node.props.children).includes('撤销连接')).props.onClick();
  assert.deepEqual(revoke.calls[0],['/mcp/connections/active/revoke',{method:'POST',body:{expected_revision:'observed-revision'}}]);
  const failed=make(null,true);await failed.find(node=>node.type==='button'&&React.Children.toArray(node.props.children).some(child=>typeof child==='string'&&child.includes('测试连接'))).props.onClick();
  assert.equal(failed.values[0].connections[0].connected,false);assert.equal(failed.values[0].connections[0].last_error,'PROTOCOL_TEST_FAILED');
});

test('import directories are one trimmed absolute path per line; blank lines are dropped and validation stays on the server',()=>{
  assert.deepEqual(importRootsFromText(''),[]);assert.deepEqual(importRootsFromText(undefined),[]);
  assert.deepEqual(importRootsFromText(' /a/b \r\n\n  \n/c d/e\n'),['/a/b','/c d/e']);
  assert.deepEqual(importRootsFromText('relative/path'),['relative/path']);
});
test('connections group into active (saved order) and revoked history; nothing is dropped',()=>{
  const {mcpConnectionGroups}=load();
  const list=[{id:'r1',revoked:true},{id:'a1'},{id:'r2',revoked:true},{id:'a2',revoked:false}];
  const groups=mcpConnectionGroups(list);
  assert.deepEqual(groups.active.map(c=>c.id),['a1','a2']);assert.deepEqual(groups.revoked.map(c=>c.id),['r1','r2']);
  assert.deepEqual(mcpConnectionGroups(undefined),{active:[],revoked:[]});
});

test('automatic connection rename retains the current permission and never applies a pending permission/directory/translation grant',()=>{
 const current={id:'one',name:'Old',scopes:['read'],scope_revision:'r'};
 assert.deepEqual(mcpNameSubmission(current,{id:'one',name:' New ',revision:'r',permission:'organize',roots:'/Synthetic/secret',translation:true}),{name:'New',permission:'read',expected_revision:'r'});
 for(const edit of [{id:'one',name:''},{id:'two',name:'New'},{id:'one',name:'Old'}])assert.equal(mcpNameSubmission(current,edit),null);
 assert.equal(mcpNameSubmission({...current,revoked:true},{id:'one',name:'New'}),null);
});

test('explicit MCP test shows one timed result and keeps protocol/tool diagnostics in closed details; failed retry removes success',async()=>{
  const connection={id:'one',name:'Synthetic client',connected:false,scopes:['read'],scope_revision:'r',last_call:1730000000};
  const values=[{enabled:true,available:true,node_available:true,connections:[connection]},false,'','','','','read',null,null,null,'',false];
  const calls=[],refs=[];let stateIndex=0,refIndex=0,tree,resolveTest,rejectTest;
  const api={request:async(path,options)=>{calls.push([path,options]);if(path.endsWith('/test'))return new Promise((resolve,reject)=>{resolveTest=resolve;rejectTest=reject;});return values[0];}};
  refs.push({current:api},{current:false},{current:true});
  const Component=load({...React,useEffect(){},useRef:value=>{const at=refIndex++;return refs[at]||(refs[at]={current:value});},useState:value=>{const at=stateIndex++;if(at>=values.length)values[at]=typeof value==='function'?value():value;return [values[at],next=>{values[at]=typeof next==='function'?next(values[at]):next;}];}}).default;
  const render=()=>{stateIndex=0;refIndex=0;tree=Component();};
  const walk=(node,predicate)=>{if(!node||typeof node!=='object')return null;if(predicate(node))return node;if(typeof node.type==='function')return walk(node.type(node.props),predicate);for(const child of React.Children.toArray(node.props?.children)){const found=walk(child,predicate);if(found)return found;}return null;};
  const button=()=>walk(tree,node=>node.type==='button'&&React.Children.toArray(node.props.children).some(child=>typeof child==='string'&&child.includes('测试连接')));
  render();assert.deepEqual(calls,[],'rendering does not test the service');
  const started=Date.now(),pending=button().props.onClick();render();
  assert.equal(calls.length,1);assert.deepEqual(calls[0],['/mcp/connections/one/test',{method:'POST',body:{}}]);
  assert.match(renderToStaticMarkup(tree),/正在测试…/);assert.equal(button().props.disabled,true);
  await button().props.onClick();assert.equal(calls.length,1,'double click while pending cannot start another protocol test');
  resolveTest({ok:true,protocol_version:'2025-11-25',server_version:'synthetic-1',tools:['paperdesk_get_status','paperdesk_list_notes']});await pending;render();
  const passed=values[9],html=renderToStaticMarkup(tree);
  assert.equal(passed.ok,true);assert.ok(passed.completedAt>=started&&passed.completedAt<=Date.now());
  assert.match(html,/<span class="mcp-state" role="status">测试通过 · <time dateTime="[^"]+">[^<]+<\/time><\/span>/);
  assert.equal((html.match(/测试通过/g)||[]).length,1,'the same success is not repeated globally');
  assert.match(html,/<details class="mcp-create-details"><summary>测试详情<\/summary><p class="fineprint">协议版本：2025-11-25 · 服务版本：synthetic-1<\/p><ul class="mcp-tool-list"><li><code>paperdesk_get_status<\/code>/);
  const details=walk(tree,node=>node.type==='details'&&React.Children.toArray(node.props.children).some(child=>child.type==='summary'&&child.props.children==='测试详情'));
  assert.ok(details);assert.notEqual(details.props.open,true);
  assert.equal(values[0].connections[0].last_call,connection.last_call,'test time is not substituted for the last tool invocation');
  assert.doesNotMatch(html,/永久在线状态/);
  const retryStarted=Date.now(),retry=button().props.onClick();rejectTest(Error('MCP协议连接测试失败，请检查依赖和服务'));await retry;render();
  const failed=renderToStaticMarkup(tree);
  assert.equal(values[9].ok,false);assert.ok(values[9].completedAt>=retryStarted);
  assert.match(failed,/测试失败 · <time/);assert.match(failed,/MCP协议连接测试失败，请检查依赖和服务/);
  assert.doesNotMatch(failed,/<summary>测试详情<\/summary>|synthetic-1|测试通过/);
  assert.equal(values[0].connections[0].connected,false);assert.equal(values[0].connections[0].last_call,connection.last_call);
  assert.equal(button().props.disabled,false,'the existing explicit test button is available to retry');
});
