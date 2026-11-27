import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const require=createRequire(new URL('../../package.json',import.meta.url));
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem(){return 'zh';},setItem(){}}});
const built=await build({stdin:{contents:`export {AiChatMessage,AiPendingQuestion} from './reader/AiChatMessage.jsx';export {AiAnswerSource,AiQuestionAttachments,AiQuestionSelection,sourcePageRanges} from './shared/AiAnswerSource.jsx';export {setLanguage} from './shared/i18n.js';`,resolveDir:fileURLToPath(new URL('../../web/src/',import.meta.url)),loader:'js'},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty','.jsx':'jsx'},jsx:'transform',logLevel:'silent'});
const mod={exports:{}};Function('require','module','exports',built.outputFiles[0].text)(require,mod,mod.exports);
const {AiChatMessage,AiPendingQuestion,AiAnswerSource,AiQuestionAttachments,AiQuestionSelection,sourcePageRanges,setLanguage}=mod.exports;setLanguage('zh');
const render=(Component,props)=>renderToStaticMarkup(React.createElement(Component,props));
const source={status:'known',paper_title:'Original PDF',pdf_sha256:'a'.repeat(64),pages:[1,3],provider:'synthetic',model:'m',state:'complete',segments:[{page:1,quote:'Original first page',rects:[]},{page:3,quote:'Original third page',rects:[]}],figures:[{page:1,rect:[0,0,.2,.2],label:'Figure 2',image:'data:image/png;base64,iVBORw0KGgo='}]};

test('completed and reopened questions display the immutable selection and exact inline figure',()=>{
 const html=render(AiAnswerSource,{source});
 assert.match(html,/Original first page/);assert.match(html,/Original third page/);assert.match(html,/Figure 2/);assert.match(html,/src="data:image\/png;base64,iVBORw0KGgo="/);
 assert.doesNotMatch(html,/\/crop\?|\/page\/|https:\/\//);
});
test('successful answer saving changes its primary action to the same saved note',()=>{
 const html=render(AiChatMessage,{message:{id:'answer',role:'assistant',saved_note:{status:'saved',note_id:'fixed-note'},provenance:source},onViewNote(){}});
 assert.match(html,/查看笔记/);assert.doesNotMatch(html,/>存为笔记</);
});
test('result actions put optional Edit before one-click Save as note in both languages',()=>{
 for(const [language,edit,save] of [['zh','编辑','存为笔记'],['en','Edit','Save as note']]){
  setLanguage(language);
  const html=render(AiChatMessage,{message:{id:'answer',role:'assistant',content:'Answer',provenance:source}});
  const actions=html.slice(html.indexOf('class="chat-result-actions"'));
  assert.ok(actions.indexOf('>'+edit+'</button>')<actions.indexOf('>'+save+'</button>'));
  assert.doesNotMatch(html,/Edit before saving|编辑后保存/);
 }
 setLanguage('zh');
});
test('deleted associations show explicit new-save intent and historical unknown stays unanchored',()=>{
 const html=render(AiChatMessage,{message:{id:'answer',role:'assistant',saved_note:{status:'deleted',note_id:'deleted-note'}}});
 assert.match(html,/重新存为笔记/);assert.match(html,/原笔记已删除/);assert.match(html,/来源未知/);assert.doesNotMatch(html,/来源页码|第 1 页/);
});
test('imported remote or active image links are never rendered as a source resource',()=>{
 const html=render(AiAnswerSource,{source:{...source,figures:[{...source.figures[0],image:'https://example.invalid/tracker.png'}]}});
 assert.doesNotMatch(html,/example\.invalid|<img/);assert.match(html,/图像快照不可用/);
});
test('reader uses the authoritative answer endpoint and never composes an AI note from its current page',()=>{
 const page=readFileSync(new URL('../../web/src/reader/ReaderPage.jsx',import.meta.url),'utf8');
 assert.match(page,/\/ai\/answers\//);assert.match(page,/m\.answer_id\|\|m\.id/);assert.match(page,/onViewNote=\{viewSavedNote\}/);assert.doesNotMatch(page,/answerNoteContent/);
});
test('an interrupted or deleted answer never appears complete or pending',()=>{
 assert.match(render(AiAnswerSource,{source:{...source,state:'interrupted'}}),/已中断，未自动重发/);
 assert.match(render(AiAnswerSource,{source:{...source,state:'deleted'}}),/回答已删除/);
});

test('source pages compact continuous runs without filling gaps or changing the snapshot',()=>{
 const pages=Object.freeze([10,3,2,1,5,8,9,3]);
 assert.equal(sourcePageRanges(pages),'1–3, 5, 8–10');
 assert.equal(sourcePageRanges(Array.from({length:37},(_,i)=>i+1)),'1–37');
 assert.deepEqual(pages,[10,3,2,1,5,8,9,3]);
});
test('one folded source entry keeps full question and moves service identity into a second folded level',()=>{
 const frozen=Object.freeze({...source,question:'Original question\n中文 & full text',service_host:'model.example',sent_at:12345});
 const html=render(AiAnswerSource,{source:frozen,technicalDetails:'Process evidence'});
 assert.match(html,/^<details class="chat-answer-details chat-source"><summary>查看来源<\/summary>/);
 assert.match(html,/Original question\n中文 &amp; full text/);
 assert.match(html,/<details class="chat-answer-details chat-source-technical"><summary>技术信息<\/summary><p>Process evidence<\/p><p>PDF SHA-256/);
 assert.doesNotMatch(html,/<details[^>]* open|<summary>[^<]*(?:1, 3|synthetic|model\.example)/);
 assert.equal((html.match(/PDF SHA-256/g)||[]).length,1);
 assert.equal(frozen.question,'Original question\n中文 & full text');
});
test('partial, unknown and changed PDF source warnings remain visible before folded content',()=>{
 for(const state of ['partial','unfinished','failed','interrupted']){
  const html=render(AiAnswerSource,{source:{...source,state}});
  assert.match(html,/^<p class="chat-source-warning" role="status">/);
  assert.ok(html.indexOf('</p>')<html.indexOf('<details'));
 }
 const partial=render(AiAnswerSource,{source:{...source,coverage:{text_pages:[1,3],missing_pages:[2]}}});
 assert.doesNotMatch(partial,/chat-source-warning/);
 assert.match(partial,/<p class="chat-source-missing">无可提取文字的页码 2<\/p>/);
 const changed=render(AiAnswerSource,{source,currentPdfSha:'b'.repeat(64),onLocate(){}});
 assert.match(changed,/^<p[^>]*>来源对应的 PDF 版本已变化，无法定位/);
 assert.doesNotMatch(changed,/>返回原文</);
 assert.match(changed,/Original first page/,'immutable source remains inspectable');
 assert.match(render(AiAnswerSource,{source:{status:'unknown'}}),/^<p[^>]*>来源未知/);
});
test('source controls are localized without translating original question or excerpts',()=>{
 setLanguage('en');
 const html=render(AiAnswerSource,{source:{...source,question:'原始中文问题'},onLocate(){}});
 assert.match(html,/<summary>View source<\/summary>/);assert.match(html,/<summary>Technical information<\/summary>/);
 assert.match(html,/Original question/);assert.match(html,/Return to source/);assert.match(html,/View attached image/);
 assert.match(html,/原始中文问题/);assert.match(html,/Original first page/);
 setLanguage('zh');
});

test('source navigation and figure opening use the same frozen part and exact image',()=>{
 let opened=null;const hooks={...React,useState:()=>[opened,value=>{opened=value;}]};
 const local={exports:{}};Function('require','module','exports',built.outputFiles[0].text)(name=>name==='react'?hooks:require(name),local,local.exports);
 local.exports.setLanguage('zh');
 const calls=[],props={source,onLocate:(part,snapshot)=>calls.push({part,snapshot})};
 const nodes=tree=>React.Children.toArray(tree).flatMap(node=>React.isValidElement(node)?[node,...nodes(node.props.children)]:[]);
 let tree=local.exports.AiAnswerSource(props),all=nodes(tree);
 const back=all.filter(node=>node.type==='button'&&node.props.children==='返回原文');
 back[2].props.onClick();assert.equal(calls[0].part,source.segments[1]);assert.equal(calls[0].snapshot,source);
 all.find(node=>node.type==='button'&&node.props.children==='查看附图').props.onClick();
 tree=local.exports.AiAnswerSource(props);all=nodes(tree);
 const modal=all.find(node=>typeof node.type==='function'&&node.props.title==='发送时的图表');
 assert.ok(modal);assert.ok(nodes(modal.props.children).some(node=>node.type==='img'&&node.props.src===source.figures[0].image));
 modal.props.onClose();assert.equal(opened,null);
});


test('a saved user question shows only actual attachments while the answer owns coverage and source details',()=>{
 const long='A selected sentence 中文 '.repeat(14),snapshot={...source,segments:[{page:3,quote:long,rects:[[.1,.2,.3,.4]]}],coverage:{text_pages:[1,3],missing_pages:[2]}};
 const user=render(AiChatMessage,{message:{id:'q',role:'user',provenance:snapshot},children:React.createElement('p',null,'My exact question')});
 assert.match(user,/My exact question/);assert.match(user,/所选内容/);assert.ok(user.includes(long));assert.match(user,/查看附图/);assert.match(user,/Figure 2/);
 assert.doesNotMatch(user,/查看来源|无可提取文字|PDF SHA|synthetic|model\.example|技术信息/);
 const ordinary=render(AiChatMessage,{message:{id:'q2',role:'user',provenance:{...snapshot,segments:[],figures:[]}},children:'Plain question'});
 assert.match(ordinary,/Plain question/);assert.doesNotMatch(ordinary,/chat-question-selection|查看来源|查看附图|来源未知|chat-source-warning/);
 const answer=render(AiAnswerSource,{source:snapshot});assert.match(answer,/查看来源/);assert.match(answer,/无可提取文字的页码 2/);assert.doesNotMatch(answer,/chat-source-warning/);
});

test('43 text pages out of45 keep missing pages42–43 inside folded source, while zero text and actual errors stay visible',()=>{
 const pages=Array.from({length:45},(_,i)=>i+1),text=pages.filter(p=>p!==42&&p!==43),snapshot={...source,pages,figures:[],coverage:{text_pages:text,missing_pages:[42,43]}};
 const html=render(AiAnswerSource,{source:snapshot});assert.ok(html.startsWith('<details'));assert.match(html,/无可提取文字的页码 42–43/);assert.match(html,/来源页码 1–41, 44–45/);assert.doesNotMatch(html,/chat-source-warning| open/);
 const empty=render(AiAnswerSource,{source:{...snapshot,coverage:{text_pages:[],missing_pages:pages}}});assert.match(empty,/^<p class="chat-source-warning" role="status">无可提取正文/);
 const imageOnly=render(AiAnswerSource,{source:{...snapshot,figures:source.figures,coverage:{text_pages:[],missing_pages:[1]}}});assert.doesNotMatch(imageOnly,/chat-source-warning/,'a real image input does not require text');
 for(const state of ['partial','unfinished','failed','cancelled','interrupted'])assert.match(render(AiAnswerSource,{source:{...snapshot,state}}),/^<p class="chat-source-warning"/);
 assert.deepEqual(snapshot.coverage.missing_pages,[42,43]);assert.equal(snapshot.pages.length,45);
});

test('actual question image opens from the retained bytes even after PDF replacement; invalid remote image never fetches',()=>{
 let opened=null;const hooks={...React,useState:()=>[opened,value=>{opened=value;}]},local={exports:{}};
 Function('require','module','exports',built.outputFiles[0].text)(name=>name==='react'?hooks:require(name),local,local.exports);
 const nodes=tree=>React.Children.toArray(tree).flatMap(node=>React.isValidElement(node)?[node,...nodes(node.props.children)]:[]);
 let all=nodes(local.exports.AiQuestionAttachments({source}));all.find(n=>n.type==='button').props.onClick();
 all=nodes(local.exports.AiQuestionAttachments({source}));const modal=all.find(n=>typeof n.type==='function'&&n.props.title==='发送时的图表');assert.ok(modal);assert.ok(nodes(modal.props.children).some(n=>n.type==='img'&&n.props.src===source.figures[0].image));modal.props.onClose();assert.equal(opened,null);
 const bad=render(AiQuestionAttachments,{source:{...source,figures:[{...source.figures[0],image:'https://private.invalid/image.png'}]}});assert.doesNotMatch(bad,/private\.invalid|<img|<button/);assert.match(bad,/图像快照不可用/);
});


test('pending selection disclosure keeps all text and each frozen cross-page fragment',()=>{
 const parts=Object.freeze([Object.freeze({page:2,quote:'全文保留'.repeat(40)}),Object.freeze({page:5,quote:'Second selected fragment'})]);
 const html=render(AiQuestionSelection,{segments:parts,text:'not a replacement'});
 assert.equal((html.match(/<details/g)||[]).length,2);assert.ok(html.includes(parts[0].quote));assert.ok(html.includes(parts[1].quote));assert.doesNotMatch(html,/not a replacement|查看来源|无可提取文字/);
 const fallback=render(AiQuestionSelection,{text:parts[0].quote});assert.ok(fallback.includes(parts[0].quote));
});


test('a reopened running question exposes its same durable attachments without gaining retry or a reconstructed request',()=>{
 const item={key:'resumed',question:'Resumed question',body:null,selection:'',provenance:source,status:'streaming',text:'Partial answer'};
 const html=render(AiPendingQuestion,{item,renderText:text=>text});assert.match(html,/Resumed question/);assert.match(html,/Original first page/);assert.match(html,/Original third page/);assert.match(html,/Figure 2/);assert.doesNotMatch(html,/查看来源|PDF SHA|无可提取文字|重试<|再次发送/);assert.equal(item.body,null);
 const reader=readFileSync(new URL('../../web/src/reader/ReaderPage.jsx',import.meta.url),'utf8');assert.match(reader,/provenance:run.provenance/);
});
