// PD-NET-003 / HOF-20261120-009, HOF-20261121-012: AI model service selection (DeepSeek, OpenAI, Claude, Ollama, 其他服务) on the model page.
import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {settingsEditSubmission} from '../../web/src/shared/settingsEditModel.js';

const require=createRequire(new URL('../../package.json',import.meta.url));
const store={};
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>store[k]??null,setItem:(k,v)=>{store[k]=String(v);}}});
const entry=`export {ModelSettings,modelAdvanced,modelServiceDraft,modelKeyShown,modelNextStep,modelWindowPreset,detectedWindow,modelOptions,modelOptionLabel,MODEL_FIELDS} from './settings/ModelSettings.jsx';`;
const built=await build({stdin:{contents:entry,resolveDir:fileURLToPath(new URL('../../web/src/',import.meta.url)),loader:'js'},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty','.jsx':'jsx'},jsx:'transform',logLevel:'silent'});
const mod={exports:{}};Function('require','module','exports',built.outputFiles[0].text)(require,mod,mod.exports);
const {ModelSettings,modelAdvanced,modelServiceDraft,modelKeyShown,modelNextStep,modelWindowPreset,detectedWindow,modelOptions,modelOptionLabel,MODEL_FIELDS}=mod.exports;

// The shape of the backend's MODEL_SERVICES (translation/transports.py), in its order.
const model_services={
  deepseek:{name:'DeepSeek',url:'https://api.deepseek.com',model:'deepseek-flash',models:['deepseek-flash','deepseek-v4-pro','deepseek-chat','deepseek-reasoner'],fixed_url:true,required_key:true,text_only:true,
    names:{'deepseek-flash':'DeepSeek Flash','deepseek-v4-pro':'DeepSeek Pro','deepseek-chat':'DeepSeek Chat','deepseek-reasoner':'DeepSeek Reasoner'},
    windows:{'deepseek-chat':131072,'deepseek-reasoner':131072,'deepseek-flash':1048576,'deepseek-v4-pro':1048576},window_source:'DeepSeek 官方文档（2026-11-21 核对）'},
  openai:{name:'OpenAI',url:'https://api.openai.com/v1',model:'gpt-6.2-astra',models:['gpt-6.2-astra','gpt-6.2-sol','gpt-6.1-terra','gpt-6-luna'],fixed_url:true,required_key:true,
    names:{'gpt-6.2-astra':'GPT-6.2 Astra','gpt-6.2-sol':'GPT-6.2 Sol','gpt-6.1-terra':'GPT-6.1 Terra','gpt-6-luna':'GPT-6 Luna'},
    windows:{'gpt-6.2-astra':922000,'gpt-6.2-sol':922000,'gpt-6.1-terra':922000,'gpt-6-luna':922000},window_source:'OpenAI 官方文档最大输入（2026-11-21 核对）'},
  claude:{name:'Claude',url:'https://api.anthropic.com/v1',model:'claude-opus-5-5',protocol:'anthropic',models:['claude-opus-5-5','claude-sonnet-5-5','claude-haiku-5-5'],fixed_url:true,required_key:true,
    names:{'claude-opus-5-5':'Claude Opus 5.5','claude-sonnet-5-5':'Claude Sonnet 5.5','claude-haiku-5-5':'Claude Haiku 5.5'},
    windows:{'claude-opus-5-5':1000000,'claude-sonnet-5-5':1000000,'claude-haiku-5-5':1000000},window_source:'Anthropic 官方文档（2026-11-21 核对）'},
  ollama:{name:'Ollama',url:'http://127.0.0.1:11434/v1',model:'qwen3-vl:4b'},
  compatible:{name:'其他服务',url:'',model:''}};
const saved={provider:'compatible',base_url:'https://x/v1',model:'m',context_window:32768,has_key:true,settings_revision:'r',model_services,model_profiles:{}};
const render=values=>renderToStaticMarkup(React.createElement(ModelSettings,{initial:{...saved,...values},notify(){}}));

test('the service selector lists every backend service, DeepSeek included, with the saved one selected', () => {
  const html=render({});
  const names=[...html.matchAll(/<option value="(deepseek|openai|claude|ollama|compatible)"[^>]*>([^<]+)<\/option>/g)].map(m=>m[2]);
  assert.deepEqual(names,['DeepSeek','OpenAI','Claude','Ollama','其他服务'],'plain service names, no implementation terms (HOF-20261121-012 r1)');
  assert.ok(!/兼容|compatible service/i.test(names.join(' ')));
  assert.match(html,/<option value="compatible" selected="">/);
});

test('choosing DeepSeek fills the official address and default model, drops a key typed for another service', () => {
  const draft=modelServiceDraft(saved,{...saved,api_key:'typed-for-compatible',clear_key:true},'deepseek');
  assert.equal(draft.base_url,'https://api.deepseek.com');
  assert.equal(draft.model,'deepseek-flash','new default (HOF-20261121-009)');
  assert.equal(draft.has_key,false);
  assert.equal(draft.api_key,'');
  assert.equal(draft.clear_key,false);
  const patch=settingsEditSubmission(saved,{...draft,api_key:'k'},MODEL_FIELDS);
  // The compatible service's entered window stays with it; DeepSeek uses its preset (HOF-20261121-009).
  assert.deepEqual(patch.expected_fields,{provider:'compatible',base_url:'https://x/v1',model:'m',context_window:32768});
  assert.equal(patch.context_window,0);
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
  assert.match(configured,/placeholder="留空保留现有密钥"/);
  assert.ok(configured.includes('清除已保存的密钥'));
  assert.match(modelNextStep({provider:'deepseek',base_url:'https://api.deepseek.com',model:'deepseek-chat',model_services,has_key:true,clear_key:true}),/清除/);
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
  assert.match(html,/<label class="field">模型<select><option value="deepseek-flash">DeepSeek Flash · deepseek-flash<\/option><option value="deepseek-v4-pro">DeepSeek Pro · deepseek-v4-pro<\/option><option value="deepseek-chat" selected="">DeepSeek Chat · deepseek-chat<\/option>/);
  assert.match(html,/远程服务，按 API 用量计费；使用官方接口地址，仅接入文本能力。/);
  assert.equal(modelAdvanced({provider:'deepseek',base_url:'https://api.deepseek.com',model_services}).custom.length,0);
  const custom=render({});
  assert.ok(!custom.includes('readOnly'),'a custom service address stays editable');
  assert.ok(!custom.includes('远程服务，按 API 用量计费'));
});

// HOF-20261121-009 r1 (PD-AI-001, PD-NET-004): no character limit; a model window in tokens only where no trusted preset exists.
test('no character limit field; DeepSeek models show their preset window; other models ask for a window in tokens', () => {
  for(const values of [{},{provider:'ollama',base_url:'http://127.0.0.1:11434/v1',model:'qwen3-vl:4b',has_key:false,context_window:0},{provider:'deepseek',base_url:'https://api.deepseek.com',model:'deepseek-chat'}])
    assert.ok(!render(values).includes('上下文上限'),'the character field is gone');
  assert.ok(!MODEL_FIELDS.includes('context_chars')&&MODEL_FIELDS.includes('context_window'));
  const deepseek=render({provider:'deepseek',base_url:'https://api.deepseek.com',model:'deepseek-chat',has_key:true});
  assert.match(deepseek,/模型窗口：131,072 token（DeepSeek 官方文档（2026-11-21 核对））/);
  assert.ok(!deepseek.includes('模型窗口（token）'),'a preset window is not editable');
  assert.deepEqual(modelWindowPreset({provider:'deepseek',model:' deepseek-reasoner ',model_services}),{tokens:131072,source:'DeepSeek 官方文档（2026-11-21 核对）'});
  assert.equal(modelWindowPreset({provider:'deepseek',model:'deepseek-unlisted',model_services}),null);
  const local=render({provider:'ollama',base_url:'http://127.0.0.1:11434/v1',model:'qwen3-vl:4b',has_key:false,context_window:0});
  assert.match(local,/模型窗口（token）<input type="number" min="2048"/);
  assert.match(local,/下一步：填写此模型的模型窗口（token）后保存。/);
  assert.equal(modelNextStep({...saved,context_window:1000}),'下一步：填写此模型的模型窗口（token）后保存。','out of range counts as missing');
  assert.equal(modelNextStep(saved),'');
  const patch=settingsEditSubmission(saved,{...saved,context_window:65536},MODEL_FIELDS);
  assert.deepEqual(patch,{context_window:65536,expected_fields:{context_window:32768}});
});

test('a service keeps its own window when switching away and back', () => {
  const baseline={...saved,model_profiles:{ollama:{base_url:'http://127.0.0.1:11434/v1',model:'qwen3-vl:4b',has_key:false,context_window:8192}}};
  assert.equal(modelServiceDraft(baseline,baseline,'ollama').context_window,8192);
  assert.equal(modelServiceDraft(baseline,baseline,'deepseek').context_window,0);
  assert.deepEqual(settingsEditSubmission(baseline,modelServiceDraft(baseline,modelServiceDraft(baseline,baseline,'ollama'),'compatible'),MODEL_FIELDS),{});
});

// User decision (HOF-20261121-009): the local Ollama window is read from the server; shown with its source, entry optional.
test('the window reported by local Ollama is shown with its source; no manual entry is needed; an entry still overrides', () => {
  const ollama={provider:'ollama',base_url:'http://127.0.0.1:11434/v1',model:'qwen3-vl:4b',has_key:false,context_window:0};
  const status={provider:'ollama',model:'qwen3-vl:4b',base_url:'http://127.0.0.1:11434/v1',tokens:262144,source:'ollama',label:'本机 Ollama 报告（/api/show）'};
  const html=renderToStaticMarkup(React.createElement(ModelSettings,{initial:{...saved,...ollama},initialWindow:status,notify(){}}));
  assert.match(html,/模型窗口：262,144 token（本机 Ollama 报告（\/api\/show））/);
  assert.match(html,/模型窗口（token，可选覆盖）<input[^>]*placeholder="留空使用检测到的窗口"/);
  assert.ok(!html.includes('下一步：填写此模型的模型窗口'),'no manual entry needed');
  assert.match(html,/下一步：确认 Ollama 已运行/);
  assert.equal(detectedWindow({...ollama,model:'other'},status),null,'a draft of another model does not reuse it');
  assert.equal(modelNextStep(ollama,null),'下一步：填写此模型的模型窗口（token）后保存。','unreachable or nothing reported: enter it');
  const flash=render({provider:'deepseek',base_url:'https://api.deepseek.com',model:'deepseek-flash',has_key:true});
  assert.match(flash,/模型窗口：1,048,576 token/);
  const source=readFileSync(new URL('../../web/src/settings/ModelSettings.jsx',import.meta.url),'utf8');
  assert.match(source,/api\('\/ai\/model-window'\)/);
  const en=JSON.parse(readFileSync(new URL('../../web/src/shared/locales/en.json',import.meta.url),'utf8'));
  for(const key of ['模型窗口（token，可选覆盖）','留空使用检测到的窗口','本机 Ollama 报告（/api/show）','提问时向 Ollama 明确设置所需上下文（num_ctx），不超过此窗口；填写后以填写值为准。'])assert.ok(en[key],key);
});

// HOF-20261121-012 r2/r3: OpenAI and Claude have the same setup as DeepSeek: official address preset, a model select, their own key.
test('OpenAI and Claude: preset official address, a model select with short names, their own key, no text-only note', () => {
  for(const [provider,url,model,first] of [['openai','https://api.openai.com/v1','gpt-6.2-astra','GPT-6.2 Astra · gpt-6.2-astra'],['claude','https://api.anthropic.com/v1','claude-opus-5-5','Claude Opus 5.5 · claude-opus-5-5']]){
    const draft=modelServiceDraft(saved,{...saved,api_key:'typed-for-compatible'},provider);
    assert.deepEqual([draft.base_url,draft.model,draft.has_key,draft.api_key],[url,model,false,''],'the key typed for another service is dropped');
    const html=render({provider,base_url:url,model,has_key:false});
    assert.match(html,new RegExp('<label class="field">模型<select><option value="'+model+'" selected="">'+first.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'</option>'));
    assert.match(html,/<input required="" readOnly=""/);
    assert.match(html,/远程服务，按 API 用量计费；使用官方接口地址。/);
    assert.ok(!html.includes('仅接入文本能力'));
    assert.match(html,/尚未保存 API 密钥/);assert.match(html,/下一步：填写 API 密钥后保存。/);
  }
  assert.deepEqual(modelOptions(model_services.openai,'gpt-legacy'),['gpt-legacy','gpt-6.2-astra','gpt-6.2-sol','gpt-6.1-terra','gpt-6-luna'],'a saved model outside the list stays selectable');
  assert.equal(modelOptionLabel(model_services.openai,'gpt-legacy'),'gpt-legacy');
  const stored={...saved,model_profiles:{claude:{base_url:'https://api.anthropic.com/v1',model:'claude-haiku-5-5',has_key:true}}};
  const back=modelServiceDraft(stored,stored,'claude');
  assert.deepEqual([back.model,back.has_key],['claude-haiku-5-5',true],'each service keeps its own model and key state');
});
