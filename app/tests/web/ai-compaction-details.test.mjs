// HOF-20261122-006 (PD-AI-001 压缩结果显示): a compacted answer shows one line with the model and an honest coverage
// marker; the process details open on demand under 详情; old stored answers with the long note render the same way
// (parsed at display, stored text untouched); unverifiable citations are marked where cited; a saved note keeps the
// provenance and warnings. HOF-20261122-007: no web change beyond the display of reuse details.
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
const entry=`export {AiChatMessage} from './reader/AiChatMessage.jsx';export * from './reader/aiAnswerFooter.js';export {setLanguage} from './shared/i18n.js';`;
const built=await build({stdin:{contents:entry,resolveDir:fileURLToPath(new URL('../../web/src/',import.meta.url)),loader:'js'},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty','.jsx':'jsx'},jsx:'transform',logLevel:'silent'});
const mod={exports:{}};Function('require','module','exports',built.outputFiles[0].text)(require,mod,mod.exports);
const {AiChatMessage,answerFooter,answerNoteContent,setLanguage}=mod.exports;
const read=path=>readFileSync(new URL('../../web/src/'+path,import.meta.url),'utf8');
const en=JSON.parse(read('shared/locales/en.json'));

const NEW_PAPER='结论见 [第 2 页]，另见 [第 9 页] 与第 3–4 页。\n\n> 压缩详情：论文正文分 3 段由 small-model 摘要；最终回答只看到摘要，未直接读取全部原文，可能遗漏细节，页码请对照原文核实（本次共 4 次请求，其中整理 3 次）。回答中的第 9 页不在摘要的页码标记中，无法核验。\n\n> 回答依据：small-model · 摘要覆盖 6/6 页';
const OLD_PAPER='旧回答 [第 1 页] [第 40 页]\n\n> 上下文已自动压缩：论文正文超出模型窗口，已分 2 段由 small-model 摘要后再回答；最终回答只看到摘要，未直接读取全部原文，摘要可能遗漏细节，页码请对照原文核实（共 3 次请求，其中包括超长后的一次自动重试）。第 1–6 页的摘要达到长度上限，可能不完整。回答中的第 40 页不在摘要的页码标记中，无法核验。\n\n> 回答依据：small-model · 全文 6/6 页（分段压缩）';

test('a new compacted answer: one short line, details on demand, unverifiable pages marked at the citation',()=>{
  setLanguage('zh');
  const shown=answerFooter(NEW_PAPER,[]);
  assert.equal(shown.meta,'small-model · 摘要覆盖 6/6 页');
  assert.equal(shown.body,'结论见 [第 2 页]，另见 [第 9 页]（不可验证） 与第 3–4 页。','only the cited page no summary marks');
  assert.match(shown.details,/^论文正文分 3 段由 small-model 摘要；最终回答只看到摘要/);
  assert.doesNotMatch(shown.body,/压缩详情|整理|请求/,'no process text in the answer itself');
});

test('an old stored answer with the long note renders in the same short form; stored text untouched',()=>{
  const frozen=Object.freeze({content:OLD_PAPER});
  const shown=answerFooter(frozen.content,[]);
  assert.equal(shown.meta,'small-model · 摘要覆盖 6/6 页 · 摘要可能不完整');
  assert.equal(shown.body,'旧回答 [第 1 页] [第 40 页]（不可验证）');
  assert.match(shown.details,/^论文正文超出模型窗口，已分 2 段/);
  assert.equal(frozen.content,OLD_PAPER);
  const forms={
    '已发送 5/6 页，第 4 页无可提取文字（分段压缩）':'摘要覆盖 5/6 页，第 4 页无可提取文字',
    '第 3–5 页（3/45 页，分段压缩）':'第 3–5 页（摘要覆盖 3/45 页）',
    '选区（第 2 页，分段压缩）':'选区摘要（第 2 页）',
    '已发送 5/6 页，第 4 页无可提取文字 · 较早对话已压缩':'已发送 5/6 页，第 4 页无可提取文字 · 较早对话已摘要',
    '全文 6/6 页（分段压缩） · 联网搜索 1 次':'摘要覆盖 6/6 页 · 联网搜索 1 次',
  };
  for(const [old,current] of Object.entries(forms))
    assert.equal(answerFooter('答\n\n> 上下文已自动压缩：x\n\n> 回答依据：m · '+old).meta,'m · '+current,old);
  assert.equal(answerFooter('答\n\n> 上下文已自动压缩：A 的摘要达到长度上限，可能不完整。\n\n> 回答依据：m · 全文 6/6 页（分段压缩） · 联网搜索 1 次').meta,'m · 摘要覆盖 6/6 页 · 摘要可能不完整 · 联网搜索 1 次');
});

test('history-only and reused-snapshot answers keep the paper scope and say the conversation was summarized',()=>{
  const reuse='答\n\n> 压缩详情：沿用已保存的对话摘要（由 m 生成，覆盖较早的 4 条消息），之后的对话按原文发送（本次共 1 次请求，其中整理 0 次）。\n\n> 回答依据：m · 全文 6/6 页 · 较早对话已摘要';
  const shown=answerFooter(reuse,[]);
  assert.deepEqual([shown.body,shown.meta],['答','m · 全文 6/6 页 · 较早对话已摘要']);
  assert.match(shown.details,/沿用已保存的对话摘要/);
  assert.deepEqual(answerFooter('未压缩\n\n> 回答依据：m · 全文 6/6 页'),{body:'未压缩',meta:'m · 全文 6/6 页',details:''},'an uncompacted answer is unchanged');
  assert.equal(answerFooter('引用 [第 9 页]\n\n> 回答依据：m · 全文 6/6 页').body,'引用 [第 9 页]','no marks without a compaction note');
});

test('the 详情 disclosure is folded, reachable by keyboard, and absent for uncompacted answers',()=>{
  setLanguage('zh');
  const shown=answerFooter(NEW_PAPER,[]);
  const html=renderToStaticMarkup(React.createElement(AiChatMessage,{message:{id:'a',role:'assistant',content:NEW_PAPER},meta:shown.meta,details:shown.details,onSave(){}},React.createElement('div',{className:'markdown'},'x')));
  assert.match(html,/<p class="chat-answer-meta">small-model · 摘要覆盖 6\/6 页<\/p><details class="chat-answer-details"><summary>详情<\/summary><p>论文正文分 3 段/);
  assert.doesNotMatch(html,/<details[^>]* open/,'closed until asked');
  assert.equal((html.match(/论文正文分 3 段/g)||[]).length,1,'shown once');
  const plain=renderToStaticMarkup(React.createElement(AiChatMessage,{message:{id:'b',role:'assistant',content:'x'},meta:'m · 全文 1/1 页',onSave(){}}));
  assert.doesNotMatch(plain,/chat-answer-details/);
  setLanguage('en');
  assert.match(renderToStaticMarkup(React.createElement(AiChatMessage,{message:{id:'a',role:'assistant',content:''},meta:'m',details:'d',onSave(){}})),/<summary>Details<\/summary>/);
  assert.equal(en['不可验证'],'unverifiable');
  setLanguage('zh');
  assert.match(read('reader/ReaderPage.jsx'),/details=\{shown\.details\}/);
  assert.match(read('reader/ai-chat.css'),/\.chat-answer-details>p\{[^}]*overflow-wrap:anywhere/);
});

test('a saved note keeps the provenance line, the incomplete warning, the unverifiable marks and web sources',()=>{
  setLanguage('zh');
  assert.equal(answerNoteContent(OLD_PAPER),'旧回答 [第 1 页] [第 40 页]（不可验证）\n\n> small-model · 摘要覆盖 6/6 页 · 摘要可能不完整');
  const web='答 [第 9 页]\n\n### 来源\n\n1. [DOI](https://doi.org/10.1000/x)\n\n> 压缩详情：x。回答中的第 9 页不在摘要的页码标记中，无法核验。\n\n> 回答依据：m · 摘要覆盖 6/6 页 · 联网搜索 1 次';
  assert.equal(answerNoteContent(web),'答 [第 9 页]（不可验证）\n\n### 来源\n\n1. [DOI](https://doi.org/10.1000/x)\n\n> m · 摘要覆盖 6/6 页 · 联网搜索 1 次');
});
