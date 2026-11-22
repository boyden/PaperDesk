// HOF-20261121-009 r1 (PD-AI-001, PD-NET-001): the AI question preview is collapsed by default but can show every
// page, the question and the ticked history; over the budget it shows the numbers and scope choices and cannot Send.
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
const entry=`export {UserRequestPreview} from './translation/UserRequestPreview.jsx';export * from './translation/assistantPreviewModel.js';export {apiErrorMessage} from './shared/apiErrorMessage.js';export {setLanguage} from './shared/i18n.js';`;
const built=await build({stdin:{contents:entry,resolveDir:fileURLToPath(new URL('../../web/src/',import.meta.url)),loader:'js'},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty','.jsx':'jsx'},jsx:'transform',logLevel:'silent'});
const mod={exports:{}};Function('require','module','exports',built.outputFiles[0].text)(require,mod,mod.exports);
const {UserRequestPreview,coverageLabel,budgetLabel,overBudgetLabel,scopePages,scopeEstimate,toggledHistory,apiErrorMessage,setLanguage}=mod.exports;
const en=JSON.parse(readFileSync(new URL('../../web/src/shared/locales/en.json',import.meta.url),'utf8'));

const method='估算：英文等 ASCII 字符 0.3 token/字符、中日韩字符 0.6 token/字符（DeepSeek 官方经验值），其他符号 1 token/字符，再加 20% 安全余量；不是官方 tokenizer，实际计费以服务返回为准。';
const pages=[1,2,3].map(n=>({label:`第 ${n} 页`,text:`[第 ${n} 页]\npage ${n} text`,images:[],group:'page',page:n}));
const base={engine:'ai',mode:'chat',remote:true,token:'t',total_pages:3,
  coverage:{kind:'full',pages:[1,2,3],text_pages:[1,2,3],missing_pages:[],total_pages:3,full:true,note:'已发送全文 3/3 页'},
  budget:{window:131072,window_source:'DeepSeek 官方文档（2026-11-21 核对）',output_reserve:8192,overhead:200,available:122680,context_tokens:900,input_tokens:1100,excess:0,fits:true,method},
  chapters:[{index:0,title:'Intro',start:1,end:1},{index:1,title:'Methods',start:2,end:3}],
  page_tokens:[{page:1,tokens:300,has_text:true},{page:2,tokens:300,has_text:true},{page:3,tokens:300,has_text:true}],
  history:[{id:'h1',role:'user',text:'Earlier',selected:true},{id:'h2',role:'assistant',text:'Answer',selected:false}],
  review:{complete:true,kind:'chat',service:'AI 阅读助手',host:'api.deepseek.com',model:'deepseek-chat',billing:true,
    sections:[{label:'回答要求',text:'system',images:[]},{label:'文献',text:'文献：T',images:[]},...pages,
      {label:'此前的问题',text:'此前的问题：Earlier',images:[],group:'history',history_id:'h1'},{label:'这次的问题',text:'任务：Q?',images:[]}]}};
const render=(preview,extra={})=>renderToStaticMarkup(React.createElement(UserRequestPreview,{preview,onSend(){},onClose(){},onRescope(){},...extra}));

test('collapsed by default: full N/N pages, token estimate, service, domain and billing; the page texts stay hidden', () => {
  const html=render(base);
  assert.match(html,/<strong>全文 3\/3 页<\/strong>/);
  assert.match(html,/估算输入约 1,100 token；模型窗口 131,072 token，预留回答 8,192 token，正文可用 122,680 token/);
  assert.match(html,/AI 阅读助手<span> · deepseek-chat<\/span><small>api.deepseek.com<\/small>/);
  assert.match(html,/远程服务按 API 用量计费/);
  assert.ok(html.includes(method),'the estimate method is stated');
  assert.match(html,/aria-expanded="false"[^>]*>.*展开查看全部发送内容/);
  assert.ok(!html.includes('page 2 text'),'collapsed');
  assert.match(html,/发送 · Send<\/button>/);
  assert.doesNotMatch(html,/disabled=""><svg[^>]*><\/svg>发送/);
});

test('expanded: every page, the ticked history with its checkbox and the question are listed', () => {
  // Question previews start collapsed (checked in the source below); the shared section list is rendered here through a
  // preview without coverage, which starts expanded.
  const html=render({...base,coverage:undefined});
  for(const n of [1,2,3])assert.ok(html.includes(`page ${n} text`),n);
  assert.ok(html.includes('任务：Q?')&&html.includes('此前的问题：Earlier'));
  const source=readFileSync(new URL('../../web/src/translation/UserRequestPreview.jsx',import.meta.url),'utf8');
  assert.match(source,/useState\(!question\)/,'a question preview starts collapsed and expands on demand');
  assert.match(source,/type="checkbox" checked=\{selected\.get\(section\.history_id\)!==false\}/,'each history turn has a tick box');
  assert.deepEqual(toggledHistory(base.history,'h1'),[]);
  assert.deepEqual(toggledHistory(base.history,'h2'),['h1','h2']);
});

test('pages without extractable text are listed and the scope is never called full text', () => {
  const coverage={kind:'full',pages:[1,2,3],text_pages:[1,3],missing_pages:[2],total_pages:3,full:false};
  assert.equal(coverageLabel(coverage),'覆盖 2/3 页；第 2 页无可提取文字，不计为已发送');
  assert.equal(coverageLabel({kind:'pages',pages:[2,3],text_pages:[2,3],missing_pages:[],total_pages:9,full:false}),'覆盖 2/9 页');
  assert.equal(coverageLabel({kind:'selection',pages:[4],text_pages:[4],missing_pages:[],total_pages:9}),'仅发送选区（第 4 页）');
});

test('over the budget: total pages and excess tokens, page range and chapters, re-preview, and no Send', () => {
  const over={...base,token:null,budget:{...base.budget,window:16000,available:500,context_tokens:900,input_tokens:1100,excess:400,fits:false}};
  const html=render(over);
  assert.match(html,/内容放不下：共 3 页，正文约 900 token，可用 500 token，超出 400 token。/);
  assert.match(html,/<legend>发送范围<\/legend>/);
  assert.match(html,/aria-label="起始页"/);assert.match(html,/aria-label="结束页"/);
  assert.match(html,/Intro <small>第 1–1 页<\/small>/);assert.match(html,/Methods <small>第 2–3 页<\/small>/);
  assert.match(html,/按此范围重新预览/);
  assert.match(render({...over,queryBody:{page:2}}),/>当前页<\/button>/,'narrow to the current page in one click');
  assert.match(html,/<button class="btn primary" disabled=""><svg[^]*?<\/svg>发送 · Send<\/button>/,'no token, no Send');
  assert.equal(overBudgetLabel(base),'');
  assert.deepEqual(scopePages({kind:'pages',from:2,to:3},[],3),[2,3]);
  assert.deepEqual(scopePages({kind:'pages',from:3,to:2},[],3),[]);
  assert.deepEqual(scopePages({kind:'chapters',chapters:[1]},base.chapters,3),[2,3]);
  assert.deepEqual(scopeEstimate(over,{kind:'pages',from:1,to:1}),{pages:[1],tokens:300,fits:true});
  assert.equal(scopeEstimate(over,{kind:'pages',from:1,to:3}).fits,false);
  assert.ok(budgetLabel(over.budget).includes('16,000'));
});

test('a local model that fits still shows the run button; a translation preview has no scope chooser', () => {
  assert.match(render({...base,remote:false}),/在本机运行/);
  const translation=render({engine:'ai',mode:'translate_page',remote:true,token:'t',review:{complete:true,service:'AI 翻译',sections:[{label:'x',text:'y',images:[]}]}});
  assert.ok(!translation.includes('发送范围')&&!translation.includes('展开查看全部发送内容'));
});

test('every new label has an English entry; the character limit label is gone; provider text stays as is', () => {
  const keys=['全文 {0}/{1} 页','覆盖 {0}/{1} 页','；第 {0} 页无可提取文字，不计为已发送','估算输入约 {0} token；模型窗口 {1} token，预留回答 {2} token，正文可用 {3} token',
    '内容放不下：共 {0} 页，正文约 {1} token，可用 {2} token，超出 {3} token。请选择页码范围或章节后重新预览；不会自动删减或发送。','发送范围','起始页','结束页','目录章节',
    '按此范围重新预览','当前页','展开查看全部发送内容','收起发送内容','远程服务按 API 用量计费，以服务实际返回的 token 为准。',method,'模型窗口（token）','模型窗口：{0} token（{1}）',
    '下一步：填写此模型的模型窗口（token）后保存。','此模型没有可信的窗口预设，请先在 设置 → AI 模型 中填写模型窗口（token）','尚未配置 DeepSeek API 密钥，请先在 设置 → AI 模型 中填写'];
  for(const key of keys)assert.ok(en[key],key);
  assert.equal(en['上下文上限（字符）'],undefined);
  setLanguage('en');
  try{
    assert.match(render(base),/Full text, 3\/3 pages/);
    const message=apiErrorMessage("模型服务返回 HTTP 400：This model's maximum context length is 131072 tokens.。内容超过模型实际窗口；未自动重发，请缩小页码范围或章节后重新预览。");
    assert.equal(message,"The model service returned HTTP 400: This model's maximum context length is 131072 tokens.. The content exceeds the model's actual window. It was not resent automatically; narrow the page range or chapters and preview again.");
    assert.match(apiErrorMessage('模型服务返回 HTTP 400：Model Not Exist。指定模型不可用；请在 设置 → AI 模型 中选择可用的模型，不会自动改用其他模型。'),/^The model service returned HTTP 400: Model Not Exist\. The specified model is unavailable/);
  }finally{setLanguage('zh');}
});
