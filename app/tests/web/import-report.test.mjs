import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createImportReport,hasPdf,importCounts,importedPaperIds,retryableItems,runImport,prepareRetry} from '../../web/src/library/importBatch.js';
import {paperMatchesLibrary,libraryEmptyState} from '../../web/src/library/libraryEmptyState.js';
import {libraryWorkspace} from '../../web/src/library/librarySidebarModel.js';

const file=name=>({name});
const server=outcomes=>async item=>{const o=outcomes[item.name];if(o instanceof Error)throw o;return o;};

test('mixed batch counts added, duplicate and failed exactly and lists the papers to view',async()=>{
  const report=createImportReport([file('a.pdf'),file('b.PDF'),file('c.pdf'),file('notes.txt')]);
  assert.equal(hasPdf(report),true);
  await runImport(report,{send:server({'a.pdf':{paper:{id:'P1'},duplicate:false},'b.PDF':{paper:{id:'P0'},duplicate:true},'c.pdf':new Error('PDF 已损坏')})});
  assert.deepEqual(importCounts(report),{total:4,added:1,duplicate:1,failed:2,cancelled:0,pending:0});
  assert.deepEqual(importedPaperIds(report),['P1','P0']);
  const failed=report.items.filter(i=>i.status==='failed');
  assert.deepEqual(failed.map(i=>[i.name,i.error]),[['c.pdf','PDF 已损坏'],['notes.txt','not-pdf']]);
  assert.deepEqual(retryableItems(report).map(i=>i.name),['c.pdf'],'a non-PDF file is reported but not offered for retry');
});

test('folder picks ignore non-PDF files instead of reporting them as failures',()=>{
  const report=createImportReport([file('x.pdf'),file('.DS_Store'),file('y.png')],{folderPick:true});
  assert.equal(report.ignored,2);assert.equal(importCounts(report).total,1);
  assert.equal(hasPdf(createImportReport([file('y.png')])),false);
});

test('cancel stops before the next file, keeps the finished one and retry continues in the same report',async()=>{
  const report=createImportReport([file('a.pdf'),file('b.pdf'),file('c.pdf')]);
  let cancel=false;const sent=[];
  await runImport(report,{isCancelled:()=>cancel,send:async item=>{sent.push(item.name);cancel=true;return {paper:{id:'A'},duplicate:false};}});
  assert.deepEqual(sent,['a.pdf']);assert.equal(report.cancelled,true);
  assert.deepEqual(importCounts(report),{total:3,added:1,duplicate:0,failed:0,cancelled:2,pending:0});
  prepareRetry(report);
  await runImport(report,{send:async item=>item.name==='b.pdf'?{paper:{id:'B'},duplicate:false}:Promise.reject(new Error('目标文件夹已删除'))});
  assert.equal(report.cancelled,false);
  assert.deepEqual(importCounts(report),{total:3,added:2,duplicate:0,failed:1,cancelled:0,pending:0});
  assert.deepEqual(importedPaperIds(report),['A','B']);
});

test('the import-results scope shows only the batch papers and keeps reading-history scopes honest',()=>{
  const fresh={id:'P1',filename:'a.pdf',last_read_at:0,folder_ids:[],title:'New'},old={id:'P2',filename:'b.pdf',last_read_at:5,folder_ids:[],title:'Old'};
  assert.equal(paperMatchesLibrary(fresh,{view:'imported',importedIds:['P1']}),true);
  assert.equal(paperMatchesLibrary(old,{view:'imported',importedIds:['P1']}),false);
  assert.equal(paperMatchesLibrary(fresh,{view:'recent',importedIds:['P1']}),false,'importing does not invent a reading record');
  assert.equal(libraryEmptyState({loaded:true,total:2,view:'imported',scopeCount:0,filteredCount:0}),'filtered');
  assert.equal(libraryWorkspace('imported'),'library');
});

test('import-results UI never switches scope automatically and every new string has English copy',()=>{
  const shell=readFileSync(new URL('../../web/src/app/AppShell.jsx',import.meta.url),'utf8');
  const panel=readFileSync(new URL('../../web/src/library/ImportReport.jsx',import.meta.url),'utf8');
  const en=JSON.parse(readFileSync(new URL('../../web/src/shared/locales/en.json',import.meta.url),'utf8'));
  assert.match(shell,/onView=\{\(\) => \{ setReportOpen\(false\); navigate\('imported'\); \}\}/);
  const body=shell.slice(shell.indexOf('async function executeImport'),shell.indexOf('function retryImport'));
  assert.doesNotMatch(body,/navigate\(|setView\(|openPaperRoute\(/,'finishing an import leaves the scope and route alone');
  for(const key of ['导入完成','导入已停止','关闭导入报告','共 {0} 个文件：新增 {1} 篇 · 已在库中 {2} 篇 · 失败 {3} 个','，{0} 个未开始','；已忽略 {0} 个非 PDF 文件','查看导入结果（{0}）','重试 {0} 个文件','不是 PDF 文件','未开始（已取消）','失败','本次导入结果','导入报告','查看导入结果','取消剩余文件','新增 {0} · 已在库中 {1} · 失败 {2}','当前文件处理完后停止，已完成的文献保留','已有导入正在进行，请等待完成或先取消'])assert.ok(en[key],key);
  for(const m of (panel+shell).matchAll(/tr\('([^']*[一-鿿][^']*)'\)/g))assert.ok(en[m[1]]!==undefined,m[1]);
});

test('settings collapse follows the settings area width, not the window (PD-GEN-009)',()=>{
  const css=readFileSync(new URL('../../web/src/settings/settings-pages.css',import.meta.url),'utf8');
  assert.match(css,/\.settings-frame\{container:settings\/inline-size\}/);
  assert.match(css,/@container settings \(max-width:640px\)\{\.settings-workspace\{display:block/);
  assert.match(css,/grid-template-columns:200px minmax\(0,1fr\)/);
  assert.match(css,/\.settings-content\{max-width:800px;min-width:0/);
  assert.doesNotMatch(css,/@media\(max-width:700px\)/);
});
