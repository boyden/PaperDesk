// QA-20261121-001 / HOF-20261121-001 r1 batch 4 (P2/P3): A06, A08–A10, A21, A24–A30 (library), A32–A36.
// A24's switch states are rendered in mcp-settings.test.mjs, A25's order in library-settings-simplicity.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {paginationParts} from '../../web/src/shared/pagination.js';
import {narrowPaperLine,PAGE_SIZES} from '../../web/src/library/libraryList.js';

const read=name=>readFileSync(new URL('../../web/src/'+name,import.meta.url),'utf8');
const require=createRequire(new URL('../../package.json',import.meta.url));
async function component(file){const result=await build({entryPoints:[fileURLToPath(new URL('../../web/src/'+file,import.meta.url))],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent'});const module={exports:{}};Function('require','module','exports',result.outputFiles[0].text)(require,module,module.exports);return module.exports;}
const en=JSON.parse(read('shared/locales/en.json'));

test('A06: one page shows only the total; the page size stays while a smaller size would split the list',async()=>{
  assert.deepEqual(paginationParts(5,1,PAGE_SIZES),{pager:false,size:false});
  assert.deepEqual(paginationParts(20,1,PAGE_SIZES),{pager:false,size:false});
  assert.deepEqual(paginationParts(30,1,PAGE_SIZES),{pager:false,size:true},'picked 50/page with 30 papers: 20/page is still reachable');
  assert.deepEqual(paginationParts(120,3,PAGE_SIZES),{pager:true,size:true});
  const {Pagination}=await component('library/PaperTable.jsx');
  const props={page:1,from:1,size:50,onPage(){},onSize(){}};
  const one=renderToStaticMarkup(React.createElement(Pagination,{...props,total:5,pages:1,to:5}));
  assert.match(one,/<span class="page-range">共 5 篇<\/span><\/nav>$/);
  const many=renderToStaticMarkup(React.createElement(Pagination,{...props,total:120,pages:3,to:50}));
  assert.match(many,/第 1–50 篇，共 120 篇[^]*上一页[^]*每页篇数[^]*跳转页码/);
  const notes=read('notes/NotesReview.jsx');
  assert.match(notes,/const parts=paginationParts\(paged\.total,paged\.pages,REVIEW_PAGE_SIZES\);/);
  assert.match(notes,/parts\.pager\?tr`第 \$\{paged\.from\}–\$\{paged\.to\} 条，共 \$\{paged\.total\} 条笔记`:tr`共 \$\{paged\.total\} 条笔记`/);
  assert.equal(en['共 {0} 篇'],'{0} papers');
});

test('A08: a card without a PDF draws a small icon, no grey box, and a single 仅元数据 flag; a cover shows once loaded',async()=>{
  const {PaperCard}=await component('library/PaperCard.jsx');
  const bare=renderToStaticMarkup(React.createElement(PaperCard,{paper:{id:'b'.repeat(32),title:'T',authors:[],status:'unread',filename:''},selected:false,selection:[],onSelect(){}}));
  assert.match(bare,/<a class="paper-card-thumb is-icon"[^>]*><svg[^>]*width="18"/);assert.doesNotMatch(bare,/<img|待添加 PDF|页数未知/);
  assert.equal((bare.match(/仅元数据/g)||[]).length,1);
  const pdf=renderToStaticMarkup(React.createElement(PaperCard,{paper:{id:'a'.repeat(32),title:'T',authors:[],status:'unread',filename:'p.pdf',pages:9},selected:false,selection:[],onSelect(){}}));
  assert.match(pdf,/class="paper-card-thumb is-icon"[^>]*><img loading="lazy"[^>]*><svg/,'icon while the cover loads');assert.match(pdf,/9 页/);
  const css=read('library/paper-card.css');
  assert.match(css,/grid-template-columns:18px auto minmax\(120px,1fr\)/);
  assert.match(css,/\.paper-card-thumb\.is-icon img\{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none\}/);
  assert.doesNotMatch(css,/\.paper-card-thumb>svg\{padding:32px 22px/);
  assert.equal(en['待添加 PDF'],undefined);
});

test('A09: folder rows are tighter (4 px base, 10 px per level, 14 px toggle, 5 px gap); the unfiled section keeps PD-FLD-002',()=>{
  const tree=read('library/FolderTree.jsx'),css=read('library/library-sidebar.css');
  assert.match(tree,/const FOLDER_INDENT=4,PAPER_INDENT=18,TREE_STEP=10;/);
  assert.match(tree,/style=\{\{paddingLeft:FOLDER_INDENT\+ancestors\.length\*TREE_STEP\}\}/);
  assert.match(tree,/'--indent':\(FOLDER_INDENT\+depth\*TREE_STEP\)\+'px'/,'the insert line follows the same indent');
  assert.doesNotMatch(tree,/\*12\b/);
  assert.match(css,/\.folder-toggle\{flex:0 0 14px;width:14px;/);assert.match(css,/\.folder-link\{display:flex;align-items:center;gap:5px;/);
  // PD-FLD-002: unfiled papers stay listed under a caption that does not navigate or collapse.
  assert.match(tree,/<div className="unfiled-caption">\{tr\('未分类文献'\)\}<small>\{unfiled\.length\}<\/small><\/div>\{paperRows\('',0\)\}/);
});

test('A10: 编辑信息 keeps five fields and compact extras; ordinary edits have no Save/Cancel footer',async()=>{
  const {EditPaper}=await component('library/EditPaper.jsx');
  const html=renderToStaticMarkup(React.createElement(EditPaper,{paper:{id:'p',title:'T',authors:['A'],year:'2020',journal:'J',doi:'',tags:['x'],folder_ids:[],status:'unread',importance:3},folders:[],onSave(){},onClose(){}}));
  assert.match(html,/<h2>编辑信息<\/h2>/);
  const head=html.slice(0,html.indexOf('<details'));
  for(const label of ['标题','年份','发表载体','DOI'])assert.ok(head.includes(label),label);
  assert.doesNotMatch(head,/影响因子|备注|阅读状态|标签（用逗号分隔）/);
  assert.match(html,/<details class="paper-edit-more"><summary>更多字段<\/summary>[^]*影响因子[^]*一句话结论[^]*备注[^]*重要度[^]*标签（用逗号分隔）[^]*阅读状态[^]*<\/details>/);
  assert.doesNotMatch(html,/<details[^>]* open/);
  assert.equal((html.match(/class="on" aria-pressed="true"/g)||[]).length,3,'three of five stars');
  assert.doesNotMatch(html,/type="number"/);
  assert.doesNotMatch(html,/<footer>|保存修改|保存并离开|放弃修改|继续编辑/);
  assert.doesNotMatch(html,/删除/);
  const src=read('library/EditPaper.jsx');
  assert.match(src,/onInvalidCapture=\{openInvalid\}/,'an invalid field inside 更多字段 opens it');
  assert.match(src,/if\(await edit.leave\(\)\)onClose\(\)/,'normal close first retains the latest draft');
  assert.doesNotMatch(src,/beforeunload|setLeaving/);
  assert.equal(en['重要度（0–5）'],undefined);assert.equal(en['编辑信息'],'Edit details');
});

test('A21: settings cards 16 px with 12 px field gaps; headings keep the page title but no icon; General has no card',async()=>{
  const css=read('app/style.css');
  assert.match(css,/\.settings-card\{background:#fff;border:1px solid #dfe0e2;border-radius:10px;padding:16px;margin-bottom:16px\}/);
  assert.match(css,/\.settings-card \.field\{margin:12px 0\}/);assert.match(css,/\.section-heading\{[^}]*margin-bottom:12px\}/);
  for(const file of ['LanguageSettings.jsx','DataSettings.jsx','ModelSettings.jsx','McpSettings.jsx','ExtensionSettings.jsx','TranslationSettings.jsx'])
    assert.doesNotMatch(read('settings/'+file),/<div className="section-heading"><[A-Z]/,file+' heading without an icon');
  const {GeneralSettings}=await component('settings/LanguageSettings.jsx');
  const html=renderToStaticMarkup(React.createElement(GeneralSettings));
  assert.match(html,/^<section class="settings-general"[^>]*><div class="section-heading"><div><h3[^>]*>通用<\/h3><\/div><\/div><label class="field">界面语言<select class="select-fit"/);
  assert.match(read('settings/settings-pages.css'),/\.settings-general \.field select\.select-fit\{display:block;width:auto;/);
});

test('A24/A25: list reloads exist only as 重试 after a failed or stale read',()=>{
  const mcp=read('settings/McpSettings.jsx'),ext=read('settings/ExtensionSettings.jsx');
  for(const src of [mcp,ext]){
    assert.doesNotMatch(src,/tr\('重新载入'\)|RefreshCw/);
    assert.match(src,/\{reloadNeeded&&<button type="button" className="btn small" disabled=\{!!busy\} onClick=\{\(\)=>run\('refresh'/);
  }
  assert.match(mcp,/setError\(tr\('操作已完成，但列表刷新失败；请重新载入，勿重复创建。'\)\);setReloadNeeded\(true\);/);
  assert.match(mcp,/if\(reason\.message===tr\('MCP连接已在其他入口修改，请重新载入'\)\)setReloadNeeded\(true\);/);
  // HOF-20261122-010: one compact row per browser (name · status · 管理); its facts, permissions and revoke open on demand.
  assert.match(ext,/<div className="extension-connection-line"><strong title=\{connection\.name\}>\{browserLabel\(connection\.name\)\}<\/strong>\{hint&&<code className="extension-id-hint"[^}]*\}>\{hint\}<\/code>\}<span className="extension-state is-connected">\{tr\('已连接'\)\}<\/span>\s*<button[^>]*aria-expanded=\{expanded\} aria-controls=\{'extension-detail-'\+id\}/);
  assert.match(ext,/<div id=\{'extension-detail-'\+id\} className="extension-connection-detail">[^]*扩展版本[^]*最近导入[^]*累计新增论文[^]*配对时间[^]*扩展ID[^]*<Permissions manifest=\{manifest\}\/>/);
  assert.match(ext,/generate\(true,'生成配对码'\)/);
  for(const key of ['允许 AI 连接','安装指南','详情','尚无连接。'])assert.ok(en[key],key);
  for(const key of ['MCP已启用','MCP未启用','启用MCP','关闭全部MCP连接','重新载入','尚无扩展连接。','安装扩展（Chrome桌面版）','如何安装','最近导入：'])assert.equal(en[key],undefined,key);
});

test('A26: the model page keeps the next step and key state; billing is one small line with details on demand',async()=>{
  const {ModelSettings}=await component('settings/ModelSettings.jsx');
  const settings={provider:'compatible',base_url:'https://x/v1',model:'m',context_window:32768,has_key:true,settings_revision:'r',model_services:{}};
  const html=renderToStaticMarkup(React.createElement(ModelSettings,{initial:settings,notify(){}}));
  assert.match(html,/<h3>AI 模型<\/h3><\/div><\/div><form/,'no subtitle under the title');
  assert.match(html,/class="settings-key-state" data-configured="true"><span>已保存 API 密钥/);
  // HOF-20261121-013 / HOF-20261122-009: sending, billing and key storage are stated under one short cost line.
  assert.match(html,/<details class="settings-cost"><summary>远程服务按用量计费，联网搜索和自动压缩可能产生额外费用<\/summary><ul><li>AI 提问点发送或按 Enter 即发出；密钥只保存在本机，不会显示或导出。<\/li>/);
  assert.equal((html.match(/class="settings-card/g)||[]).length,2,'the model form and the local-model help');
  assert.doesNotMatch(html,/info-box|无需模型即可使用/);
});

test('A27: 插入图片 is a toolbar icon; no 个人正文 caption or footer explanation; the textarea keeps its name',async()=>{
  const {NoteMarkdownTools}=await component('notes/NoteMarkdownTools.jsx');
  const html=renderToStaticMarkup(React.createElement(NoteMarkdownTools,{onFormat(){},onLink(){},onCancelLink(){},onLinkDraft(){},onImage(){}}));
  const row=html.slice(html.indexOf('role="toolbar"'),html.indexOf('</div>'));
  assert.match(row,/<button type="button" class="note-format-image" title="插入图片" aria-label="插入图片">[^]*<\/button><button type="button" aria-expanded="false" aria-label="更多格式"/,'image sits before 更多格式');
  assert.match(html,/<input class="hidden" tabindex="-1" aria-hidden="true" type="file" accept="image\/png,image\/jpeg,image\/webp"\/>/);
  assert.doesNotMatch(renderToStaticMarkup(React.createElement(NoteMarkdownTools,{onFormat(){},onLink(){},onCancelLink(){},onLinkDraft(){}})),/插入图片/,'only where the caller can insert');
  const editor=read('notes/NoteEditor.jsx');
  assert.match(editor,/onImage=\{addImage\}/);assert.match(editor,/aria-label=\{tr\('个人正文'\)\}/);
  assert.doesNotMatch(editor,/\{tr\('个人正文'\)\}\{preview|insert-local-image|<footer><small>/);
  assert.equal(en['插入本地图片'],undefined);assert.equal(en['插入图片'],'Insert image');
});

test('A28: no 论文 or 已读 % stat cards; one 范围 control holds the three choices; 编辑信息 is a hover/focus pencil',()=>{
  const page=read('library/LibraryInsights.jsx'),css=read('library/library-insights.css');
  assert.match(page,/const stats=\[\[tr\('发表年份'\)[^\n]*\[tr\('作者'\),summary\.authors\],\[tr\('发表载体'\),summary\.sources\]\];/);
  assert.doesNotMatch(page,/readShare|tr\('论文'\),summary\.total/);
  assert.match(page,/<details className="insights-filters">\n\s*<summary className="insights-scope" aria-live="polite">\{tr\('范围'\)\}：<strong>\{scopeLabel\}<\/strong> · \{tr`\$\{scope\.length\} 篇论文`\}<\/summary>/);
  assert.equal((page.match(/<select /g)||[]).length,3);
  assert.match(page,/className="icon-btn insights-paper-edit" aria-label=\{tr\('编辑信息'\)\+'：'\+p\.title\} title=\{tr\('编辑信息'\)\} onClick=\{\(\)=>onEdit\(p\)\}><Pencil size=\{14\}\/>/);
  assert.match(css,/\.insights-papers li:hover \.insights-paper-edit,\.insights-paper-edit:focus-visible\{opacity:1\}/);
  assert.match(css,/@media \(hover:none\)\{\.insights-paper-edit\{opacity:1\}\}/);
  assert.match(read('library/InsightCharts.jsx'),/<small>\{share\(s\.count,total\)\}%<\/small>/,'the read share stays in the status legend (PD-LIB-017)');
});

test('A29: no notes at all is one line; a filter without results keeps its own empty state and 清除筛选',()=>{
  const src=read('notes/NotesReview.jsx');
  assert.match(src,/\{!loading&&!error&&!notes\.length&&<p className="notes-review-empty" role="status">\{tr\('在论文里选中文字即可保存笔记'\)\}<\/p>\}/);
  assert.match(src,/\{!loading&&!error&&notes\.length>0&&!filtered\.length&&<Empty icon=\{NotebookPen\} title=\{tr\('暂无匹配笔记'\)\}[^\n]*清除筛选/);
  assert.match(src,/aria-expanded=\{metricsOpen\}[^\n]*?>\{tr\('最近7天概况'\)\}<\/button>/,'the overview stays on all-notes (PD-QLT)');
  assert.ok(en['在论文里选中文字即可保存笔记']);
});

test('A30: a narrow library row is the title over "first author +N · year · status"',()=>{
  assert.equal(narrowPaperLine({authors:['Ada','Bo','Cy'],year:2021},'已读'),'Ada +2 · 2021 · 已读');
  assert.equal(narrowPaperLine({authors:[],year:''},'未读'),'未读');
  assert.equal(narrowPaperLine({authors:[' Ada '],year:null}),'Ada');
  assert.match(read('library/PaperTable.jsx'),/<div className="pt-narrow-line">\{narrowPaperLine\(p,statusNames\[p\.status\]\|\|''\)\}<\/div><\/td>/);
  const css=read('library/paper-table.css');
  assert.match(css,/\.pt-narrow-line\{display:none;/);
  assert.match(css,/@container \(max-width:489px\)\{\.paper-table:not\(\.custom-widths\) \.pt-narrow-line\{display:block\}\}/,'shown once year and the other columns have folded away');
});

test('A32: one name each — 编辑信息, 全部文献; the reader notes filter is 筛选, all-notes (which also orders) 筛选与排序',()=>{
  const shell=read('app/AppShell.jsx');
  assert.match(shell,/library: tr\("全部文献"\)/);assert.doesNotMatch(shell,/我的文献库|tr\("编辑资料"\)/);
  assert.match(shell,/onClick=\{\(\)=>setEdit\(reader\)\}>\{tr\("编辑信息"\)\}/);
  const controls=read('notes/NoteControls.jsx');
  assert.match(controls,/heading='筛选',children\}\)\{/);assert.match(controls,/<header><strong>\{tr\(heading\)\}<\/strong>/);
  assert.match(read('notes/NotesReview.jsx'),/onClear=\{clearFilters\} heading="筛选与排序">[^]*笔记时间顺序/);
  assert.doesNotMatch(read('notes/NotesPanel.jsx'),/heading=/);
  assert.equal(en['我的文献库'],undefined);assert.equal(en['文献信息'],undefined);
});

test('A34: a discover result names only the fields it has; the confirm button is 发送 · Send',async()=>{
  const {discoverSource}=await component('library/Discover.jsx');
  assert.equal(discoverSource({journal:'Nature',year:2020}),'Nature · 2020');
  assert.equal(discoverSource({journal:'',year:2020}),'2020');
  assert.equal(discoverSource({journal:'Cell'}),'Cell');
  assert.equal(discoverSource({}),'');
  const src=read('library/Discover.jsx');
  assert.doesNotMatch(src,/Research article|>Send<\/button>/);
  assert.match(src,/onClick=\{sendSearch\}><Send size=\{15\}\/>\{tr\('发送 · Send'\)\}<\/button>/);
  assert.match(src,/\{p\.doi\?<a href=\{'https:\/\/doi\.org\/'/,'no doi.org link without a DOI');
  assert.match(src,/搜索词会发送到 Crossref/,'the one line near the search box stays (PD-NET-005)');
});

test('A35: data management has no slogan and puts export and restore side by side',()=>{
  const data=read('settings/DataSettings.jsx'),css=read('settings/settings-pages.css');
  assert.doesNotMatch(data,/开放格式/);assert.equal(en['开放格式，随时带走。'],undefined);
  assert.match(data,/<div className="data-actions"><DownloadLink href="\/api\/backup"[^]*<\/DownloadLink>\s*<RestoreBackup notify=\{notify\} reload=\{reload\}\/><\/div>/);
  assert.match(data,/mime:'application\/zip'/,'backup uses the current validated download contract');
  assert.doesNotMatch(data+read('settings/RestoreBackup.jsx'),/full-width/);
  assert.match(css,/\.data-actions>\.restore-backup\{display:contents\}/);assert.match(css,/\.data-actions>\.restore-backup>:not\(button\)\{flex-basis:100%\}/);
});

test('A36: dialogs use 16 px padding, 12 px under the title and 12 px above and inside the footer',()=>{
  const css=read('app/style.css');
  assert.match(css,/box-shadow:0 24px 100px #1a1b1c40;padding:16px;color:var\(--ink\)\}/);
  assert.match(css,/\.modal>header\{display:flex;align-items:center;justify-content:space-between;margin-bottom:12px\}/);
  assert.match(css,/\.modal footer\{display:flex;align-items:center;justify-content:flex-end;gap:12px;margin-top:12px;border-top:1px solid #e4e5e7;padding-top:12px\}/);
  assert.match(css,/\.modal\{padding:16px\}\.modal-backdrop/,'narrow screens too');
});
