// HOF-20261118-007 r24-r26 (PD-FLD-001/003/005/008, PD-LIB-012): one More entry for both row kinds, copy that only
// adds, honest empty wording, 新建文件夹 inside target trees, and moves that commit at once without a confirm step.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {emptyTreeText,folderMoveCandidates,foldersAfterCopy,paperMenuItems,actionItems,revealFolder,sameNameFolder} from '../web/src/library/paperMenuModel.js';
import {folderInsertionPlan,folderSiblingPlan} from '../web/src/library/sidebarOrderModel.js';

const require=createRequire(new URL('../package.json',import.meta.url));
async function bundle(file){const result=await build({entryPoints:[fileURLToPath(new URL('../web/src/'+file,import.meta.url))],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent'});const module={exports:{}};Function('require','module','exports',result.outputFiles[0].text)(require,module,module.exports);return module.exports;}
const {movePapers,moveFolder,copyPaperToFolder}=await bundle('library/folderMoves.js');
const read=name=>readFileSync(new URL('../web/src/'+name,import.meta.url),'utf8');

const folders=[{id:'a',name:'A',parent_id:null},{id:'b',name:'B',parent_id:null},{id:'c',name:'C',parent_id:null},{id:'a1',name:'A1',parent_id:'a'}];
const paper=(id,folder_ids)=>({id,title:'Paper '+id,folder_ids});
// A fake server: records each request, optionally fails it.
function server(fail=null){
  const calls=[];
  const request=async(path,options)=>{calls.push({path,method:options.method,body:JSON.parse(options.body)});if(fail){const error=new Error(fail.message);error.status=fail.status;throw error;}return {};};
  return {calls,request};
}
const harness=fail=>{const s=server(fail),notes=[];let reloads=0;return {...s,notes,get reloads(){return reloads;},reload:async()=>{reloads++;},notify:text=>notes.push(text)};};

test('paper menu lists 移动到… and 复制到… as two submenus; folder menu has no copy',()=>{
  const ids=actionItems(paperMenuItems({paper:paper('p',['a']),scopeId:'a'})).map(item=>item.id);
  assert.deepEqual(ids,['open','copy','rename','attachments','move','copyTo','remove','delete']);
});

test('copy only adds: A+B → copy C = A+B+C, sent with the memberships it read (no overwrite of concurrent changes)',async()=>{
  assert.deepEqual(foldersAfterCopy(paper('p',['a','b']),'c'),['a','b','c']);
  const h=harness();
  assert.equal(await copyPaperToFolder({paper:paper('p',['a','b']),targetId:'c',folders,reload:h.reload,notify:h.notify,request:h.request}),true);
  assert.deepEqual(h.calls,[{path:'/papers/p',method:'PATCH',body:{folder_ids:['a','b','c'],expected_fields:{folder_ids:['a','b']}}}]);
  assert.equal(h.reloads,1);assert.match(h.notes[0],/已复制到“C”，原有文件夹保留/);
});

test('copy to a folder the paper is already in, or a vanished folder, writes nothing',async()=>{
  for(const targetId of ['b','gone','']){
    const h=harness();
    assert.equal(await copyPaperToFolder({paper:paper('p',['a','b']),targetId,folders,reload:h.reload,notify:h.notify,request:h.request}),false);
    assert.equal(h.calls.length,0,targetId);
  }
});

test('copy conflict (409) reloads and asks to retry; another failure keeps state without reloading',async()=>{
  const conflict=harness({status:409,message:'stale'});
  assert.equal(await copyPaperToFolder({paper:paper('p',['a']),targetId:'c',folders,reload:conflict.reload,notify:conflict.notify,request:conflict.request}),false);
  assert.equal(conflict.reloads,1);assert.match(conflict.notes[0],/已变化/);
  const broken=harness({status:500,message:'disk full'});
  assert.equal(await copyPaperToFolder({paper:paper('p',['a']),targetId:'c',folders,reload:broken.reload,notify:broken.notify,request:broken.request}),false);
  assert.equal(broken.reloads,0);assert.equal(broken.notes[0],'disk full');
});

test('paper move commits at once and replaces every membership: A+B → C, and to 未分类',async()=>{
  const papers=[paper('p',['a','b']),paper('q',[])];
  const h=harness();
  assert.equal(await movePapers({folders,papers,ids:['p'],targetId:'c',reload:h.reload,notify:h.notify,request:h.request}),true);
  assert.deepEqual(h.calls,[{path:'/papers/bulk-update',method:'POST',body:{ids:['p'],values:{folder_ids:['c']}}}]);
  assert.match(h.notes[0],/已移动 1 篇到“C”/);
  const u=harness();
  await movePapers({folders,papers,ids:['p','q'],targetId:'',reload:u.reload,notify:u.notify,request:u.request});
  assert.deepEqual(u.calls[0].body,{ids:['p','q'],values:{folder_ids:[]}});assert.match(u.notes[0],/未分类/);
});

test('paper move with a position is one atomic request carrying the order it was based on',async()=>{
  const h=harness();
  await movePapers({folders,papers:[paper('p',['a'])],ids:['p'],targetId:'c',placement:{beforeId:'x',expected:['x','y']},reload:h.reload,notify:h.notify,request:h.request});
  assert.deepEqual(h.calls,[{path:'/sidebar-order',method:'POST',body:{scope:'c',paper_ids:['p'],before_id:'x',expected_order:['x','y'],move:true}}]);
});

test('paper move to a vanished target or with a failing server keeps state; 409 reloads',async()=>{
  const gone=harness();
  assert.equal(await movePapers({folders,papers:[paper('p',['a'])],ids:['p'],targetId:'zzz',reload:gone.reload,notify:gone.notify,request:gone.request}),false);
  assert.equal(gone.calls.length,0);
  const conflict=harness({status:409,message:'stale'});
  assert.equal(await movePapers({folders,papers:[paper('p',['a'])],ids:['p'],targetId:'c',reload:conflict.reload,notify:conflict.notify,request:conflict.request}),false);
  assert.equal(conflict.reloads,1);
});

test('folder move commits at once in one request, across parents and to top level; no-op plans write nothing',async()=>{
  const into=folderInsertionPlan({folders,dragId:'a1',where:{rowId:'c',zone:'inside'}});
  const h=harness();
  assert.equal(await moveFolder({folders,plan:into,reload:h.reload,notify:h.notify,request:h.request}),true);
  assert.equal(h.calls.length,1);assert.equal(h.calls[0].path,'/folders/a1/order');assert.equal(h.calls[0].body.parent_id,'c');assert.equal(h.calls[0].body.expected_parent,'a');
  assert.match(h.notes[0],/已移动到“C \/ A1”/);
  const top=harness();
  await moveFolder({folders,plan:folderInsertionPlan({folders,dragId:'a1',where:{root:true}}),reload:top.reload,notify:top.notify,request:top.request});
  assert.equal(top.calls[0].body.parent_id,null);
  const same=harness();
  await moveFolder({folders,plan:folderSiblingPlan({folders,folderId:'c',action:'top'}),reload:same.reload,notify:same.notify,request:same.request});
  assert.equal(same.calls.length,1);assert.equal(same.notes.length,0,'a sibling reorder needs no message');
  const none=harness();
  assert.equal(await moveFolder({folders,plan:folderInsertionPlan({folders,dragId:'a',where:{rowId:'a1',zone:'inside'}}),reload:none.reload,notify:none.notify,request:none.request}),false,'never into its own descendant');
  assert.equal(none.calls.length,0);
});

test('no confirm step remains on any move path; delete keeps its confirmation',()=>{
  const moves=read('library/folderMoves.js'),tree=read('library/FolderTree.jsx'),tools=read('library/LibraryTools.jsx');
  assert.doesNotMatch(moves,/Modal|确认移动|createPortal/);
  assert.doesNotMatch(tree+tools,/FolderMoveConfirm|moving\.dialog|reparent\.dialog/);
  assert.match(tools,/确认删除文件夹/);
});

test('folder tree with no other folder says so and still offers 顶层 unless it is the current place',()=>{
  assert.equal(emptyTreeText({kind:'folder',folderCount:0}),'没有其他文件夹');
  assert.equal(emptyTreeText({kind:'paper',folderCount:0}),'还没有文件夹。');
  assert.equal(emptyTreeText({kind:'folder',folderCount:1}),'');
  assert.deepEqual(folderMoveCandidates([{id:'x',name:'Only',parent_id:null}],'x'),[]);
  const src=read('library/PaperContextMenu.jsx');
  assert.match(src,/root=\{\{label:tr\('顶层'\)/);
  assert.match(src,/ emptyText=\{emptyTreeText\(\{kind:'folder',folderCount:candidates\.length\}\)\} isCurrent=\{target=>\(folder\.parent_id\|\|''\)===target\}/);
});

test('新建文件夹 in both trees, with or without folders; the new folder is shown and focused, never picked',()=>{
  const list=[{id:'a',name:'Reading',parent_id:null},{id:'b',name:'Methods',parent_id:'a'},{id:'n',name:'New',parent_id:'b'}];
  assert.deepEqual([...revealFolder(list,'n',new Set(['x']))].sort(),['a','b','x']);
  assert.equal(sameNameFolder(list,'  reading ',null)?.id,'a');
  assert.equal(sameNameFolder(list,'methods',null),null);assert.equal(sameNameFolder(list,'methods','a')?.id,'b');
  const src=read('library/PaperContextMenu.jsx');
  assert.match(src,/\{onCreate&&\(!naming/,'the entry does not depend on the tree being empty');
  assert.equal((src.match(/onCreate=\{onCreateFolder\}/g)||[]).length,2,'move and copy trees');
  const create=src.slice(src.indexOf('async function create()'),src.indexOf('const rootCurrent'));
  assert.doesNotMatch(create,/onPick\(/);assert.match(create,/pendingFocus\.current=folder\.id/);
  assert.match(src,/event\.key==='Escape'\)\{event\.preventDefault\(\);event\.stopPropagation\(\);cancelCreate\(\);/,'Esc cancels only the name');
  assert.match(read('library/usePaperMenu.jsx'),/async function createFromMenu\(name,parentId\)\{\s*const folder=await createFolder\(name,parentId\);/);
});

test('paper and folder rows share one More rule: 28x28, same gap, hover/focus/open visibility, always shown without hover',()=>{
  const css=read('library/library-sidebar.css'),actions=read('library/folder-actions.css'),tree=read('library/FolderTree.jsx');
  assert.match(css,/\.sidebar-more\.icon-btn\{width:28px;height:28px;flex:0 0 28px;margin-left:4px;opacity:0\}/);
  assert.match(css,/@media \(hover:none\)\{\.sidebar-more\.icon-btn\{opacity:1\}\}/);
  assert.match(css,/\.folder-tree-row:hover \.sidebar-more,\.folder-paper-row:hover \.sidebar-more,\.sidebar-more:focus-visible,\.sidebar-more\[aria-expanded="true"\]\{opacity:1\}/);
  assert.doesNotMatch(css+actions,/\.folder-edit\.icon-btn|\.folder-paper-more\.icon-btn/,'no per-row overrides');
  assert.match(tree,/className="folder-paper-more sidebar-more icon-btn"/);assert.match(tree,/className="folder-edit sidebar-more icon-btn"/);
});
