// HOF-20261120-015 r1/r2 (PD-LIB-005/013/017, PD-FLD-008, PD-QLT-002, PD-MCP-001, PD-NET-005, PD-GEN-009, PD-NTE-004):
// focus return and trapping for menus and dialogs, dialogs drawn above a closing drawer, 添加到文件夹 wording, the
// left-rail hint below its icon, settings Save buttons, insights info and unfilled rows, discover without decoration,
// and all-notes summaries. Pure helpers are tested directly; component wiring by source assertions.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {build} from 'esbuild';
import {canTakeFocus,focusReturnTarget,trapTabIndex} from '../../web/src/shared/focusModel.js';
import {noteIsLong,NOTE_SUMMARY_LIMITS} from '../../web/src/notes/noteReviewModel.js';
import {splitRankCards} from '../../web/src/library/libraryInsightsModel.js';
import {paperMenuItems} from '../../web/src/library/paperMenuModel.js';

const read=file=>readFileSync(new URL('../../web/src/'+file,import.meta.url),'utf8');
const require=createRequire(new URL('../../package.json',import.meta.url));
const output=await build({stdin:{contents:"export {actionHintPosition} from './shared/ActionHint.jsx';",resolveDir:new URL('../../web/src/',import.meta.url).pathname,loader:'jsx'},bundle:true,format:'cjs',platform:'node',write:false,external:['react','react-dom','lucide-react'],loader:{'.css':'empty','.json':'json'}});
const module={exports:{}};Function('require','module','exports',output.outputFiles[0].text)(require,module,module.exports);
const {actionHintPosition}=module.exports;

const element=(values={})=>({isConnected:true,disabled:false,tabIndex:0,focus(){},closest:()=>null,getClientRects:()=>[1],getAttribute:()=>null,...values});

test('focus returns to the opener when it can take focus, else to the fallback (title)',()=>{
  const more=element(),title=element();
  assert.equal(focusReturnTarget([more,title]),more);
  assert.equal(focusReturnTarget([element({isConnected:false}),title]),title,'a removed opener falls back');
  assert.equal(focusReturnTarget([element({tabIndex:-1}),title]),title,'a plain table row is not focusable');
  assert.equal(focusReturnTarget([element({closest:selector=>selector.includes('inert')?{}:null}),title]),title,'inside a closed drawer');
  assert.equal(focusReturnTarget([element({getClientRects:()=>[]}),title]),title,'not laid out');
  assert.equal(focusReturnTarget([null,element({disabled:true})]),null);
  assert.equal(canTakeFocus(element({tabIndex:-1,getAttribute:name=>name==='tabindex'?'-1':null})),true,'explicit tabindex=-1 is programmatically focusable');
});

test('Tab wraps inside a dialog in both directions and leaves inner steps to the browser',()=>{
  assert.equal(trapTabIndex(3,2,false),0,'Tab on the last goes to the first');
  assert.equal(trapTabIndex(3,0,true),2,'Shift+Tab on the first goes to the last');
  assert.equal(trapTabIndex(3,1,false),-1);assert.equal(trapTabIndex(3,1,true),-1);
  assert.equal(trapTabIndex(3,-1,false),0,'focus outside the items comes back in');
  assert.equal(trapTabIndex(3,-1,true),2);
  assert.equal(trapTabIndex(0,-1,false),-1);
});

