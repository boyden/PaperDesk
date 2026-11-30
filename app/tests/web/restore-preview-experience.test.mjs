import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {File} from 'node:buffer';

// Real component handlers/reducer/effects; only hook scheduling, DOM refs and
// same-origin transport are controlled. This does not claim browser focus/scroll.
const require=createRequire(new URL('../../package.json',import.meta.url));
const key='__paperdeskRestorePreviewExperience',prior=globalThis[key];
globalThis[key]={React};
test.after(()=>{if(prior===undefined)delete globalThis[key];else globalThis[key]=prior;});
const built=await build({stdin:{contents:"export {RestoreBackup} from './settings/RestoreBackup';export {restoreSettingValue,restoreSettingsDiffer} from './settings/restoreModel';export {setLanguage} from './shared/i18n';export {apiErrorMessage} from './shared/apiErrorMessage';",resolveDir:fileURLToPath(new URL('../../web/src',import.meta.url)),loader:'jsx'},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent',plugins:[{name:'controlled-preview',setup(builder){
 builder.onResolve({filter:/^react$/},()=>({path:'react',namespace:'controlled'}));
 builder.onResolve({filter:/^(?:\.\.?\/)+shared\/ui$/},()=>({path:'ui',namespace:'controlled'}));
 builder.onLoad({filter:/.*/,namespace:'controlled'},args=>({loader:'js',contents:args.path==='react'?`const R=globalThis.${key}.React;export default R;export const useState=(...a)=>globalThis.${key}.hooks.state(...a),useRef=(...a)=>globalThis.${key}.hooks.ref(...a),useEffect=(...a)=>globalThis.${key}.hooks.effect(...a),useReducer=(...a)=>globalThis.${key}.hooks.reducer(...a),useSyncExternalStore=(s,g)=>g();`:`export const api=(...a)=>globalThis.${key}.api(...a);`}));
}}]});
const module={exports:{}};Function('require','module','exports',built.outputFiles[0].text)(require,module,module.exports);
const {RestoreBackup,restoreSettingValue,restoreSettingsDiffer,setLanguage,apiErrorMessage}=module.exports;
const copy=value=>structuredClone(value);
const summary={papers:{new:1,existing:2,conflicts:0,unresolved:0},notes:{new:1,existing:2,conflicts:1},attachments:{new:0,existing:0,conflicts:0},translations:{new:0},chats:{new:0},folders:{new:0},pdfs:{new:0},history_reset:0};
const preview={id:'a'.repeat(32),name:'selected.zip',source:{confirmed:true,legacy:false},summary,space:{enough:true},items:[],choices:{settings_fields:[]},settings:{fields:[
 {field:'provider',current:'ollama',incoming:'openai',blocked:false},
 {field:'model',current:'saved-model',incoming:'backup-model',blocked:false},
 {field:'translation_target',current:'zh',incoming:'en',blocked:false},
 {field:'base_url',current:'https://same.invalid',incoming:'https://same.invalid',blocked:false},
 {field:'model_profiles',current:{ollama:{base_url:'http://localhost:11434',model:'kept-model',context_window:0,reasoning_effort:''}},incoming:{openai:{base_url:'https://api.openai.com',model:'backup-model',context_window:8000,reasoning_effort:'high'}},blocked:false},
]}};
const settle=async()=>{for(let n=0;n<20;n++)await Promise.resolve();};
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
function nodes(tree,predicate){if(!tree||typeof tree!=='object')return [];if(Array.isArray(tree))return tree.flatMap(node=>nodes(node,predicate));return [...(predicate(tree)?[tree]:[]),...nodes(tree.props?.children,predicate)];}
function text(tree){if(tree===null||tree===undefined||typeof tree==='boolean')return '';if(Array.isArray(tree))return tree.map(text).join('');return typeof tree==='object'?text(tree.props?.children):String(tree);}
function harness(handler){
 const slots=[],effects=[],calls=[],focus=[],notifications=[];let cursor=0,queued=[],currentTree;
 const hooks={state(initial){const i=cursor++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return [slots[i],value=>slots[i]=typeof value==='function'?value(slots[i]):value];},ref(initial){const i=cursor++;return slots[i]??=({current:initial});},effect(setup,deps){const i=cursor++,old=effects[i];if(!old||!deps||deps.some((value,n)=>!Object.is(value,old.deps?.[n])))queued.push(()=>{old?.cleanup?.();effects[i]={deps,cleanup:setup()};});},reducer(reducer,initial){const [value,setValue]=hooks.state(initial);return [value,action=>setValue(old=>reducer(old,action))];}};
 const render=()=>{cursor=0;globalThis[key].hooks=hooks;currentTree=RestoreBackup({notify:message=>notifications.push(message),reload:async()=>{calls.push({route:'reload'});}});for(const node of nodes(currentTree,node=>node.props?.ref)){if(!node.props.ref.current)node.props.ref.current={focus:()=>focus.push(node.type)};}for(const run of queued.splice(0))run();return currentTree;};
 globalThis[key].api=(route,options={})=>{const call={route,method:options.method||'GET',...(typeof options.body==='string'?{body:JSON.parse(options.body)}:{})};calls.push(call);return handler(call);};
 return {render,state:()=>slots[0],calls,focus,notifications,tree:()=>currentTree,button(name){const found=nodes(currentTree,node=>node.type==='button'&&text(node)===name);assert.equal(found.length,1,name);return found[0];},checkbox(field){const labels=nodes(currentTree,node=>node.type==='label'&&text(node).trim()===field);assert.equal(labels.length,1,field);return nodes(labels[0],node=>node.type==='input')[0];},async choose(){const input=nodes(currentTree,node=>node.type==='input'&&node.props.type==='file')[0];await input.props.onChange({target:{files:[new File(['synthetic'],'selected.zip')],value:'selected.zip'}});await settle();return render();},destroy(){for(const effect of effects)effect?.cleanup?.();}};
}
function normal(call){if(call.route==='/restore/reports')return Promise.resolve({reports:[]});if(call.route==='/restore/previews')return Promise.resolve(copy(preview));throw Error('Unexpected '+call.route);}

