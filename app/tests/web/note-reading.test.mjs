import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {noteBody,canMoveNotePage,noteEditorDraft,noteEditorDirty,noteEditorValues} from '../../web/src/notes/noteEditorModel.js';
import {noteEditSubmission} from '../../web/src/notes/noteEditSubmission.js';
import {createEditAutosave} from '../../web/src/shared/editAutosave.js';

const require=createRequire(new URL('../../package.json',import.meta.url));
const storageDescriptor=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem(){return 'zh';},setItem(){}}});
test.after(()=>{if(storageDescriptor)Object.defineProperty(globalThis,'localStorage',storageDescriptor);else delete globalThis.localStorage;});
const output=await build({stdin:{contents:`export {NoteReading,NoteContent} from './notes/NoteReading';export {NoteEditor} from './notes/NoteEditor';export {setLanguage} from './shared/i18n';`,resolveDir:fileURLToPath(new URL('../../web/src/',import.meta.url)),loader:'jsx'},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent'});
const module={exports:{}};
// No DOM is present in SSR. Sanitization itself is unchanged and is not claimed
// by this structural test; marked still renders the actual Markdown body.
Function('require','module','exports',output.outputFiles[0].text)(name=>name==='dompurify'?{sanitize:value=>value}:require(name),module,module.exports);
const {NoteReading,NoteContent,NoteEditor,setLanguage}=module.exports;
const render=(Component,props)=>renderToStaticMarkup(React.createElement(Component,props));
const raw='Original generated wrapper with PDF SHA-256 and a data:image/png;base64 marker';
const source={status:'known',question:'Why this result? 中文',paper_title:'Original paper',pdf_sha256:'a'.repeat(64),pages:[1,3],state:'complete',provider:'mock',model:'test',service_host:'model.example',sent_at:12,answered_at:13,segments:[{page:1,quote:'Frozen quote',rects:[[.1,.2,.3,.04]]}],figures:[{page:3,label:'Figure 2',rect:[.1,.2,.3,.4],image:'data:image/png;base64,iVBORw0KGgo='}]};
const note={id:'same-note',paper_id:'paper',kind:'summary',page:1,content:raw,personal_content:'**My answer** with 中文',tags:[],color:'yellow',quote:'Frozen quote',rects:[],segments:source.segments,ai_source:{answer_id:'original-answer',question:'Why this result? 中文',answer:'Original answer',source}};

test('strict server projection is used as personal body without rewriting the raw conditional baseline',()=>{
  const original=structuredClone(note),draft=noteEditorDraft(note);
  assert.equal(noteBody(note),'**My answer** with 中文');
  assert.equal(noteEditorDirty(note,draft),false);assert.deepEqual(noteEditorValues(note,draft,5),{});
  draft.tags='later';assert.deepEqual(noteEditSubmission(note,noteEditorValues(note,draft,5)),{tags:['later'],expected_fields:{tags:[]}});
  draft.content='Revised personal body';
  assert.deepEqual(noteEditSubmission(note,noteEditorValues(note,draft,5)),{content:'Revised personal body',tags:['later'],expected_fields:{content:raw,tags:[]}});
  assert.deepEqual(note,original);assert.equal(noteBody({content:'preserve arbitrary source prose'}),'preserve arbitrary source prose');
  assert.equal(noteBody({content:'raw',personal_content:''}),'','empty projections are not replaced with the old wrapper');
});

test('view is read-only, renders the question once, formats body, and folds technical source',()=>{
  setLanguage('zh');let writes=0;
  const html=render(NoteReading,{note,currentPdfSha:source.pdf_sha256,onEdit(){writes++;},onClose(){}});
  assert.match(html,/aria-label="查看笔记"/);assert.doesNotMatch(html,/<textarea|<input|保存笔记|data:image\/png;base64 marker/);
  assert.match(html,/<strong>My answer<\/strong> with 中文/);assert.equal((html.match(/Why this result\? 中文/g)||[]).length,1);
  const body=html.slice(0,html.indexOf('<details'));
  assert.doesNotMatch(body,/PDF SHA-256|answer_id|original-answer|model\.example/);
  assert.match(html,/<summary>查看来源<\/summary>/);assert.match(html,/<summary>技术信息<\/summary>/);assert.match(html,/answer_id: original-answer/);
  assert.doesNotMatch(html,/<details[^>]* open/);assert.match(html,/Frozen quote/);assert.match(html,/Figure 2/);
  assert.match(html,/src="data:image\/png;base64,iVBORw0KGgo="/);assert.doesNotMatch(html.replace(/<[^>]+>/g,''),/data:image/);
  assert.equal(writes,0);
});

test('explicit Edit keeps the exact note identity and does not write or navigate while viewing',()=>{
  let edited=null,closed=0;const element=NoteReading({note,onEdit:value=>{edited=value;},onClose:()=>{closed++;}});
  const nodes=tree=>React.Children.toArray(tree).flatMap(node=>React.isValidElement(node)?[node,...nodes(node.props.children)]:[]);
  const edit=nodes(element.props.children).find(node=>node.type==='button'&&React.Children.toArray(node.props.children).includes('编辑'));
  assert.ok(edit);edit.props.onClick();assert.equal(edited,note);assert.equal(edited.id,'same-note');assert.equal(closed,0);
});

test('the editor exposes only personal body as an input and preserves readonly original question and source',()=>{
  setLanguage('zh');const html=render(NoteEditor,{note,pages:5,onSave(){throw Error('must not save during display');},onClose(){}});
  assert.equal((html.match(/<textarea /g)||[]).length,1);assert.match(html,/>\*\*My answer\*\* with 中文<\/textarea>/);
  assert.equal((html.match(/Why this result\? 中文/g)||[]).length,1);assert.match(html,/Frozen quote/);assert.match(html,/answer_id: original-answer/);
  assert.doesNotMatch(html,/<textarea[^>]*>[^<]*(?:PDF SHA-256|data:image|original-answer)/);
});

test('free summary prose is preserved without an invented unknown AI source; associated unknown source remains explicit',()=>{
  const free={id:'free',kind:'summary',page:0,content:'## 来源\n\nMy own words, with no quote.'};
  const ordinary=render(NoteContent,{note:free});assert.match(ordinary,/My own words/);assert.doesNotMatch(ordinary,/来源未知|查看来源|原问题/);
  const unknown=render(NoteContent,{note:{...free,ai_source:{answer_id:'old-answer',question:'Known original question',source:{status:'unknown'}}}});
  assert.match(unknown,/Known original question/);assert.match(unknown,/来源未知/);assert.match(unknown,/old-answer/);
});

test('an associated AI source never becomes a movable free note merely because it has no quote or rectangles',()=>{
  const linked={...note,page:3,quote:'',rects:[],segments:[]},draft=noteEditorDraft(linked);draft.page='4';
  assert.equal(canMoveNotePage(linked),false);assert.deepEqual(noteEditorValues(linked,draft,5),{});
  assert.equal(canMoveNotePage({...linked,ai_source:undefined}),true);
});

test('only the authoritative original footer is projected; web references and user-edited footer prose survive',()=>{
  const answer='Answer [第 9 页]\n\n### 来源\n\n1. [Public source](https://example.test/article)\n\n> 压缩详情：原文已摘要，可能不完整。回答中的第 9 页不在摘要的页码标记中，无法核验。\n\n> 回答依据：mock-model · 摘要覆盖 6/6 页';
  const original={...note,content:answer,personal_content:answer,ai_source:{...note.ai_source,answer}};
  const body=noteBody(original);
  assert.match(body,/Answer \[第 9 页\]（不可验证）/);assert.match(body,/\[Public source\]\(https:\/\/example.test\/article\)/);
  assert.doesNotMatch(body,/压缩详情|回答依据|mock-model/);assert.equal(noteEditorDirty(original,noteEditorDraft(original)),false);
  const changed={...original,content:'My edit\n\n> 回答依据：my own quoted text',personal_content:'My edit\n\n> 回答依据：my own quoted text'};
  assert.equal(noteBody(changed),changed.content);assert.equal(noteEditorDraft(changed).content,changed.content);
  const html=render(NoteContent,{note:original}),main=html.slice(0,html.indexOf('<details'));
  assert.match(main,/摘要可能不完整/);assert.doesNotMatch(main,/mock-model|原文已摘要/);
  assert.match(html,/href="https:\/\/example.test\/article"/);assert.match(html,/原文已摘要/);assert.match(html,/mock-model/);
  const rawBody=html.slice(0,html.indexOf('class="chat-source-warning"'));
  assert.doesNotMatch(rawBody,/压缩详情|回答依据/);assert.equal(original.content,answer);assert.equal(original.ai_source.answer,answer);
  const english=noteEditorDraft(original,'Unverifiable');assert.match(english.content,/（Unverifiable）/);
  assert.equal(noteEditorDirty(original,english,'Unverifiable'),false);assert.deepEqual(noteEditorValues(original,{...english,tags:'only-tag'},5,'Unverifiable'),{tags:['only-tag']});
});

test('old PDF screenshots and AI sources remain readable without locating or cropping a replacement file',()=>{
  let located=0;const old=render(NoteReading,{note:{...note,old_file_anchor:true},currentPdfSha:'b'.repeat(64),onLocateSource(){located++;},onClose(){}});
  assert.match(old,/PDF 版本已变化/);assert.match(old,/Frozen quote/);assert.doesNotMatch(old,/>返回原文<|\/crop\?/);
  const screenshot=render(NoteReading,{note:{id:'oldshot',kind:'screenshot',paper_id:'p',page:3,rects:[[.1,.2,.3,.4]],content:'Preserved observation',old_file_anchor:true},onClose(){}});
  assert.match(screenshot,/Preserved observation/);assert.match(screenshot,/来自替换前的旧 PDF/);assert.doesNotMatch(screenshot,/<img|\/crop\?/);assert.equal(located,0);
});

test('reading controls localize without altering source question, quote, or answer',()=>{
  setLanguage('en');const html=render(NoteReading,{note,onClose(){},onEdit(){}});
  assert.match(html,/aria-label="View note"/);assert.match(html,/>Edit<\/button>/);assert.match(html,/Original question/);assert.match(html,/View source/);
  assert.match(html,/Why this result\? 中文/);assert.match(html,/My answer/);assert.match(html,/Frozen quote/);setLanguage('zh');
});

test('autosave changes tags then personal content on the same ID while preserving stored legacy body until an actual body edit',async()=>{
  let stored=structuredClone(note);const calls=[],store={async load(){return null;},async write(){},async clear(){}};
  const controller=createEditAutosave({record:stored,draft:noteEditorDraft(stored),store,values:(record,draft)=>noteEditorValues(record,draft,5),dirty:noteEditorDirty,delay:100000,write:async(body,baseline)=>{
    calls.push(noteEditSubmission(baseline,body));stored={...stored,...body,personal_content:body.content??stored.personal_content};return structuredClone(stored);
  }});
  await controller.restore();await controller.sync();assert.equal(calls.length,0);
  controller.update({...controller.state().draft,tags:'later'});await controller.sync();assert.equal(stored.content,raw);assert.deepEqual(calls[0],{tags:['later'],expected_fields:{tags:[]}});
  controller.update({...controller.state().draft,content:'Edited answer only'});await controller.sync();assert.equal(stored.id,'same-note');assert.equal(stored.content,'Edited answer only');
  assert.equal(calls[1].expected_fields.content,raw);assert.deepEqual(stored.ai_source,note.ai_source);
  assert.equal(noteEditorDirty(controller.state().record,controller.state().draft),false);assert.equal(await controller.leave(),true);controller.dispose();
});


test('source warning uses actual broken anchors; free notes stay quiet and linked AI reports its own source once',async()=>{
 const {hasUnlocatableNoteSource}=await import('../../web/src/notes/noteReviewModel.js');
 const free={paper_id:'p',page:1,kind:'summary',content:'My own thought',quote:'',rects:[],segments:[]};
 assert.equal(hasUnlocatableNoteSource(free),false);
 assert.equal(hasUnlocatableNoteSource({...free,kind:'excerpt'}),false,'kind is not an origin heuristic');
 assert.equal(hasUnlocatableNoteSource({...free,ai_source:{source:{status:'unknown'}}}),false,'AI source component owns the one unknown-source message');
 assert.equal(hasUnlocatableNoteSource({...free,page:0,quote:'retained source but no page'}),true);
 assert.equal(hasUnlocatableNoteSource({...free,source_available:false}),true);
 assert.equal(hasUnlocatableNoteSource({...free,quote:'valid source'}),false);
});


test('confirmed body write followed by unavailable list refresh keeps the new projection and CAS baseline',async()=>{
 const {noteRecordAfterWrite,noteEditSubmission}=await import('../../web/src/notes/noteEditSubmission.js');
 const {noteEditorDraft,noteEditorDirty}=await import('../../web/src/notes/noteEditorModel.js');
 const original={id:'same',content:'old generated wrapper',personal_content:'Old answer',tags:[],color:'yellow',page:1,ai_source:{answer:'Old answer',source:{status:'known'}}};
 const saved=noteRecordAfterWrite(original,{content:'New personal body'},{ok:true});
 assert.equal(saved.id,'same');assert.equal(saved.personal_content,'New personal body');assert.equal(saved.content,'New personal body');assert.equal(saved.ai_source,original.ai_source);
 assert.equal(noteEditorDirty(saved,noteEditorDraft(saved)),false);
 assert.deepEqual(noteEditSubmission(saved,{content:'Later body'}),{content:'Later body',expected_fields:{content:'New personal body'}});
 const tagsOnly=noteRecordAfterWrite(original,{tags:['tag']},{ok:true});
 assert.equal(tagsOnly.content,'old generated wrapper');assert.equal(tagsOnly.personal_content,'Old answer');
});


test('translation notes show save-time incompleteness in Chinese and English without altering body or source',()=>{
  const note={kind:'excerpt',content:'Kept edited partial',task_token:'task',source_provider:'Provider',translation_target:'de',translation_model:'original-model',translation_source:{partial:true,completeness_known:true}};
  const before=structuredClone(note);
  setLanguage('zh');assert.match(render(NoteContent,{note}),/保存时未完成/);
  setLanguage('en');assert.match(render(NoteContent,{note}),/Incomplete when saved/);
  assert.match(render(NoteContent,{note}),/Kept edited partial/);assert.deepEqual(note,before);
  const old={...note,translation_source:{}};assert.match(render(NoteContent,{note:old}),/Completeness at save time unknown/);
  setLanguage('zh');
});
