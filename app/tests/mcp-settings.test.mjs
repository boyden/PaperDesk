import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
const require=createRequire(new URL('../package.json',import.meta.url));
const storageDescriptor=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem(){return null;},setItem(){assert.fail('MCP settings must not persist secrets');}}});
test.after(()=>{if(storageDescriptor)Object.defineProperty(globalThis,'localStorage',storageDescriptor);else delete globalThis.localStorage;});
const built=await build({entryPoints:[fileURLToPath(new URL('../web/src/app/McpSettings.jsx',import.meta.url))],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent'});
const load=(react=React)=>{const module={exports:{}};Function('require','module','exports',built.outputFiles[0].text)(name=>name==='react'?react:require(name),module,module.exports);return module.exports;};
const {default:McpSettings,createMcpAdminClient,copyMcpConfiguration,importRootsFromText,MCP_READ_TOOLS,MCP_READER_TOOLS,MCP_WRITE_TOOLS,MCP_TASK_TOOLS,MCP_IMPORT_TOOLS,MCP_TRANSLATION_TOOLS}=load();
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
test('initial SSR neither enables nor creates anything and lists exactly the delivered read and write tools with clear delivery boundaries',()=>{
  const html=renderToStaticMarkup(React.createElement(McpSettings));
  assert.match(html,/已交付读取、阅读器控制、本地整理（资料、文件夹、笔记、默认来源）、导出与取消任务、从允许目录导入PDF，以及单独允许后由AI发起的翻译任务。/);
  assert.match(html,/翻译任务工具（需“整理资料”权限，并在连接里勾选允许AI发起翻译任务；本机与远程服务都直接执行，不再在PaperDesk点Send）/);
  // Tool lists and stdio details live only inside the closed help disclosure.
  const help=html.slice(html.indexOf('<details class="mcp-help">'));
  assert.ok(help.startsWith('<details class="mcp-help"><summary>工具清单与客户端配置说明</summary>'));assert.doesNotMatch(help,/<details[^>]* open/);
  assert.match(help,/通用 stdio 提供 command、args、env/);
  assert.equal((html.match(/<details/g)||[]).length,1);
  for(const name of [...MCP_READ_TOOLS,...MCP_TRANSLATION_TOOLS])assert.ok(help.includes(name));
  assert.equal(MCP_READ_TOOLS.length,16);assert.equal(MCP_READER_TOOLS.length,5);assert.equal(MCP_WRITE_TOOLS.length,9);assert.deepEqual(MCP_TASK_TOOLS,['paperdesk_export','paperdesk_cancel_operation']);assert.deepEqual(MCP_IMPORT_TOOLS,['paperdesk_import_pdf']);
  assert.deepEqual(MCP_TRANSLATION_TOOLS,['paperdesk_prepare_translation','paperdesk_execute_translation','paperdesk_retry_translation']);
  for(const name of [...MCP_READ_TOOLS,...MCP_READER_TOOLS,...MCP_WRITE_TOOLS,...MCP_TASK_TOOLS,...MCP_IMPORT_TOOLS,...MCP_TRANSLATION_TOOLS])assert.ok(html.includes(name));
  assert.doesNotMatch(html,/<select|type="checkbox"|PAPERDESK_MCP_TOKEN|<textarea|永久在线状态/);
});
test('loaded UI labels a past protocol test honestly, disables revoked configuration and shows last tool call separately',()=>{
  const state={enabled:true,available:true,node_available:true,connections:[{id:'active',name:'Synthetic client',connected:true,scope_revision:'a',scopes:['read','organize'],import_roots:['/Synthetic/papers'],allow_translation:true,last_call:1730000000,last_error:''},{id:'revoked',scopes:['read'],name:'Revoked client',revoked:true,connected:false,scope_revision:'b'}]};
  let index=0;const component=load({...React,useEffect(){},useRef:value=>({current:value}),useState:value=>[index++===0?state:typeof value==='function'?value():value,()=>{}]}).default;
  const html=renderToStaticMarkup(React.createElement(component));
  assert.match(html,/协议测试通过/);assert.match(html,/最近工具调用：/);assert.match(html,/已撤销/);assert.match(html,/权限：读取与阅读器控制/);assert.match(html,/允许导入的目录：<span class="mcp-roots"><code>\/Synthetic\/papers<\/code><\/span>/);assert.equal((html.match(/允许导入的目录：/g)||[]).length,1);assert.match(html,/翻译任务：已允许AI发起/);assert.equal((html.match(/翻译任务：/g)||[]).length,1);assert.match(html,/权限：读取、控制并整理资料/);
  assert.doesNotMatch(html,/>已连接<|PAPERDESK_MCP_TOKEN/);assert.equal((html.match(/<select/g)||[]).length,1);assert.match(html,/<option value="read" selected="">读取与阅读器控制<\/option><option value="organize">读取、控制并整理资料<\/option>/);
  assert.equal((html.match(/disabled=""/g)||[]).length,5); // empty create + 4 revoked actions
  // PD-MCP-001 hierarchy: status and toggle, then connections, then creation with its permission/egress scope, then on-demand help.
  const at=text=>{const index=html.indexOf(text);assert.ok(index>=0,text);return index;};
  const order=['MCP已启用','关闭全部MCP连接','已有连接','Synthetic client','重新载入','<h4 id="mcp-create-title">新建连接','可读取文献信息、页文','另可直接修改资料字段','可能离开本机的内容','客户端可读取授权资料，其模型可能处理这些内容。','远程服务会收到原文','<form class="mcp-create"','<details class="mcp-help">','paperdesk_list_papers'].map(at);
  assert.deepEqual(order,[...order].sort((a,b)=>a-b));
  assert.doesNotMatch(html,/请先启用MCP连接/);
});
test('while MCP is disabled the status, enable action and blocked creation reason come before the help',()=>{
  let index=0;const component=load({...React,useEffect(){},useRef:value=>({current:value}),useState:value=>[index++===0?{enabled:false,available:true,node_available:true,connections:[]}:typeof value==='function'?value():value,()=>{}]}).default;
  const html=renderToStaticMarkup(React.createElement(component));
  const positions=['MCP未启用','启用MCP','尚无连接。','<form class="mcp-create"','请先启用MCP连接','<details class="mcp-help">'].map(text=>html.indexOf(text));
  assert.ok(positions.every(position=>position>=0));assert.deepEqual(positions,[...positions].sort((a,b)=>a-b));
  assert.equal((html.match(/disabled=""/g)||[]).length,3); // name, permission and create stay disabled until enabled
});

test('edit and revoke handlers submit their observed revision and the chosen permission; a failed re-test clears the prior passed status',async()=>{
  const initial={id:'active',name:'Client',connected:true,scope_revision:'observed-revision',last_error:''};
  const make=(editing=null,failTest=false)=>{
    const values=[{enabled:true,available:true,node_available:true,connections:[{...initial}]},false,'','','','','read',editing,null,null],calls=[];
    let stateIndex=0,refIndex=0,tree;
    const api={request:async(path,options)=>{calls.push([path,options]);if(path.endsWith('/test')&&failTest)throw Error('MCP protocol test failed');if(path==='/mcp/admin')return values[0];return {...initial,name:'Renamed',scope_revision:'new-revision',revoked:path.endsWith('/revoke')};}};
    const refs=[{current:api},{current:false},{current:true}];
    const component=load({...React,useEffect(){},useRef:()=>refs[refIndex++],useState:value=>{const index=stateIndex++;return [values[index],next=>{values[index]=typeof next==='function'?next(values[index]):next;}];}}).default;
    const render=()=>{stateIndex=0;refIndex=0;tree=component();};
    const walk=(node,predicate)=>{if(!node||typeof node!=='object')return null;if(predicate(node))return node;for(const child of React.Children.toArray(node.props?.children)){const found=walk(child,predicate);if(found)return found;}return null;};
    render();return {calls,values,render,find:predicate=>walk(tree,predicate)};
  };
  const rename=make({id:'active',name:'Renamed',permission:'organize',revision:'observed-revision',roots:'  /Synthetic/a \r\n\n/Synthetic/b\n',translation:false});
  // The translation permission is an explicit checkbox of the organize edit form, unticked unless the user ticks it.
  const checkbox=()=>rename.find(node=>node.type==='input'&&node.props.type==='checkbox');
  assert.equal(checkbox().props.checked,false);
  checkbox().props.onChange({target:{checked:true}});rename.render();assert.equal(checkbox().props.checked,true);
  rename.find(node=>node.type==='form'&&!node.props.className).props.onSubmit({preventDefault(){}});
  for(let n=0;n<12;n++)await Promise.resolve();
  assert.deepEqual(rename.calls[0],['/mcp/connections/active',{method:'PATCH',body:{name:'Renamed',permission:'organize',expected_revision:'observed-revision',import_roots:['/Synthetic/a','/Synthetic/b'],allow_translation:true}}]);
  const narrow=make({id:'active',name:'Client',permission:'read',revision:'observed-revision',roots:'/Synthetic/a',translation:true});
  assert.equal(narrow.find(node=>node.type==='input'&&node.props.type==='checkbox'),null);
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
