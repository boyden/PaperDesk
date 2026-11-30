import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {addAuthor,renameAuthor,removeAuthor,moveAuthor,authorSummary,AuthorListError} from '../../web/src/library/authorListModel.js';
import {readingProgressSummary} from '../../web/src/library/readingProgress.js';
import {selectionSendText} from '../../web/src/translation/selectionTranslation.js';

const require=createRequire(new URL('../../package.json',import.meta.url));
// Renders a component with its first `useState(false)` forced to true (the editor's "editing" flag).
let forceFirstFalse=false,seen=0;
const fakeReact={...React,useState:init=>{if(forceFirstFalse&&init===false&&seen++===0)return [true,()=>{}];return React.useState(init);}};
async function load(entry){
  const built=await build({entryPoints:[fileURLToPath(new URL('../../web/src/'+entry,import.meta.url))],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},jsx:'transform',logLevel:'silent'});
  const module={exports:{}};Function('require','module','exports',built.outputFiles[0].text)(name=>name==='react'?fakeReact:require(name),module,module.exports);return module.exports;
}
const inline=await load('library/InlineEdit.jsx'),authors=await load('library/AuthorList.jsx'),status=await load('library/ReadingStatusMenu.jsx');

test('author list edits keep order, names and duplicates; blank names are refused, not deletions', () => {
  const list=['Smith, J.','WHO Group'];
  assert.deepEqual(addAuthor(list,'  Smith, J.  '),['Smith, J.','WHO Group','Smith, J.']);
  assert.deepEqual(renameAuthor(list,1,'World Health Organization'),['Smith, J.','World Health Organization']);
  assert.throws(()=>renameAuthor(list,0,'   '),AuthorListError);
  assert.throws(()=>addAuthor(list,''),AuthorListError);
  assert.deepEqual(removeAuthor(list,0),['WHO Group']);
  assert.deepEqual(moveAuthor(['a','b','c'],0,2),['b','c','a']);
  assert.deepEqual(moveAuthor(['a','b','c'],2,-5),['c','a','b']);
  assert.deepEqual(list,['Smith, J.','WHO Group'],'inputs are never mutated');
  const fifty=Array.from({length:50},(_,i)=>'A'+i);
  assert.deepEqual(authorSummary(fifty),{shown:['A0','A1','A2','A3','A4'],more:45,total:50});
  assert.equal(fifty.length,50,'the summary never shortens the stored list');
});

test('the table cell shows up to five authors in order and +N for the rest; empty has an add entry (r31)', () => {
  const html=renderToStaticMarkup(React.createElement(authors.AuthorCell,{paper:{id:'p',authors:['A, B.','C','D','E','F','G']},onSave:async()=>({})}));
  assert.match(html,/class="inline-edit-text author-summary" title="A, B\.; C; D; E; F; G">A, B\.; C; D; E; F</);
  assert.match(html,/>\+1</);assert.match(html,/aria-label="查看全部 6 位作者"/);assert.match(html,/aria-label="修改作者"/);
  assert.doesNotMatch(html,/; G</);
  const four=renderToStaticMarkup(React.createElement(authors.AuthorCell,{paper:{id:'p',authors:['A','B','C','D']},onSave:async()=>({})}));
  assert.match(four,/>A; B; C; D</);assert.doesNotMatch(four,/author-more/,'four authors fit the cap: no +N');
  const empty=renderToStaticMarkup(React.createElement(authors.AuthorCell,{paper:{id:'p',authors:[]},onSave:async()=>({})}));
  assert.match(empty,/添加作者/);
  const form=renderToStaticMarkup(React.createElement(authors.AuthorFormField,{value:['First','Second'],onChange(){}}));
  assert.match(form,/<ol class="author-rows"[^>]*><li class="author-row">.*First.*<\/li><li class="author-row">.*Second/);
  assert.doesNotMatch(form,/保存|>Save</,'the form list has no own Save; the form saves it');
});

