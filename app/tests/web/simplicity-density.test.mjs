// QA-20261121-001 / HOF-20261121-001 r1 batch 2 (A01, A03–A05, A11, A14, A16–A17): denser library, notes and reader panels.
// A02 (More opens the paper menu) is in library-paper-menu.test.mjs; the figure filter chips in figure-catalog.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {COLUMN_DEFAULT,COLUMN_MIN,FIXED_COLUMNS,defaultTitleWidth} from '../../web/src/library/columnWidthModel.js';
import {panAvailability} from '../../web/src/reader/readingControlModel.js';

const read=name=>readFileSync(new URL('../../web/src/'+name,import.meta.url),'utf8');
const require=createRequire(new URL('../../package.json',import.meta.url));
async function component(file){const result=await build({entryPoints:[fileURLToPath(new URL('../../web/src/'+file,import.meta.url))],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent'});const module={exports:{}};Function('require','module','exports',result.outputFiles[0].text)(require,module,module.exports);return module.exports;}

test('A01: the status column is 88 px and actions 40 px, in the model and the CSS, so the title gets the width',()=>{
  assert.equal(COLUMN_DEFAULT.status,88);assert.equal(COLUMN_MIN.status,88);assert.equal(FIXED_COLUMNS.actions,40);
  const css=read('library/paper-table.css');
  assert.match(css,/\.paper-table col\.c-state\{width:88px\}/);assert.match(css,/\.paper-table col\.c-actions\{width:40px\}/);
  // With IF/quartile/journal hidden by the adaptive layout the title takes everything the other columns leave.
  const visible=['title','tags','authors','year','importance','status','date'];
  assert.equal(defaultTitleWidth(1100,visible),1100-(120+160+88+128+88+128+34+40));
  // Adaptive breakpoints moved by the 70 px saved (32 status + 38 actions): first step at 1361 px.
  assert.match(css,/@container \(max-width:1361px\)/);assert.doesNotMatch(css,/max-width:1431px/);
});

test('A03: an all-notes card is one "type · paper · page" line, the body and icon actions; long text collapses to three lines',()=>{
  const src=read('notes/NotesReview.jsx'),css=read('notes/notes-review.css');
  const card=src.slice(src.indexOf('<article className="note-card review-note-card"'),src.indexOf('</article>)}</div></section>)}'));
  assert.match(card,/review-note-kind[^]*<span aria-hidden="true">·<\/span>[^]*review-note-paper[^]*<span aria-hidden="true">·<\/span>[^]*<SourceButton note=\{n\}/,'kind · paper · page');
  assert.match(card,/aria-label=\{tr`编辑笔记 [^]*onClick=\{event=>editNote\(n,event\)\}><Pencil size=\{14\}\/><\/button>/,'edit is a labelled icon');
  assert.match(card,/disabled=\{deleteBusy\} onClick=\{\(\)=>deleteNote\(n\)\}><Trash2 size=\{14\}\/><\/button>/,'delete is a labelled icon with the same guarded action');
  assert.doesNotMatch(card,/NoteCardMenu|\{tr\('编辑'\)\}<\/button>|"note-paper"/,'no one-item menu, text button or footer link');
  assert.match(src,/<article className="note-card vocab-card" key=\{n\.id\}><VocabularyEntry/,'vocabulary cards keep their fields');
  assert.match(css,/\.review-note-card\{padding:12px;/);
  assert.match(css,/\.review-note-card:hover \.review-note-actions,\.review-note-card:focus-within \.review-note-actions\{opacity:1\}/);
  assert.match(css,/@media \(hover:none\)\{\.review-note-actions\{opacity:1\}\}/,'touch devices always see the icons');
  assert.match(css,/\.note-summary\.collapsed blockquote,\.note-summary\.collapsed \.markdown\{display:-webkit-box;-webkit-line-clamp:3;/);
  assert.match(src,/long=noteIsLong\(note\)\|\|clipped/,'a part still cut off in a narrow window also gets 展开全文');
});

test('A04/A05: one total (the pagination), no local badge or footer; an empty continue-reading scope is a single line',()=>{
  const shell=read('app/AppShell.jsx'),css=read('app/style.css');
  assert.doesNotMatch(shell,/local-badge|本地运行|library-footer|数据已保存在本机|私有文献库|ShieldCheck/);
  assert.doesNotMatch(shell,/id === 'all' && <small>/,'the 全部 tab no longer repeats the count');
  assert.doesNotMatch(css,/local-badge|library-footer|topbar-right/);
  assert.match(shell,/const scopeEmpty=emptyKind==='recent';/);
  for(const hidden of ['<div className="filter-tabs">','<div className="search-row">','<BulkToolbar '])assert.ok(shell.includes('!scopeEmpty&&'+hidden),hidden+' hides in an empty scope');
  const line=shell.slice(shell.indexOf('scopeEmpty ? <p className="library-scope-empty">'),shell.indexOf('<div className="library-empty">'));
  assert.match(line,/\{tr\('还没有阅读记录'\)\}<span aria-hidden="true">·<\/span><button type="button" onClick=\{\(\)=>navigate\('library'\)\}>\{tr\('查看全部文献'\)\}<\/button>/);
  assert.match(line,/importedIds\.length>0&&[^]*navigate\('imported'\)[^]*查看导入结果/,'the import-results entry stays after an import (PD-LIB-001)');
  assert.match(css,/\.library-scope-empty\{/);
});

test('A11: the six reader tabs show an icon and a short name; 引文 uses a quote icon, not the copy-link icon',()=>{
  const page=read('reader/ReaderPage.jsx');
  assert.match(page,/\{key:'references',Icon:Quote,label:tr\("引文"\)\}/);
  assert.match(read('reader/ReaderTabStrip.jsx'),/<Icon size=\{14\} aria-hidden="true"\/><span className="reader-tab-text">\{text\}<\/span>/);
  assert.match(read('reader/reader-ux.css'),/\.reader-side>\.reader-tabs \.reader-tab-text\{white-space:nowrap\}/,'names are whole; a narrow panel scrolls (PD-RDR-002)');
});

test('A14: pan buttons are disabled unless the page is wider than the view; the hand button always shows the hand',async()=>{
  assert.deepEqual(panAvailability({scrollLeft:0,scrollWidth:800,clientWidth:800}),{left:false,right:false});
  assert.deepEqual(panAvailability({scrollLeft:0,scrollWidth:800.5,clientWidth:800}),{left:false,right:false},'sub-pixel overflow is not wider');
  assert.deepEqual(panAvailability({scrollLeft:0,scrollWidth:1200,clientWidth:800}),{left:false,right:true});
  assert.deepEqual(panAvailability({scrollLeft:200,scrollWidth:1200,clientWidth:800}),{left:true,right:true});
  assert.deepEqual(panAvailability({scrollLeft:400,scrollWidth:1200,clientWidth:800}),{left:true,right:false});
  assert.deepEqual(panAvailability(),{left:false,right:false});
  const {ReadingControls}=await component('reader/ReadingControls.jsx');
  const props={page:1,pages:3,zoom:100,onPage(){},onZoom(){},onPan(){},onFit(){},onPanMode(){}};
  const narrow=renderToStaticMarkup(React.createElement(ReadingControls,{...props,panMode:false}));
  assert.match(narrow,/aria-label="向左平移 PDF" title="向左平移" disabled=""/);assert.match(narrow,/aria-label="向右平移 PDF" title="向右平移" disabled=""/);
  assert.match(narrow,/aria-pressed="false"[^>]*><svg[^>]*lucide-hand/);assert.doesNotMatch(narrow,/mouse-pointer/);
  const wide=renderToStaticMarkup(React.createElement(ReadingControls,{...props,panMode:true,panRange:{left:true,right:false}}));
  assert.doesNotMatch(wide,/title="向左平移" disabled/);assert.match(wide,/title="向右平移" disabled=""/);
  assert.match(wide,/class="is-active"[^>]*aria-pressed="true"[^>]*><svg[^>]*lucide-hand/);
  assert.match(read('reader/PdfDocument.jsx'),/latest\.current\.onPanRange\?\.\(state\)/);
  assert.match(read('reader/ReaderPage.jsx'),/onPanRange=\{setPanRange\}[^]*panRange=\{panRange\}\/>/);
});

test('A16/A17: no always-on panel explanations; reader side panels use the compact empty state with real next steps',async()=>{
  const page=read('reader/ReaderPage.jsx'),figures=read('reader/FigureCatalog.jsx'),notes=read('notes/NotesPanel.jsx');
  assert.doesNotMatch(page+figures,/side-description/);
  const refs=page.slice(page.indexOf("{tab==='references'&&"),page.indexOf('<div hidden={tab!==\'ai\'}'));
  assert.match(refs,/<SideEmpty text=\{tr\("尚未识别出参考文献"\)\}><button className="btn small" disabled=\{!p\.pages\} onClick=\{\(\)=>go\(p\.pages\)\}>\{tr\("跳到文末"\)\}<\/button><button className="btn small" onClick=\{\(\)=>\{setSearch\('References'\);openSearch\(\);\}\}>/);
  assert.match(refs,/\{tr\("搜索 References"\)\}/);
  assert.doesNotMatch(notes+figures+refs,/<Empty /,'no page-size empty state inside the side panel');
  assert.equal((notes.match(/<SideEmpty /g)||[]).length,3,'filtered, other category and empty each keep one button');
  const {SideEmpty}=await component('shared/ui.jsx');
  const html=renderToStaticMarkup(React.createElement(SideEmpty,{text:'Nothing yet'},React.createElement('button',null,'Act')));
  assert.equal(html,'<div class="side-empty" role="status"><p>Nothing yet</p><div class="side-empty-actions"><button>Act</button></div></div>');
  const en=JSON.parse(read('shared/locales/en.json'));
  for(const key of ['尚未识别出图表','框选图表','跳到文末','搜索 References','编辑信息…'])assert.ok(en[key],key);
  for(const gone of ['本地运行','私有文献库','编辑文献信息','点击图表放大查看；在图表菜单中编辑、重新框选或隐藏。','点击正文引用或下方条目，查看对应文章和出处。'])assert.equal(en[gone],undefined,gone);
});
