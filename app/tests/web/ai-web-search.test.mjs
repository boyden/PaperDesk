// 联网搜索 / Web search (user decision 2026-11-22): a toggle in the AI input footer next to the history toggle, off by
// default, remembered per browser, enabled only for a model whose service has web tools (DeepSeek, Claude); figure
// questions and translations never send it; an answer's footer may end with "联网搜索 N 次" and its 来源 links open in
// a new tab.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';

const require=createRequire(new URL('../../package.json',import.meta.url));
const entry=`export * from './reader/aiWebSearch.js';export * from './shared/aiAnswerFooter.js';export {AiChatMessage,openAnswerLink} from './reader/AiChatMessage.jsx';`;
const built=await build({stdin:{contents:entry,resolveDir:fileURLToPath(new URL('../../web/src/',import.meta.url)),loader:'js'},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty','.jsx':'jsx'},jsx:'transform',logLevel:'silent'});
const mod={exports:{}};Function('require','module','exports',built.outputFiles[0].text)(require,mod,mod.exports);
const {WEB_SEARCH_KEY,readWebSearch,saveWebSearch,webSearchState,webSearchField,answerFooter,AiChatMessage,openAnswerLink}=mod.exports;
const read=path=>readFileSync(new URL('../../web/src/'+path,import.meta.url),'utf8');
const en=JSON.parse(read('shared/locales/en.json'));
const memory=(initial={})=>{const data={...initial};return {data,getItem:k=>data[k]??null,setItem:(k,v)=>{data[k]=String(v);}};};

test('off by default, remembered per browser, and storage failures fall back to off',()=>{
  assert.equal(readWebSearch(memory()),false);
  const store=memory();saveWebSearch(store,true);
  assert.equal(store.data[WEB_SEARCH_KEY],'1');assert.equal(readWebSearch(store),true);
  saveWebSearch(store,false);assert.equal(readWebSearch(store),false);
  const broken={getItem(){throw Error('blocked');},setItem(){throw Error('blocked');}};
  assert.equal(readWebSearch(broken),false);assert.doesNotThrow(()=>saveWebSearch(broken,true));
});

test('usable only for a model with web tools and never for a figure question',()=>{
  const deepseek={provider:'deepseek',model:'deepseek-flash',available:true,web_search:true};
  const claude={provider:'claude',model:'claude-opus-5-5',available:true,web_search:true};
  // HOF-20261122-026 / HOF-20261123-002: the backend marks each entry from its capability table (presets and confirmed
  // account models alike).
  const openai={provider:'openai',model:'gpt-6.1-terra',available:true,web_search:true};
  for(const entry of [deepseek,claude,openai])assert.deepEqual(webSearchState(entry),{available:true,reason:''});
  assert.deepEqual(webSearchField(true,webSearchState(openai)),{web:true});
  for(const provider of ['openai','ollama','compatible'])assert.deepEqual(webSearchState({provider,model:'m',available:true,web_search:false}),{available:false,reason:'当前模型不支持联网搜索'});
  assert.equal(webSearchState(null).available,false);
  assert.deepEqual(webSearchState(claude,{figure:true}),{available:false,reason:'图表提问不使用联网搜索'});
  assert.deepEqual(webSearchField(true,webSearchState(claude)),{web:true});
  assert.deepEqual(webSearchField(false,webSearchState(claude)),{},'off: the body has no web field, as before');
  assert.deepEqual(webSearchField(true,webSearchState({web_search:false})),{},'on but unsupported: nothing is sent');
  for(const key of ['当前模型不支持联网搜索','图表提问不使用联网搜索','联网搜索','联网搜索：开','联网搜索：关','联网搜索会使回答更慢，部分服务另按搜索次数计费；价格以服务商当前说明为准。'])assert.ok(en[key],key);
  // HOF-20261123-002: the backend's reason is shown as given: not supported, or not confirmed for an account model
  // (never claimed as supported); a supported account model outside the presets is usable like a preset.
  const unknown={provider:'openai',model:'gpt-next-account-model',available:true,web_search:false,web_search_reason:'未确认此模型支持联网搜索'};
  assert.deepEqual(webSearchState(unknown),{available:false,reason:'未确认此模型支持联网搜索'});
  assert.deepEqual(webSearchField(true,webSearchState(unknown)),{},'unknown: nothing is sent');
  assert.deepEqual(webSearchState({provider:'openai',model:'gpt-4.1-nano',available:true,web_search:false,web_search_reason:'当前模型不支持联网搜索'}),
    {available:false,reason:'当前模型不支持联网搜索'});
  assert.deepEqual(webSearchField(true,webSearchState({provider:'openai',model:'gpt-5.5',available:true,web_search:true,web_search_reason:''})),{web:true});
  assert.ok(en['未确认此模型支持联网搜索']);
  // HOF-20261122-009: no fixed per-provider price rule in the settings text.
  assert.equal(en['联网搜索（DeepSeek、Claude）会使回答更慢；Claude 的搜索按次计费，DeepSeek 只按模型用量计费。'],undefined);
});

test('the reader sends web only with ordinary questions; the toggle is the only one in the input footer',()=>{
  const page=read('reader/ReaderPage.jsx');
  assert.match(page,/const \[webSearch,setWebSearch\]=useState\(\(\)=>readWebSearch\(localStorage\)\);/);
  // Derived after aiFigure is declared (reading it earlier is a temporal-dead-zone crash on first render).
  const figureAt=page.indexOf('const [aiFigure, setAiFigure] = useState(null);'),stateAt=page.indexOf('const webState=webSearchState(currentAiModel,{figure:!!aiFigure});');
  assert.ok(figureAt>0&&stateAt>figureAt);
  // The question's own attachment decides web availability, including explicit no-image suggestions.
  assert.match(page,/webSearchField\(webSearch,webSearchState\(currentAiModel,\{figure:!!figure\}\)\)/);
  assert.doesNotMatch(page,/ordinary=!task&&!figure/);
  const footer=page.match(/<span className="ai-input-toggles">([\s\S]*?)<\/span><ActionHint label=\{tr\("发送（Enter）"\)\}/)[1];
  assert.ok(footer.includes('ai-web-toggle')&&!footer.includes('ai-history-toggle'),'HOF-20261122-003: no history control next to it');
  assert.match(footer,/disabled=\{!webState\.available\}/);
  assert.match(footer,/aria-pressed=\{webSearch&&webState\.available\}/);
  assert.match(page,/function toggleWebSearch\(\)\{setWebSearch\(v=>\{const next=!v;saveWebSearch\(localStorage,next\);return next;\}\);\}/);
  assert.match(read('reader/ai-chat.css'),/\.question-box footer>\.ai-input-toggles\{[^}]*margin-left:auto/);
});

test('a footer with the web search count stays one line; old footers are unaffected',()=>{
  const content='回答\n\n### 来源\n\n1. [DOI](https://doi.org/10.1000/x)\n\n> 回答依据：DeepSeek Flash · 全文 45/45 页 · 联网搜索 2 次，读取网页 1 次';
  const shown=answerFooter(content,[]);
  assert.equal(shown.meta,'DeepSeek Flash · 全文 45/45 页 · 联网搜索 2 次，读取网页 1 次');
  assert.equal(shown.body,'回答\n\n### 来源\n\n1. [DOI](https://doi.org/10.1000/x)','the sources stay in the shown answer');
  assert.equal(answerFooter('答\n\n> 回答依据：Claude Opus 5.5 · 全文 6/6 页 · 联网搜索 0 次').meta,'Claude Opus 5.5 · 全文 6/6 页');
  assert.equal(answerFooter('答\n\n> 回答依据：m · 全文 6/6 页 · 联网搜索 0 次，读取网页 0 次').meta,'m · 全文 6/6 页');
  assert.equal(answerFooter('答\n\n> 回答依据：m · 全文 6/6 页 · 联网搜索 0 次，读取网页 1 次').meta,'m · 全文 6/6 页 · 读取网页 1 次','actual page reads remain visible without a zero-search label');
  assert.equal(answerFooter('旧\n\n> 回答模型：DeepSeek · deepseek-flash\n>\n> 依据范围：已发送全文 45/45 页').meta,'deepseek-flash · 全文 45/45 页');
  const html=renderToStaticMarkup(React.createElement(AiChatMessage,{message:{id:'a',role:'assistant',content},meta:shown.meta},React.createElement('div',{className:'markdown'},'x')));
  assert.match(html,/<p class="chat-answer-meta">DeepSeek Flash · 全文 45\/45 页 · 联网搜索 2 次，读取网页 1 次<\/p>/);
});

test('a web link in an answer opens in a new tab; other clicks are left alone',()=>{
  const link=href=>({closest:selector=>selector==='.markdown a[href]'?{getAttribute:()=>href}:null});
  const opened=[];let prevented=0;
  const event=(target,extra={})=>({target,button:0,preventDefault(){prevented+=1;},...extra});
  assert.equal(openAnswerLink(event(link('https://doi.org/10.1000/x')),url=>opened.push(url)),true);
  assert.deepEqual(opened,['https://doi.org/10.1000/x']);assert.equal(prevented,1);
  assert.equal(openAnswerLink(event(link('#note')),url=>opened.push(url)),false);
  assert.equal(openAnswerLink(event(link('javascript:alert(1)')),url=>opened.push(url)),false);
  assert.equal(openAnswerLink(event({closest:()=>null}),url=>opened.push(url)),false);
  assert.equal(openAnswerLink(event(link('https://a.example'),{metaKey:true}),url=>opened.push(url)),false,'a modified click keeps the browser default');
  assert.equal(opened.length,1);assert.equal(prevented,1);
});

test('HOF-20261122-004/005: the web search hint shows only its state; suggestions are short chips asking the full question',()=>{
  const page=readFileSync(new URL('../../web/src/reader/ReaderPage.jsx',import.meta.url),'utf8');
  assert.match(page,/reason=\{webState\.available\?undefined:tr\(webState\.reason\)\}/);
  assert.doesNotMatch(page,/可搜索网页核对 DOI/);
  const tools=readFileSync(new URL('../../web/src/reader/ReaderTools.jsx',import.meta.url),'utf8');
  assert.match(tools,/\{label:"核心问题",question:"这篇论文的核心问题是什么？"\}/);
  assert.match(tools,/aria-label=\{tr\(q\.question\)\} onClick=\{\(\)=>ask\('chat',tr\(q\.question\),''\)\}>\{tr\(q\.label\)\}/);
  assert.doesNotMatch(tools,/ai-suggestion-label/);
});
