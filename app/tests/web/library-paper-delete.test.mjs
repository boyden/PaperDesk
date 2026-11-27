// HOF-20261120-011 r1 (PD-LIB-013, PD-FLD-008): 删除文献 opens one confirmation. Inside a real folder it offers
// 从此文件夹移除 (only that membership; the last one leaves the paper in 未分类) and 从文献库删除; 全部文献/未分类 offer
// only 从文献库删除. The impact line names only what the paper actually has; cancel and failures keep everything.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {deleteChoices,deleteFolderScope,deleteImpact,deleteImpactText,joinLabels,removalLeavesUnfiled} from '../../web/src/library/paperDeleteModel.js';

const require=createRequire(new URL('../../package.json',import.meta.url));
async function component(file){const result=await build({entryPoints:[fileURLToPath(new URL('../../web/src/'+file,import.meta.url))],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent'});const module={exports:{}};Function('require','module','exports',result.outputFiles[0].text)(require,module,module.exports);return module.exports;}
const {PaperDeleteConfirm,loadDeleteImpact,removeFromFolderChoice,deleteFromLibraryChoice,retryCleanupChoice,impactSentence}=await component('library/PaperDeleteDialog.jsx');
const read=name=>readFileSync(new URL('../../web/src/'+name,import.meta.url),'utf8');

const folders=[{id:'a',name:'A'},{id:'b',name:'B'}];
const paper=(folder_ids,extra={})=>({id:'p1',title:'Synthetic paper',folder_ids,filename:'',...extra});
const none={notes:[],translations:[],attachments:[],chats:[],replaced:0};
const render=props=>renderToStaticMarkup(React.createElement(PaperDeleteConfirm,{busy:'',error:'',onCancel(){},onRemove(){},onDelete(){},...props}));
const buttons=html=>[...html.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map(match=>match[1]);

function server(fail=null){
  const h={calls:[],reloads:0};
  h.reload=async()=>{h.reloads++;if(h.reloadFails)throw new Error('offline');};
  h.request=async(path,options={})=>{h.calls.push({path,method:options.method||'GET',body:options.body?JSON.parse(options.body):undefined});if(fail){const error=new Error(fail.message);error.status=fail.status;throw error;}return {};};
  return h;
}

test('a removal is offered only from a real folder the paper is in; 全部文献 and 未分类 offer only the library delete',()=>{
  assert.deepEqual(deleteFolderScope(paper(['a','b']),'a',folders),{id:'a',name:'A'});
  assert.equal(deleteFolderScope(paper(['a','b']),'',folders),null,'全部文献 / 继续阅读');
  assert.equal(deleteFolderScope(paper([]),'',folders),null,'未分类 is not a folder');
  assert.equal(deleteFolderScope(paper(['b']),'a',folders),null,'stale list: no longer in A');
  assert.equal(deleteFolderScope(paper(['a']),'a',[]),null,'folder gone');
  assert.deepEqual(deleteChoices({id:'a'}),['remove','delete']);
  assert.deepEqual(deleteChoices(null),['delete']);
  assert.equal(removalLeavesUnfiled(paper(['a','b']),'a'),false);
  assert.equal(removalLeavesUnfiled(paper(['a']),'a'),true);
});

test('dialog buttons by context: folder has 取消 / 从此文件夹移除 / 从文献库删除; no folder has only 取消 / 从文献库删除',()=>{
  const inFolder=render({paper:paper(['a','b']),folder:folders[0],lists:none});
  assert.deepEqual(buttons(inFolder),['取消','从此文件夹移除','从文献库删除']);
  assert.match(inFolder,/仅移出“A”，其他文件夹和资料保留。/);
  const last=render({paper:paper(['a']),folder:folders[0],lists:none});
  assert.match(last,/仅移出“A”，文献将进入未分类。/);
  const library=render({paper:paper(['a']),folder:null,lists:none});
  assert.deepEqual(buttons(library),['取消','从文献库删除']);
  assert.doesNotMatch(library,/从此文件夹移除|仅移出/);
  assert.match(library,/<p class="paper-delete-backup"><a [^>]*href="\/api\/backup"[^>]*>.*先导出完整备份<\/a>/,'backup entry');
});

test('impact names only the data the paper has, joined naturally; unread lists fall back to a hedged line',()=>{
  const full={notes:[{}],translations:[{}],attachments:[{}],chats:[{}],replaced:0};
  assert.deepEqual(deleteImpact(paper([],{filename:'x.pdf',last_read_at:5}),full).kinds,['pdf','notes','translations','attachments','chats','reading']);
  assert.deepEqual(deleteImpact(paper([],{filename:'x.pdf'}),{...none,notes:[{}],translations:[{}]}).kinds,['pdf','notes','translations']);
  assert.deepEqual(deleteImpact(paper([]),{...none,attachments:[{}]}).kinds,['attachments'],'no PDF: PDF is not claimed');
  assert.equal(joinLabels(['PDF','笔记','译文']),'PDF、笔记和译文');
  assert.equal(joinLabels(['PDF','notes','translations'],'en'),'PDF, notes and translations');
  assert.equal(joinLabels(['PDF']),'PDF');
  assert.equal(impactSentence(paper([],{filename:'x.pdf'}),{...none,notes:[{}],translations:[{}]}),'PDF、笔记和译文也将删除，无法撤销。');
  assert.equal(impactSentence(paper([],{filename:'x.pdf'}),none),'PDF也将删除，无法撤销。');
  assert.equal(impactSentence(paper([]),none),'将删除这条文献记录，无法撤销。','nothing related: no invented PDF/notes');
  assert.deepEqual(deleteImpactText(paper([]),{...none,notes:null}),{kind:'unknown'});
  assert.match(impactSentence(paper([]),{...none,notes:null}),/（如有）也将删除，无法撤销。/);
  assert.equal(impactSentence(paper([]),null),'正在核对相关资料…');
  const loading=render({paper:paper([]),folder:null,lists:null});
  assert.match(loading,/<button type="button" class="btn danger" disabled="">从文献库删除<\/button>/,'library delete waits for the check');
});

test('the impact check reads the paper\'s own lists; a failed list is unknown, never zero',async()=>{
  const paths=[];
  const lists=await loadDeleteImpact('p 1',async path=>{paths.push(path);if(path.includes('/chats'))throw new Error('down');return path.includes('replaced-pdfs')?{count:2}:path.includes('attachments')?[{id:'x'}]:[];});
  assert.deepEqual(paths,['/notes?paper_id=p%201','/papers/p%201/translations','/papers/p%201/attachments','/papers/p%201/chats','/papers/p%201/replaced-pdfs']);
  assert.deepEqual(lists,{notes:[],translations:[],attachments:[{id:'x'}],chats:null,replaced:2});
  assert.equal(deleteImpact(paper([]),lists).known,false);
});

test('long titles stand alone: full text kept for hover, focus and screen readers, never inside the impact sentence',()=>{
  const title='一篇非常长的论文标题 '.repeat(30).trim();
  const html=render({paper:paper([],{title,filename:'x.pdf'}),folder:null,lists:none});
  assert.ok(html.includes(`<p class="paper-delete-name" tabindex="0" title="${title}">${title}</p>`));
  assert.equal(html.split(title).length-1,2,'title attribute and text only');
  const css=read('library/paper-delete.css');
  assert.match(css,/\.paper-delete-name\{[^}]*-webkit-line-clamp:2[^}]*\}/);
  assert.match(css,/\.paper-delete-name:focus-visible\{[^}]*-webkit-line-clamp:unset/);
});

test('从此文件夹移除 sends only that membership change: A+B → B, last folder → 未分类',async()=>{
  const two=server();
  const ok=await removeFromFolderChoice({paper:paper(['a','b']),folder:folders[0],folders,reload:two.reload,request:two.request});
  assert.deepEqual(two.calls,[{path:'/papers/p1',method:'PATCH',body:{folder_ids:['b'],expected_fields:{folder_ids:['a','b']}}}]);
  assert.equal(ok.ok,true);assert.match(ok.message,/已从“A”移出，其他文件夹保留/);
  const one=server();
  const last=await removeFromFolderChoice({paper:paper(['a']),folder:folders[0],folders,reload:one.reload,request:one.request});
  assert.deepEqual(one.calls[0].body,{folder_ids:[],expected_fields:{folder_ids:['a']}});
  assert.match(last.message,/未分类/);
  assert.ok(!one.calls.some(call=>call.method==='DELETE'),'never deletes the paper');
  const broken=server({status:500,message:'disk full'});
  assert.deepEqual(await removeFromFolderChoice({paper:paper(['a']),folder:folders[0],folders,reload:broken.reload,request:broken.request}),{ok:false,message:'disk full'});
});

test('从文献库删除: one DELETE; failure keeps the paper and says so; a failed refresh is reported, not repeated',async()=>{
  const h=server();
  assert.deepEqual(await deleteFromLibraryChoice({paper:paper(['a']),reload:h.reload,request:h.request}),{ok:true,message:'文献已删除'});
  assert.deepEqual(h.calls,[{path:'/papers/p1',method:'DELETE',body:undefined}]);
  const broken=server({status:500,message:'locked'});
  const failed=await deleteFromLibraryChoice({paper:paper(['a']),reload:broken.reload,request:broken.request});
  assert.equal(failed.ok,false);assert.equal(failed.message,'删除失败，文献已保留：locked');assert.equal(broken.reloads,0);
  const stale=server();stale.reloadFails=true;
  const after=await deleteFromLibraryChoice({paper:paper([]),reload:stale.reload,request:stale.request});
  assert.equal(after.ok,true);assert.match(after.message,/暂未刷新/);assert.equal(stale.calls.length,1);
});

test('cancel and Esc write nothing; the dialog keeps errors in place and blocks a second choice while busy',()=>{
  const source=read('library/PaperDeleteDialog.jsx');
  assert.match(source,/const cancel=\(\)=>\{if\(!busy\)onClose\(\);\};/);
  assert.match(source,/<Modal title=\{tr\('删除文献？'\)\} onClose=\{cancel\}>/,'Esc and ✕ go through cancel');
  assert.match(source,/if\(!result\.ok\)\{setError\(result\.message\);return;\}/,'failure keeps the dialog open');
  const busy=render({paper:paper(['a']),folder:folders[0],lists:none,busy:'delete',error:'删除失败，文献已保留：locked'});
  assert.deepEqual(buttons(busy),['取消','从此文件夹移除','删除中…']);
  assert.equal((busy.match(/disabled=""/g)||[]).length,3);
  assert.match(busy,/<p role="alert" class="paper-delete-error">删除失败，文献已保留：locked<\/p>/);
});

test('the paper menu is narrower (about 190px, 8px viewport margins) with compact items that may wrap',()=>{
  const css=read('library/paper-menu.css');
  assert.match(css,/\.paper-menu\{[^}]*width:190px;max-width:calc\(100vw - 16px\);[^}]*padding:3px;/);
  assert.match(css,/\.paper-menu-item\{[^}]*min-height:28px;padding:4px 8px;[^}]*white-space:normal/);
  assert.match(css,/\.paper-menu-sub\{width:260px/,'folder tree keeps its own width');
});

// PD-LIB-013 历史替换备份删除 (HOF-20261120-016): old-PDF backups appear among the impacts only when the paper has some,
// and a delete whose backup cleanup failed is never reported as full success; the dialog offers a retry.
test('old PDF backups are listed only when the paper has some, and an unread count is unknown',()=>{
  assert.equal(impactSentence(paper([],{filename:'x.pdf'}),{...none,replaced:2,notes:[{}]}),'PDF、旧 PDF 备份和笔记也将删除，无法撤销。');
  assert.equal(impactSentence(paper([],{filename:'x.pdf'}),{...none,replaced:0}),'PDF也将删除，无法撤销。');
  assert.deepEqual(deleteImpactText(paper([]),{...none,replaced:null}),{kind:'unknown'});
  const html=render({paper:paper([],{filename:'x.pdf'}),folder:null,lists:{...none,replaced:1}});
  assert.match(html,/旧 PDF 备份也将删除，无法撤销。/);
});

test('a cleanup failure after the delete keeps the dialog with the real reason and a retry; the retry removes only the backups',async()=>{
  const calls=[],reloads=[];let fail=true;
  const request=async(path,options={})=>{calls.push([options.method||'GET',path]);
    if(path==='/papers/p1')return {ok:false,deleted:true,cleanup_failed:'replaced_pdfs',detail:'文献已删除，但旧 PDF 备份未能删除（PermissionError）；可重试清理'};
    if(fail){const error=new Error('旧 PDF 备份仍未能删除（PermissionError），请检查文件权限后重试');error.status=500;throw error;}return {ok:true,removed:true};};
  const first=await deleteFromLibraryChoice({paper:paper([]),reload:async()=>reloads.push(1),request});
  assert.deepEqual(first,{ok:false,cleanup:true,message:'文献已删除，但旧 PDF 备份未能删除（PermissionError）；可重试清理'});
  assert.equal(reloads.length,1,'the list drops the deleted paper');
  const retry=await retryCleanupChoice({paper:paper([]),request});
  assert.equal(retry.ok,false);assert.equal(retry.cleanup,true);assert.match(retry.message,/仍未能删除/);
  fail=false;
  assert.deepEqual(await retryCleanupChoice({paper:paper([]),request}),{ok:true,message:'文献及其旧 PDF 备份已删除'});
  assert.deepEqual(calls,[['DELETE','/papers/p1'],['DELETE','/papers/p1/replaced-pdfs'],['DELETE','/papers/p1/replaced-pdfs']]);
  const html=render({paper:paper([]),folder:null,lists:none,cleanup:true,error:first.message});
  assert.deepEqual(buttons(html),['关闭','重试删除旧 PDF 备份']);
  assert.match(html,/<p role="alert" class="paper-delete-error">文献已删除，但旧 PDF 备份未能删除（PermissionError）；可重试清理<\/p>/);
  const source=read('library/PaperDeleteDialog.jsx');
  assert.match(source,/if\(result\.cleanup\)setCleanup\(true\);/);
});