test('a simple field in edit mode is only an input: no Save/Cancel row, Enter/Esc in the description', () => {
  forceFirstFalse=true;seen=0;
  const html=renderToStaticMarkup(React.createElement(inline.InlineField,{value:'Title',editLabel:'修改标题',multiline:true,reveal:'row',onSave:async()=>({})}));
  forceFirstFalse=false;
  assert.match(html,/<textarea[^>]*class="inline-edit-input"/);
  assert.doesNotMatch(html,/inline-edit-buttons|>保存<|>取消<|btn primary/);
  assert.match(html,/aria-description="Enter 保存，Esc 取消"/);
  assert.match(html,/class="inline-edit-touch-cancel" aria-label="取消修改"/,'touch devices get a compact cancel icon');
  const read=renderToStaticMarkup(React.createElement(inline.InlineField,{value:'2020',editLabel:'修改年份',onSave:async()=>({})}));
  assert.match(read,/data-inline-edit-trigger="" data-inline-edit-simple=""/,'Tab can open the next simple field');
});

test('progress summary uses only stored values and never invents 0%/page 1', () => {
  assert.deepEqual(readingProgressSummary({last_read_at:0,page:1,pages:9,reading_progress:0}),{kind:'none'});
  assert.deepEqual(readingProgressSummary({last_read_at:5,page:3,pages:9,reading_progress:24.6,read_position_known:1}),{kind:'known',progress:25,page:3,pages:9});
  assert.deepEqual(readingProgressSummary({last_read_at:5,page:3,pages:9,reading_progress:24.6,read_position_known:0}),{kind:'unknown'});
  assert.deepEqual(readingProgressSummary({last_read_at:5,page:3,pages:9,reading_progress:null,read_position_known:1}),{kind:'known',page:3,pages:9});
  assert.equal(status.progressText({last_read_at:0}),'尚无阅读记录');
  assert.equal(status.progressText({last_read_at:5,page:2,pages:4,reading_progress:30,read_position_known:1}),'进度 30% · 第 2/4 页');
});

