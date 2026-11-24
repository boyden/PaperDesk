// HOF-20261121-013 r1 (PD-AI-001 键盘/放不下, PD-NET-001): an ordinary AI question is sent by the send button or Enter,
// once, with no preview dialog; Shift+Enter breaks the line; an IME-confirming Enter or a held key never sends; only a
// scope that truly exceeds the model shows a compact chapter/page choice. HOF-20261124-001 r2: figure questions
// now use the same ask action; translations keep their own confirmations.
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
const entry=`export {AiScopePrompt,initialScope,overCapacityLine} from './reader/AiScopePrompt.jsx';export {questionKeyAction} from './reader/questionKeys.js';export {runAskedQuestion,runReviewedRequest,runSelectionTranslation} from './shared/requestPreviewActions.js';export {setLanguage} from './shared/i18n.js';`;
const built=await build({stdin:{contents:entry,resolveDir:fileURLToPath(new URL('../../web/src/',import.meta.url)),loader:'js'},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty','.jsx':'jsx'},jsx:'transform',logLevel:'silent'});
const mod={exports:{}};Function('require','module','exports',built.outputFiles[0].text)(require,mod,mod.exports);
const {AiScopePrompt,initialScope,overCapacityLine,questionKeyAction,runAskedQuestion,runReviewedRequest,runSelectionTranslation,setLanguage}=mod.exports;
const en=JSON.parse(readFileSync(new URL('../../web/src/shared/locales/en.json',import.meta.url),'utf8'));
const read=path=>readFileSync(new URL('../../web/src/'+path,import.meta.url),'utf8');

test('Enter sends, Shift+Enter breaks the line, IME confirmation and key repeat never send',()=>{
  assert.equal(questionKeyAction({key:'Enter'}),'send');
  assert.equal(questionKeyAction({key:'Enter',shiftKey:true}),'newline');
  assert.equal(questionKeyAction({key:'Enter',isComposing:true}),'','the Enter that confirms Chinese input only confirms it');
  assert.equal(questionKeyAction({key:'Enter',nativeEvent:{isComposing:true}}),'');
  assert.equal(questionKeyAction({key:'Enter',keyCode:229}),'');
  assert.equal(questionKeyAction({key:'Enter',repeat:true}),'repeat','a held Enter sends once, not again');
  for(const modifier of ['altKey','ctrlKey','metaKey'])assert.equal(questionKeyAction({key:'Enter',[modifier]:true}),'');
  assert.equal(questionKeyAction({key:'a'}),'');
  const page=read('reader/ReaderPage.jsx'),handler=page.slice(page.indexOf('function questionKeyDown'),page.indexOf('async function runPreview'));
  assert.match(handler,/if\(action==='send'\|\|action==='repeat'\)event\.preventDefault\(\);\s*if\(action==='send'\)ask\(\);/);
  assert.match(page,/<textarea value=\{question\}[^]*?onKeyDown=\{questionKeyDown\} aria-keyshortcuts="Enter"/);
});

test('one send at a time: empty, running or unconfigured questions never send; a second Enter or click while sending is ignored',()=>{
  const page=read('reader/ReaderPage.jsx'),ask=page.slice(page.indexOf('async function ask('),page.indexOf('function questionKeyDown'));
  assert.match(ask,/if \(!q\.trim\(\)\|\|aiBusy\|\|asking\.current\) return;/);
  assert.match(ask,/asking\.current=true;setAiBusy\(true\);/);
  assert.match(ask,/finally\{asking\.current=false;setAiBusy\(false\);\}/);
  assert.match(ask,/if\(!task&&currentAiModel&&!currentAiModel\.available\)\{notify\(tr\(currentAiModel\.reason\)\);return;\}/);
  assert.match(page,/const sendBlocked=aiBusy\?tr\('正在等待模型回应'\):!question\.trim\(\)\?tr\('请输入问题'\):currentAiModel&&!currentAiModel\.available\?tr\(currentAiModel\.reason\):'';/);
  assert.match(page,/<ActionHint label=\{tr\("发送（Enter）"\)\} reason=\{sendBlocked\} disabled=\{!!sendBlocked\}><button className="ai-send" onClick=\{\(\) => ask\(\)\} aria-label=\{tr\("发送"\)\}>/);
});

test('all questions use one direct ask path; only translation tasks can reach a reviewed dialog',()=>{
  const page=read('reader/ReaderPage.jsx'),ask=page.slice(page.indexOf('async function ask('),page.indexOf('function questionKeyDown'));
  assert.match(ask,/if\(!task\)\{try\{await askQuestion\(q,text,body,retry\);\}finally\{asking\.current=false;setAiBusy\(false\);\}return;\}/);
  assert.ok(ask.indexOf('askQuestion(q,text,body,retry)')<ask.indexOf('setRequestPreview(prepared)'));
  assert.match(ask,/api\('\/translation\/preview',json\(body\)\)/);
  assert.match(ask,/const includeHistory=readIncludeHistory\(localStorage\);/);
  assert.doesNotMatch(page,/askOrdinary|ordinary=!task&&!figure/);
  assert.match(page,/ask=\{\(mode,q,text\)=>ask\(mode,q,text,null,null,null,null,null\)\}/,'preset and deep questions explicitly exclude unrelated draft images');
  assert.match(page,/setAiFigure\(null\);setAiSelection\(selection.quote\)/,'selection replaces any image draft');
  assert.match(page,/setAiSelectionSegments\(selection.segments\|\|\[\]\)/,'selection geometry survives later selection changes');
});

test('runAskedQuestion sends text or image questions once with ask; reviewed AI questions are rejected but model translation keeps Send',async()=>{
  const calls=[],send=async(path,body)=>{calls.push([path,body]);return {ok:true};};
  for(const has_image of [false,true])await runAskedQuestion({engine:'ai',token:'q'+has_image,direct:true,has_image},send,{runId:'test-run-id'});
  assert.deepEqual(calls,[false,true].map(image=>['/ai/run',{token:'q'+image,action:'ask',run_id:'test-run-id'}]));
  await assert.rejects(runAskedQuestion({engine:'ai',token:'x',direct:false},send));
  await assert.rejects(runAskedQuestion({engine:'translation',token:'x',direct:true},send));
  const review={complete:true,sections:[{label:'x',text:'y',images:[]}]};
  await assert.rejects(runReviewedRequest({engine:'ai',mode:'chat',token:'f',remote:true,review},send,{approval:'Send'}));
  assert.equal(calls.length,2,'old reviewed question path cannot send');
  await assert.rejects(runReviewedRequest({engine:'ai',mode:'translate_full',token:'t',remote:true,review},send),/Send/);
  await runReviewedRequest({engine:'ai',mode:'translate_full',token:'t',remote:true,review},send,{approval:'Send'});
  assert.deepEqual(calls[2],['/ai/run',{token:'t',approval:'Send'}]);
  await runSelectionTranslation({engine:'ai',token:'s',mode:'translate_selection',review,source:{quote:'q'}},send);
  assert.deepEqual(calls[3],['/ai/run',{token:'s',action:'translate_selection'}]);
});

const over={engine:'ai',token:null,direct:true,total_pages:6,coverage:{kind:'full'},scope:{kind:'full'},
  budget:{available:700,fits:false,excess:900,window:16000},
  chapters:[{index:0,title:'Introduction',start:1,end:2},{index:1,title:'Methods',start:3,end:4},{index:2,title:'Results',start:5,end:6}],
  page_tokens:[1,2,3,4,5,6].map(page=>({page,tokens:300,has_text:true}))};
const prompt=preview=>renderToStaticMarkup(React.createElement(AiScopePrompt,{preview,onSend(){},onCancel(){}}));

test('over budget: one concise line, chapters and a page range, the covered pages, Send; no window, formula or token counts',()=>{
  setLanguage('zh');
  const html=prompt(over);
  assert.match(html,/<p role="alert">全文超出当前模型的容量，请选择章节或页码范围后发送。<\/p>/);
  assert.match(html,/<span>Introduction<\/span><small>第 1–2 页<\/small>/);
  assert.match(html,/aria-label="起始页"/);assert.match(html,/aria-label="结束页"/);
  assert.match(html,/将发送 2\/6 页/,'starts at the leading pages that fit');
  assert.match(html,/按此范围发送/);
  assert.doesNotMatch(html,/token|窗口|估算|Send<\//,'no technical details');
  assert.deepEqual(initialScope(over),{kind:'pages',from:1,to:2});
  assert.deepEqual(initialScope({...over,scope:{kind:'chapters',chapters:[1]}}),{kind:'chapters',chapters:[1]});
  assert.deepEqual(initialScope({...over,budget:{available:10}}),{kind:'pages',from:1,to:1},'at least one page');
  assert.equal(overCapacityLine({...over,coverage:{kind:'pages'}}),'所选范围超出当前模型的容量，请选择章节或页码范围后发送。');
  setLanguage('en');
  try{assert.match(prompt(over),/<p role="alert">The full text is more than the current model can take; choose chapters or a page range, then send\.<\/p>/);}finally{setLanguage('zh');}
  const css=read('reader/ai-chat.css');
  assert.match(css,/\.ai-scope-chapters\{[^}]*max-height:132px;overflow:auto/,'compact, scrolls inside the input box');
});

test('every new label has an English entry; removed labels are gone',()=>{
  for(const key of ['就全文提问；Enter 发送，Shift+Enter 换行','就所选内容提问；Enter 发送，Shift+Enter 换行','发送（Enter）','发送','正在等待模型回应',
    '选择发送范围','全文超出当前模型的容量，请选择章节或页码范围后发送。','所选范围超出当前模型的容量，请选择章节或页码范围后发送。','将发送 {0}/{1} 页',
    '，可能仍超出','按此范围发送','其他服务','模型','远程服务按用量计费，联网搜索和自动压缩可能产生额外费用','AI 提问点发送或按 Enter 即发出；密钥只保存在本机，不会显示或导出。',
    'Claude 拒绝了这个请求（类别：{0}）；未自动重试，可换个问法或换用其他模型','模型返回为空或格式不符合所选服务的接口（{0}）'])assert.ok(en[key],key);
  for(const gone of ['附带最近的对话','附带最近的对话：开','附带最近的对话：关','预览问题','围绕这篇论文提问；回答依据本文并附页码线索…','兼容 API','OpenAI 兼容服务','Ollama · 本地模型','模型返回格式不兼容 OpenAI Chat Completions'])assert.equal(en[gone],undefined,gone);
});
