// PD-NET-003 推理强度 (HOF-20261122-017/018/019): the input box's "模型 · 强度" menu with a reader-local level per model,
// the settings effort select saved with the one Save, and the model list that is never filtered by the current value
// and refreshed only on click.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {settingsEditSubmission} from '../../web/src/shared/settingsEditModel.js';

const require=createRequire(new URL('../../package.json',import.meta.url));
const store={};
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>store[k]??null,setItem:(k,v)=>{store[k]=String(v);}}});
const entry=`export {AiModelPicker} from './reader/AiModelPicker.jsx';export * from './reader/aiModelChoice.js';export {ModelSettings,MODEL_FIELDS,modelServiceDraft,modelDraft,modelEfforts,effortOptions,modelGroups,aiSettingsSubmission} from './settings/ModelSettings.jsx';export {setLanguage} from './shared/i18n.js';`;
const built=await build({stdin:{contents:entry,resolveDir:fileURLToPath(new URL('../../web/src/',import.meta.url)),loader:'js'},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty','.jsx':'jsx'},jsx:'transform',logLevel:'silent'});
const mod={exports:{}};Function('require','module','exports',built.outputFiles[0].text)(require,mod,mod.exports);
const {AiModelPicker,currentEffort,chooseModelEntry,chooseEffort,modelChoiceField,modelMenuLabel,previewModelChanged,effortLabel,
  ModelSettings,MODEL_FIELDS,modelServiceDraft,modelDraft,modelEfforts,effortOptions,modelGroups,aiSettingsSubmission,setLanguage}=mod.exports;
const en=JSON.parse(readFileSync(new URL('../../web/src/shared/locales/en.json',import.meta.url),'utf8'));
const read=path=>readFileSync(new URL('../../web/src/'+path,import.meta.url),'utf8');

const OPENAI_LEVELS=['none','low','medium','high','xhigh','max'];
const terra={provider:'openai',model:'gpt-6.1-terra',service:'OpenAI',short:'GPT-6.1 Terra',available:true,reason:'',default:true,efforts:OPENAI_LEVELS,effort:'medium'};
const astra={...terra,model:'gpt-6.2-astra',short:'GPT-6.2 Astra',default:false,efforts:['low','medium','high'],effort:''};
const ollama={provider:'ollama',model:'qwen3-vl:4b',service:'本机 Ollama',short:'Ollama',available:true,reason:'',default:false,efforts:[],effort:''};
const entries=[terra,astra,ollama];

test('the button reads "模型 · 强度"; a model without levels or at the service default shows its name only',()=>{
  assert.equal(modelMenuLabel(terra,null),'GPT-6.1 Terra · Medium');
  assert.equal(modelMenuLabel(astra,null),'GPT-6.2 Astra','service default (HOF-20261123-003): no "· 默认"');
  assert.equal(modelMenuLabel(astra,chooseEffort(null,astra,'high')),'GPT-6.2 Astra · High');
  assert.equal(modelMenuLabel(ollama,null),'Ollama');
  const html=renderToStaticMarkup(React.createElement(AiModelPicker,{entries,choice:null,onChoose(){}}));
  assert.match(html,/<span class="ai-model-name">GPT-6\.1 Terra · Medium<\/span>/);
  assert.ok(!/推理强度说明|费用|cost/i.test(html),'no explanation text');
  assert.equal(effortLabel('xhigh'),'Extra High');
  assert.equal(effortLabel('none'),'不推理');
  setLanguage('en');
  try{assert.equal(modelMenuLabel(astra,null),'GPT-6.2 Astra');assert.equal(modelMenuLabel(terra,chooseEffort(null,terra,'none')),'GPT-6.1 Terra · No reasoning');}
  finally{setLanguage('zh');}
});

test('a level is remembered per model for this reader only and sent with the question',()=>{
  let choice=chooseEffort(null,terra,'high');
  assert.equal(currentEffort(terra,choice),'high');
  assert.deepEqual(modelChoiceField(entries,choice),{model_choice:{provider:'openai',model:'gpt-6.1-terra',effort:'high'}});
  choice=chooseModelEntry(choice,astra);
  assert.equal(currentEffort(astra,choice),'','another model starts at its own level');
  assert.deepEqual(modelChoiceField(entries,choice),{model_choice:{provider:'openai',model:'gpt-6.2-astra',effort:''}});
  choice=chooseModelEntry(choice,terra);
  assert.equal(currentEffort(terra,choice),'high','returning keeps the level picked for that model');
  // Back to the saved model at its saved level: the explicit identity still prevents later default switching.
  assert.deepEqual(modelChoiceField(entries,chooseEffort(choice,terra,'medium')),{model_choice:{provider:terra.provider,model:terra.model,effort:'medium'}},'an explicit same-default choice remains bound to its identity');
  // A level the model does not document is never used.
  assert.equal(currentEffort(astra,chooseEffort(null,astra,'none')),'');
  assert.equal(modelChoiceField(entries,chooseModelEntry(null,ollama)).model_choice.effort,'');
  // A prepared preview made at another level is previewed again.
  assert.equal(previewModelChanged({model_choice:{provider:'openai',model:'gpt-6.1-terra',effort:'medium'}},entries,chooseEffort(null,terra,'low')),true);
  assert.equal(previewModelChanged({model_choice:{provider:'openai',model:'gpt-6.1-terra',effort:'medium'}},entries,null),false);
});

test('the reader keeps the choice in memory, picks send nothing, and the menu shows one level row',()=>{
  const page=read('reader/ReaderPage.jsx'),picker=read('reader/AiModelPicker.jsx');
  assert.match(page,/const \[modelChoice,setModelChoice\]=useState\(null\)/);
  assert.ok(!/localStorage[^\n]*modelChoice|modelChoice[^\n]*localStorage/.test(page),'not saved: reopening returns to the settings default');
  assert.match(picker,/role="group" aria-label=\{tr\('推理强度'\)\} className="ai-effort-row"/);
  assert.match(picker,/levels=current\?\.available&&current\.efforts\?\.length\?current\.efforts:\[\]/);
  assert.ok(!/api\(|fetch\(/.test(picker),'choosing a model or level sends no request');
});

// Settings → AI 模型.
const model_services={
  deepseek:{name:'DeepSeek',url:'https://api.deepseek.com',model:'deepseek-flash',models:['deepseek-flash','deepseek-v4-pro','deepseek-chat','deepseek-reasoner'],fixed_url:true,required_key:true,
    names:{'deepseek-flash':'DeepSeek Flash','deepseek-v4-pro':'DeepSeek Pro'},windows:{'deepseek-flash':1048576},efforts:{'deepseek-flash':['none','low','high','max'],'deepseek-v4-pro':['none','low','high','max']},effort:'high',list_models:'/models'},
  openai:{name:'OpenAI',url:'https://api.openai.com/v1',model:'gpt-6.1-terra',models:['gpt-6.2-astra','gpt-6.2-sol','gpt-6.1-terra','gpt-6-luna'],fixed_url:true,required_key:true,
    names:{'gpt-6.2-astra':'GPT-6.2 Astra','gpt-6.2-sol':'GPT-6.2 Sol','gpt-6.1-terra':'GPT-6.1 Terra','gpt-6-luna':'GPT-6 Luna'},windows:{'gpt-6.1-terra':922000,'gpt-6.2-astra':922000},
    efforts:{'gpt-6.1-terra':OPENAI_LEVELS,'gpt-6-luna':OPENAI_LEVELS,'gpt-6.2-astra':['low','medium','high'],'gpt-6.2-sol':['low','medium','high']},effort:'medium',list_models:'/models'},
  claude:{name:'Claude',url:'https://api.anthropic.com/v1',model:'claude-sonnet-5-5',models:['claude-opus-5-5','claude-sonnet-5-5','claude-haiku-5-5'],fixed_url:true,required_key:true,
    efforts:{'claude-sonnet-5-5':['low','medium','high','xhigh','max']},effort:'medium',list_models:'/models'},
  ollama:{name:'Ollama',url:'http://127.0.0.1:11434/v1',model:'qwen3-vl:4b'},
  compatible:{name:'其他服务',url:'',model:''}};
const saved={provider:'openai',base_url:'https://api.openai.com/v1',model:'gpt-6.2-astra',context_window:0,reasoning_effort:'',has_key:true,settings_revision:'r',model_services,
  model_profiles:{deepseek:{base_url:'https://api.deepseek.com',model:'deepseek-flash',has_key:true,reasoning_effort:'max'}}};
const render=values=>renderToStaticMarkup(React.createElement(ModelSettings,{initial:{...saved,...values},notify(){}}));

test('HOF-20261122-017: the model select lists every offered model whatever the current value, plus a custom ID',()=>{
  const html=render({});
  const options=[...html.matchAll(/<option value="([^"]*)"/g)].map(m=>m[1]).filter(v=>v.startsWith('gpt-'));
  assert.deepEqual(options,['gpt-6.2-astra','gpt-6.2-sol','gpt-6.1-terra','gpt-6-luna'],'not just the current gpt-6.2-astra');
  assert.match(html,/<option value="\x00custom">自定义模型 ID…<\/option>/);
  assert.ok(!/<datalist/.test(html));
  // A service without presets types its model in a field without the browser's history list.
  const typed=render({provider:'compatible',base_url:'https://x/v1',model:'m'});
  assert.match(typed,/<input required="" autoComplete="off" spellCheck="false" value="m"\/>/);
  assert.ok(!typed.includes('刷新模型列表'),'no documented list for other services');
});

test('refreshing is explicit: one button for DeepSeek/OpenAI/Claude, no request on load, account models after presets',()=>{
  assert.match(render({}),/刷新模型列表<\/button>/);
  const source=read('settings/ModelSettings.jsx');
  assert.equal((source.match(/api\('\/ai\/models\/refresh'/g)||[]).length,1);
  assert.match(source,/async function refreshModels\(\)\{[\s\S]*?if\(!s\.has_key\)/,'no saved key: no request');
  assert.ok(!/useEffect\([^\n]*refreshModels/.test(source),'never automatic');
  const refreshed={models:[{id:'gpt-6.2-astra',preset:true,account:true},{id:'gpt-6.2-sol',preset:true,account:false},{id:'gpt-6.1-terra',preset:true,account:true},
    {id:'gpt-6-luna',preset:true,account:false},{id:'gpt-5.5',name:'gpt-5.5',preset:false,account:true}]};
  const groups=modelGroups(model_services.openai,'gpt-6.2-astra',refreshed);
  assert.deepEqual(groups.presets,['gpt-6.2-astra','gpt-6.2-sol','gpt-6.1-terra','gpt-6-luna']);
  assert.deepEqual(groups.account,['gpt-5.5']);
  assert.deepEqual(groups.missing,['gpt-6.2-sol','gpt-6-luna']);
  assert.deepEqual(modelGroups(model_services.openai,'gpt-legacy',null).presets[0],'gpt-legacy','the current value is kept');
});

test('the effort select offers the model\'s documented levels and "服务默认", saved with the one Save',()=>{
  const html=render({model:'gpt-6.1-terra',reasoning_effort:'medium'});
  const select=html.match(/推理强度<select>([\s\S]*?)<\/select>/)[1];
  assert.deepEqual([...select.matchAll(/<option value="([^"]*)"/g)].map(m=>m[1]),['','none','low','medium','high','xhigh','max']);
  assert.match(select,/<option value="">服务默认<\/option>/);
  assert.match(select,/<option value="medium" selected="">Medium<\/option>/);
  assert.ok(!render({provider:'ollama',base_url:'http://127.0.0.1:11434/v1',model:'qwen3-vl:4b'}).includes('推理强度'),'no control: nothing shown');
  assert.deepEqual(effortOptions(model_services.openai,'gpt-custom','high'),['','high'],'an unknown saved value is shown, not replaced');
  assert.ok(MODEL_FIELDS.includes('reasoning_effort'));
  const patch=aiSettingsSubmission(saved,{...saved,reasoning_effort:'high'});
  assert.deepEqual(patch,{reasoning_effort:'high',expected_fields:{reasoning_effort:''}});
});

test('changing model or service keeps a valid level, drops an unsupported one, and first picks use the preset',()=>{
  const terraMax={...saved,model:'gpt-6.1-terra',reasoning_effort:'max'};
  assert.equal(modelDraft(terraMax,'gpt-6.2-astra').reasoning_effort,'','Astra has no Max');
  assert.equal(modelDraft({...terraMax,reasoning_effort:'low'},'gpt-6.2-astra').reasoning_effort,'low');
  assert.deepEqual(modelEfforts(model_services.deepseek,'deepseek-chat'),[]);
  const claude=modelServiceDraft(saved,saved,'claude');
  assert.deepEqual([claude.model,claude.reasoning_effort],['claude-sonnet-5-5','medium']);
  const deepseek=modelServiceDraft(saved,saved,'deepseek');
  assert.deepEqual([deepseek.model,deepseek.reasoning_effort],['deepseek-flash','max'],'a stored service keeps its own level');
  const back=modelServiceDraft(saved,deepseek,'openai');
  assert.deepEqual(settingsEditSubmission(saved,back,MODEL_FIELDS),{},'switching away and back is not an edit');
});

test('every new label has its English name',()=>{
  for(const key of ['默认','不推理','推理强度','服务默认','常用模型','账户中的其他模型','（账户未列出）','自定义模型 ID…','从列表选择','刷新模型列表','刷新失败',
    '请先填写并保存 API 密钥，再刷新模型列表。','已读取账户中的 {0} 个模型','账户没有返回模型，列表未改变。'])assert.ok(key in en,key);
});

// HOF-20261123-003: the reader's level row has no "默认"/"Default" item; a service-default model checks no level.
// The open menu is rendered from the same bundle with the menu's `open` state true and the portal inlined.
const openPicker=(()=>{
  let n=0;
  const react={...React,useState:init=>(n++%2===0?[true,()=>{}]:React.useState(init))};
  const module={exports:{}};
  Function('require','module','exports',built.outputFiles[0].text)(name=>name==='react'?react:name==='react-dom'?{createPortal:node=>node}:require(name),module,module.exports);
  return props=>{
    const had=Object.getOwnPropertyDescriptor(globalThis,'document');
    if(!had)Object.defineProperty(globalThis,'document',{configurable:true,value:{body:{}}});
    try{n=0;return renderToStaticMarkup(React.createElement(module.exports.AiModelPicker,{onChoose(){},...props}));}
    finally{if(!had)delete globalThis.document;}
  };
})();
const levelRow=html=>{
  const row=html.match(/<div role="group" aria-label="推理强度" class="ai-effort-row">([\s\S]*?)<\/div>/);
  return row?[...row[1].matchAll(/<button[^>]*aria-checked="(true|false)"[^>]*>([^<]*)<\/button>/g)].map(m=>[m[2],m[1]==='true']):null;
};

test('HOF-20261123-003: the level row lists only the model\'s explicit levels; No reasoning stays one of them',()=>{
  const source=read('reader/AiModelPicker.jsx');
  assert.ok(!/\['',\.\.\.current\.efforts\]|key=\{effort\|\|'default'\}/.test(source),'no empty "Default" item');
  assert.deepEqual(currentEffort(astra,null),'','stored empty level: service default');
  assert.deepEqual(modelChoiceField(entries,chooseModelEntry(null,astra)),{model_choice:{provider:'openai',model:'gpt-6.2-astra',effort:''}},
    'switching to a service-default model sends no level');
  // A stored empty (or unknown) level of the saved model: the request is the saved settings, unchanged.
  const savedDefault={...terra,effort:''},list=[savedDefault,astra];
  assert.deepEqual(modelChoiceField(list,null),{});
  assert.equal(currentEffort({...terra,effort:'ultra'},null),'','an unknown stored level is not shown as a level');
  // Only a picked level is sent.
  assert.deepEqual(modelChoiceField(list,chooseEffort(null,savedDefault,'none')),{model_choice:{provider:'openai',model:'gpt-6.1-terra',effort:'none'}});
  assert.deepEqual(modelChoiceField(list,chooseEffort(null,astra,'high')),{model_choice:{provider:'openai',model:'gpt-6.2-astra',effort:'high'}});
  // The open menu: explicit levels only, none checked for the service default, the picked or stored one checked.
  assert.deepEqual(levelRow(openPicker({entries:[{...terra,effort:''},astra],choice:null})),
    [['不推理',false],['Low',false],['Medium',false],['High',false],['Extra High',false],['Max',false]]);
  assert.deepEqual(levelRow(openPicker({entries,choice:null})).filter(([,on])=>on),[['Medium',true]]);
  assert.deepEqual(levelRow(openPicker({entries,choice:chooseModelEntry(null,astra)})),[['Low',false],['Medium',false],['High',false]],
    'Astra documents no "none": no No reasoning, and no Default');
  assert.equal(levelRow(openPicker({entries,choice:chooseModelEntry(null,ollama)})),null,'a model without levels has no row');
  const open=openPicker({entries:[{...terra,effort:''},astra],choice:null});
  assert.ok(!/>默认<|>Default</.test(open),'no Default item anywhere in the menu');
  assert.match(open,/<span class="ai-model-name">GPT-6\.1 Terra<\/span>/);
});
