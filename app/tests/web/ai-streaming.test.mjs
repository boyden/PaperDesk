// HOF-20261122-024 (PD-AI-001 回答流式显示): the answer text shows under the question as it streams, polled from the
// run by offset (never doubled by a late or repeated poll), thinking only as 思考中…, a Stop control, and a stopped or
// broken-off answer kept and marked 未完成; the saved copy replaces the temporary one without a duplicate bubble; a
// half web address at the end is never made a link; a reopened reader picks up a question still being answered.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';

const require=createRequire(new URL('../../package.json',import.meta.url));
const {marked}=require('marked');
const entry=`export {AiChatMessage,AiPendingQuestion} from './reader/AiChatMessage.jsx';export * from './reader/aiPendingAsk.js';export {setLanguage} from './shared/i18n.js';`;
const built=await build({stdin:{contents:entry,resolveDir:fileURLToPath(new URL('../../web/src/',import.meta.url)),loader:'js'},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty','.jsx':'jsx'},jsx:'transform',logLevel:'silent'});
const mod={exports:{}};Function('require','module','exports',built.outputFiles[0].text)(require,mod,mod.exports);
const {AiChatMessage,AiPendingQuestion,pendingAsk,progressState,statusText,mergeStream,pollDelay,streamingBody,reconcilePending,ACTIVE,setLanguage}=mod.exports;
const read=path=>readFileSync(new URL('../../web/src/'+path,import.meta.url),'utf8');
const en=JSON.parse(read('shared/locales/en.json'));
const render=(Component,props,children)=>renderToStaticMarkup(React.createElement(Component,props,children));
const page=read('reader/ReaderPage.jsx');

test('progress: waiting or thinking until the first text, then streaming; polls every 250 ms, 1 s while compacting',()=>{
  setLanguage('zh');
  assert.deepEqual(progressState({phase:'answer',thinking:true,length:0}),{status:'waiting',thinking:true,searching:false,streamed:null});
  assert.deepEqual(progressState({phase:'answer',thinking:false,length:3,streamed:true}),{status:'streaming',thinking:false,searching:false,streamed:true});
  assert.deepEqual(progressState({phase:'compact',done:1,total:3,length:0}),{status:'compacting',done:1,total:3});
  assert.equal(statusText({status:'waiting',thinking:true}),'思考中…');
  assert.equal(statusText({status:'waiting'}),'等待模型回答…');
  assert.equal(statusText({status:'streaming'}),'正在生成…');
  assert.ok(ACTIVE.has('streaming'));
  assert.equal(pollDelay({status:'compacting'}),1000);assert.equal(pollDelay({status:'streaming'}),250);assert.equal(pollDelay({status:'waiting'}),250);
});

test('streamed text grows only from the server length asked for: late, repeated or gapped views change nothing',()=>{
  let stream={text:'',length:0};
  stream=mergeStream(stream,{start:0,text:'答案😀',length:3});
  assert.deepEqual(stream,{text:'答案😀',length:3},'the server counts characters; JavaScript lengths are never used as offsets');
  const repeated=mergeStream(stream,{start:0,text:'答案😀',length:3});
  assert.deepEqual(repeated,stream,'a repeated view from 0 is not appended again');
  assert.deepEqual(mergeStream(stream,{start:5,text:'x',length:6}),stream,'a gap is ignored; the next poll asks from 3 again');
  stream=mergeStream(stream,{start:3,text:'，继续',length:6});
  assert.deepEqual(stream,{text:'答案😀，继续',length:6});
  assert.deepEqual(mergeStream(stream,{start:6,text:'',length:6}),stream);
  assert.deepEqual(mergeStream(stream,null),stream);assert.deepEqual(mergeStream(stream,{start:'6',text:'x',length:7}),stream);
});

test('half fragments stay readable and a web address still arriving is never a link',()=>{
  assert.equal(streamingBody('来源见 https://doi.org/10.10'),'来源见 ');
  assert.equal(streamingBody('[论文](https://exa'),'[论文](');
  assert.equal(streamingBody('完整地址 https://doi.org/x 之后'),'完整地址 https://doi.org/x 之后');
  assert.equal(streamingBody('**加粗还没结束'),'**加粗还没结束');
  for(const partial of ['**加粗','[第 3','```python\nx = 1','$$\\frac{a}{','| a | b |\n| -','> 引用','1. 第一','<scr']){
    assert.doesNotThrow(()=>marked.parse(streamingBody(partial),{breaks:true}));
  }
  assert.doesNotMatch(marked.parse(streamingBody('见 https://example.com/pa'),{breaks:true}),/<a /);
  assert.match(marked.parse('见 https://example.com/paper 。',{breaks:true}),/<a href="https:\/\/example\.com\/paper"/,'the final text renders normally');
});

test('the streaming answer shows under the question with Stop; after a stop it stays marked 未完成',()=>{
  setLanguage('zh');
  const item={...pendingAsk({question:'Q',body:{page:1}}),runId:'run-1'};
  const streaming=render(AiPendingQuestion,{item:{...item,status:'streaming',text:'部分回答 https://exa'},onCancel(){},renderText:text=>React.createElement('div',{className:'markdown'},text)});
  assert.match(streaming,/<div class="chat-message assistant chat-streaming" aria-busy="true"><div class="chat-message-head"><span>阅读助手<\/span><\/div><div class="markdown">部分回答 <\/div><\/div>/);
  assert.match(streaming,/<span>正在生成…<\/span><button type="button" class="ai-ask-cancel">停止<\/button>/);
  assert.doesNotMatch(streaming,/未完成/);
  const thinking=render(AiPendingQuestion,{item:{...item,status:'waiting',thinking:true,text:''},onCancel(){}});
  assert.match(thinking,/思考中…/);assert.doesNotMatch(thinking,/chat-streaming/);
  const stopped=render(AiPendingQuestion,{item:{...item,status:'cancelled',error:'已停止',text:'部分回答 https://exa'}});
  assert.match(stopped,/chat-streaming is-unfinished" aria-busy="false"><div class="chat-message-head"><span>阅读助手<em class="chat-unfinished">未完成<\/em>/);
  assert.match(stopped,/部分回答 https:\/\/exa/,'everything shown is kept after the stop');assert.doesNotMatch(stopped,/role="status"/);
  const resumed=render(AiPendingQuestion,{item:{...item,body:null,status:'failed',error:'没有保存'}});
  assert.doesNotMatch(resumed,/重试/,'a question found after reopening has no body to resend');assert.match(resumed,/移除/);
});

test('a saved unfinished answer is marked and replaces the temporary question without a duplicate',()=>{
  setLanguage('zh');
  const html=render(AiChatMessage,{message:{id:'a',role:'assistant',content:'x',kind:'ai_unfinished'},unfinished:true,onSave(){},onDelete(){}},'部分');
  assert.match(html,/class="chat-message assistant is-unfinished"/);assert.match(html,/<span>阅读助手<em class="chat-unfinished">未完成<\/em><\/span>/);
  assert.match(html,/aria-label="删除这条回答"/,'deletable');
  assert.doesNotMatch(render(AiChatMessage,{message:{id:'b',role:'assistant',content:'x'},onSave(){}},'完整'),/未完成/);
  const sent=pendingAsk({question:'Q',body:{},knownIds:['old']});
  const saved=[{id:'q',role:'user',content:'Q',kind:'ai_unfinished'},{id:'a',role:'assistant',content:'部分',kind:'ai_unfinished'}];
  assert.deepEqual(reconcilePending([{...sent,status:'cancelled',text:'部分'}],saved),[]);
});

test('ReaderPage: answers render through the normal Markdown, unfinished rows marked, running questions resumed',()=>{
  assert.ok(page.includes('renderText={text=><Markdown text={text}/>}'));
  assert.ok(page.includes("unfinished={m.kind==='ai_unfinished'}"));
  assert.match(page,/api\('\/papers\/'\+p\.id\+'\/ai-runs'\)/);
  assert.match(page,/\.then\(list=>\{setMessages\(list\);resumeRuns\(list\);\}\)/);
  assert.match(page,/if\(e\?\.status===404&&seen&&onEnd\)\{stopped=true;onEnd\(\);return;\}/,'only a run seen before is over at 404');
  assert.match(page,/useEffect\(\(\)=>\{mounted\.current=true;return\(\)=>\{mounted\.current=false;\};\},\[\]\);/,'polls stop when the reader closes');
});

test('every new label has an English entry',()=>{
  for(const key of ['思考中…','正在生成…','停止','正在停止…','未完成','这个问题已结束，但没有保存回答（已停止或失败）；未自动重发。'])assert.ok(en[key],key);
});