test('dialogs render on <body>, capture the opener before autoFocus and trap Tab',()=>{
  const ui=read('shared/ui.jsx');
  assert.match(ui,/createPortal\(body,document\.body\)/,'a dialog opened from the drawer stays visible after it closes');
  assert.match(ui,/if\(opener\.current===undefined\)opener\.current=typeof document==='undefined'\?null:document\.activeElement;/,'opener read during render, before an autoFocus input takes focus');
  assert.match(ui,/focusReturnTarget\(\[previous\]\)/);assert.match(ui,/trapTabIndex\(items\.length/);
  const shell=read('app/AppShell.jsx');
  assert.match(shell,/e\.target\.closest\('\.library-navigation,\.library-aux-menu,\.paper-menu-layer'\)/,'using a paper menu keeps the drawer open');
  assert.match(shell,/\.modal-backdrop,\.paper-menu-layer'\)\)return;/,'Esc inside the menu belongs to the menu');
});

test('the paper menu returns focus to the control that opened it; the picker takes focus and keeps Tab inside',()=>{
  const hook=read('library/usePaperMenu.jsx');
  assert.match(hook,/focusReturnTarget\(\[opener,findTarget\(scope,id\)\]\)/);
  assert.match(hook,/open\(paper,scope,\{x:event\.clientX,y:event\.clientY\},event\.currentTarget\)/);
  assert.match(hook,/open\(paper,scope,\{x:box\.left\+28,y:box\.bottom\},event\.target\)/);
  assert.match(hook,/focus\(current\.scope,current\.id,current\.opener\)/);
  const tree=read('library/FolderTree.jsx');
  assert.match(tree,/paperMenu\.open\(paper,scope,\{x:box\.left,y:box\.bottom\},event\.currentTarget\)/,'the More button is the opener');
  const menu=read('library/PaperContextMenu.jsx');
  assert.match(menu,/focusSearch:subOpen\.mode==='focus'&&!!subPos/,'focus moves into the picker once it is visible');
  assert.match(menu,/if\(sub\.current\?\.contains\(document\.activeElement\)\)\{\s*if\(event\.key==='Escape'\)\{event\.preventDefault\(\);event\.stopPropagation\(\);leaveSub\(\);return;\}/);
  assert.match(menu,/trapTabIndex\(items\.length,items\.indexOf\(document\.activeElement\),event\.shiftKey\)/);
});

test('复制到 is now 添加到文件夹 everywhere; it still only adds a membership',()=>{
  const add=paperMenuItems().find(item=>item.id==='addTo');
  assert.equal(add.label,'添加到文件夹…');assert.equal(add.submenu,true);
  const en=JSON.parse(read('shared/locales/en.json'));
  assert.equal(en['添加到文件夹…'],'Add to folder…');assert.equal(en['已添加到“{0}”，原有文件夹保留'],'Added to “{0}”; existing folders kept');
  assert.equal(en['复制到…'],undefined);assert.equal(en['已复制到“{0}”，原有文件夹保留'],undefined);
  for(const file of ['library/PaperContextMenu.jsx','library/usePaperMenu.jsx','library/folderMoves.js','library/paperMenuModel.js'])assert.doesNotMatch(read(file),/复制到|copyTo|copyPaperToFolder|usePaperCopy|foldersAfterCopy/,file);
});

test('left-rail hints sit below the icon, flip above near the bottom and stay inside the window',()=>{
  const bounds={left:0,top:0,width:375,height:640},size={width:90,height:30};
  const icon={left:4,top:60,width:36,bottom:96};
  assert.equal(actionHintPosition(icon,bounds,size,'below').top,104,'below by default for the rail');
  assert.equal(actionHintPosition(icon,bounds,size).top,22,'other hints keep above');
  const gear={left:4,top:596,width:36,bottom:632};
  assert.equal(actionHintPosition(gear,bounds,size,'below').top,558,'no room below: flips above');
  const short={left:0,top:0,width:375,height:60},p=actionHintPosition({left:4,top:10,width:36,bottom:46},short,size,'below');
  assert.ok(p.top>=8&&p.top+Math.min(30,p.maxHeight)<=52,'clamped inside a very short window');
  assert.ok(actionHintPosition(icon,bounds,size,'below').left>=8,'never clipped at the left edge');
  const nav=read('library/LibraryNavigation.jsx')+read('shared/LanguageMenu.jsx');
  assert.equal((nav.match(/<ActionHint[^>]*placement="below"/g)||[]).length,6,'brand, three workspaces, insights, discover, settings and language');
  assert.match(read('shared/action-hint.css'),/pointer-events:none/,'the hint never blocks the icon');
});

test('ordinary settings save automatically; three forms stay separate',()=>{
  const translation=read('settings/TranslationSettings.jsx'),model=read('settings/ModelSettings.jsx');
  assert.equal((translation.match(/\{tr\('保存'\)\}<\/button>/g)||[]).length,0);assert.equal((model.match(/\{tr\('保存'\)\}<\/button>/g)||[]).length,0);
  assert.match(translation,/scope:'settings-translation'/);assert.match(translation,/scope:'settings-dictionary'/);assert.match(model,/scope:'settings-model'/);
  assert.doesNotMatch(translation+model,/保存翻译设置|保存词典设置|保存模型设置/);
  assert.match(translation,/<details className="settings-help"><summary>\{tr\('如何查词'\)\}/,'lookup tutorial on demand');
  assert.match(model,/<details className="settings-card setup-guide settings-help"><summary>\{tr\("第一次使用本地 AI？"\)\}/,'install steps on demand');
  const extension=read('settings/ExtensionSettings.jsx');
  assert.match(extension,/“PaperDesk Importer”列出你在允许的网站上打开或下载的PDF，由你选择保存到文献库。/);
  assert.doesNotMatch(extension,/自动导入/,'no automatic import (HOF-20261119-001 r18)');
  // QA A25 / HOF-20261122-010: 生成配对码 is the main action, before the install steps, which stay closed under 安装指南.
  assert.ok(extension.indexOf("generate(true,'生成配对码')")<extension.indexOf("<details className=\"extension-install\">"));
  assert.match(extension,/<details className="extension-install">\n\s*<summary>\{tr\('安装指南'\)\}<\/summary>/);
  assert.doesNotMatch(extension,/下一步：按下方步骤安装扩展|extension-install" open|tr\('重新载入'\)|尚无扩展连接/);
});

test('insights: unfilled dimensions become one-line rows; counting notes sit behind an info button; titles open papers',()=>{
  const charts={authors:{groups:[{key:'A',ids:['a']}],missing:[]},keywords:{groups:[],missing:['a','b']},affiliations:{groups:[],missing:[]}};
  assert.deepEqual(splitRankCards(['authors','keywords','affiliations'],charts),{ranked:['authors'],unfilled:['keywords','affiliations']});
  const page=read('library/LibraryInsights.jsx'),charts_=read('library/InsightCharts.jsx');
  assert.doesNotMatch(page+charts_,/rank-card-note|rank-card-empty|<small>\{tr\(NOTES\./);
  assert.match(charts_,/aria-describedby=\{id\}/,'the note stays reachable to screen readers');
  assert.match(page,/className="insights-paper-title" onClick=\{\(\)=>onOpenPaper\(p\)\}/);
  assert.doesNotMatch(page,/tr\('打开论文'\)/);
});

test('discover keeps search, button and the Crossref line; no decorative heading before a search',()=>{
  const src=read('library/Discover.jsx');
  assert.doesNotMatch(src,/discovery-banner|让好问题|下一篇重要的论文|用一个具体的问题/);
  assert.match(src,/搜索词会发送到 Crossref/);assert.match(src,/state\.status==='success-empty'&&/);
  assert.match(src,/state\.status==='error'&&<section[^]*role="alert"/);
});

test('all-notes cards summarise long notes; short ones show in full',()=>{
  assert.equal(noteIsLong({content:'short',quote:'q'}),false);
  assert.equal(noteIsLong({content:'x'.repeat(NOTE_SUMMARY_LIMITS.content+1)}),true);
  assert.equal(noteIsLong({content:'x'.repeat(NOTE_SUMMARY_LIMITS.content)}),false,'exactly at the limit stays full');
  assert.equal(noteIsLong({content:'a\nb\nc\nd\ne\nf'}),true,'more lines than a collapsed card shows');
  assert.equal(noteIsLong({content:'',quote:'q'.repeat(NOTE_SUMMARY_LIMITS.quote+1)}),true);
  assert.equal(noteIsLong({}),false);
  const src=read('notes/NotesReview.jsx');
  assert.match(src,/aria-expanded=\{open\} aria-controls=\{id\}/);
  assert.match(src,/<article className="note-card vocab-card" key=\{n\.id\}><VocabularyEntry/,'vocabulary cards keep their own entry (word, phonetic, definition)');
});
