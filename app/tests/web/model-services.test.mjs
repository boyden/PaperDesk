// PD-NET-003 / HOF-20261120-009: AI model service selection (Ollama, custom OpenAI-compatible, DeepSeek) on the model page.
import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {settingsEditSubmission} from '../../web/src/shared/settingsEditModel.js';

const require=createRequire(new URL('../../package.json',import.meta.url));
const store={};
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>store[k]??null,setItem:(k,v)=>{store[k]=String(v);}}});
const entry=`export {ModelSettings,modelAdvanced,modelServiceDraft,modelKeyShown,modelNextStep,MODEL_FIELDS} from './settings/ModelSettings.jsx';`;
const built=await build({stdin:{contents:entry,resolveDir:fileURLToPath(new URL('../../web/src/',import.meta.url)),loader:'js'},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty','.jsx':'jsx'},jsx:'transform',logLevel:'silent'});
const mod={exports:{}};Function('require','module','exports',built.outputFiles[0].text)(require,mod,mod.exports);
const {ModelSettings,modelAdvanced,modelServiceDraft,modelKeyShown,modelNextStep,MODEL_FIELDS}=mod.exports;

const model_services={
  ollama:{name:'Ollama · 本地模型',url:'http://127.0.0.1:11434/v1',model:'qwen3-vl:4b'},
  compatible:{name:'OpenAI 兼容服务',url:'',model:''},
  deepseek:{name:'DeepSeek',url:'https://api.deepseek.com',model:'deepseek-chat',models:['deepseek-chat','deepseek-reasoner'],fixed_url:true,required_key:true,text_only:true}};
const saved={provider:'compatible',base_url:'https://x/v1',model:'m',context_chars:24000,has_key:true,settings_revision:'r',model_services,model_profiles:{}};
const render=values=>renderToStaticMarkup(React.createElement(ModelSettings,{initial:{...saved,...values},notify(){}}));

test('the service selector lists every backend service, DeepSeek included, with the saved one selected', () => {
  const html=render({});
  for(const name of ['Ollama · 本地模型','OpenAI 兼容服务','DeepSeek'])assert.ok(html.includes(`>${name}</option>`),name);
  assert.match(html,/<option value="compatible" selected="">/);
});

test('choosing DeepSeek fills the official address and default model, drops a key typed for another service', () => {
  const draft=modelServiceDraft(saved,{...saved,api_key:'typed-for-compatible',clear_key:true},'deepseek');
  assert.equal(draft.base_url,'https://api.deepseek.com');
  assert.equal(draft.model,'deepseek-chat');
  assert.equal(draft.has_key,false);
  assert.equal(draft.api_key,'');
  assert.equal(draft.clear_key,false);
  const patch=settingsEditSubmission(saved,{...draft,api_key:'k'},MODEL_FIELDS);
  assert.deepEqual(patch.expected_fields,{provider:'compatible',base_url:'https://x/v1',model:'m'});
  assert.equal(patch.provider,'deepseek');
  assert.equal(patch.api_key,'k');
  assert.equal(patch.expected_revision,'r');
});

test('returning to a configured service shows its stored address, model and configured key, not the preset', () => {
  const baseline={...saved,provider:'deepseek',base_url:'https://api.deepseek.com',model:'deepseek-reasoner',has_key:false,
    model_profiles:{compatible:{base_url:'https://x/v1',model:'m',has_key:true}}};
  const back=modelServiceDraft(baseline,baseline,'compatible');
  assert.deepEqual([back.base_url,back.model,back.has_key],['https://x/v1','m',true]);
  const again=modelServiceDraft(baseline,back,'deepseek');
  assert.deepEqual([again.base_url,again.model,again.has_key],['https://api.deepseek.com','deepseek-reasoner',false],'the saved selection comes back from the baseline');
  assert.deepEqual(settingsEditSubmission(baseline,again,MODEL_FIELDS),{},'switching away and back is not an edit');
});

test('password field only when needed: always for remote services, for Ollama only to manage an existing key', () => {
  assert.equal(modelKeyShown({provider:'deepseek',has_key:false}),true);
  assert.equal(modelKeyShown({provider:'compatible',has_key:false}),true);
  assert.equal(modelKeyShown({provider:'ollama',has_key:false}),false);
  assert.equal(modelKeyShown({provider:'ollama',has_key:true}),true);
  const local=render({provider:'ollama',base_url:'http://127.0.0.1:11434/v1',model:'qwen3-vl:4b',has_key:false});
  assert.ok(!local.includes('type="password"'));
  const deepseek=render({provider:'deepseek',base_url:'https://api.deepseek.com',model:'deepseek-chat',has_key:false});
  assert.equal((deepseek.match(/type="password"/g)||[]).length,1);
  assert.ok(!/type="password"[^>]*value="[^"]+"/.test(deepseek),'the key is never echoed');
});

test('configured and not-configured states; clearing is offered only for a saved key', () => {
  const missing=render({provider:'deepseek',base_url:'https://api.deepseek.com',model:'deepseek-chat',has_key:false});
  assert.match(missing,/data-configured="false">尚未保存 API 密钥/);
  assert.ok(!missing.includes('清除已保存的密钥'));
  assert.match(missing,/下一步：填写 API 密钥后保存。/);
  const configured=render({provider:'deepseek',base_url:'https://api.deepseek.com',model:'deepseek-chat',has_key:true});
  assert.match(configured,/data-configured="true">已保存 API 密钥/);
  assert.match(configured,/placeholder="已保存密钥；留空保留现有密钥"/);
  assert.ok(configured.includes('清除已保存的密钥'));
  assert.match(modelNextStep({provider:'deepseek',base_url:'https://api.deepseek.com',has_key:true,clear_key:true}),/清除/);
});

test('save and clear send only the key fields with the settings revision; an empty key keeps the stored one', () => {
  const ds={...saved,provider:'deepseek',base_url:'https://api.deepseek.com',model:'deepseek-chat',has_key:true};
  assert.deepEqual(settingsEditSubmission(ds,{...ds,api_key:'   '},MODEL_FIELDS),{});
  assert.deepEqual(settingsEditSubmission(ds,{...ds,api_key:'new-key'},MODEL_FIELDS),{api_key:'new-key',expected_revision:'r'});
  assert.deepEqual(settingsEditSubmission(ds,{...ds,clear_key:true},MODEL_FIELDS),{clear_key:true,expected_revision:'r'});
});

test('DeepSeek: official address is read-only and not shown as custom; models suggested; remote billing and text-only stated', () => {
  const html=render({provider:'deepseek',base_url:'https://api.deepseek.com',model:'deepseek-chat',has_key:false});
  assert.match(html,/<input required="" readOnly=""[^>]*value="https:\/\/api.deepseek.com"\/>/);
  assert.match(html,/<datalist id="model-service-models"><option value="deepseek-chat"><\/option><option value="deepseek-reasoner"><\/option><\/datalist>/);
  assert.match(html,/远程服务，按 API 用量计费；使用官方接口地址，仅接入文本能力。/);
  assert.equal(modelAdvanced({provider:'deepseek',base_url:'https://api.deepseek.com',context_chars:24000,model_services}).custom.length,0);
  const custom=render({});
  assert.ok(!custom.includes('readOnly'),'a custom service address stays editable');
  assert.ok(!custom.includes('远程服务，按 API 用量计费'));
});