test('default preview puts content first; settings are opt-in differences and full readable comparison stays reachable',async t=>{
 const h=harness(normal);t.after(()=>h.destroy());h.render();await settle();const tree=await h.choose();
 const section=nodes(tree,node=>node.type==='section')[0],children=React.Children.toArray(section.props.children);
 assert.equal(children[0].type,'h4');assert.equal(children[1].props.className,'restore-summary');
 const settings=nodes(tree,node=>node.type==='details'&&node.props.className==='restore-settings')[0];assert.ok(settings);assert.notEqual(settings.props.open,true);
 assert.equal(text(nodes(settings,node=>node.type==='summary')[0]),'设置差异（4）');
 const checks=nodes(settings,node=>node.type==='input');assert.equal(checks.length,4);assert.ok(checks.every(node=>node.props.checked===false),'consume server keep-local defaults');
 assert.equal(nodes(settings,node=>node.type==='code').length,0,'users do not need to read JSON');
 assert.ok(text(settings).includes('本机 Ollama'));assert.ok(text(settings).includes('英语'));assert.ok(text(settings).includes('kept-model'));assert.ok(text(settings).includes('8000'));
 const full=nodes(settings,node=>node.type==='details'&&node.props.className==='restore-settings-full')[0];assert.ok(text(full).includes('https://same.invalid'));assert.ok(text(full).includes('http://localhost:11434'));assert.ok(text(full).includes('https://api.openai.com'));
 assert.doesNotMatch(text(section),/不会用默认值|预览不会修改文献库|冲突的笔记另存为带 restore-conflict/);
 assert.equal(h.focus.filter(type=>type==='h4').length,1);
});

