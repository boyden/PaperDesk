import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import React from 'react';
import {build} from 'esbuild';
import {applyDecision,createImportReport,hasPdf,importCounts,importedPaperIds,pendingItems,retryableItems,runImport,prepareRetry} from '../../web/src/library/importBatch.js';
import {afterDecision,pendingChoices,pendingText,resolveBody,titleOptions} from '../../web/src/library/pendingImportsModel.js';
import {paperMatchesLibrary,libraryEmptyState} from '../../web/src/library/libraryEmptyState.js';
import {libraryWorkspace} from '../../web/src/library/librarySidebarModel.js';

const file=name=>({name});
const counts=values=>({total:0,queued:0,added:0,duplicate:0,pending:0,replaced:0,attached:0,kept:0,failed:0,cancelled:0,...values});
const server=outcomes=>async item=>{const o=outcomes[item.name];if(o instanceof Error)throw o;return o;};

// Exercise the actual report output and its handler wiring. Hook scheduling is
// controlled; this does not claim browser layout, focus or HTTP execution.
const require=createRequire(new URL('../../package.json',import.meta.url));
const built=await build({stdin:{contents:"export {ImportReport} from './library/ImportReport.jsx';export {setLanguage,tr} from './shared/i18n.js';",resolveDir:fileURLToPath(new URL('../../web/src/',import.meta.url))},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent'});
const componentModule={exports:{}};
const hooks={...React,useRef:value=>({current:value}),useEffect(){}};
Function('require','module','exports',built.outputFiles[0].text)(name=>name==='react'?hooks:require(name),componentModule,componentModule.exports);
const {ImportReport,setLanguage,tr}=componentModule.exports;
const nodes=(tree,predicate)=>Array.isArray(tree)?tree.flatMap(node=>nodes(node,predicate)):!tree||typeof tree!=='object'?[]:[...(predicate(tree)?[tree]:[]),...nodes(tree.props?.children,predicate)];
const text=tree=>Array.isArray(tree)?tree.map(text).join(''):tree===null||tree===undefined||typeof tree==='boolean'?'':typeof tree==='object'?text(tree.props?.children):String(tree);

for(const language of ['zh','en'])test(`${language}: mixed import report keeps results and actions without staging or reading-scope tutorials`,()=>{
  setLanguage(language);
  const report=createImportReport(['added.pdf','pending.pdf','failed.pdf','stopped.pdf','existing.pdf'].map(file));
  Object.assign(report,{cancelled:true,ignored:2});
  Object.assign(report.items[0],{status:'added',paperId:'paper-a'});
  Object.assign(report.items[1],{status:'pending',pending:{kind:'same_title',papers:[{id:'paper-b',revision:'r2'}]}});
  Object.assign(report.items[2],{status:'failed',error:'SYNTHETIC_HTTP_503'});
  Object.assign(report.items[3],{status:'cancelled'});
  Object.assign(report.items[4],{status:'duplicate',paperId:'paper-b'});
  const before=JSON.stringify(report),calls=[];
  const props={report,inRecent:true,onView:()=>calls.push('view'),onRetry:()=>calls.push('retry'),onPending:()=>calls.push('pending'),onClose:()=>calls.push('close')};
  const render=()=>ImportReport(props);
  let tree=render();
  assert.equal(nodes(tree,node=>node.props?.className==='import-report-note').length,0,'normal completion has no staging/reopen/reading-scope guarantee paragraphs');
  const summary=nodes(tree,node=>node.props?.role==='status');
  assert.equal(summary.length,1);
  assert.equal(text(summary[0]),tr`共 ${5} 个文件：新增 ${1} 篇 · 已在库中 ${1} 篇 · 失败 ${1} 个`+' · '+tr`待确认 ${1} 个`+tr`，${1} 个未开始`+tr`；已忽略 ${2} 个非 PDF 文件`);
  assert.equal(nodes(tree,node=>node.type==='li').length,4);
  assert.ok(text(tree).includes('SYNTHETIC_HTTP_503'),'the actual per-file failure remains available');
  assert.ok(text(tree).includes(tr('导入已停止')));
  assert.ok(!text(tree).includes(language==='en'?'staged':'暂存'));
  const buttons=nodes(tree,node=>node.type==='button');
  for(const [label,handler] of [[tr`处理待确认（${1}）`,props.onPending],[tr`查看导入结果（${2}）`,props.onView],[tr`重试 ${2} 个文件`,props.onRetry],[tr('关闭'),props.onClose]]){
    const found=buttons.filter(node=>text(node)===label);assert.equal(found.length,1,label);assert.equal(found[0].props.onClick,handler,'the original action is retained');
  }
  assert.deepEqual(calls,[],'rendering the report cannot apply decisions or retry');
  buttons.find(node=>text(node)===tr`处理待确认（${1}）`).props.onClick();
  buttons.find(node=>text(node)===tr`查看导入结果（${2}）`).props.onClick();
  buttons.find(node=>text(node)===tr`重试 ${2} 个文件`).props.onClick();
  buttons.find(node=>text(node)===tr('关闭')).props.onClick();
  assert.deepEqual(calls,['pending','view','retry','close']);
  tree=render();
  assert.equal(nodes(tree,node=>node.props?.role==='status').length,1,'reopening the same retained report still has its summary');
  assert.equal(nodes(tree,node=>node.props?.['aria-label']===tr('关闭导入报告'))[0].props.onClick,props.onClose);
  assert.equal(JSON.stringify(report),before,'render/close/reopen handlers do not alter pending data, request identities, failures or results');
  setLanguage('zh');
});

test('mixed batch counts added, duplicate and failed exactly and lists the papers to view',async()=>{
  const report=createImportReport([file('a.pdf'),file('b.PDF'),file('c.pdf'),file('notes.txt')]);
  assert.equal(hasPdf(report),true);
  await runImport(report,{send:server({'a.pdf':{status:'imported',paper:{id:'P1'}},'b.PDF':{status:'existing',paper:{id:'P0'}},'c.pdf':new Error('PDF 已损坏')})});
  assert.deepEqual(importCounts(report),counts({total:4,added:1,duplicate:1,failed:2}));
  assert.deepEqual(importedPaperIds(report),['P1','P0']);
  const failed=report.items.filter(i=>i.status==='failed');
  assert.deepEqual(failed.map(i=>[i.name,i.error]),[['c.pdf','PDF 已损坏'],['notes.txt','not-pdf']]);
  assert.deepEqual(retryableItems(report).map(i=>i.name),['c.pdf'],'a non-PDF file is reported but not offered for retry');
});

for(const initialLanguage of ['en','zh'])test(`${initialLanguage}-first API error: the same corrupt-PDF report changes language without retrying; opaque values and failed-only Retry are preserved`,async()=>{
  setLanguage(initialLanguage);
  const raw='无法读取 PDF 文件',opaque='CUSTOM_损坏名.pdf / code:XYZ';
  const report=createImportReport([file('已有原件.pdf'),file(raw+'.pdf'),file('opaque.pdf')]);
  const sent=[];
  const send=async item=>{
    sent.push({name:item.name,id:item.requestId});
    if(item.name==='已有原件.pdf')return {status:'existing',paper:{id:'original-paper'}};
    // This is the current shared/ui API error shape: message is already in the
    // UI language at request time, while rawMessage is the backend's canonical text.
    if(item.name===raw+'.pdf')throw Object.assign(new Error(initialLanguage==='en'?'The PDF file could not be read.':raw),{rawMessage:raw,status:400});
    throw new Error(opaque);
  };
  await runImport(report,{send});
  const before=JSON.stringify(report),handlers=[];
  const props={report,onView:()=>handlers.push('view'),onPending:()=>handlers.push('pending'),onClose:()=>handlers.push('close'),
    onRetry:async()=>{handlers.push('retry');prepareRetry(report);await runImport(report,{send});}};
  const render=()=>ImportReport(props),reasons=tree=>nodes(tree,node=>node.type==='li'&&node.props['data-status']==='failed').map(node=>text(node.props.children[1]));
  try{
    for(const language of [initialLanguage,initialLanguage==='en'?'zh':'en',initialLanguage]){
      setLanguage(language);
      const tree=render(),shown=reasons(tree);
      assert.deepEqual(shown,[tr('失败')+'：'+(language==='en'?'The PDF file could not be read.':raw),tr('失败')+'：'+opaque]);
      const fileName=nodes(tree,node=>node.props?.className==='import-report-name'&&node.props.title===raw+'.pdf');
      assert.equal(fileName.length,1);assert.equal(text(fileName[0]),raw+'.pdf','a filename containing a translatable phrase remains opaque');
      assert.equal(sent.length,3,'locale changes and re-renders cannot start upload/retry requests');
      assert.deepEqual(handlers,[]);
      assert.equal(JSON.stringify(report),before,'canonical errors, IDs and status stay unchanged while projecting the current language');
    }
    const retry=nodes(render(),node=>node.type==='button'&&text(node)===tr`重试 ${2} 个文件`);
    assert.equal(retry.length,1);await retry[0].props.onClick();
    assert.deepEqual(sent.slice(3).map(item=>item.name),[raw+'.pdf','opaque.pdf'],'the existing successful/duplicate file is never retried');
    assert.deepEqual(sent.slice(3).map(item=>item.id),sent.slice(1,3).map(item=>item.id),'failed-only Retry uses the original request identities');
    assert.deepEqual(handlers,['retry']);
    assert.equal(report.items[0].paperId,'original-paper');assert.equal(report.items[0].status,'duplicate');
    assert.equal(report.items[1].error,raw);assert.equal(report.items[2].error,opaque);
  }finally{setLanguage('zh');}
});

test('import capture uses only a reliable non-empty raw API string; unknown errors keep their original values',async()=>{
  for(const rawMessage of [undefined,null,42,{},'', '   ']){
    const report=createImportReport([file('原名.pdf')]);
    await runImport(report,{send:async()=>{throw Object.assign(new Error('opaque错误XYZ'),{rawMessage});}});
    assert.equal(report.items[0].error,'opaque错误XYZ');assert.equal(report.items[0].status,'failed');
  }
});

test('folder picks ignore non-PDF files instead of reporting them as failures',()=>{
  const report=createImportReport([file('x.pdf'),file('.DS_Store'),file('y.png')],{folderPick:true});
  assert.equal(report.ignored,2);assert.equal(importCounts(report).total,1);
  assert.equal(hasPdf(createImportReport([file('y.png')])),false);
});

test('cancel stops before the next file, keeps the finished one and retry continues in the same report',async()=>{
  const report=createImportReport([file('a.pdf'),file('b.pdf'),file('c.pdf')]);
  let cancel=false;const sent=[];
  await runImport(report,{isCancelled:()=>cancel,send:async item=>{sent.push(item.name);cancel=true;return {status:'imported',paper:{id:'A'}};}});
  assert.deepEqual(sent,['a.pdf']);assert.equal(report.cancelled,true);
  assert.deepEqual(importCounts(report),counts({total:3,added:1,cancelled:2}));
  prepareRetry(report);
  await runImport(report,{send:async item=>item.name==='b.pdf'?{status:'imported',paper:{id:'B'}}:Promise.reject(new Error('目标文件夹已删除'))});
  assert.equal(report.cancelled,false);
  assert.deepEqual(importCounts(report),counts({total:3,added:2,failed:1}));
  assert.deepEqual(importedPaperIds(report),['A','B']);
});

test('a batch with conflicts: each file has its own status, pending and kept never count as added',async()=>{
  const report=createImportReport([file('new.pdf'),file('same.pdf'),file('twin.pdf'),file('scan.pdf'),file('bad.pdf')]);
  const ids=report.items.map(item=>item.requestId);
  assert.equal(new Set(ids).size,5);assert.ok(ids.every(id=>/^[A-Za-z0-9._:-]{8,128}$/.test(id)),'request ids pass the server rule');
  const same={kind:'same_title',title:'T',papers:[{id:'P9',title:'T',has_pdf:true,revision:'r9'}]};
  const sent=[];
  await runImport(report,{send:async item=>{sent.push(item.requestId);if(item.name==='bad.pdf')throw new Error('无法读取 PDF 文件');return {
    'new.pdf':{status:'imported',paper:{id:'P1'}},
    'same.pdf':{status:'pending',id:item.requestId,pending:same},
    'twin.pdf':{status:'pending',id:item.requestId,pending:{...same,papers:[same.papers[0],{id:'P8',title:'T',has_pdf:false,revision:'r8'}]}},
    'scan.pdf':{status:'pending',id:item.requestId,pending:{kind:'title',reason:'no_title',suggestion:'',alternatives:[],papers:[]}}}[item.name];}});
  assert.deepEqual(sent,ids,'conflicts wait while the other files continue');
  assert.deepEqual(importCounts(report),counts({total:5,added:1,pending:3,failed:1}));
  assert.deepEqual(importedPaperIds(report),['P1']);
  assert.deepEqual(pendingItems(report).map(i=>i.name),['same.pdf','twin.pdf','scan.pdf']);
  applyDecision(report,ids[1],{status:'replaced',paper:{id:'P9'}});
  applyDecision(report,ids[2],{status:'discarded'});
  applyDecision(report,ids[3],{status:'imported',paper:{id:'P7'}});
  assert.deepEqual(importCounts(report),counts({total:5,added:2,replaced:1,kept:1,failed:1}));
  assert.deepEqual(importedPaperIds(report),['P1','P9','P7']);
  // A vanished staging fails that file, which can then be retried with the same request id.
  const again=createImportReport([file('x.pdf')]);applyDecision(again,again.items[0].requestId,{status:'unknown'});
  assert.equal(again.items[0].status,'failed');assert.equal(again.items[0].error,'gone');
  const id=again.items[0].requestId;prepareRetry(again);assert.equal(again.items[0].status,'queued');assert.equal(again.items[0].requestId,id);
});

test('waiting-upload choices are never automatic and follow the candidates',()=>{
  const one={id:'k1',kind:'same_title',title:'T',papers:[{id:'P1',has_pdf:true,revision:'a'}]};
  assert.deepEqual(pendingChoices(one),{target:one.papers[0],actions:['replace','keep']});
  const noPdf={...one,papers:[{id:'P2',has_pdf:false,revision:'b'}]};
  assert.deepEqual(pendingChoices(noPdf).actions,['attach','keep']);
  const two={...one,papers:[one.papers[0],noPdf.papers[0]]};
  assert.deepEqual(pendingChoices(two),{target:null,actions:['choose','keep']},'several candidates: nothing preselected');
  assert.deepEqual(pendingChoices(two,'P2').actions,['attach','keep']);
  assert.deepEqual(pendingChoices({...one,papers:[]}).actions,['import','keep']);
  const title={id:'k2',kind:'title',reason:'mismatch',suggestion:'A',alternatives:['B','A'],papers:[]};
  assert.deepEqual(pendingChoices(title).actions,['check','keep']);
  assert.deepEqual(titleOptions(title),['A','B']);
  assert.equal(pendingText(title).heading,'确认论文标题');
  assert.equal(pendingText(two).heading,'已存在同标题文献');
  assert.equal(pendingText({...one,changed:true}).changed,'文献库中的同标题文献已变化，请重新确认。');
  assert.deepEqual(resolveBody('replace',{target:one.papers[0]}),{action:'replace',paper_id:'P1',revision:'a'});
  assert.deepEqual(resolveBody('check',{title:'New'}),{action:'check',title:'New'});
  assert.deepEqual(resolveBody('keep'),{action:'keep'});
  const items=[one,title];
  assert.deepEqual(afterDecision(items,'k1',{status:'replaced'}).map(i=>i.id),['k2']);
  const fresh=afterDecision(items,'k2',{status:'pending',pending:{kind:'same_title',papers:[{id:'P3'}],changed:false}});
  assert.equal(fresh[1].kind,'same_title');assert.equal(fresh[1].id,'k2');
});

test('the waiting list and report strings have English copy and the upload sends its request id',()=>{
  const shell=readFileSync(new URL('../../web/src/app/AppShell.jsx',import.meta.url),'utf8');
  const list=readFileSync(new URL('../../web/src/library/PendingImports.jsx',import.meta.url),'utf8');
  const model=readFileSync(new URL('../../web/src/library/pendingImportsModel.js',import.meta.url),'utf8');
  const panel=readFileSync(new URL('../../web/src/library/ImportReport.jsx',import.meta.url),'utf8');
  const en=JSON.parse(readFileSync(new URL('../../web/src/shared/locales/en.json',import.meta.url),'utf8'));
  assert.match(shell,/data\.append\('request_id', item\.requestId\)/);
  assert.match(shell,/api\('\/imports\/pending'\)/);
  for(const m of (list+panel).matchAll(/tr\('([^']*[一-鿿][^']*)'\)/g))assert.ok(en[m[1]]!==undefined,m[1]);
  for(const m of model.matchAll(/'([^'\n]*[一-鿿][^'\n]*)'/g))assert.ok(en[m[1]]!==undefined,m[1]);
  for(const m of panel.matchAll(/:'([^']*[一-鿿][^']*)'/g))assert.ok(en[m[1]]!==undefined,m[1]);
  for(const key of ['不替换','不导入','待确认导入（{0}）','处理待确认（{0}）','待确认 {0} 个','已替换 {0} 篇','已添加 PDF {0} 篇','未替换 {0} 个','等','无 PDF'])assert.ok(en[key],key);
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
  for(const key of ['导入完成','导入已停止','关闭导入报告','共 {0} 个文件：新增 {1} 篇 · 已在库中 {2} 篇 · 失败 {3} 个','，{0} 个未开始','；已忽略 {0} 个非 PDF 文件','查看导入结果（{0}）','重试 {0} 个文件','不是 PDF 文件','未开始（已取消）','失败','本次导入结果','导入报告','查看导入结果','取消剩余文件','新增 {0} · 已在库中 {1} · 待确认 {2} · 失败 {3}','当前文件处理完后停止，已完成的文献保留','已有导入正在进行，请等待完成或先取消'])assert.ok(en[key],key);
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
