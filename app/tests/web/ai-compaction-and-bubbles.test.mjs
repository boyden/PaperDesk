// HOF-20261122-001 (PD-AI-001 发送反馈 / 用户问题气泡): a question is a compact bubble shown at once, before its plan,
// then its real state (准备中 → 整理上下文 k/n → 等待模型回答) with a cancel; the panel is not pulled down while the
// reader scrolled up. HOF-20261122-003 (自动 compact / 对话上下文): progress and cancel by run id, the chapter/page choice
// only when not even compaction fits, no history control in the input box, and the history preference in
// Settings → AI 模型 reading and writing the same per-browser value as before. HOF-20261122-002 is superseded by 003.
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
const storage={getItem:k=>store[k]??null,setItem:(k,v)=>{store[k]=String(v);}};
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:storage});
const entry=`export {AiChatMessage,AiPendingQuestion} from './reader/AiChatMessage.jsx';export * from './reader/aiPendingAsk.js';
export {overCapacityLine} from './reader/AiScopePrompt.jsx';export {runAskedQuestion} from './shared/requestPreviewActions.js';
export {ModelSettings} from './settings/ModelSettings.jsx';export * from './shared/aiHistoryPreference.js';export {setLanguage} from './shared/i18n.js';`;
const built=await build({stdin:{contents:entry,resolveDir:fileURLToPath(new URL('../../web/src/',import.meta.url)),loader:'js'},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty','.jsx':'jsx'},jsx:'transform',logLevel:'silent'});
const mod={exports:{}};Function('require','module','exports',built.outputFiles[0].text)(require,mod,mod.exports);
const {AiChatMessage,AiPendingQuestion,pendingAsk,plannedState,progressState,statusText,planFailure,askFailure,nearBottom,newRunId,ACTIVE,
  overCapacityLine,runAskedQuestion,ModelSettings,INCLUDE_HISTORY_KEY,readIncludeHistory,saveIncludeHistory,setLanguage}=mod.exports;
const en=JSON.parse(readFileSync(new URL('../../web/src/shared/locales/en.json',import.meta.url),'utf8'));
const read=path=>readFileSync(new URL('../../web/src/'+path,import.meta.url),'utf8');
const render=(Component,props,children)=>renderToStaticMarkup(React.createElement(Component,props,children));
const page=read('reader/ReaderPage.jsx'),askCode=page.slice(page.indexOf('async function ask('),page.indexOf('function questionKeyDown'));

test('a saved question is a compact bubble without a heading row; an answer keeps its label and delete',()=>{
  setLanguage('zh');
  const question=render(AiChatMessage,{message:{id:'q',role:'user',content:'短问题'}},React.createElement('div',{className:'markdown'},'短问题'));
  assert.equal(question,'<div class="chat-message user" aria-label="你的问题"><div class="markdown">短问题</div></div>');
  const answer=render(AiChatMessage,{message:{id:'a',role:'assistant',content:'x'},onSave(){},onDelete(){}},'答');
  assert.match(answer,/<div class="chat-message-head"><span>阅读助手<\/span><button[^>]*aria-label="删除这条回答"/);
  const css=read('reader/ai-chat.css');
  const bubble=css.match(/\.chat-message\.user\{([^}]*)\}/)[1];
  assert.match(bubble,/width:fit-content/);assert.match(bubble,/max-width:88%/);assert.match(bubble,/padding:6px 42px 6px 10px/);assert.match(bubble,/overflow-wrap:anywhere/);
  assert.match(bubble,/user-select:text/);assert.doesNotMatch(bubble,/(^|;)height:|overflow:hidden|text-overflow|nowrap/,'no fixed height or clipping');
  assert.match(css,/\.chat-message\.user\.is-failed\{width:auto;max-width:100%\}/,'a failure keeps room for its reason and actions');
});

test('the pending states: preparing, compacting k/n with cancel, waiting; failures keep the question',()=>{
  setLanguage('zh');
  const item=pendingAsk({question:'Q',body:{page:1}});
  assert.equal(item.status,'preparing');assert.ok(ACTIVE.has('preparing')&&ACTIVE.has('compacting')&&ACTIVE.has('waiting'));
  assert.deepEqual(plannedState({compaction:{kind:'paper',requests:6}}),{status:'compacting',done:0,total:5});
  assert.deepEqual(plannedState({}),{status:'waiting',done:0,total:0});
  assert.deepEqual(progressState({phase:'compact',done:2,total:5}),{status:'compacting',done:2,total:5});
  assert.deepEqual(progressState({phase:'answer',done:5,total:5}),{status:'waiting',thinking:false,searching:false,streamed:null});
  assert.equal(statusText({status:'preparing'}),'准备中…');
  assert.equal(statusText({status:'compacting',done:1,total:5}),'整理上下文…（2/5）');
  assert.equal(statusText({status:'compacting',done:0,total:1}),'整理上下文…');
  assert.equal(statusText({status:'waiting'}),'等待模型回答…');
  const compacting=render(AiPendingQuestion,{item:{...item,status:'compacting',done:1,total:5,runId:'run-1'},onCancel(){}});
  assert.match(compacting,/<span>整理上下文…（2\/5）<\/span><button type="button" class="ai-ask-cancel">停止<\/button>/);
  assert.match(render(AiPendingQuestion,{item:{...item,status:'waiting'},onCancel(){},cancelling:true}),/disabled="">正在停止…<\/button>/);
  const cancelled=render(AiPendingQuestion,{item:{...item,status:'cancelled',error:'已取消：最终问题没有发送'}});
  assert.match(cancelled,/is-failed/);assert.match(cancelled,/已取消：最终问题没有发送/);assert.match(cancelled,/重试<\/button>/);assert.doesNotMatch(cancelled,/role="status"/);
  assert.deepEqual(planFailure(Object.assign(new Error('请先导入可提取文字的 PDF'),{status:400})),{status:'failed',error:'请先导入可提取文字的 PDF'});
  assert.deepEqual(planFailure(new TypeError('Failed to fetch')).status,'failed','a plan never reaches the model: never "uncertain"');
  assert.equal(askFailure(Object.assign(new Error('已取消等待：问题已发给模型'),{status:409})).status,'cancelled');
  assert.match(newRunId(),/^[A-Za-z0-9_-]{8,64}$/);assert.notEqual(newRunId(),newRunId());
});

test('ReaderPage: insertion before the plan, one send, progress polling and cancel by run id',()=>{
  const order=['const sent=pendingAsk(','setPendingAsks(list=>[...list.filter(item=>item.key!==retry?.key),sent]);','setQuestion(current=>clearSentDraft(current,q))',
    "followAnswer.current=true;scrollAiTo('end');","preview=await api('/ai/preview'",'update({...plannedState(preview),runId});','await runAskedQuestion('];
  const at=order.map(text=>askCode.indexOf(text));
  assert.ok(at.every((value,i)=>value>0&&(i===0||value>at[i-1])),'shown, cleared and scrolled before the plan; then planned state, then the single run');
  // HOF-20261122-024: progress and the streamed text come from chained polls (followRun, never two at once).
  assert.match(askCode,/const follower=followRun\(sent\.key,runId,plannedState\(preview\)\);/);
  assert.equal((askCode.match(/follower\.stop\(\)/g)||[]).length,2,'polling stops on success and on failure');
  assert.match(askCode,/api\('\/ai\/runs\/'\+encodeURIComponent\(runId\)\+'\?from='\+stream\.length\)/);
  assert.match(askCode,/if\(!stopped\)timer=setTimeout\(tick,delay\);/);
  assert.doesNotMatch(askCode,/setInterval/);
  assert.match(askCode,/const update=\(patch,onlyActive=false\)=>/,'a late progress view never overwrites a failure');
  assert.match(askCode,/api\('\/ai\/runs\/'\+item\.runId\+'\/cancel',json\(\{\}\)\)/);
  assert.match(askCode,/if\(!body.figure&&preview\.compaction&&failure\.status==='failed'\)setScopePrompt\(/,'a failed compaction offers the chapter/page choice');
  assert.ok(page.includes('cancelling={cancelling===item.key} onCancel={cancelAsk}'));
});

test('ReaderPage: the panel follows the answer only while the reader stays at the bottom',()=>{
  assert.match(page,/onScroll=\{e=>\{if\(sideVisible\)tabScrollPositions\.current\[tab\]=e\.currentTarget\.scrollTop;if\(tab==='ai'\)followAnswer\.current=nearBottom\(e\.currentTarget\);\}\}/);
  assert.match(askCode,/if\(followAnswer\.current\)requestAnimationFrame\(\(\)=>scrollAiTo\(follower\.streamed\(\)\?'end':'answer'\)\);/);
  // HOF-20261122-024: while text streams in, only when the reader is still following.
  assert.match(askCode,/if\(stream\.length>before&&followAnswer\.current\)scrollAiTo\('end'\);/);
  assert.equal((askCode.match(/scrollAiTo\(/g)||[]).length,4,'only on submit, while following a stream, when the answer arrives (plus its definition)');
  assert.equal(nearBottom({scrollHeight:1000,scrollTop:560,clientHeight:400}),true);
  assert.equal(nearBottom({scrollHeight:1000,scrollTop:300,clientHeight:400}),false,'scrolled up: not followed');
  assert.equal(nearBottom(null),true);
});

test('the input box has no history control; the chapter/page line says why compaction could not help',()=>{
  setLanguage('zh');
  const footer=page.match(/<footer><AiModelPicker[\s\S]*?<\/footer>/)[0];
  assert.doesNotMatch(footer,/History|includeHistory|附带|ai-history-toggle/);
  assert.match(footer,/ai-web-toggle/);assert.match(footer,/ai-send/);
  assert.equal(overCapacityLine({compaction_error:'自动压缩需要 20 次整理请求，超过每个问题 16 次的上限；请选择章节或页码范围后发送'}),'自动压缩需要 20 次整理请求，超过每个问题 16 次的上限；请选择章节或页码范围后发送');
  assert.equal(overCapacityLine({coverage:{kind:'full'}}),'全文超出当前模型的容量，请选择章节或页码范围后发送。');
});

test('runAskedQuestion passes the run id only when there is one',async()=>{
  const calls=[];const send=async(path,body)=>{calls.push(body);return {};};
  await runAskedQuestion({engine:'ai',token:'t',direct:true},send,{runId:'run-abc-123'});
  await runAskedQuestion({engine:'ai',token:'u',direct:true},send);
  assert.deepEqual(calls,[{token:'t',action:'ask',run_id:'run-abc-123'},{token:'u',action:'ask'}]);
});

test('Settings → AI 模型 reads and writes the same per-browser history preference; unset stays on, a saved choice is kept',()=>{
  setLanguage('zh');
  delete store[INCLUDE_HISTORY_KEY];
  assert.equal(INCLUDE_HISTORY_KEY,'paperdesk.ai.includeHistory','the key the reader used before');
  assert.equal(readIncludeHistory(storage),true,'unset = on (the user\'s decision of 2026-11-21)');
  // HOF-20261122-009: the preference is one checkbox in the model form, saved by its one Save (no separate card).
  const settings={provider:'compatible',base_url:'https://x/v1',model:'m',context_window:32768,has_key:true,settings_revision:'r',model_services:{},model_profiles:{}};
  let html=render(ModelSettings,{initial:settings,storage,notify(){}});
  assert.doesNotMatch(html,/<h3>对话上下文<\/h3>/,'no separate card');
  assert.match(html,/<div class="settings-ai-context"><label class="checkbox"><input type="checkbox" checked=""\/> 提问时附带本篇最近的对话（最多 6 条）<\/label><p class="fineprint">只保存在当前浏览器；关闭后只发送论文内容和本次问题。<\/p><\/div>/);
  assert.doesNotMatch(html,/立即生效|每段多 1 次请求/,'saved with the form; the compaction paragraph is not in the basic area');
  assert.ok(html.indexOf('settings-ai-context')>html.indexOf('<form'),'inside the model form');
  assert.doesNotMatch(html,/>保存<\/button>/,'ordinary settings save automatically');
  store[INCLUDE_HISTORY_KEY]='0';
  html=render(ModelSettings,{initial:settings,storage,notify(){}});
  assert.match(html,/<input type="checkbox"\/> 提问时附带/,'an existing "off" stays off');
  assert.equal(saveIncludeHistory(storage,true),true);assert.equal(store[INCLUDE_HISTORY_KEY],'1');
  assert.equal(readIncludeHistory({getItem(){throw new Error('blocked');}}),true);
  assert.equal(saveIncludeHistory({setItem(){throw new Error('blocked');}},false),false,'a blocked browser is reported, not hidden');
  const source=read('settings/ModelSettings.jsx');
  assert.match(source,/function changeHistory\(next\).*saveIncludeHistory\(storage,next\)/,'the preference writes only on the user checkbox change');
  assert.doesNotMatch(source,/AiContextSettings/);
  assert.match(page,/import \{readIncludeHistory\} from '\.\.\/shared\/aiHistoryPreference\.js';/);
});

test('every new label has an English entry',()=>{
  for(const key of ['你的问题','准备中…','整理上下文…（{0}/{1}）','整理上下文…','等待模型回答…','准备失败','正在取消…','自动压缩未完成，可选择章节或页码范围后重新发送。',
    '对话上下文','提问时附带本篇最近的对话（最多 6 条）','只保存在当前浏览器；关闭后只发送论文内容和本次问题。'])assert.ok(en[key],key);
});