test('the list row has no progress sub-line; progress is the first, disabled entry of the status menu', () => {
  const html=renderToStaticMarkup(React.createElement(status.ReadingStatusMenu,{compact:true,showProgress:true,paper:{title:'T',status:'reading',last_read_at:5,page:2,pages:4,reading_progress:30,read_position_known:1},onChange(){}}));
  assert.match(html,/<option value="" disabled="">进度 30% · 第 2\/4 页<\/option><option value="unread">/);
  assert.match(html,/aria-describedby="[^"]+"/);
  const table=readFileSync(new URL('../../web/src/library/PaperTable.jsx',import.meta.url),'utf8');
  assert.doesNotMatch(table,/reading_progress|Page \{|tr\('第 '\)/,'no progress/page line in the table row');
  assert.match(table,/label=\{tr\('发表载体'\)\}/);assert.doesNotMatch(table,/期刊 \/ 来源/);
});

// HOF-20261120-016 item 2 (PD-LIB-005, PD-LIB-017): the journal/conference/preprint field is 发表载体 / Venue in the list
// header, column picker, in-place and full editors and library insights; 来源 / Source is left for the article page.
test('the venue field is named 发表载体 / Venue everywhere it is labelled; 来源 stays for the article-page source', () => {
  const src=name=>readFileSync(new URL('../../web/src/'+name,import.meta.url),'utf8');
  const en=JSON.parse(src('shared/locales/en.json'));
  const table=src('library/PaperTable.jsx'),inline=src('library/InlineEdit.jsx'),form=src('library/EditPaper.jsx'),insights=src('library/LibraryInsights.jsx'),model=src('shared/paperEditModel.js'),reader=src('reader/ReaderTools.jsx');
  assert.match(table,/cell\(p,'journal','修改发表载体'\)/);assert.doesNotMatch(table,/修改来源/);
  assert.match(inline,/\['journal','发表载体'\]/);
  assert.match(form,/field\('journal', tr\("发表载体"\)/);
  assert.match(model,/journal:'发表载体'/);
  assert.match(insights,/journal:'发表载体'/);assert.match(insights,/\[tr\('发表载体'\),summary\.sources\]/);assert.doesNotMatch(insights,/期刊\/来源|tr\('来源'\)|按来源字段/);
  assert.match(reader,/source:'来源'/,'the article-page source keeps its name');
  for(const key of ['发表载体','修改发表载体','按发表载体字段统计，会议与预印本按原记录显示。','导入论文后，可在这里查看年份、作者、发表载体等组成。'])assert.ok(en[key]&&/venue/i.test(en[key]),key);
  assert.equal(en['来源'],'Source');
  for(const retired of ['期刊/来源','期刊 / 来源','修改来源','按来源字段统计，会议与预印本按原记录显示。'])assert.equal(en[retired],undefined,retired);
});

test('selection send text matches the backend rule', () => {
  const cases=[['  lack of robustness across\nmedical centers  ','lack of robustness across medical centers'],['a\r\nb','a b'],['a\rb','a b'],['a \n\n\t b','a b'],['\t x \t','x'],['keep  two\tspaces','keep  two\tspaces'],['literal \\n stays','literal \\n stays']];
  for(const [raw,sent] of cases){assert.equal(selectionSendText(raw),sent);assert.equal(selectionSendText(sent),sent);}
});

const tagFilter=await load('library/TagFilterButton.jsx'),card=await load('library/PaperCard.jsx');
test('top tag filter is a compact button; choices are sorted, searchable and never create tags', () => {
  assert.deepEqual(tagFilter.tagChoices(['b','A','a','b',''],''),['a','A','b']);
  assert.deepEqual(tagFilter.tagChoices(['Method','review','Metric'],'met'),['Method','Metric']);
  const idle=renderToStaticMarkup(React.createElement(tagFilter.TagFilterButton,{tags:['x'],value:'',onChange(){}}));
  assert.match(idle,/aria-haspopup="listbox" aria-expanded="false"[^>]*aria-label="标签筛选"/);
  assert.doesNotMatch(idle,/<select|清除标签筛选/,'no native select, no clear button without a filter');
  const active=renderToStaticMarkup(React.createElement(tagFilter.TagFilterButton,{tags:['x'],value:'x',onChange(){}}));
  assert.match(active,/class="tag-filter-label">x</);assert.match(active,/aria-label="清除标签筛选"/);
  const shell=readFileSync(new URL('../../web/src/app/AppShell.jsx',import.meta.url),'utf8');
  assert.doesNotMatch(shell,/文献标签筛选|全部标签"\)/);assert.match(shell,/<TagFilterButton /);
});

test('card: status and note count share the page metadata row; More stays in the right text column', () => {
  const html=renderToStaticMarkup(React.createElement(card.PaperCard,{paper:{id:'a'.repeat(32),title:'A long title',authors:['First, A.','Second'],journal:'J',year:'2024',pages:12,filename:'p.pdf',status:'reading',importance:2,note_count:3,last_read_at:0},selected:false,selection:[],onSelect(){},onEdit(){}}));
  assert.match(html,/^<article class="paper-card"[^>]*><input class="paper-card-select"[^>]*><a class="paper-card-thumb[^"]*"[^>]*>.*<\/a><div class="paper-card-text"><a class="paper-card-title"[^>]*title="A long title">A long title<\/a><p class="paper-card-authors" title="First, A\.; Second">First, A\.; Second<\/p>/);
  assert.match(html,/<div class="paper-card-meta"><span class="paper-card-pages" title="12 页">12 页<\/span><span class="reading-status-control[^]*paper-card-notes/);
  assert.doesNotMatch(html,/<footer|paper-card-foot/,'the old full-width status footer has no remaining row');
  assert.match(html,/<div class="paper-card-actions"><span class="importance-stars"[^]*paper-card-more/);
  assert.match(html,/12 页/);
  const bare=renderToStaticMarkup(React.createElement(card.PaperCard,{paper:{id:'b'.repeat(32),title:'T',authors:[],status:'unread',pages:0,filename:''},selected:true,selection:['q'],onSelect(){},onEdit(){}}));
  assert.match(bare,/作者待补充/);assert.doesNotMatch(bare,/待添加 PDF|paper-card-pages|页数未知/,'no invented page count for metadata-only papers');assert.equal((bare.match(/仅元数据/g)||[]).length,1);
  assert.match(bare,/<div class="paper-card-meta"><span class="reading-status-control/,'status remains accessible without a page count');
});

test('capturing a figure region pauses the text selection like the crop shortcut; it never clears it silently (PM-009 A08)', () => {
  const reader=readFileSync(new URL('../../web/src/reader/ReaderPage.jsx',import.meta.url),'utf8');
  const body=reader.match(/function captureFigure\(figure\)\{[^\n]*?\}\n/)[0];
  assert.match(body,/setCropMode\(true\)/);assert.doesNotMatch(body,/setSelection\(/);
});

test('reading-first columns put status and date after venue, keep an independent state column and align row values (PD-LIB-006)', async () => {
  const {OPTIONAL_COLUMNS}=inline;
  assert.deepEqual(OPTIONAL_COLUMNS.map(([id])=>id),['authors','year','journal','status','date','tags','quartile','impact','importance']);
  const table=readFileSync(new URL('../../web/src/library/PaperTable.jsx',import.meta.url),'utf8');
  assert.match(table,/<PlainHeader className="pt-state" label=\{tr\('状态'\)\}/,'header is a plain label: clicking it never sorts');
  assert.doesNotMatch(table,/pt-title-cell"><ReadingStatusMenu/);
  assert.equal(inline.visibleColumns({},{quartileHasData:true,impactHasData:true}).status,true,'old preferences without the column show it');
  const {PaperTable}=await load('library/PaperTable.jsx');
  const paper={id:'a'.repeat(32),title:'Same paper',authors:['Author'],year:'2024',journal:'Venue',status:'reading',pages:2,filename:'p.pdf',tags:[],importance:0};
  const html=renderToStaticMarkup(React.createElement(PaperTable,{rows:[paper],selected:[],setSelected(){},sort:'title',dir:'asc',onSort(){},notify(){}}));
  const cells=(section,tag)=>[...html.match(new RegExp('<'+section+'>[^]*?</'+section+'>'))[0].matchAll(new RegExp('<'+tag+' class="(pt-[^ "]+)','g'))].map(match=>match[1]);
  assert.deepEqual(cells('thead','th'),cells('tbody','td'),'every header stays over its own values');
  assert.ok(cells('thead','th').indexOf('pt-journal')<cells('thead','th').indexOf('pt-state'));
  assert.ok(cells('thead','th').indexOf('pt-state')<cells('thead','th').indexOf('pt-date'));
  assert.ok(cells('thead','th').indexOf('pt-date')<cells('thead','th').indexOf('pt-tags'));

});

test('the left bar has one interface-language entry with the two languages as radio items', async () => {
  const menu=await load('shared/LanguageMenu.jsx');
  assert.deepEqual(menu.LANGUAGES,[['en','English'],['zh','简体中文']]);
  const html=renderToStaticMarkup(React.createElement(menu.LanguageMenu));
  assert.match(html,/aria-label="界面语言" aria-haspopup="menu" aria-expanded="false"/);
  const nav=readFileSync(new URL('../../web/src/library/LibraryNavigation.jsx',import.meta.url),'utf8');
  assert.match(nav,/'全部笔记'\]\][^\n]*\n\s*<LanguageMenu\/>/,'directly after the All notes icon');
});

test('reading takeaway is edited from the list: pencil beside the preview, add entry when empty (PD-LIB-015)', async () => {
  const editor=await load('library/TakeawayEditor.jsx');
  assert.deepEqual(editor.takeawayDraftState('a\nb','a\nb'),{length:3,over:false,changed:false});
  assert.equal(editor.takeawayDraftState('x'.repeat(1001),'').over,true);
  assert.equal(editor.takeawayDraftState('😀'.repeat(1000),'').over,false,'limit counts code points');
  const filled=renderToStaticMarkup(React.createElement(editor.TakeawayEditor,{paper:{id:'p',takeaway:'Line one\nLine two'},onSave:async()=>({})}));
  assert.match(filled,/class="inline-edit-pencil takeaway-pencil"[^>]*aria-label="修改阅读要点"/);
  const empty=renderToStaticMarkup(React.createElement(editor.TakeawayEditor,{paper:{id:'p',takeaway:''},onSave:async()=>({})}));
  assert.match(empty,/aria-label="添加阅读要点"/);assert.match(empty,/一句话要点/);
  const table=readFileSync(new URL('../../web/src/library/PaperTable.jsx',import.meta.url),'utf8');
  assert.match(table,/<TakeawayPreview value=\{p\.takeaway\} compact\/>\{onSaveFields&&<TakeawayEditor/);
});

test('list rows never show a note icon or count; 0, 1 and many notes render the same title cell (r13)', async () => {
  const {PaperTable}=await load('library/PaperTable.jsx');
  const row=(note_count,extra={})=>({id:String(note_count).padStart(32,'a'),title:'Same title',authors:['A'],journal:'J',year:'2024',pages:3,filename:'p.pdf',status:'unread',importance:0,tags:[],folder_ids:[],takeaway:'',note_count,...extra});
  const titleCell=paper=>{const html=renderToStaticMarkup(React.createElement(PaperTable,{rows:[paper],selected:[],setSelected(){},sort:'title',dir:'asc',onSort(){},onEdit(){},notify(){}}));return html.match(/<td class="pt-title[^"]*">[\s\S]*?<\/td>/)[0].replaceAll(paper.id,'ID').replaceAll(paper.id,'SID');};
  const none=titleCell(row(0)),one=titleCell(row(1)),many=titleCell(row(27));
  assert.equal(one,none);assert.equal(many,none);
  assert.doesNotMatch(many,/pt-meta|lucide-notebook-pen|>27</);
  const metadataOnly=titleCell(row(5,{filename:''}));
  assert.match(metadataOnly,/class="pt-meta"><span>.*仅元数据<\/span><\/div>/,'a paper without PDF keeps its marker');
  assert.doesNotMatch(metadataOnly,/>5</);
});

test('language menu is compact: 144px wide, 32px rows, fixed 16px check slot, kept inside the viewport',()=>{
  const css=readFileSync(new URL('../../web/src/library/library-sidebar.css',import.meta.url),'utf8');
  const src=readFileSync(new URL('../../web/src/shared/LanguageMenu.jsx',import.meta.url),'utf8');
  assert.match(css,/\.library-language-menu\{width:144px;max-width:calc\(100vw - 16px\)/);
  assert.match(css,/\.library-language-menu>\[role="menuitemradio"\]\{[^}]*min-height:32px;padding:0 8px/);
  assert.match(css,/\.library-language-spacer\{[^}]*width:16px\}/);
  assert.match(src,/<Check size=\{16\}/);
  assert.match(src,/left:Math\.max\(8,/);
  assert.doesNotMatch(css,/\.library-language-menu\{width:180px/);
});

// HOF-20261118-007 r31 (PD-LIB-016): up to five names; a narrow column shows fewer whole names and an accurate +N.
test('author summary: 0/1/2/5/6 authors, and a measured width shows fewer names with an accurate +N', () => {
  const list=n=>Array.from({length:n},(_,i)=>'Author'+i);
  for(const [n,shown,more] of [[0,0,0],[1,1,0],[2,2,0],[5,5,0],[6,5,1],[60,5,55]]){
    const s=authorSummary(list(n));
    assert.equal(s.shown.length,shown,n+' shown');assert.equal(s.more,more,n+' more');assert.equal(s.total,n);
    assert.equal(s.shown.length+s.more,n,'every author is either shown or counted in +N');
  }
  const measure=text=>text.length*6;// 'Author0' = 42 px, 'Author0; Author1' = 96 px
  const narrow=authorSummary(list(6),{width:140,measure,reserved:28});
  assert.deepEqual(narrow.shown,['Author0']);assert.equal(narrow.more,5,'+N counts every name not shown in full');
  const middle=authorSummary(list(6),{width:200,measure,reserved:28});
  assert.deepEqual(middle.shown,['Author0','Author1']);assert.equal(middle.more,4);
  const wide=authorSummary(list(6),{width:2000,measure,reserved:28});
  assert.equal(wide.shown.length,5);assert.equal(wide.more,1,'never more than five even when there is room');
  const tiny=authorSummary(list(3),{width:10,measure,reserved:28});
  assert.deepEqual(tiny.shown,['Author0'],'the first name always shows (the cell ellipsizes it)');assert.equal(tiny.more,2);
  const exact=authorSummary(['A','B'],{width:measure('A; B'),measure});
  assert.deepEqual(exact.shown,['A','B'],'no badge is reserved when all names fit');
  const src=readFileSync(new URL('../../web/src/library/AuthorList.jsx',import.meta.url),'utf8');
  assert.match(src,/new ResizeObserver\(read\)/,'the cell re-measures when the column is resized');
  assert.match(src,/useAuthorSummary\(cell,names,PENCIL_SPACE\)/,'the editable cell keeps room for its pencil');
});

test('read-only table cells use the same five-name summary (r31)', async () => {
  const {PaperTable}=await load('library/PaperTable.jsx');
  const paper={id:'a'.repeat(32),title:'T',authors:['A','B','C','D','E','F','G'],tags:[],folder_ids:[],status:'unread',importance:0,filename:'p.pdf'};
  const html=renderToStaticMarkup(React.createElement(PaperTable,{rows:[paper],selected:[],setSelected(){},sort:'title',dir:'asc',onSort(){},onEdit(){},notify(){}}));
  const cell=html.match(/<td class="pt-authors">[\s\S]*?<\/td>/)[0];
  assert.match(cell,/title="A; B; C; D; E; F; G"/);assert.match(cell,/>A; B; C; D; E</);assert.match(cell,/>\+2</);
  assert.doesNotMatch(readFileSync(new URL('../../web/src/library/PaperTable.jsx',import.meta.url),'utf8'),/authors\|\|\[\]\)\.slice\(0,2\)/);
});

// HOF-20261118-007 r30/r32 (PD-LIB-004): in-place title editing in the list is a must-keep basic capability.
// This test fails if the title pencil or its in-place editor is removed, or if the menu rename/new-tab link goes away.
test('list title: hover/focus pencil edits the title in place; the title still opens a new tab; menu 重命名 stays (r30/r32)', async () => {
  const {PaperTable}=await load('library/PaperTable.jsx');
  const paper={id:'a'.repeat(32),title:'Synthetic title',authors:['A'],tags:[],folder_ids:[],status:'unread',importance:0,filename:'p.pdf'};
  const props={rows:[paper],selected:[],setSelected(){},sort:'title',dir:'asc',onSort(){},onEdit(){},notify(){},onSaveFields:async()=>({}),paperMenu:{isRenaming:()=>false,isOpen:()=>false}};
  const titleCell=html=>html.match(/<td class="pt-title[^"]*">[\s\S]*?<\/td>/)[0];
  const idle=titleCell(renderToStaticMarkup(React.createElement(PaperTable,props)));
  assert.match(idle,/<span class="inline-edit reveal-cell ">\s*<a href="\/papers\/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" target="_blank" rel="noopener noreferrer" data-paper-menu-title="a{32}" aria-haspopup="menu" title="Synthetic title">Synthetic title<\/a>/,'the title stays a new-tab link inside the in-place editor');
  assert.match(idle,/<button type="button" data-inline-edit-trigger="" data-inline-edit-simple="" class="inline-edit-pencil" aria-label="修改标题" title="修改标题">/,'a pencil sits beside the title');
  forceFirstFalse=true;seen=0;
  const editing=titleCell(renderToStaticMarkup(React.createElement(PaperTable,props)));
  forceFirstFalse=false;
  assert.match(editing,/<textarea[^>]*class="inline-edit-input" aria-label="修改标题"[^>]*><\/textarea>/,'the pencil opens a textarea in the same cell');
  assert.doesNotMatch(editing,/<a href=/,'while editing, only the input is shown');
  const readOnly=titleCell(renderToStaticMarkup(React.createElement(PaperTable,{...props,onSaveFields:undefined})));
  assert.doesNotMatch(readOnly,/inline-edit-pencil/,'no save handler, no pencil');assert.match(readOnly,/<a href="\/papers\/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" target="_blank"/);
  const src=readFileSync(new URL('../../web/src/library/PaperTable.jsx',import.meta.url),'utf8');
  assert.match(src,/cell\(p,'title','修改标题',\{reveal:'cell',multiline:true,display:<a href=\{paperPath\(p\)\} target="_blank"/);
  assert.match(src,/const save=\(p,values,options\)=>onSaveFields\(p,values,options\);/,'title saves go through the same CAS save as the other inline fields and the menu rename');
  assert.match(src,/isRenaming\(p\.id,menuScope\)&&onSaveFields\?<InlineField key="rename" startEditing multiline/,'menu 重命名 still edits in place');
  const css=readFileSync(new URL('../../web/src/library/inline-edit.css',import.meta.url),'utf8');
  assert.match(css,/\.paper-table td:hover \.inline-edit\.reveal-cell>\.inline-edit-pencil,\.paper-table \.inline-edit\.reveal-cell:focus-within>\.inline-edit-pencil/,'shown on cell hover or keyboard focus');
  assert.match(css,/@media \(hover:none\)\{[^}]*\.inline-edit\.reveal-cell>\.inline-edit-pencil\{opacity:1\}/,'always visible on touch');
  assert.match(css,/\.pt-title-cell \.inline-edit>a\{flex:0 1 auto;min-width:0\}/,'a long title shrinks before the pencil');
});

// HOF-20261118-007 r29 (PD-LIB-008): the Tags filter button is a little smaller but keeps icon, text and target.
test('Tags filter button is compact: 28 px tall, 8 px side padding, icon and label kept, clear stays 24 px (r29)', () => {
  const css=readFileSync(new URL('../../web/src/library/inline-edit.css',import.meta.url),'utf8');
  const rule=css.match(/\.tag-filter-button\{[^}]*\}/)[0];
  assert.match(rule,/min-height:28px/);assert.match(rule,/padding:0 8px/);assert.match(rule,/gap:4px/);assert.match(rule,/font-size:(?:12px|var\(--ui-font-small,12px\))/);
  assert.doesNotMatch(css,/min-height:34px;padding:0 10px/);
  assert.match(css,/\.tag-filter-clear\{[^}]*width:24px;height:24px/);
  const src=readFileSync(new URL('../../web/src/library/TagFilterButton.jsx',import.meta.url),'utf8');
  assert.match(src,/<Tag size=\{13\}\/><span className="tag-filter-label">\{value\|\|tr\('标签'\)\}<\/span>/);
});
