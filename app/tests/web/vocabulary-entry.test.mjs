import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {vocabularyEntry,vocabularySource} from '../../web/src/notes/vocabularyEntryModel.js';

const require=createRequire(new URL('../../package.json',import.meta.url));
const built=await build({entryPoints:[fileURLToPath(new URL('../../web/src/notes/VocabularyEntry.jsx',import.meta.url))],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent'});
const ui=(()=>{const module={exports:{}};Function('require','module','exports',built.outputFiles[0].text)(name=>name==='react'?React:require(name),module,module.exports);return module.exports;})();

const saved={id:'n1',kind:'vocabulary',quote:'simultaneous',content:'英 /ˌsɪm.əlˈteɪ.ni.əs/\n\n美 /ˌsaɪ.məlˈteɪ.ni.əs/\n\nadj. 同时的；同步的',paper_id:'p1',paper_title:'Synthetic paper',page:4,segments:[{page:4,quote:'occurring simultaneous with the stimulus'}]};

test('stored phonetics and meanings are shown as saved; nothing is generated', () => {
  const entry=vocabularyEntry(saved);
  assert.equal(entry.term,'simultaneous');assert.equal(entry.raw,false);
  assert.deepEqual(entry.phonetics,[{label:'英',notation:'/ˌsɪm.əlˈteɪ.ni.əs/'},{label:'美',notation:'/ˌsaɪ.məlˈteɪ.ni.əs/'}]);
  assert.equal(entry.text,'adj. 同时的；同步的');
  assert.deepEqual(vocabularyEntry({...saved,content:'美 /a/\n\nn. 例子'}).phonetics,[{label:'美',notation:'/a/'}],'a missing accent gets no placeholder');
  const mw=vocabularyEntry({...saved,content:'韦氏 \\ˌsī-məl-ˈtā-nē-əs\\ https://media.merriam-webster.com/audio/prons/en/us/mp3/s/simult02.mp3\n\nadjective\n1. existing at the same time'});
  assert.deepEqual(mw.phonetics,[{label:'韦氏音标',notation:'\\ˌsī-məl-ˈtā-nē-əs\\'}],'Merriam-Webster notation is named as such, not IPA, and its audio address is not shown');
  assert.equal(mw.raw,false);assert.doesNotMatch(mw.text,/https:/);
  const forms=vocabularyEntry({...saved,content:'英 /a/\n\nv. 跑\n\n词形变化：\n过去式 ran\n现在分词 running'});
  assert.deepEqual(forms.wordForms,['过去式 ran','现在分词 running']);
});

test('unrecognised or old Markdown content falls back to the original text, never dropped', () => {
  for(const content of ['# Heading\n\nsome **markdown** body','just a meaning without phonetics','英 /a/\n\n> quoted\n\nmore']){
    const entry=vocabularyEntry({...saved,content});
    assert.equal(entry.raw,true,content);assert.equal(entry.text,content.trim());assert.deepEqual(entry.phonetics,[]);
  }
});

test('source info is only what is stored: page, title, reasons and context', () => {
  assert.deepEqual(vocabularySource(saved),{page:4,title:'Synthetic paper',hasPaper:true,canLocate:true,reason:'',context:['occurring simultaneous with the stimulus']});
  assert.equal(vocabularySource({...saved,page:0}).canLocate,false);
  assert.match(vocabularySource({...saved,page:0}).reason,/不能精确定位/);
  assert.equal(vocabularySource({...saved,paper_id:'',page:0}).reason,'没有可用的来源论文');
});

test('compact entry has no quote block, type badge, text Edit button or paper footer; three 14 px icon actions', () => {
  const html=renderToStaticMarkup(React.createElement(ui.VocabularyEntry,{note:saved,sourceHref:'/papers/p1?page=4',onEdit(){},onDelete(){}}));
  assert.doesNotMatch(html,/<blockquote|单词 \/ 短语|Word\/phrase|>编辑<\/button>|note-paper/);
  assert.match(html,/class="vocab-term" lang="en">simultaneous</);
  assert.equal((html.match(/class="vocab-icon"/g)||[]).length,2);
  assert.match(html,/aria-label="笔记操作"/);
  assert.match(html,/href="\/papers\/p1\?page=4"[^>]*title="Synthetic paper · 第 4 页"/);
  assert.equal((html.match(/width="14"/g)||[]).length,2);
  assert.match(html,/class="vocab-phonetics"/);assert.doesNotMatch(html,/vocab-source|vocab-tags/,'source panel and empty tags are not shown by default');
  const none=renderToStaticMarkup(React.createElement(ui.VocabularyEntry,{note:{...saved,paper_id:'',page:0},onEdit(){},onDelete(){}}));
  assert.match(none,/<button type="button" class="vocab-icon" disabled="" aria-label="定位来源：没有可用的来源论文"/);
});