test('same-preview choices keep the focused control mounted/enabled and never refocus the heading; failures can retry',async t=>{
 let fail=true;const pending=deferred();const h=harness(call=>{
  if(call.route.endsWith('/choices')){assert.deepEqual(call.body,{settings_fields:['provider']});return fail?pending.promise:Promise.resolve({...copy(preview),choices:{settings_fields:['provider']}});}
  return normal(call);
 });t.after(()=>h.destroy());h.render();await settle();await h.choose();
 const before=h.focus.length,change=h.checkbox('模型服务').props.onChange;const first=change({target:{checked:true}});const repeated=change({target:{checked:true}});h.render();
 assert.equal(h.calls.filter(call=>call.route.endsWith('/choices')).length,1,'rapid choice writes are singleflight');
 assert.ok(nodes(h.tree(),node=>node.type==='fieldset').every(node=>!node.props.disabled),'pending choices do not disable/blur the focused fieldset');
 pending.reject(Error('choices503'));await Promise.all([first,repeated]);await settle();h.render();assert.equal(h.focus.length,before);assert.ok(text(h.tree()).includes('choices503'));assert.equal(h.checkbox('模型服务').props.checked,false);
 fail=false;await h.checkbox('模型服务').props.onChange({target:{checked:true}});await settle();h.render();assert.equal(h.focus.length,before);assert.equal(h.checkbox('模型服务').props.checked,true);assert.ok(!text(h.tree()).includes('choices503'));
});

test('cancel during a slow choice never applies or resurrects the preview when the response arrives',async t=>{
 const pending=deferred(),priorRaf=globalThis.requestAnimationFrame;globalThis.requestAnimationFrame=run=>run();t.after(()=>{globalThis.requestAnimationFrame=priorRaf;});
 const h=harness(call=>call.route.endsWith('/choices')?pending.promise:call.method==='DELETE'?Promise.resolve({}):normal(call));t.after(()=>h.destroy());h.render();await settle();await h.choose();
 const write=h.checkbox('模型服务').props.onChange({target:{checked:true}});h.render();h.button('取消').props.onClick();h.render();
 assert.equal(nodes(h.tree(),node=>node.type==='section').length,0);assert.equal(h.calls.filter(call=>call.method==='DELETE').length,1);assert.equal(h.calls.filter(call=>call.route.endsWith('/apply')).length,0);
 pending.resolve({...copy(preview),choices:{settings_fields:['provider']}});await write;await settle();h.render();assert.equal(nodes(h.tree(),node=>node.type==='section').length,0);assert.equal(h.focus.filter(type=>type==='h4').length,1);
});

test('apply conflict returns the new preview and focuses it once; choices and exact apply endpoint remain intact',async t=>{
 let failed=true;const changed={...copy(preview),summary:{...summary,papers:{...summary.papers,new:2}}};
 const h=harness(call=>{
  if(call.route.endsWith('/apply'))return failed?Promise.reject(Object.assign(Error('library changed'),{status:409})):Promise.resolve({status:'completed',created:123,summary});
  if(call.route==='/restore/previews/'+preview.id)return Promise.resolve(changed);
  return normal(call);
 });t.after(()=>h.destroy());h.render();await settle();await h.choose();
 const first=h.button('应用恢复').props.onClick();h.render();await first;await settle();h.render();assert.equal(h.focus.filter(type=>type==='h4').length,2);assert.ok(text(h.tree()).includes('新增 2'));
 assert.equal(h.calls.filter(call=>call.route.endsWith('/apply')).length,1);assert.ok(h.calls.filter(call=>call.route.endsWith('/apply')).every(call=>call.method==='POST'&&call.body===undefined));
 failed=false;const second=h.button('应用恢复').props.onClick();h.render();await second;await settle();h.render();assert.equal(nodes(h.tree(),node=>node.type==='section').length,0);assert.equal(h.calls.filter(call=>call.route==='reload').length,1);assert.equal(h.notifications.length,1);
});

test('settings compare ignores object key order and presents values without JSON loss',()=>{
 assert.equal(restoreSettingsDiffer({current:{a:1,b:{c:2,d:3}},incoming:{b:{d:3,c:2},a:1}}),false);
 assert.equal(restoreSettingsDiffer({current:{a:1},incoming:{a:2}}),true);
 assert.equal(restoreSettingValue('context_window',0),'服务默认');assert.equal(restoreSettingValue('model',null),'未设置');
 assert.equal(restoreSettingValue('selection_action','toolbar'),'仅显示工具栏');assert.equal(restoreSettingValue('reasoning_effort','high'),'High');
 setLanguage('en');assert.equal(restoreSettingValue('translation_target','zh'),'Chinese');assert.equal(restoreSettingValue('provider','openai'),'OpenAI');setLanguage('zh');
});

