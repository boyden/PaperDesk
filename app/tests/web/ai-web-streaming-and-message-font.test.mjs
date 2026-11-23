// HOF-20261123-001 (PD-AI-001 联网时的流式回答, 消息字号): a web search the stream reports shows as 正在联网搜索…, an answer
// that is not streamed says it arrives whole; a just-sent question and a streaming answer render exactly like their
// saved copies (same renderer, no style of their own), so font size, line height and wrapping never jump.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';

const require=createRequire(new URL('../../package.json',import.meta.url));
const {marked}=require('marked');
const entry=`export {AiChatMessage,AiPendingQuestion} from './reader/AiChatMessage.jsx';export * from './reader/aiPendingAsk.js';export {setLanguage} from './shared/i18n.js';`;
const src=fileURLToPath(new URL('../../web/src/',import.meta.url));
const built=await build({stdin:{contents:entry,resolveDir:src,loader:'js'},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty','.jsx':'jsx'},jsx:'transform',logLevel:'silent'});
const mod={exports:{}};Function('require','module','exports',built.outputFiles[0].text)(require,mod,mod.exports);
const {AiChatMessage,AiPendingQuestion,pendingAsk,progressState,statusText,setLanguage}=mod.exports;
const read=path=>readFileSync(new URL('../../web/src/'+path,import.meta.url),'utf8');
const en=JSON.parse(read('shared/locales/en.json'));
const render=(Component,props,children)=>renderToStaticMarkup(React.createElement(Component,props,children));
// The reader renders both the saved and the pending text with its Markdown component (a div.markdown); a stand-in here.
const markdown=text=>React.createElement('div',{className:'markdown',dangerouslySetInnerHTML:{__html:marked.parse(text,{breaks:true})}});

test('a search the stream reports is shown as such; an answer that is not streamed says it arrives whole',()=>{
  setLanguage('zh');
  const searching=progressState({phase:'answer',thinking:false,searching:true,streamed:true,length:0});
  assert.deepEqual(searching,{status:'waiting',thinking:false,searching:true,streamed:true});
  assert.equal(statusText(searching),'正在联网搜索…');
  assert.equal(statusText(progressState({phase:'answer',searching:true,streamed:true,length:12})),'正在联网搜索…','a search between parts of the text');
  const after=progressState({phase:'answer',searching:false,streamed:true,length:20});
  assert.equal(after.searching,false,'the next view clears the state, so a merged item never keeps a stale search');
  assert.equal(statusText(after),'正在生成…');
  const whole=progressState({phase:'answer',thinking:false,streamed:false,length:0});
  assert.equal(statusText(whole),'完成后整段显示…');
  assert.equal(statusText(progressState({phase:'answer',length:0})),'等待模型回答…','unknown before the final request is sent');
  assert.equal(statusText({...whole,thinking:true}),'思考中…');
  for(const key of ['正在联网搜索…','完成后整段显示…'])assert.ok(en[key],key);
});

test('a just-sent question renders exactly like its saved copy',()=>{
  setLanguage('zh');
  for(const question of ['方法是什么？','第一行\n第二行 **重点** 和一个很长的词 Supercalifragilisticexpialidocious_abcdefghijklmnopqrstuvwxyz']){
    const item={...pendingAsk({question,body:{page:1}}),status:'waiting'};
    const pending=render(AiPendingQuestion,{item,renderText:markdown});
    const saved=render(AiChatMessage,{message:{id:'c1',role:'user',content:question}},markdown(question));
    const inner=html=>html.match(/^<div class="chat-message user[^"]*"[^>]*>(.*?)<\/div><div class="ai-working/s)?.[1]??html.match(/^<div class="chat-message user[^"]*"[^>]*>(.*)<\/div>$/s)[1];
    assert.equal(inner(pending),inner(saved),'same markup inside the bubble');
    assert.match(inner(pending),/^<div class="markdown">/);
  }
});

test('a streaming answer renders its text like the saved answer',()=>{
  setLanguage('zh');
  const text='结论见 [第 2 页]。\n\n- 第一点';
  const item={...pendingAsk({question:'问题',body:{page:1}}),status:'streaming',text};
  const streaming=render(AiPendingQuestion,{item,renderText:markdown});
  const saved=render(AiChatMessage,{message:{id:'a1',role:'assistant',content:text}},markdown(text));
  const body=renderToStaticMarkup(markdown(text));
  assert.ok(streaming.includes('<div class="chat-message assistant chat-streaming" aria-busy="true"><div class="chat-message-head"><span>阅读助手</span></div>'+body+'</div>'));
  assert.ok(saved.includes('<div class="chat-message-head"><span>阅读助手</span></div>'+body));
});

test('no style of their own: pending questions and streaming answers take the saved messages\' font, line height and wrapping',()=>{
  const files=[];
  const walk=dir=>{for(const entry of readdirSync(dir,{withFileTypes:true})){const path=join(dir,entry.name);if(entry.isDirectory())walk(path);else if(path.endsWith('.css'))files.push(path);}};
  walk(src);
  const rules=[];
  for(const file of files){
    const css=readFileSync(file,'utf8').replace(/\/\*[\s\S]*?\*\//g,'');
    for(const [,selector,body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g))rules.push({file,selector:selector.trim(),body});
  }
  const typography=/(^|;)\s*(font(-size|-family|-weight)?|line-height|white-space|overflow-wrap|word-break|letter-spacing)\s*:/;
  const own=rules.filter(r=>r.selector.split(',').some(s=>/chat-streaming|chat-pending(?!-selection|-error)/.test(s))&&typography.test(r.body));
  assert.deepEqual(own,[],'no typography rule for the temporary states');
  assert.ok(!rules.some(r=>r.selector.includes('chat-pending-text')),'the old plain-text style is gone');
  assert.ok(rules.some(r=>r.selector==='.chat-message.user .markdown p:last-child'&&/margin-bottom:0/.test(r.body)),'both states end without a bottom margin');
  const component=read('reader/AiChatMessage.jsx');
  assert.match(component,/\{renderText\(item\.question\)\}/,'the question goes through the same renderer as the saved copy');
  const page=read('reader/ReaderPage.jsx');
  assert.match(page,/renderText=\{text=><Markdown text=\{text\}\/>\}/,'the reader passes its Markdown renderer');
});
