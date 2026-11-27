import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const require=createRequire(new URL('../../package.json',import.meta.url));
const built=await build({entryPoints:[fileURLToPath(new URL('../../web/src/settings/ModelConnectionTest.jsx',import.meta.url))],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',logLevel:'silent',plugins:[{name:'connection-test-stubs',setup(builder){builder.onResolve({filter:/\.\.\/shared\/(ui|i18n)$/},args=>({path:args.path.endsWith('/ui')?'connection-test-ui':'connection-test-i18n',external:true}));}}]});
const flush=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
const success={ok:true,tested_at:'2026-11-27T15:04:05+00:00'};
const fields=['provider','base_url','model','reasoning_effort','context_window'];
const submission=(baseline,value)=>Object.fromEntries(fields.filter(key=>baseline[key]!==value[key]).map(key=>[key,value[key]]));
function harness({request=async()=>success,save,initial={}}={}){
 const base={provider:'deepseek',base_url:'https://synthetic.example/v1',model:'synthetic-model',reasoning_effort:'',context_window:8192,has_key:true,api_key:'',settings_revision:'r1',model_services:{deepseek:{required_key:true}},...initial};
 let snapshot={baseline:{...base},value:{...base}},cursor=0,tree,mounted=true,saves=0;
 const slots=[],calls=[],stateWrites=[],effects=[];
 const form={value:snapshot.value,baselineRef:{current:snapshot.baseline},getSnapshot:()=>snapshot,retrySave:async()=>{saves++;return save?save({form,update}):true;}};
 const editVersion={current:0};
 function update({baseline=snapshot.baseline,value=snapshot.value}={}){snapshot={baseline,value};form.value=value;form.baselineRef.current=baseline;}
 const react={...React,useState(initial){const i=cursor++;if(!slots[i])slots[i]={value:typeof initial==='function'?initial():initial};return [slots[i].value,value=>{stateWrites.push({mounted});slots[i].value=typeof value==='function'?value(slots[i].value):value;}];},useRef(value){const i=cursor++;return slots[i]??(slots[i]={current:value});},useEffect(callback,deps){const i=cursor++,old=slots[i];if(!old||deps.some((value,index)=>value!==old.deps[index])){slots[i]={deps,cleanup:old?.cleanup};effects.push(()=>{slots[i].cleanup?.();slots[i].cleanup=callback();});}}};
 const module={exports:{}};
 Function('require','module','exports',built.outputFiles[0].text)(name=>name==='react'?react:name==='connection-test-i18n'?{tr:value=>value}:name==='connection-test-ui'?{api:async(path,options)=>{calls.push([path,options]);return request(path,options);},json:body=>({method:'POST',body:JSON.stringify(body)})}:require(name),module,module.exports);
 const render=()=>{cursor=0;tree=module.exports.ModelConnectionTest({form,editVersion,submission});while(effects.length)effects.shift()();return tree;};
 const walk=(node,predicate)=>{if(!node||typeof node!=='object')return null;if(predicate(node))return node;for(const child of React.Children.toArray(node.props?.children)){const found=walk(child,predicate);if(found)return found;}return null;};
 render();
 return {form,editVersion,calls,stateWrites,update,render,html:()=>renderToStaticMarkup(tree),button:()=>walk(tree,node=>node.type==='button'),details:()=>walk(tree,node=>node.type==='details'),get saves(){return saves;},unmount(){for(const slot of slots)slot?.cleanup?.();mounted=false;}};
}

test('opening model connection settings sends nothing, distinguishes missing configuration and keeps test details folded',()=>{
 const h=harness();assert.equal(h.saves,0);assert.deepEqual(h.calls,[]);assert.match(h.html(),/未测试/);assert.notEqual(h.button().props.disabled,true);assert.notEqual(h.details().props.open,true);
 assert.match(h.html(),/<details class="settings-help"><summary>测试详情<\/summary>/);assert.match(h.html(),/仅检查文本回复，不发送论文、笔记、对话或自定义指令/);
 for(const initial of [{base_url:''},{model:''},{has_key:false},{has_key:true,clear_key:true}]){const missing=harness({initial});assert.equal(missing.button().props.disabled,true);assert.match(missing.html(),/缺少连接配置/);assert.equal(missing.calls.length,0);missing.unmount();}
 const local=harness({initial:{provider:'ollama',has_key:false,model_services:{ollama:{required_key:false}}}});assert.notEqual(local.button().props.disabled,true);assert.match(local.html(),/只向所选 Ollama 发送固定测试短句。/);assert.equal(local.calls.length,0);local.unmount();h.unmount();
});

test('failed settings flush or still-dirty configuration prevents a test and leaves a useful error',async()=>{
 const failed=harness({save:async()=>false});await failed.button().props.onClick();failed.render();assert.equal(failed.saves,1);assert.deepEqual(failed.calls,[]);assert.match(failed.html(),/最近测试失败[^]*配置尚未保存/);assert.notEqual(failed.button().props.disabled,true);failed.unmount();
 const dirty=harness();dirty.update({value:{...dirty.form.value,model:'unsaved-model'}});dirty.render();await dirty.button().props.onClick();dirty.render();assert.equal(dirty.saves,1);assert.deepEqual(dirty.calls,[]);assert.match(dirty.html(),/请先填写有效的模型设置/);assert.equal(dirty.form.value.model,'unsaved-model');dirty.unmount();
});

test('one click flushes settings then tests the latest saved revision and fields exactly once, including rapid repeated clicks',async()=>{
 const saving=deferred(),reply=deferred();let flushed=false;
 const h=harness({save:async({form,update})=>{await saving.promise;const latest={...form.value,model:'latest-model',reasoning_effort:'high',settings_revision:'r-after-flush'};update({baseline:latest,value:{...latest}});flushed=true;return true;},request:async()=>{assert.equal(flushed,true);return reply.promise;}});
 const click=h.button().props.onClick,work=click();await click();assert.equal(h.saves,1);assert.equal(h.calls.length,0);h.render();assert.equal(h.button().props.disabled,true);
 saving.resolve();await flush();assert.equal(h.calls.length,1);assert.deepEqual(h.calls[0],['/ai/connection-test',{method:'POST',body:JSON.stringify({expected_revision:'r-after-flush',expected_fields:{provider:'deepseek',base_url:'https://synthetic.example/v1',model:'latest-model',reasoning_effort:'high'}})}]);
 const payload=JSON.parse(h.calls[0][1].body);assert.deepEqual(Object.keys(payload).sort(),['expected_fields','expected_revision']);assert.equal('api_key' in payload.expected_fields,false);assert.equal('context_window' in payload.expected_fields,false);
 reply.resolve(success);await work;h.render();assert.match(h.html(),/最近测试成功[^]*<time dateTime="2026-11-27T15:04:05\+00:00">/);assert.notEqual(h.button().props.disabled,true);assert.notEqual(h.details().props.open,true);h.unmount();
});

test('failed model request can be retried once without changing the saved service or model',async()=>{
 let attempts=0;const h=harness({request:async()=>{if(++attempts===1)throw Error('合成服务暂时不可用，请重试');return success;}}),original=structuredClone(h.form.value);
 await h.button().props.onClick();h.render();assert.match(h.html(),/最近测试失败[^]*合成服务暂时不可用，请重试/);assert.notEqual(h.button().props.disabled,true);assert.deepEqual(h.form.value,original);assert.deepEqual(h.form.baselineRef.current,original);
 await h.button().props.onClick();h.render();assert.equal(h.calls.length,2);assert.equal(h.saves,2);assert.deepEqual(h.calls[0],h.calls[1]);assert.match(h.html(),/最近测试成功/);assert.doesNotMatch(h.html(),/暂时不可用/);assert.deepEqual(h.form.value,original);h.unmount();
});

test('an edited configuration does not inherit an older in-flight success and no implicit second request occurs',async()=>{
 const reply=deferred(),h=harness({request:()=>reply.promise});const work=h.button().props.onClick();await flush();assert.equal(h.calls.length,1);
 h.editVersion.current++;h.update({value:{...h.form.value,model:'new-draft-model'}});h.render();assert.match(h.html(),/等待上次测试结束…/);assert.doesNotMatch(h.html(),/最近测试成功/);
 reply.resolve(success);await work;h.render();assert.doesNotMatch(h.html(),/最近测试成功|最近测试失败/);assert.match(h.html(),/未测试/);assert.equal(h.form.value.model,'new-draft-model');assert.equal(h.calls.length,1);assert.notEqual(h.button().props.disabled,true);h.unmount();
});

test('an external revision change or a newly dirty draft suppresses a late success even without a local edit counter change',async()=>{
 for(const externalRevision of [true,false]){
  const reply=deferred(),h=harness({request:()=>reply.promise});const work=h.button().props.onClick();await flush();
  const baseline={...h.form.baselineRef.current,...(externalRevision?{settings_revision:'external-r2'}:{})};h.update({baseline,value:{...baseline,...(!externalRevision?{model:'new-draft'}:{})}});
  reply.resolve(success);await work;h.render();assert.doesNotMatch(h.html(),/最近测试成功/);assert.match(h.html(),/未测试/);assert.equal(h.calls.length,1);h.unmount();
 }
});

test('already displayed success is no longer shown for a different saved revision',async()=>{
 const h=harness();await h.button().props.onClick();h.render();assert.match(h.html(),/最近测试成功/);
 const baseline={...h.form.baselineRef.current,settings_revision:'external-r2'};h.update({baseline,value:{...baseline}});h.render();assert.doesNotMatch(h.html(),/最近测试成功/);assert.match(h.html(),/未测试/);assert.equal(h.calls.length,1);h.unmount();
});

test('unmount while settings flush or model request is pending never writes component state afterward',async()=>{
 for(const phase of ['flush','request']){
  const gate=deferred(),h=harness(phase==='flush'?{save:()=>gate.promise}:{request:()=>gate.promise});const work=h.button().props.onClick();await flush();const sent=h.calls.length;
  h.unmount();gate.resolve(phase==='flush'?true:success);await work;assert.equal(h.stateWrites.filter(write=>!write.mounted).length,0);assert.equal(h.calls.length,sent,'unmount during flush must not start an external request');
 }
});

test('late service errors do not attach to a changed revision, draft or newly selected configuration',async()=>{
 for(const change of ['revision','draft','selection']){
  const reply=deferred(),h=harness({request:()=>reply.promise});const work=h.button().props.onClick();await flush();assert.equal(h.calls.length,1);
  if(change==='revision'){const baseline={...h.form.baselineRef.current,settings_revision:'external-r2'};h.update({baseline,value:{...baseline}});}
  else{if(change==='selection')h.editVersion.current++;h.update({value:{...h.form.value,model:'changed-model'}});}
  reply.reject(Error('合成旧配置失败，不应展示'));await work;h.render();assert.doesNotMatch(h.html(),/最近测试失败|合成旧配置失败/);assert.match(h.html(),/未测试/);assert.equal(h.calls.length,1);h.unmount();
 }
});

test('unmount before a rejected model request suppresses both error and busy state updates',async()=>{
 const reply=deferred(),h=harness({request:()=>reply.promise});const work=h.button().props.onClick();await flush();h.unmount();reply.reject(Error('合成卸载后错误'));await work;assert.equal(h.stateWrites.filter(write=>!write.mounted).length,0);assert.equal(h.calls.length,1);
});