test('an unconfigured empty target keeps the server-approved restore defaults instead of inventing browser choices',async t=>{
 const h=harness(call=>call.route==='/restore/previews'?Promise.resolve({...copy(preview),choices:{settings_fields:['provider','model']},settings:{...copy(preview.settings),configured:false}}):normal(call));
 t.after(()=>h.destroy());h.render();await settle();await h.choose();
 assert.equal(h.checkbox('模型服务').props.checked,true);assert.equal(h.checkbox('模型').props.checked,true);assert.equal(h.checkbox('目标语言').props.checked,false);
 assert.equal(h.calls.filter(call=>call.route.endsWith('/choices')).length,0,'initial presentation must not silently rewrite server defaults');
});

// The real API wrapper stores the request-time translation in Error.message and
// preserves the server text in rawMessage. No reverse translation or requests
// are needed when the same error is rendered in another interface language.
const restoreErrorCases={reports:{raw:'请求失败 (503)',status:503},choose:{raw:'备份中的文献数据库无法读取，未做任何修改',status:503},
 apply:{raw:'文献库在预览后已变化，预览已更新；请重新核对后再应用',status:409},choices:{raw:'恢复设置选择无效',status:503}};
async function failedRestore(branch,raw,status){
 let fail=true;const original={...copy(preview),source:{...preview.source,library_id:'preserved-source'},choices:{settings_fields:['model']}};
 const changed={...copy(original),name:'same-backup-updated-preview.zip'};
 const savedReport={status:'completed',created:321,summary};
 const h=harness(call=>{
  const rejects=branch==='reports'&&call.route==='/restore/reports'||branch==='choose'&&call.route==='/restore/previews'||branch==='apply'&&call.route.endsWith('/apply')||branch==='choices'&&call.route.endsWith('/choices');
  if(rejects&&fail)return Promise.reject(Object.assign(new Error(apiErrorMessage(raw)),{rawMessage:raw,status}));
  if(call.route==='/restore/reports')return Promise.resolve({reports:[savedReport]});
  if(call.route==='/restore/previews')return Promise.resolve(copy(original));
  if(call.route==='/restore/previews/'+original.id)return Promise.resolve(copy(changed));
  if(call.route.endsWith('/choices'))return Promise.resolve({...copy(original),choices:copy(call.body)});
  if(call.route.endsWith('/apply'))return Promise.resolve(savedReport);
  if(call.method==='DELETE')return Promise.resolve({});
  throw Error('unexpected '+call.route);
 });
 h.render();await settle();h.render();
 if(branch!=='reports')await h.choose();
 if(branch==='apply'){const pending=h.button(apiErrorMessage('应用恢复')).props.onClick();h.render();await pending;await settle();h.render();}
 if(branch==='choices'){await h.checkbox(apiErrorMessage('模型服务')).props.onChange({target:{checked:true}});await settle();h.render();}
 return {h,original,async retry(){fail=false;if(branch==='reports')await h.button(apiErrorMessage('重试')).props.onClick();else if(branch==='choose')await h.choose();else if(branch==='apply')await h.button(apiErrorMessage('应用恢复')).props.onClick();else await h.checkbox(apiErrorMessage('模型服务')).props.onChange({target:{checked:true}});await settle();h.render();}};
}

