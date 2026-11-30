import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const source=name=>readFile(new URL('../../web/src/'+name,import.meta.url),'utf8');

test('the find button sits right after take-note in the top PDF toolbar and is the only find entry (PD-RDR-011)',async()=>{
  const page=await source('reader/ReaderPage.jsx'),controls=await source('reader/ReadingControls.jsx');
  const toolbar=page.slice(page.indexOf('className="reader-toolbar primary-reader-toolbar"'),page.indexOf('className="reader-pdf-overlays"'));
  const note=toolbar.indexOf('aria-label={tr("记笔记")}'),find=toolbar.indexOf('aria-label={tr("查找本文")}');
  assert.ok(note>0&&find>note,'find follows take-note');
  assert.equal(toolbar.slice(note,find).match(/<ActionHint /g)?.length,1,'nothing sits between take-note and find');
  assert.match(toolbar.slice(find,find+300),/onClick=\{openSearch\}/);
  assert.match(toolbar,/aria-controls="reader-document-navigation"/);
  assert.doesNotMatch(controls,/onSearch|<Search |搜索 PDF 正文/,'the bottom magnifier is gone');
  assert.doesNotMatch(page,/<ReadingControls [^>]*onSearch=/);
});

test('find opens the left-panel search, requests focus and never clears the query; Ctrl/Cmd+F uses the same path',async()=>{
  const page=await source('reader/ReaderPage.jsx');
  const open=page.match(/function openSearch\(\)\{([^}]*)\}/)?.[1];
  assert.ok(open,'one openSearch function');
  assert.match(open,/setNavigationMode\('search'\)/);assert.match(open,/setNavigationOpen\(true\)/);assert.match(open,/setSearchFocus\(/);
  assert.doesNotMatch(open,/setSearch\(|setResults\(/,'query and hits stay');
  assert.match(page,/key\.toLowerCase\(\)==='f'\)\{e\.preventDefault\(\);openSearch\(\);return;\}/);
  const navStart=page.indexOf('<ReaderNavigation '),navigation=page.slice(navStart,page.indexOf('/>',navStart)+2);
  assert.ok(navStart>=0);assert.match(navigation,/focusRequest=\{searchFocus\}/);
  assert.match(navigation,/onRetryLayout=\{\(\)=>documentRef\.current\?\.retryLayout\(\)\}/);
});

test('the local-save footer shows only on the notes tab (simplicity review P3)',async()=>{
  const page=await source('reader/ReaderPage.jsx');
  const footers=page.match(/<footer className="reader-side-footer">/g)||[];
  assert.equal(footers.length,1);
  assert.match(page,/\{tab==='notes'&&<footer className="reader-side-footer">/);
});

test('notes and attachment empty states keep the normal entry; drop guidance appears only during drag (PD-NTE-004/REF-004)',async()=>{
  const notes=await source('notes/NotesPanel.jsx'),attachments=await source('notes/AttachmentManager.jsx'),css=await source('reader/reader.css');
  assert.doesNotMatch(notes,/note-blank|双击此处新建笔记/,'no permanent double-click placeholder');
  assert.match(notes,/className="notes-panel" onDoubleClick=/,'the double-click shortcut stays');
  assert.doesNotMatch(css,/\.note-blank/);
  assert.doesNotMatch(attachments,/attachment-empty|可拖入文件/,'empty attachments occupy only their heading and Add entry');
  assert.match(attachments,/onDrop=\{drop\}/,'the drop action remains available');
  assert.match(attachments,/\{dropping&&<div className="attachment-drop-hint"/,'active drag has guidance');
  assert.match(attachments,/type="file" multiple aria-label=\{tr\('添加附件'\)\}/,'one normal file-selection entry remains');
  assert.doesNotMatch(attachments,/把文件拖到这里/);
});
