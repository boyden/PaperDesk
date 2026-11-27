import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import React from 'react';
const require=createRequire(new URL('../../package.json',import.meta.url));
const output=await build({entryPoints:[fileURLToPath(new URL('../../web/src/settings/RestoreBackup.jsx',import.meta.url))],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent'});
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('reports 503 is distinct from no report; retry only rereads reports and keeps last loaded report',async()=>{
 let index=0,tree;const slots=[],effects=[],requests=[];
 const hooks={...React,useState(initial){const i=index++;slots[i]??={value:typeof initial==='function'?initial():initial};return [slots[i].value,next=>slots[i].value=typeof next==='function'?next(slots[i].value):next];},useReducer(reducer,initial){const i=index++;slots[i]??={value:initial};return [slots[i].value,event=>slots[i].value=reducer(slots[i].value,event)];},useRef(value){const i=index++;return slots[i]??={current:value};},useEffect(fn,deps){const i=index++;const previous=slots[i];if(!previous||deps.some((v,n)=>v!==previous.deps[n])){slots[i]={deps};effects.push(fn);}}};
 const before=globalThis.fetch;globalThis.fetch=(url,options)=>new Promise(resolve=>requests.push({url,options,answer:(ok,body)=>resolve({ok,status:ok?200:503,json:async()=>body})}));
 const module={exports:{}};Function('require','module','exports',output.outputFiles[0].text)(name=>name==='react'?hooks:require(name),module,module.exports);
 const render=()=>{index=0;tree=module.exports.RestoreBackup({notify:()=>{},reload:()=>{throw Error('read must not reapply restore');}});while(effects.length)effects.shift()();};
 const all=(type,node=tree)=>!node||typeof node!=='object'?[]:[...(node.type===type?[node]:[]),...React.Children.toArray(node.props?.children).flatMap(child=>all(type,child))];
 const text=node=>React.Children.toArray(node?.props?.children).map(child=>typeof child==='object'?text(child):child).join('');
 try{
  render();assert.equal(requests.length,1);assert.equal(requests[0].url,'/api/restore/reports');requests[0].answer(false,{detail:'synthetic 503'});await tick();render();
  assert.ok(all('p').some(node=>node.props.role==='alert'&&text(node).includes('synthetic 503')));
  let retry=all('button').find(node=>text(node)==='重试');assert.ok(retry);const pending=retry.props.onClick();assert.equal(requests.length,2);requests[1].answer(true,{reports:[{status:'completed',created:123,summary:{}}],folder:'test-only'});await pending;render();
  assert.equal(all('p').filter(node=>node.props.role==='alert').length,0);assert.ok(React.Children.toArray(tree.props.children).some(node=>node?.props?.report?.created===123));
  assert.ok(requests.every(request=>request.url==='/api/restore/reports'&&!request.options.body));
 }finally{globalThis.fetch=before;}
});
