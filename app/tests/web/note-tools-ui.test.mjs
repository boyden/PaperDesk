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
const output=await build({stdin:{contents:"export {NoteCardMenu} from './notes/NoteCardMenu';export {NoteEditor} from './notes/NoteEditor';export {NoteMarkdownTools} from './notes/NoteMarkdownTools';export {NoteMetaRow} from './notes/NoteMetaRow';",resolveDir:fileURLToPath(new URL('../../web/src',import.meta.url)),loader:'jsx'},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent'});
const module={exports:{}};Function('require','module','exports',output.outputFiles[0].text)(require,module,module.exports);
const {NoteCardMenu,NoteEditor,NoteMarkdownTools,NoteMetaRow}=module.exports;
const render=(C,props)=>renderToStaticMarkup(React.createElement(C,props));
test('a card exposes only its compact operation trigger before opening, including unlocated notes without PDF',()=>{
  let deletes=0;const html=render(NoteCardMenu,{note:{id:'stored',page:0,kind:'vocabulary'},onDelete(){deletes++;}});
  assert.match(html,/aria-label="笔记操作"/);assert.match(html,/aria-haspopup="menu" aria-expanded="false"/);
  assert.equal((html.match(/<button /g)||[]).length,1);assert.doesNotMatch(html,/删除笔记|删除标注|href=/);assert.equal(deletes,0);
});
test('the toolbar stays five icon actions and link inputs do not write or create a second body',()=>{
  let writes=0;const html=render(NoteMarkdownTools,{onFormat(){writes++;},onLink(){},onCancelLink(){},onLinkDraft(){},linkDraft:{label:'Selected original',url:'https://example.test'}});
  assert.match(html,/role="toolbar" aria-label="笔记格式"/);
  assert.match(html,/粗体 · Cmd\/Ctrl\+B/);assert.match(html,/斜体 · Cmd\/Ctrl\+I/);assert.match(html,/链接 · Cmd\/Ctrl\+K/);
  assert.equal((html.match(/<input /g)||[]).length,2);assert.doesNotMatch(html,/<textarea/);assert.equal(writes,0);
  assert.match(html,/value="Selected original"/);assert.match(html,/value="https:\/\/example.test"/);
});
test('the shared editor preserves its one textarea, source quote, independent tags and original-ID write boundary',()=>{
  let writes=0;const note={id:'same',paper_id:'paper',kind:'excerpt',page:0,quote:'Read only source',content:'My note',tags:['personal']};
  const html=render(NoteEditor,{note,onSave(){writes++;},onClose(){}});
  assert.equal((html.match(/<textarea /g)||[]).length,1);assert.match(html,/>My note<\/textarea>/);
  assert.match(html,/只读来源原文/);assert.match(html,/Read only source/);assert.match(html,/>#personal</);assert.match(html,/笔记颜色：黄色/);assert.doesNotMatch(html,/<select[^>]*>[^<]*<option value="yellow"/);
  assert.match(html,/笔记格式/);assert.equal(writes,0);assert.equal(note.content,'My note');
});

test('tags and colour share one compact row: "+ 标签" when empty, named chips with remove, colour shown by dot and name',()=>{
  const empty=render(NoteMetaRow,{tags:'',color:'yellow',onTags(){},onColor(){}});
  assert.match(empty,/class="note-meta-row"/);assert.match(empty,/class="note-meta-add"[^>]*>.*标签<\/button>/);assert.doesNotMatch(empty,/note-tag-chip/);
  assert.match(empty,/aria-label="笔记颜色：黄色"/);assert.match(empty,/<span>黄色<\/span>/);assert.doesNotMatch(empty,/<input/,'no standing tag input');
  const tagged=render(NoteMetaRow,{tags:'方法, A very long personal tag name, 方法',color:'purple',onTags(){},onColor(){}});
  assert.equal((tagged.match(/class="note-tag-chip"/g)||[]).length,2,'parsed, de-duplicated tags');
  assert.match(tagged,/aria-label="移除标签 方法"/);assert.match(tagged,/aria-label="添加标签"/);assert.match(tagged,/笔记颜色：紫色/);
  const unknown=render(NoteMetaRow,{tags:'',color:'green',onTags(){},onColor(){}});assert.match(unknown,/笔记颜色：green/,'an unexpected stored value is still shown, not hidden');
});

test('editing an old PDF screenshot retains text and provenance but never requests a crop from the replacement',()=>{
  const note={id:'old-shot',paper_id:'paper',kind:'screenshot',page:3,content:'Preserved observation',quote:'',rects:[[.1,.2,.3,.4]],old_file_anchor:true};
  const old=render(NoteEditor,{note,onSave(){throw Error('passive display saved');},onClose(){}});assert.match(old,/Preserved observation/);assert.match(old,/来自替换前的旧 PDF/);assert.doesNotMatch(old,/compose-crop|<img/);assert.doesNotMatch(old,/>保存笔记<|保存并离开|放弃修改/);
  const current=render(NoteEditor,{note:{...note,old_file_anchor:false},onSave(){},onClose(){}});assert.match(current,/class="compose-crop"/);assert.match(current,/crop/);
});
