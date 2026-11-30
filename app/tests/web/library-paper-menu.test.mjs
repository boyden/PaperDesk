// HOF-20261118-007 r27 (PD-FLD-008, PD-RDR-001): the main library list (table and cards) opens the same paper menu
// as the sidebar from a title or plain row space, for the hit paper only; controls keep their own right-click.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {paperMenuItems,actionItems} from '../../web/src/library/paperMenuModel.js';

const require=createRequire(new URL('../../package.json',import.meta.url));
async function component(file){const result=await build({entryPoints:[fileURLToPath(new URL('../../web/src/'+file,import.meta.url))],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent'});const module={exports:{}};Function('require','module','exports',result.outputFiles[0].text)(require,module,module.exports);return module.exports;}
const [{rowOpensPaperMenu,keyOpensPaperMenu,paperMenuRowProps},{PaperTable},{PaperCard},{removePaperFromFolder}]=await Promise.all([component('library/usePaperMenu.jsx'),component('library/PaperTable.jsx'),component('library/PaperCard.jsx'),component('library/folderMoves.js')]);
const read=name=>readFileSync(new URL('../../web/src/'+name,import.meta.url),'utf8');

// A minimal element tree: enough of closest/matches/contains for the selectors the menu uses.
function el(tag,attrs={},classes=[],children=[]){
  const node={tag,attrs,classes,parent:null,children};
  for(const child of children)child.parent=node;
  const one=selector=>{
    const s=selector.trim();
    const attr=s.match(/^([a-z]*)\[([a-z-]+)(?:="([^"]*)")?\]$/);
    if(attr){const [,t,name,value]=attr;return (!t||t===node.tag)&&name in node.attrs&&(value===undefined||String(node.attrs[name])===value);}
    if(s.startsWith('.'))return s.slice(1).split('.').every(c=>node.classes.includes(c));
    return s===node.tag;
  };
  node.matches=selector=>selector.split(',').some(one);
  node.closest=selector=>{for(let n=node;n;n=n.parent)if(n.matches(selector))return n;return null;};
  node.contains=other=>{for(let n=other;n;n=n.parent)if(n===node)return true;return false;};
  return node;
}
function row(){
  const titleText=el('span'),title=el('a',{href:'/papers/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','data-paper-menu-title':'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'},[],[titleText]);
  const pencil=el('button',{type:'button'}),check=el('input',{type:'checkbox'}),textarea=el('textarea');
  const editing=el('span',{},['inline-edit','editing'],[textarea]),blank=el('td'),year=el('span');
  const yearCell=el('td',{},[],[year]),status=el('button',{type:'button'}),tagLink=el('a',{href:'https://example.org'});
  const tr=el('tr',{},[],[el('td',{},[],[check]),el('td',{},[],[title,pencil]),el('td',{},[],[editing]),yearCell,el('td',{},[],[status]),blank,el('td',{},[],[tagLink])]);
  return {tr,title,titleText,pencil,check,textarea,blank,year,status,tagLink};
}

test('right-click on the title or plain row space opens the paper menu; edit controls keep their own menu',()=>{
  const r=row();
  assert.equal(rowOpensPaperMenu(r.titleText,r.tr),true,'title text inside the link');
  assert.equal(rowOpensPaperMenu(r.title,r.tr),true);
  assert.equal(rowOpensPaperMenu(r.blank,r.tr),true,'empty cell');
  assert.equal(rowOpensPaperMenu(r.year,r.tr),true,'non-control text');
  for(const name of ['pencil','check','textarea','status','tagLink'])assert.equal(rowOpensPaperMenu(r[name],r.tr),false,name);
  const portal=el('button');assert.equal(rowOpensPaperMenu(portal,r.tr),false,'popover content outside the row DOM');
  const selected={isCollapsed:false,anchorNode:r.year};
  assert.equal(rowOpensPaperMenu(r.year,r.tr,selected),false,'selected text keeps the copy menu');
  assert.equal(rowOpensPaperMenu(r.title,r.tr,selected),true,'the title still opens it');
});

test('row handlers open the menu for the hit paper and scope only, and leave other right-clicks alone',()=>{
  const r=row(),calls=[],menu={fromPointer:(event,paper,scope)=>calls.push(['pointer',paper.id,scope]),fromKey:(event,paper,scope)=>calls.push(['key',paper.id,scope])};
  const props=paperMenuRowProps(menu,{id:'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'},'fA');
  props.onContextMenu({target:r.blank,currentTarget:r.tr});
  props.onContextMenu({target:r.pencil,currentTarget:r.tr});
  props.onKeyDown({key:'F10',shiftKey:true,target:r.title,currentTarget:r.tr});
  props.onKeyDown({key:'ContextMenu',target:r.pencil,currentTarget:r.tr});
  props.onKeyDown({key:'F10',shiftKey:false,target:r.title,currentTarget:r.tr});
  assert.deepEqual(calls,[['pointer','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','fA'],['key','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','fA']]);
  assert.deepEqual(paperMenuRowProps(null,{id:'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'}),{},'no menu: native behaviour everywhere');
  assert.equal(keyOpensPaperMenu({key:'ContextMenu',target:r.tr},r.tr),true,'focused row');
});

test('the menu is the same in every scope; the list passes its folder id (or nothing) for the delete choice',()=>{
  // HOF-20261120-011: 从此文件夹移除 moved into the 删除文献 confirmation (PD-LIB-013); the menu has no removal item.
  assert.deepEqual(actionItems(paperMenuItems()).map(item=>item.id),['open','copy','rename','attachments','move','addTo','delete']);
  const shell=read('app/AppShell.jsx');
  assert.match(shell,/const listMenuScope=currentFolder\?\.id\|\|'';/);
  assert.equal((shell.match(/paperMenu=\{listPaperMenu\} menuScope=\{listMenuScope\}/g)||[]).length,2,'table and cards');
  const hook=read('library/usePaperMenu.jsx');
  assert.match(hook,/else if\(action==='delete'\)setDeleting\(\{id:paper\.id,scope,opener\}\);/,'the delete carries the menu scope and the control that opened the menu');
  assert.match(hook,/<PaperDeleteDialog paper=\{deletePaper\} scopeId=\{deleting\.scope\}/);
  assert.doesNotMatch(hook,/action==='remove'/);
});

test('table and card titles are marked as menu titles, keep their new-tab link, and 重命名 edits in place',()=>{
  const paper={id:'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',title:'Synthetic paper',authors:[],folder_ids:[],filename:'x.pdf'};
  const idle={isRenaming:()=>false,isOpen:()=>false};
  const table=renderToStaticMarkup(React.createElement(PaperTable,{rows:[paper],selected:[],setSelected(){},onSort(){},onEdit(){},onImportance(){},onTag(){},onSaveFields(){},paperMenu:idle}));
  assert.match(table,/<a href="\/papers\/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" target="_blank" rel="noopener noreferrer" data-paper-menu-title="aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" aria-haspopup="menu" title="Synthetic paper">/);
  const renaming={isRenaming:id=>id==='aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',isOpen:()=>false,finishRename(){}};
  const editing=renderToStaticMarkup(React.createElement(PaperTable,{rows:[paper],selected:[],setSelected(){},onSort(){},onEdit(){},onImportance(){},onTag(){},onSaveFields(){},paperMenu:renaming}));
  assert.match(editing,/<textarea[^>]*aria-label="重命名"[^>]*>Synthetic paper<\/textarea>/);
  const card=renderToStaticMarkup(React.createElement(PaperCard,{paper,selected:false,selection:[],onSelect(){},onEdit(){},paperMenu:idle}));
  assert.match(card,/class="paper-card-title" href="\/papers\/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" target="_blank" rel="noopener noreferrer" data-paper-menu-title="aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" aria-haspopup="menu" title="Synthetic paper"/);
});

test('the shared menu never touches the multi-selection; the sidebar and the list use the same hook',()=>{
  const hook=read('library/usePaperMenu.jsx');
  assert.doesNotMatch(hook,/setSelected|selected/);
  assert.match(read('library/FolderTree.jsx'),/usePaperMenu\(\{folders,papers,reload,notify,onOpen:onPaperOpen,onEdit:onEditPaper,moving,/);
  assert.doesNotMatch(read('library/FolderTree.jsx'),/<PaperContextMenu/,'mounted only through the hook');
  assert.match(read('app/AppShell.jsx'),/usePaperMenu\(\{folders:lib\.folders,papers:lib\.papers,reload,notify,/);
  // QA A10: deleting is only in the paper menu (which knows the current folder); the edit form has no 删除 of its own.
  assert.doesNotMatch(read('app/AppShell.jsx'),/pendingDelete|PaperDeleteDialog|onDelete=/);
  assert.doesNotMatch(read('library/EditPaper.jsx'),/onDelete|Trash2|删除/);
});

test('从此文件夹移出 drops only that membership with the memberships it read; 409 reloads, other failures keep state',async()=>{
  const folders=[{id:'a',name:'A'},{id:'b',name:'B'}];
  const harness=fail=>{const h={calls:[],notes:[],reloads:0};h.reload=async()=>{h.reloads++;};h.notify=text=>h.notes.push(text);h.request=async(path,options)=>{h.calls.push({path,method:options.method,body:JSON.parse(options.body)});if(fail){const e=new Error(fail.message);e.status=fail.status;throw e;}return {};};return h;};
  const ok=harness();
  assert.equal(await removePaperFromFolder({paper:{id:'p',folder_ids:['a','b']},folderId:'a',folders,reload:ok.reload,notify:ok.notify,request:ok.request}),true);
  assert.deepEqual(ok.calls,[{path:'/papers/p',method:'PATCH',body:{folder_ids:['b'],expected_fields:{folder_ids:['a','b']}}}]);
  assert.match(ok.notes[0],/已从“A”移出，其他文件夹保留/);
  const last=harness();
  await removePaperFromFolder({paper:{id:'p',folder_ids:['a']},folderId:'a',folders,reload:last.reload,notify:last.notify,request:last.request});
  assert.deepEqual(last.calls[0].body.folder_ids,[]);assert.match(last.notes[0],/未分类/);
  const stale=harness();
  assert.equal(await removePaperFromFolder({paper:{id:'p',folder_ids:['b']},folderId:'a',folders,reload:stale.reload,notify:stale.notify,request:stale.request}),false);
  assert.equal(stale.calls.length,0,'no longer in that folder: nothing written');
  const conflict=harness({status:409,message:'stale'});
  assert.equal(await removePaperFromFolder({paper:{id:'p',folder_ids:['a']},folderId:'a',folders,reload:conflict.reload,notify:conflict.notify,request:conflict.request}),false);
  assert.equal(conflict.reloads,1);
  const broken=harness({status:500,message:'disk full'});
  await removePaperFromFolder({paper:{id:'p',folder_ids:['a']},folderId:'a',folders,reload:broken.reload,notify:broken.notify,request:broken.request});
  assert.equal(broken.reloads,0);assert.equal(broken.notes[0],'disk full');
});

// QA-20261121-001 A02 (PD-LIB-005 "更多只打开操作菜单"): the row/card More button opens the same paper menu as a right-click,
// just under itself; the menu leads with 编辑信息… for the full form. 在新标签页打开 and 重命名 stay (PD-FLD-008 lists them).
test('the More button on a row or card opens the paper menu, which leads with 编辑信息…',async()=>{
  assert.deepEqual(actionItems(paperMenuItems({canEdit:true})).map(item=>item.id),['edit','open','copy','rename','attachments','move','addTo','delete']);
  assert.equal(paperMenuItems({canEdit:true})[0].label,'编辑信息…');
  const {openPaperMenuFromButton}=await component('library/usePaperMenu.jsx');
  const opened=[],button={getBoundingClientRect:()=>({left:40,bottom:100})};
  let stopped=0;
  openPaperMenuFromButton({open:(...args)=>opened.push(args)},{preventDefault(){stopped++;},stopPropagation(){stopped++;},currentTarget:button},{id:'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'},'f1');
  assert.deepEqual(opened,[[{id:'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'},'f1',{x:40,y:102},button]]);
  assert.equal(stopped,2,'the click never reaches the row or opens the paper');
  const paper={id:'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',title:'Synthetic paper',authors:[],folder_ids:[],filename:'x.pdf'};
  const idle={isRenaming:()=>false,isOpen:()=>false};
  for(const html of [renderToStaticMarkup(React.createElement(PaperTable,{rows:[paper],selected:[],setSelected(){},onSort(){},onEdit(){},onImportance(){},onTag(){},paperMenu:idle})),renderToStaticMarkup(React.createElement(PaperCard,{paper,selected:false,selection:[],onSelect(){},onEdit(){},paperMenu:idle}))]){
    assert.match(html,/aria-label="更多操作：Synthetic paper" title="更多操作" aria-haspopup="menu" aria-expanded="false"/);
    assert.doesNotMatch(html,/编辑文献信息/);
  }
  for(const file of ['library/PaperTable.jsx','library/PaperCard.jsx'])assert.match(read(file),/onClick=\{event=>paperMenu\?openPaperMenuFromButton\(paperMenu,event,p,menuScope\):onEdit\?\.\(p\)\}/);
  const hook=read('library/usePaperMenu.jsx');
  assert.match(hook,/if\(action==='edit'\)onEdit\?\.\(paper\);/);
  assert.match(hook,/canEdit=\{!!onEdit\}/);
  assert.match(read('app/AppShell.jsx'),/usePaperMenu\(\{[^)]*onEdit:setEdit,/);
  assert.match(read('app/AppShell.jsx'),/<FolderTree [^>]*onEditPaper=\{setEdit\}/);
});
