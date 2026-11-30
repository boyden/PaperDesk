// HOF-20261121-010 r1 (delete one assistant answer) and HOF-20261121-011 r1-r3 (the AI input box's model picker),
// PD-AI-001: the picker shows the short name in full with an arrow and no label; the menu lists one line per model
// (r4, opening below) and a settings link, and r5 removes every hover/focus hint with the service, model id or address;
// switching keeps the draft, sends nothing and drops an old preview.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';

const require=createRequire(new URL('../../package.json',import.meta.url));
const store={};
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>store[k]??null,setItem:(k,v)=>{store[k]=String(v);}}});
const entry=`export {AiChatMessage} from './reader/AiChatMessage.jsx';export {AiModelPicker,modelMenuPosition} from './reader/AiModelPicker.jsx';export * from './reader/aiModelChoice.js';export {UserRequestPreview} from './translation/UserRequestPreview.jsx';export {setLanguage} from './shared/i18n.js';`;
const built=await build({stdin:{contents:entry,resolveDir:fileURLToPath(new URL('../../web/src/',import.meta.url)),loader:'js'},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty','.jsx':'jsx'},jsx:'transform',logLevel:'silent'});
const mod={exports:{}};Function('require','module','exports',built.outputFiles[0].text)(require,mod,mod.exports);
const {AiChatMessage,AiModelPicker,modelMenuPosition,currentModel,modelChoiceField,modelShortName,previewModelChanged,MODEL_SETTINGS_PATH,UserRequestPreview,setLanguage}=mod.exports;
const en=JSON.parse(readFileSync(new URL('../../web/src/shared/locales/en.json',import.meta.url),'utf8'));
const read=path=>readFileSync(new URL('../../web/src/'+path,import.meta.url),'utf8');

const flash={provider:'deepseek',model:'deepseek-flash',service:'DeepSeek',short:'DeepSeek Flash',host:'api.deepseek.com',local:false,available:true,reason:'',default:true};
const pro={...flash,model:'deepseek-v4-pro',short:'DeepSeek Pro',default:false};
const ollama={provider:'ollama',model:'qwen3-vl:4b',service:'本机 Ollama',short:'Ollama',host:'127.0.0.1',local:true,available:true,reason:'',default:false};
const single={...flash,short:'DeepSeek'};
const picker=props=>renderToStaticMarkup(React.createElement(AiModelPicker,{onChoose(){},...props}));

test('the trigger shows the full short name and an arrow, without a "current model" label (r2/r3)',()=>{
  setLanguage('zh');
  const html=picker({entries:[single]});
  assert.match(html,/<span class="ai-model-name">DeepSeek<\/span>/);
  assert.match(html,/aria-haspopup="menu"/);
  assert.match(html,/lucide-chevron-down/);
  assert.ok(!/当前模型|Current model/.test(html),'no label');
  assert.ok(!/Deep\.\.\.|Deep…/.test(html),'never abbreviated');
  assert.match(html,/aria-label="选择模型：DeepSeek"/,'the accessible name is the visible name (r5: no service, id or address)');
  assert.doesNotMatch(html,/deepseek-flash|api\.deepseek\.com|action-hint/,'a usable model has no hover/focus hint (r5)');
  const css=read('reader/ai-chat.css');
  assert.match(css,/\.ai-model-trigger\{[^}]*white-space:normal/,'long names can reflow instead of overflowing a narrow panel');
  assert.ok(!/\.ai-model-(trigger|name)\{[^}]*text-overflow/.test(css),'the name is never cut with an ellipsis');
  assert.match(css,/\.ai-model-trigger\{[^}]*flex:0 1 auto[^}]*max-width:100%/,'the control stays bounded; text wraps without a smaller font or clipping');
});

test('same-service models have distinct short names; the accessible names carry no service, id or address (r5)',()=>{
  const entries=[flash,pro,ollama];
  assert.deepEqual(entries.map(modelShortName),['DeepSeek Flash','DeepSeek Pro','Ollama']);
  setLanguage('en');
  assert.equal(modelShortName({...ollama,short:'其他服务'}),'Other services');
  assert.match(picker({entries:[single]}),/aria-label="Choose model: DeepSeek"/);
  assert.equal(en['选择模型：{0}'],'Choose model: {0}');
  setLanguage('zh');
});

test('an unusable default shows its real state; no entries offer a reload and settings, never a fake model',()=>{
  const missing={...single,available:false,reason:'尚未配置 API 密钥'};
  const html=picker({entries:[missing]});
  assert.match(html,/class="ai-model-trigger unavailable"/);
  assert.match(html,/尚未配置 API 密钥/);
  assert.equal(currentModel([missing],null),missing);
  assert.deepEqual(modelChoiceField([missing],null),{},'the default sends no choice; the backend refuses with the real reason');
  assert.equal(MODEL_SETTINGS_PATH,'/?view=settings&section=model');
  const menu=read('reader/AiModelPicker.jsx');
  assert.match(menu,/role="menuitemradio" aria-checked=\{checked\} disabled=\{!entry\.available\}/);
  assert.match(menu,/<a role="menuitem" className="ai-model-settings" href=\{MODEL_SETTINGS_PATH\} target="_blank"/);
  // r5: one line per model, no hover/focus hint on an option; its accessible name is that line, plus the reason when unusable.
  assert.match(menu,/return <button key=\{[^}]+\} type="button" role="menuitemradio"[^>]*aria-label=\{entry\.available\?name:name\+'（'\+tr\(entry\.reason\)\+'）'\}/);
  assert.match(menu,/<span className="ai-model-item">\{name\}<\/span>/);
  assert.doesNotMatch(menu,/modelIdentity|label=\{full\}/,'no identity hint anywhere in the picker');
  assert.match(html,/aria-label="选择模型：DeepSeek（尚未配置 API 密钥）"/,'a real problem is still explained');
  assert.doesNotMatch(menu,/<small>\{modelIdentity|<small className="ai-model-reason"/,'no standing second line');
});

test('an explicit choice keeps its identity when unavailable or removed, while a new reader uses its default',()=>{
  const entries=[flash,pro,ollama];
  assert.deepEqual(modelChoiceField(entries,null),{});
  assert.deepEqual(modelChoiceField(entries,{provider:'ollama',model:'qwen3-vl:4b'}),{model_choice:{provider:'ollama',model:'qwen3-vl:4b',effort:''}});
  assert.deepEqual(modelChoiceField(entries,{provider:'compatible',model:'gone'}),{model_choice:{provider:'compatible',model:'gone',effort:''}},'a removed choice never becomes an unnamed default request');
  assert.deepEqual(modelChoiceField([flash,{...pro,available:false}],{provider:'deepseek',model:'deepseek-v4-pro'}),{model_choice:{provider:'deepseek',model:'deepseek-v4-pro',effort:''}});
  const disabled={...pro,available:false,reason:'尚未配置 API 密钥'};
  assert.equal(currentModel([flash,disabled],{provider:pro.provider,model:pro.model}),disabled);
  const missing=currentModel([flash],{provider:pro.provider,model:pro.model,short:pro.short});
  assert.equal(missing.available,false);assert.equal(missing.short,pro.short);assert.equal(missing.model,pro.model);
  assert.match(missing.reason,/所选模型已不在/);
  assert.match(picker({entries:[flash],choice:{provider:pro.provider,model:pro.model,short:pro.short}}),/DeepSeek Pro/);
  assert.doesNotMatch(picker({entries:[flash],choice:{provider:pro.provider,model:pro.model,short:pro.short}}),/ai-model-name">DeepSeek Flash/);
  assert.equal(previewModelChanged({model_choice:{provider:'deepseek',model:'deepseek-flash'}},entries,{provider:'ollama',model:'qwen3-vl:4b'}),true);
  assert.equal(previewModelChanged({model_choice:{provider:'deepseek',model:'deepseek-flash'}},entries,null),false);
  assert.equal(previewModelChanged({engine:'translation'},entries,{provider:'ollama',model:'qwen3-vl:4b'}),false,'a translation preview is not the picker\'s');
});

test('switching keeps the draft, sends nothing, drops a question preview; translation never carries the choice',()=>{
  const page=read('reader/ReaderPage.jsx');
  const choose=page.match(/function chooseModel\(choice\)\{([^\n]*)\}/)[1];
  assert.match(choose,/setModelChoice\(choice\)/);
  assert.match(choose,/setRequestPreview\(current=>current\?\.model_choice\?null:current\)/);
  assert.ok(!/setQuestion|api\(|fetch\(/.test(choose),'no draft change and no request');
  assert.match(page,/task=mode\.startsWith\('translate'\)\|\|mode==='dictionary'/);
  assert.match(page,/\.\.\.\(task\?\{\}:modelChoiceField\(aiModels,modelChoice\)\)/);
  assert.match(page,/useState\(null\),aiModels=readerSettings\?\.ai_models\|\|\[\]/,'kept in memory: reopening the reader returns to the default');
  assert.ok(!/localStorage[^\n]*modelChoice|modelChoice[^\n]*localStorage/.test(page));
  assert.match(page,/<AiModelPicker entries=\{aiModels\}/);
  assert.ok(!page.includes('基于本文 · 可核对原文'),'the persistent hint is replaced');
  assert.ok(!('基于本文 · 可核对原文' in en));
});

// HOF-20261122-012 (PD-NET-003): a suggested question and a 精读十问 question go through the same `ask` as a typed
// question, as mode 'chat', so the request carries the picked model and its service is the one the picker shows.
test('suggested and deep-reading questions are sent with the picked model, like a typed question',()=>{
  const page=read('reader/ReaderPage.jsx'),tools=read('reader/ReaderTools.jsx');
  assert.match(page,/<AiSuggestions [^\n]*? ask=\{\(mode,q,text\)=>ask\(mode,q,text,null,null,null,null,null\)\} busy=\{aiBusy\}\/>/,'the suggestions use the same send path without draft images');
  const suggestion=tools.match(/AI_SUGGESTED_QUESTIONS\.map\(q=>[^\n]*?onClick=\{\(\)=>([^}]*)\}/)[1];
  assert.equal(suggestion,"ask('chat',tr(q.question),'')");
  assert.match(tools,/onClick=\{\(\)=>ask\('chat',questions\[active\],''\)\}/,'精读十问 asks as chat too');
  const body=page.match(/const body=\{([^\n]*)\};/)[1];
  assert.match(body,/\.\.\.\(task\?\{\}:modelChoiceField\(aiModels,modelChoice\)\)/,'every chat question names the picked model');
  // The field the request carries is the entry the picker shows (currentModel), never another service.
  const entries=[flash,pro,ollama];
  for(const choice of [null,{provider:'deepseek',model:'deepseek-v4-pro'},{provider:'ollama',model:'qwen3-vl:4b'}]){
    const shown=currentModel(entries,choice),field=modelChoiceField(entries,choice);
    const {effort,...named}=field.model_choice||{provider:flash.provider,model:flash.model};
    assert.deepEqual(named,{provider:shown.provider,model:shown.model});
  }
});

test('menu placement (r4): below the button when it fits, above only when below lacks room, else scrolls inside the viewport',()=>{
  assert.deepEqual(modelMenuPosition({left:40,top:400,bottom:428},{width:240,height:160},{width:1200,height:800}),{left:40,top:432,maxWidth:1184,maxHeight:null},'below first');
  assert.deepEqual(modelMenuPosition({left:40,top:700,bottom:728},{width:240,height:160},{width:1200,height:800}),{left:40,top:536,maxWidth:1184,maxHeight:null},'above when below has no room');
  const narrow=modelMenuPosition({left:250,top:120,bottom:148},{width:240,height:160},{width:300,height:700});
  assert.equal(narrow.left,52);assert.equal(narrow.top,152);assert.equal(narrow.maxHeight,null);
  const cramped=modelMenuPosition({left:10,top:150,bottom:178},{width:200,height:400},{width:320,height:420});
  assert.equal(cramped.top,182);assert.equal(cramped.maxHeight,230,'the larger side, scrolling, with every item reachable');
  const low=modelMenuPosition({left:10,top:300,bottom:328},{width:200,height:400},{width:320,height:420});
  assert.equal(low.maxHeight,288);assert.equal(low.top,8,'above, from the top margin, when that side is larger');
  const css=read('reader/ai-chat.css');
  assert.match(css,/\.ai-model-menu \[role=menuitemradio\],\.ai-model-menu>a\{[^}]*font-size:var\(--ui-font-dense,13px\)[^}]*height:auto;white-space:normal[^}]*min-height:var\(--ui-control-height,32px\)[^}]*overflow-wrap:anywhere/,'normal readable rows grow for long names; actual placement and every action remain reachable');
});

test('each saved message has a delete control with an accessible name; questions keep their compact bubble',()=>{
  setLanguage('zh');
  const answer=renderToStaticMarkup(React.createElement(AiChatMessage,{message:{id:'a1',role:'assistant',content:'x'},onSave(){},onDelete:async()=>{}},React.createElement('div',{className:'markdown'},'Long answer')));
  const head=answer.indexOf('chat-message-head'),button=answer.indexOf('chat-delete'),body=answer.indexOf('Long answer');
  assert.ok(head>=0&&button>head&&button<body,'the delete control sits above the answer text');
  assert.match(answer,/aria-label="删除这条回答"/);
  assert.match(answer,/存为笔记/);
  const question=renderToStaticMarkup(React.createElement(AiChatMessage,{message:{id:'q1',role:'user',content:'Q'},onDelete:async()=>{}},null));
  assert.match(question,/aria-label="删除这个问题"/);assert.doesNotMatch(question,/chat-message-head/);
  setLanguage('en');
  assert.match(renderToStaticMarkup(React.createElement(AiChatMessage,{message:{id:'a1',role:'assistant',content:'x'},onDelete:async()=>{}},null)),/aria-label="Delete this answer"/);
  setLanguage('zh');
  const css=read('reader/ai-chat.css');
  assert.match(css,/\.chat-message:hover \.chat-delete,\.chat-message:focus-within \.chat-delete/,'hover or keyboard focus shows it');
  assert.match(css,/@media \(hover:none\)\{\.chat-delete\{opacity:1\}\}/,'always visible on touch');
  assert.match(css,/\.chat-delete\{width:28px;height:28px/);
});

test('delete asks first, deletes only through the endpoint, keeps the answer on failure with a retry',()=>{
  const source=read('reader/AiChatMessage.jsx');
  assert.match(source,/onClick=\{\(\)=>confirming\?cancel\(\):setConfirming\(true\)\}/,'the first click only asks');
  assert.match(source,/只删除这条回答？问题、其他回答和已存笔记保留。/);
  assert.match(source,/catch\(e\)\{setError\(e\?\.message\|\|tr\('删除失败'\)\);setDeleting\(false\);\}/);
  assert.match(source,/\{error\?tr\('重试'\):tr\('删除'\)\}/);
  assert.match(source,/event\.key==='Escape'/);
  const page=read('reader/ReaderPage.jsx');
  assert.match(page,/api\('\/papers\/'\+p\.id\+'\/chats\/'\+encodeURIComponent\(id\),\{method:'DELETE'\}\)/);
  assert.match(page,/const stale=requestPreview\?\.history\?\.some\(h=>h\.id===id&&h\.selected\);\s*if\(stale\)setRequestPreview\(null\);/);
  for(const key of ['删除这条回答','只删除这条回答？问题、其他回答和已存笔记保留。','删除失败，回答仍保留：','已删除这条回答','已删除这条回答；包含它的预览已失效，请重新预览','选择模型','管理模型…','正在读取模型…','还没有可用的模型','尚未配置 API 密钥','需要在设置中填写模型窗口','其他服务'])
    assert.ok(en[key],'English for '+key);
});

test('the send preview names the actual service, model id and destination domain',()=>{
  const preview={engine:'ai',mode:'chat',remote:true,token:'t',model_choice:{provider:'deepseek',model:'deepseek-v4-pro'},
    review:{complete:true,kind:'chat',service:'AI 阅读助手',provider_name:'DeepSeek',host:'api.deepseek.com',model:'deepseek-v4-pro',billing:true,sections:[{label:'这次的问题',text:'任务：Q',images:[]}]}};
  const html=renderToStaticMarkup(React.createElement(UserRequestPreview,{preview,onSend(){},onClose(){}}));
  assert.match(html,/DeepSeek<span> · deepseek-v4-pro<\/span><small>api\.deepseek\.com<\/small>/);
});
