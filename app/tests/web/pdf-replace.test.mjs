// PD-REF-003 / HOF-20261120-006: 替换 PDF entry, old-file note anchors and the reader's PDF version on writes.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {paperMenuItems,actionItems} from '../../web/src/library/paperMenuModel.js';
import {canReplacePdf,choosePdfFile,replacePdf,replacePdfMessage} from '../../web/src/library/replacePdf.js';
import {currentFileNotes,isOldFileAnchor,OLD_FILE_REASON} from '../../web/src/notes/noteAnchorModel.js';
import {vocabularySource} from '../../web/src/notes/vocabularyEntryModel.js';
import {createReadingProgressSession} from '../../web/src/reader/readingProgressSession.js';

const read=path=>readFileSync(new URL('../../web/src/'+path,import.meta.url),'utf8');

test('替换 PDF is offered only for a paper that has a PDF',()=>{
  assert.deepEqual(actionItems(paperMenuItems({hasPdf:true})).map(item=>item.id),['open','copy','rename','attachments','replacePdf','move','addTo','delete']);
  assert.equal(paperMenuItems({hasPdf:true}).find(item=>item.id==='replacePdf').label,'替换 PDF');
  assert.ok(!paperMenuItems({hasPdf:false}).some(item=>item.id==='replacePdf'));
  assert.ok(!paperMenuItems().some(item=>item.id==='replacePdf'));
  assert.equal(canReplacePdf({filename:'a.pdf'}),true);
  assert.equal(canReplacePdf({filename:''}),false);
  assert.equal(canReplacePdf(null),false);
  assert.match(read('library/PaperContextMenu.jsx'),/paperMenuItems\(\{hasPdf:!!paper\.filename,canEdit\}\)/);
  // The reader's 资料 panel shows the button only with a PDF and a handler; it is disabled while uploading.
  const tools=read('reader/ReaderTools.jsx');
  assert.match(tools,/\{onReplacePdf&&canReplacePdf\(viewPaper\)&&<div className="reader-info-file"><button type="button" className="btn small" disabled=\{replacingPdf\}/);
  assert.match(read('library/usePaperMenu.jsx'),/action==='replacePdf'/);
});

test('the picker sends nothing when cancelled and posts the chosen file once',async()=>{
  const listeners={},input={files:null,clicked:0,addEventListener(type,fn){listeners[type]=fn;},click(){this.clicked++;}};
  const doc={createElement:tag=>{assert.equal(tag,'input');return input;}};
  const chosen=[];
  choosePdfFile(file=>chosen.push(file),doc);
  assert.equal(input.type,'file');assert.equal(input.accept,'.pdf,application/pdf');assert.equal(input.clicked,1);
  input.files=[];listeners.change();
  assert.deepEqual(chosen,[],'cancel / no file: no upload');
  const file=new Blob(['%PDF-1.7'],{type:'application/pdf'});
  input.files=[file];listeners.change();
  assert.deepEqual(chosen,[file]);
  const calls=[];
  const result=await replacePdf(async(path,options)=>{calls.push([path,options]);return {replaced:true};},'p 1',file);
  assert.equal(calls.length,1);
  assert.equal(calls[0][0],'/papers/p%201/pdf');
  assert.equal(calls[0][1].method,'POST');
  assert.ok(calls[0][1].body instanceof FormData && calls[0][1].body.get('file') instanceof Blob);
  assert.equal(replacePdfMessage(result),'已替换 PDF，旧文件未保留');
  assert.equal(replacePdfMessage({replaced:false,same_file:true}),'所选文件与当前 PDF 相同，未替换');
});

test('reading-position saves name the PDF the reader opened',async()=>{
  const writes=[];
  const session=createReadingProgressSession({position:()=>({page:3,fraction:.25}),pdfSha:'abc123',write:async body=>{writes.push(body);return body;},schedule:()=>0,cancelSchedule:()=>{}});
  session.activity('scroll');
  assert.deepEqual(session.pendingSnapshot(),{page:3,read_offset:.25,interaction:'scroll',pdf_sha256:'abc123'},'the pagehide keepalive body too');
  await session.flush();
  assert.deepEqual(writes,[{page:3,read_offset:.25,interaction:'scroll',pdf_sha256:'abc123'}]);
  const legacy=createReadingProgressSession({position:()=>({page:2,fraction:0}),write:async body=>body,schedule:()=>0,cancelSchedule:()=>{}});
  legacy.activity('navigate');
  assert.equal('pdf_sha256' in legacy.pendingSnapshot(),false);
  const page=read('reader/ReaderPage.jsx');
  assert.match(page,/const pdfSha=initial\.sha256\|\|'';/);
  assert.match(page,/createReadingProgressSession\(\{position:\(\)=>documentRef\.current\?\.position\(\),pdfSha,/);
  // Every anchored note the reader creates names the PDF too (highlight, editor, selection card, drawing).
  assert.equal((page.match(/api\('\/notes', ?json\(\{ ?paper_id:p\.id,pdf_sha256:pdfSha,/g)||[]).length,3);
  assert.match(page,/pdf_sha256:record\.pdf_sha256\|\|pdfSha/, 'a reopened pending edit keeps the PDF its source belongs to');
  assert.match(page,/paper_id:n\?\.paper_id\|\|p\.id,pdf_sha256:pdfSha,kind:/);
  assert.match(read('reader/FigureCatalog.jsx'),/json\(pdfSha\?\{\.\.\.payload,pdf_sha256:pdfSha\}:payload\)/);
});

test('notes from a replaced PDF are labelled, never drawn or located on the new file',()=>{
  const old={id:'a',page:2,quote:'q',rects:[[.1,.1,.2,.02]],old_file_anchor:true},current={id:'b',page:1,old_file_anchor:false},legacy={id:'c',page:1};
  assert.equal(isOldFileAnchor(old),true);assert.equal(isOldFileAnchor(current),false);assert.equal(isOldFileAnchor(legacy),false);
  assert.deepEqual(currentFileNotes([old,current,legacy]).map(n=>n.id),['b','c']);
  assert.deepEqual(currentFileNotes(undefined),[]);
  const vocab={paper_id:'p',paper_title:'T',page:4,kind:'vocabulary',content:'word',old_file_anchor:true};
  assert.equal(vocabularySource(vocab).canLocate,false);
  assert.equal(vocabularySource(vocab).reason,OLD_FILE_REASON);
  assert.equal(vocabularySource({...vocab,old_file_anchor:false}).canLocate,true);
  const page=read('reader/ReaderPage.jsx');
  assert.match(page,/notes=\{pdfNotes\}/,'the PDF overlay gets current-file notes only');
  assert.match(page,/function locateNote\(n\)\{if\(isOldFileAnchor\(n\)\)\{notify\(tr\(OLD_FILE_REASON\)\);return;\}/);
  const panel=read('notes/NotesPanel.jsx');
  assert.match(panel,/\{oldFile&&<span className="note-old-file" title=\{tr\(OLD_FILE_REASON\)\}>\{tr\('旧文件'\)\}<\/span>\}/);
  assert.match(panel,/<button className="note-locate" disabled=\{oldFile\}/);
  assert.match(panel,/<NoteQuotes segments=\{quotes\} onLocate=\{oldFile\?null:/);
  assert.match(panel,/n\.kind==='screenshot'&&n\.rects\[0\]&&!oldFile&&<button/,'no crop of the new file for an old screenshot');
  assert.match(read('notes/NoteQuotes.jsx'),/if\(segment\.page>0&&onLocate\)onLocate\(segment\);/);
});