for(const [branch,{raw,status}] of Object.entries(restoreErrorCases))for(const language of ['en','zh'])test(`restore ${branch} error keeps raw language envelope: ${language} switches both ways without business calls`,async t=>{
 setLanguage(language);t.after(()=>setLanguage('zh'));
 const {h,original,retry}=await failedRestore(branch,raw,status);t.after(()=>h.destroy());
 const alerts=()=>nodes(h.tree(),node=>node.props?.role==='alert').map(text);
 const check=()=>{const messages=alerts();assert.equal(messages.length,1);assert.ok(messages[0].includes(apiErrorMessage(raw)),messages[0]);};
 check();const count=h.calls.length,focus=h.focus.length;
 for(const next of [language==='en'?'zh':'en',language]){setLanguage(next);h.render();check();assert.equal(h.calls.length,count,'changing language must not read, apply, choose or send choices again');assert.equal(h.focus.length,focus);}
 if(branch==='apply'||branch==='choices'){
  const section=nodes(h.tree(),node=>node.type==='section');assert.equal(section.length,1);assert.ok(text(section).includes(branch==='apply'?'same-backup-updated-preview.zip':original.name));
  assert.equal(h.checkbox(apiErrorMessage('模型')).props.checked,true,'confirmed field selection remains');
  assert.equal(h.state().preview.id,original.id);assert.deepEqual(h.state().preview.source,original.source);
  assert.equal(h.calls.filter(call=>call.route.endsWith('/apply')).length,branch==='apply'?1:0);
 }
 if(branch!=='reports')assert.ok(nodes(h.tree(),node=>node.props?.report?.created===321).length,'existing saved report is retained');
 await retry();assert.equal(alerts().length,0,'explicit same-object retry really recovers');
 assert.equal(h.calls.filter(call=>call.route.endsWith('/apply')).length,branch==='apply'?2:0,'only explicit apply attempts are sent');
});

for(const branch of Object.keys(restoreErrorCases))test(`restore ${branch} unknown service/user error text remains opaque on language changes`,async t=>{
 setLanguage('en');t.after(()=>setLanguage('zh'));
 const raw='QA custom service: 用户原文 / do not translate',status=branch==='apply'?409:503;
 const {h}=await failedRestore(branch,raw,status);t.after(()=>h.destroy());const count=h.calls.length;
 for(const language of ['en','zh','en']){setLanguage(language);h.render();const alerts=nodes(h.tree(),node=>node.props?.role==='alert').map(text);assert.equal(alerts.length,1);assert.ok(alerts[0].includes(raw));assert.equal(h.calls.length,count);}
});

for(const outcome of ['success','failure'])test(`restore localized late ${outcome} from cancelled A cannot replace B or its source`,async t=>{
 const priorRaf=globalThis.requestAnimationFrame;globalThis.requestAnimationFrame=run=>run();setLanguage('en');t.after(()=>{globalThis.requestAnimationFrame=priorRaf;setLanguage('zh');});
 const old=deferred(),A=copy(preview),B={...copy(preview),id:'b'.repeat(32),source:{legacy:false,confirmed:true,library_id:'B-source'},choices:{settings_fields:['model']}};let entered=0;
 const h=harness(call=>call.route==='/restore/reports'?Promise.resolve({reports:[]}):call.route==='/restore/previews'?Promise.resolve(copy(entered++?B:A)):call.route.endsWith('/choices')?old.promise:call.method==='DELETE'?Promise.resolve({}):Promise.reject(Error('unexpected '+call.route)));t.after(()=>h.destroy());
 h.render();await settle();await h.choose();const pending=h.checkbox(apiErrorMessage('模型服务')).props.onChange({target:{checked:true}});h.render();h.button(apiErrorMessage('取消')).props.onClick();h.render();await h.choose();
 const focus=h.focus.length,calls=h.calls.length;setLanguage('zh');h.render();assert.equal(h.calls.length,calls);
 if(outcome==='success')old.resolve({...A,choices:{settings_fields:['provider']}});else old.reject(Object.assign(Error('The restore selections have an invalid format.'),{rawMessage:'恢复选择格式无效',status:503}));
 await pending;await settle();h.render();assert.equal(h.state().preview.id,B.id);assert.deepEqual(h.state().preview.source,B.source);assert.deepEqual(h.state().preview.choices,B.choices);assert.equal(h.state().error,'');assert.equal(h.focus.length,focus);assert.equal(h.calls.filter(call=>call.route.endsWith('/apply')).length,0);
});
