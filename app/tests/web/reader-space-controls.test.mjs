import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';

const require=createRequire(new URL('../../package.json',import.meta.url));
const storageDescriptor=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem(){return null;},setItem(){}}});
test.after(()=>{if(storageDescriptor)Object.defineProperty(globalThis,'localStorage',storageDescriptor);else delete globalThis.localStorage;});
// Markdown sanitization belongs to its browser tests; these components render
// controlled navigation labels and questions, without rendering user Markdown.
const output=await build({stdin:{contents:"export {ReaderNavigation} from './reader/ReaderNavigation';export {DeepReading,AiSuggestions} from './reader/ReaderTools';export {setLanguage} from './shared/i18n';",resolveDir:fileURLToPath(new URL('../../web/src',import.meta.url)),loader:'jsx'},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent',plugins:[{name:'dompurify-browser-boundary',setup(builder){builder.onResolve({filter:/^dompurify$/},()=>({path:'dompurify',namespace:'test-boundary'}));builder.onLoad({filter:/.*/,namespace:'test-boundary'},()=>({contents:'export default {sanitize: value=>value};',loader:'js'}));}}]});
const module={exports:{}};Function('require','module','exports',output.outputFiles[0].text)(require,module,module.exports);
const {ReaderNavigation,DeepReading,AiSuggestions,setLanguage}=module.exports;
const render=(component,props)=>renderToStaticMarkup(React.createElement(component,props));
const navigation={pid:'synthetic-paper',info:{toc:[[1,'Introduction',1],[1,'Unknown destination',0],[1,'Results',3]]},page:3,pages:4,search:'intensity',results:[{id:'3:0',page:3,matchIndex:0,ordinal:1,selected:true,snippet:'Measured intensity'}],searchState:{query:'intensity',current:1,total:1,pending:false,wrapped:false},onMode(){assert.fail('render changed mode');},onSearch(){assert.fail('render searched');},onSearchResult(){assert.fail('render navigated');},onPage(){assert.fail('render turned page');}};

test('docked navigation exposes only three named icon tabs, one tab stop and matching active panel',()=>{
  for(const language of ['zh','en']){
    setLanguage(language);
    for(const mode of ['outline','pages','search']){
      const html=render(ReaderNavigation,{...navigation,mode});
      const header=html.match(/<header class="reader-navigation-header">([\s\S]*?)<\/header>/)?.[1];
      assert.ok(header);assert.equal((header.match(/<button /g)||[]).length,3);
      const tabs=[...header.matchAll(/<button\b[^>]*role="tab"[^>]*>/g)].map(match=>match[0]);
      assert.equal(tabs.length,3);
      assert.equal(tabs.filter(tab=>tab.includes('tabindex="0"')).length,1);
      assert.equal(tabs.filter(tab=>tab.includes('tabindex="-1"')).length,2);
      assert.ok(tabs.every(tab=>/aria-label="[^"]+"/.test(tab)));
      assert.match(tabs.find(tab=>tab.includes('aria-selected="true"')),new RegExp(`id="navigation-tab-${mode}"`));
      assert.match(html,new RegExp(`role="tabpanel" id="navigation-${mode}" aria-labelledby="navigation-tab-${mode}"`));
      // Every header control has a visible icon and an accessible name; the
      // browser geometry check separately verifies the 32px CSS row height.
      assert.equal((header.match(/<svg /g)||[]).length,3);
    }
  }
  setLanguage('zh');
});

test('only the drawer consumes the provided unique toggle node, with no independent close or dock slot',()=>{
  const toggle=React.createElement('button',{'data-unique-toggle':'yes','aria-label':'Synthetic unique navigation toggle'});
  for(const layout of ['docked','closed','hidden'])assert.doesNotMatch(render(ReaderNavigation,{...navigation,mode:'outline',layout,toggle}),/data-unique-toggle|PanelLeftClose|收起左侧导航/);
  const drawer=render(ReaderNavigation,{...navigation,mode:'outline',layout:'drawer',toggle});
  const header=drawer.match(/<header class="reader-navigation-header">([\s\S]*?)<\/header>/)?.[1];
  assert.equal((header.match(/data-unique-toggle/g)||[]).length,1);assert.equal((header.match(/<button /g)||[]).length,4);
  assert.match(header,/^<button data-unique-toggle/);
});

test('a hidden drawer remains mounted but is hidden and inert, while a visible dock has neither restriction',()=>{
  const hidden=render(ReaderNavigation,{...navigation,mode:'search',layout:'drawer',hidden:true});
  assert.match(hidden,/<aside\b[^>]*data-layout="drawer"[^>]*hidden=""[^>]*inert=""/);
  assert.match(hidden,/value="intensity"/);assert.match(hidden,/Measured intensity/);
  const visible=render(ReaderNavigation,{...navigation,mode:'outline',hidden:false});
  const aside=visible.match(/<aside\b[^>]*>/)[0];
  assert.doesNotMatch(aside,/\b(?:hidden|inert)=/);
  assert.match(visible,/aria-current="location"[^>]*><span class="toc-title">Results/);
  assert.match(visible,/<button[^>]*disabled=""[^>]*><span class="toc-title">Unknown destination/);
});

test('navigation still renders lazy page thumbnails and actual search results without running actions',()=>{
  const pages=render(ReaderNavigation,{...navigation,mode:'pages'});
  assert.equal((pages.match(/loading="lazy"/g)||[]).length,4);
  for(let page=1;page<=4;page++)assert.ok(pages.includes(`/api/papers/synthetic-paper/page/${page}/image?scale=.35`));
  assert.equal((pages.match(/aria-current="page"/g)||[]).length,1);
  const search=render(ReaderNavigation,{...navigation,mode:'search'});
  assert.match(search,/Measured intensity/);assert.equal((search.match(/class="search-result(?: active)?"/g)||[]).length,1);
});

test('deep reading keeps all ten questions and existing tag recognition while removing daily provenance disclaimers',()=>{
  setLanguage('zh');
  const questions=['这篇论文要解决什么问题？','为什么这个问题值得研究？','已有方法的不足是什么？','作者提出的核心假设是什么？','方法的关键步骤和输入输出是什么？','实验设计与对照是否充分？','哪些结果直接支持主要结论？','图表与统计结果该如何理解？','局限性和适用范围是什么？','这篇论文如何影响我的研究，下一步可做什么？'];
  const notes=Object.freeze([Object.freeze({tags:Object.freeze(['精读十问']),content:'Original answer'}),Object.freeze({tags:Object.freeze(['精读十问','method']),content:'Another answer'}),Object.freeze({tags:Object.freeze(['method']),content:'#精读十问 is only prose'})]);
  const props={notes,page:3,compose(){assert.fail('render composed a note');},ask(){assert.fail('render sent a model request');}};
  const html=render(DeepReading,{...props,busy:false});
  assert.match(html,/<section class="deep-reading"[^>]*aria-label="精读十问">/);
  const options=[...html.matchAll(/<option\b[^>]*>(.*?)<\/option>/g)].map(match=>match[1]);
  assert.deepEqual(options,questions.map((question,index)=>`${index+1}. ${question}`));
  assert.match(html,/已保存 2 条回答，可在“总结”中按 #精读十问 筛选。/);
  assert.doesNotMatch(html,/ReadPaper|非.*原版题库|本地自定义模板/);
  const busy=render(DeepReading,{...props,busy:true});
  assert.match(busy,/<button[^>]*disabled=""[^>]*>向 AI 提问<\/button>/);
  assert.match(busy,/<button class="btn small">写下我的回答<\/button>/);
  assert.equal(notes[0].content,'Original answer');assert.deepEqual(notes[0].tags,['精读十问']);
});

test('QA A12: one 建议问题 row; presets disappear once chatting while 精读十问 stays reachable (PD-AI-008)',()=>{
  setLanguage('zh');
  const props={notes:[],page:1,compose(){assert.fail('render composed');},ask(){assert.fail('render asked');},busy:false};
  const fresh=render(AiSuggestions,props);
  const row=fresh.match(/<div class="ai-suggestion-row" role="group" aria-label="建议问题">([\s\S]*?)<\/div>/)?.[1];
  assert.ok(row);
  assert.deepEqual([...row.matchAll(/<button[^>]*>(?:<svg[\s\S]*?<\/svg>)?([^<]*)<\/button>/g)].map(m=>m[1]),['核心问题','方法与结论','局限','精读十问']);
  assert.match(row,/class="ai-suggestion ai-deep-toggle" aria-expanded="false"/);
  assert.doesNotMatch(fresh,/deep-reading|<details|<summary/,'the ten questions open on demand from the chip');
  const chatting=render(AiSuggestions,{...props,chatting:true});
  assert.doesNotMatch(chatting,/核心问题|方法与结论|局限|ai-suggestion-label/);
  assert.equal((chatting.match(/<button /g)||[]).length,1);assert.match(chatting,/精读十问<\/button>/);
  assert.match(render(AiSuggestions,{...props,busy:true}),/<button type="button" class="ai-suggestion" disabled="" aria-label="这篇论文的核心问题是什么？">核心问题/);
});


test('outline loading, failure and confirmed empty are distinct without replacing the PDF controls',()=>{
  setLanguage('zh');const props={...navigation,mode:'outline',onRetryLayout(){}};
  const pending=render(ReaderNavigation,{...props,info:{status:'loading',toc:[]}});
  assert.match(pending,/正在读取目录/);assert.doesNotMatch(pending,/没有内嵌目录|加载失败/);
  const failed=render(ReaderNavigation,{...props,info:{status:'error',toc:[],error:'503'}});
  assert.match(failed,/role="alert"/);assert.match(failed,/页面目录加载失败/);assert.match(failed,/>重试</);assert.doesNotMatch(failed,/没有内嵌目录/);
  const empty=render(ReaderNavigation,{...props,info:{status:'ready',toc:[]}});
  assert.match(empty,/没有内嵌目录/);assert.match(empty,/查看页面缩略图/);assert.doesNotMatch(empty,/加载失败|>重试</);
});
