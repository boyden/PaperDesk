// HOF-20261121-013 r2 (PD-AI-001 发送反馈): a valid question shows at once and the input clears; the answer waits after
// it; the draft stays on a failed plan or an over-budget scope; a failed send keeps the question with retry/edit; an
// uncertain timeout is said honestly and never resent by itself; a newer draft is never overwritten; the saved copy
// replaces the temporary one; one send at a time.
// HOF-20261121-014 r1 (PD-AI-001 回答信息): one model · scope line under each answer, for new and old footers.
// HOF-20261121-015 r1 (PD-AI-008): the chosen deep-reading question is shown once.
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
const entry=`export {AiChatMessage,AiPendingQuestion} from './reader/AiChatMessage.jsx';export * from './reader/aiAnswerFooter.js';export * from './reader/aiPendingAsk.js';export {DeepReading} from './reader/ReaderTools.jsx';export {setLanguage} from './shared/i18n.js';`;
const built=await build({stdin:{contents:entry,resolveDir:fileURLToPath(new URL('../../web/src/',import.meta.url)),loader:'js'},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty','.jsx':'jsx'},jsx:'transform',logLevel:'silent'});
const mod={exports:{}};Function('require','module','exports',built.outputFiles[0].text)(require,mod,mod.exports);
const {AiChatMessage,AiPendingQuestion,answerFooter,answerNoteContent,pendingAsk,askFailure,reconcilePending,clearSentDraft,DeepReading,setLanguage}=mod.exports;
const en=JSON.parse(readFileSync(new URL('../../web/src/shared/locales/en.json',import.meta.url),'utf8'));
const read=path=>readFileSync(new URL('../../web/src/'+path,import.meta.url),'utf8');
const render=(Component,props,children)=>renderToStaticMarkup(React.createElement(Component,props,children));
const entries=[{provider:'deepseek',model:'deepseek-flash',service:'DeepSeek',short:'DeepSeek Flash'},{provider:'deepseek',model:'deepseek-v4-pro',service:'DeepSeek',short:'DeepSeek Pro'},{provider:'ollama',model:'qwen3-vl:4b',service:'本机 Ollama',short:'Ollama'}];

test('a new answer footer becomes one unlabeled line; the body keeps the model\'s own quoted lines',()=>{
  const content='答案正文\n\n> 模型自己的引用\n\n> 回答依据：DeepSeek Flash · 全文 45/45 页';
  assert.deepEqual(answerFooter(content,entries),{body:'答案正文\n\n> 模型自己的引用',meta:'DeepSeek Flash · 全文 45/45 页',details:''});
  assert.deepEqual(answerFooter('只有正文\n\n> 普通引用'),{body:'只有正文\n\n> 普通引用',meta:'',details:''});
  assert.deepEqual(answerFooter('正文\n\n> 回答依据：qwen3-vl:4b · 第 3–5 页（2/45 页，第 4 页无可提取文字）'),{body:'正文',meta:'qwen3-vl:4b · 第 3–5 页（2/45 页，第 4 页无可提取文字）',details:''});
});
test('an old two-line footer is shown as the same single line, without labels, and stored text is untouched',()=>{
  const old='旧答案\n\n> 回答模型：DeepSeek · deepseek-flash\n>\n> 依据范围：已发送全文 45/45 页';
  const frozen=Object.freeze({content:old});
  assert.deepEqual(answerFooter(frozen.content,entries),{body:'旧答案',meta:'DeepSeek Flash · 全文 45/45 页',details:''});
  assert.equal(frozen.content,old);
  assert.equal(answerFooter('旧\n\n> 回答模型：本机 Ollama · qwen3-vl:4b\n>\n> 依据范围：已发送 3/6 页；第 4 页无可提取文字，未计为已发送',entries).meta,'qwen3-vl:4b · 已发送 3/6 页；第 4 页无可提取文字，未计为已发送','partial scope and missing pages stay as recorded; a service-only short name is replaced by the real model');
  assert.equal(answerFooter('旧\n\n> 回答模型：OpenAI · gpt-unknown').meta,'gpt-unknown');
  assert.equal(answerFooter('旧\n\n> 依据范围：已发送全文 6/6 页').meta,'全文 6/6 页');
  assert.equal(answerNoteContent(old,entries),'旧答案\n\n> DeepSeek Flash · 全文 45/45 页','a saved note keeps one provenance line');
  assert.equal(answerNoteContent('无页脚'),'无页脚');
});
test('the answer card shows the meta once, below the answer, and never the old labels',()=>{
  setLanguage('zh');
  const html=render(AiChatMessage,{message:{id:'a',role:'assistant',content:'x'},meta:'DeepSeek Flash · 全文 45/45 页',onSave(){},onDelete(){}},React.createElement('div',{className:'markdown'},'答案'));
  assert.match(html,/<div class="markdown">答案<\/div><p class="chat-answer-meta">DeepSeek Flash · 全文 45\/45 页<\/p><button[^>]*class="chat-save"/);
  assert.equal((html.match(/chat-answer-meta/g)||[]).length,1);assert.doesNotMatch(html,/回答模型|依据范围|回答依据/);
  assert.doesNotMatch(render(AiChatMessage,{message:{id:'q',role:'user',content:'x'},meta:'ignored'}),/chat-answer-meta/);
  const css=read('reader/ai-chat.css');assert.match(css,/\.chat-answer-meta\{[^}]*overflow-wrap:anywhere/,'wraps in a narrow panel instead of being cut');
  assert.doesNotMatch(css,/\.chat-answer-meta\{[^}]*(text-overflow|nowrap)/);
  const page=read('reader/ReaderPage.jsx');
  assert.match(page,/meta=\{shown\.meta\}/);assert.match(page,/<Markdown text=\{shown\.body\} \/>/);
  assert.match(page,/content: answerNoteContent\(m\.content,aiModels\)/);
});

test('the temporary question is replaced by its saved copy only, newest first, never twice',()=>{
  const first=pendingAsk({question:' 问题 A ',body:{page:1},knownIds:['old']});
  assert.equal(first.question,'问题 A');assert.equal(first.status,'preparing','shown before its plan (HOF-20261122-001)');
  assert.equal(reconcilePending([first],[{id:'old',role:'user',content:'问题 A'}]).length,1,'an earlier identical question is not this one');
  assert.deepEqual(reconcilePending([first],[{id:'old',role:'user',content:'问题 A'},{id:'new',role:'user',content:'问题 A'},{id:'ans',role:'assistant',content:'答'}]),[]);
  const failed={...pendingAsk({question:'同一问题',body:{},knownIds:[]}),status:'failed'},again=pendingAsk({question:'同一问题',body:{},knownIds:[]});
  assert.deepEqual(reconcilePending([failed,again],[{id:'s1',role:'user',content:'同一问题'}]),[failed],'one saved copy replaces only the newest');
  const list=[first];assert.equal(reconcilePending(list,[]),list,'unchanged list keeps its identity');
});
test('the input clears only while it still holds the sent text',()=>{
  assert.equal(clearSentDraft('问题 A','问题 A'),'');
  assert.equal(clearSentDraft('后来输入的新草稿','问题 A'),'后来输入的新草稿');
});
test('a timeout or a lost connection is uncertain and never called unsent; other failures keep the reason',()=>{
  setLanguage('zh');
  const timeout=askFailure(Object.assign(new Error('DeepSeek 响应超时（等待 60 秒）；可缩小范围或更换模型，未自动重发。'),{status:504}));
  assert.equal(timeout.status,'uncertain');assert.match(timeout.error,/服务可能已收到这个问题；未自动重发。/);
  assert.equal(askFailure(new TypeError('Failed to fetch')).status,'uncertain');
  const refused=askFailure(Object.assign(new Error('模型服务返回 HTTP 401'),{status:502}));
  assert.deepEqual(refused,{status:'failed',error:'模型服务返回 HTTP 401'});
  for(const key of ['服务可能已收到这个问题；未自动重发。','连接中断，无法确认模型是否已收到这个问题；未自动重发。','再次发送','移除','所选内容：'])assert.ok(en[key],key);
});
test('a pending question shows as its own message; a failure keeps the text with retry, edit and remove',()=>{
  setLanguage('zh');
  const item=pendingAsk({question:'方法是什么？',selection:'Selected text',body:{page:2}});
  const sending=render(AiPendingQuestion,{item});
  assert.match(sending,/class="chat-message user chat-pending" data-status="preparing" aria-label="你的问题"><p class="chat-pending-selection">所选内容：Selected text<\/p>方法是什么？<\/div>/,'no heading row in the bubble');
  assert.match(sending,/role="status">.*<span>准备中…<\/span><\/div>$/,'the state follows the question');
  assert.doesNotMatch(sending,/role="alert"|重试|取消/,'no cancel while only planning');
  const failed=render(AiPendingQuestion,{item:{...item,status:'failed',error:'模型服务返回 HTTP 401'}});
  assert.match(failed,/role="alert"><span>模型服务返回 HTTP 401<\/span>/);assert.match(failed,/重试<\/button>/);assert.match(failed,/编辑<\/button>/);assert.match(failed,/移除<\/button>/);assert.match(failed,/方法是什么？/);
  const unsure=render(AiPendingQuestion,{item:{...item,status:'uncertain',error:'超时'},busy:true});
  assert.match(unsure,/<button type="button" class="btn small" disabled=""[^>]*>.*再次发送<\/button>/,'no second send while one is running');
});
test('ReaderPage: the question shows and the input clears before the plan and the model call; nothing is resent',()=>{
  const page=read('reader/ReaderPage.jsx'),ask=page.slice(page.indexOf('async function ask('),page.indexOf('function questionKeyDown'));
  const shown=ask.indexOf('setPendingAsks(list=>[...list.filter(item=>item.key!==retry?.key),sent]);'),cleared=ask.indexOf('setQuestion(current=>clearSentDraft(current,q))');
  const plan=ask.indexOf("preview=await api('/ai/preview'"),scope=ask.indexOf('setScopePrompt(prepared);return;}'),run=ask.indexOf('await runAskedQuestion(');
  assert.ok(shown>0&&shown<cleared&&cleared<plan&&plan<scope&&scope<run,'HOF-20261122-001: shown and cleared before the plan; a scope not even compaction fits keeps the question');
  assert.match(ask,/catch\(e\)\{update\(planFailure\(e\)\);return;\}/,'a failed plan keeps the question with its reason');
  assert.match(ask,/if\(!preview\.token\|\|!preview\.direct\)\{update\(\{status:'failed',error:overCapacityLine\(preview\)\}\);if\(!body.figure\)setScopePrompt\(prepared\);return;\}/);
  assert.equal((ask.match(/runAskedQuestion\(/g)||[]).length,1,'one model call; a failure is never retried by itself');
  assert.match(ask,/const failure=askFailure\(e\);\s*update\(failure\);/);
  assert.match(ask,/if \(!q\.trim\(\)\|\|aiBusy\|\|asking\.current\) return;/,'still one send at a time');
  assert.doesNotMatch(ask,/setQuestion\(''\)/,'the input is never cleared unconditionally');
  assert.match(page,/async function showChats\(\)\{const list=await api\('\/papers\/'\+p\.id\+'\/chats'\);setMessages\(list\);setPendingAsks\(items=>reconcilePending\(items,list\)\);return list;\}/);
  assert.doesNotMatch(page,/setMessages\(await api\(/,'every chat refresh also replaces the temporary copy');
  assert.match(page,/onSend=\{scope=>ask\('chat',scopePrompt\.queryBody\.question,scopePrompt\.queryBody\.selection,null,null,scope,scopePrompt\.retry\)\}/);
  assert.match(page,/function editPending\(item\)\{\s*if\(question\.trim\(\)\|\|aiSelection\|\|aiFigure\)\{notify\(/,'edit never overwrites a newer draft');
  assert.ok(page.indexOf('{pendingAsks.map(')<page.indexOf('{aiBusy&&!pendingAsks.some(item=>ACTIVE.has(item.status)) && <div className="ai-working">'),'the wait shows after the question, once');
});

test('PD-AI-008: the chosen deep-reading question is read once, in the select',()=>{
  setLanguage('zh');
  const html=render(DeepReading,{notes:[],page:1,compose(){},ask(){},busy:false});
  assert.equal((html.match(/这篇论文要解决什么问题？/g)||[]).length,1);
  assert.doesNotMatch(html,/<p>/);
  const tools=read('reader/ReaderTools.jsx');
  assert.match(tools,/\{cut&&<p>\{questions\[active\]\}<\/p>\}/,'the full text shows below only when a narrow panel cuts it in the select');
});
