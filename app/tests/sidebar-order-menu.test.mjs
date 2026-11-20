import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dropHalf,folderSiblingPlan,insertionLine,insertionPlan,isReorder,orderedMovedIds} from '../web/src/library/sidebarOrderModel.js';
import {actionItems,folderMenuItems,folderMoveCandidates,emptyTreeText,foldersAfterCopy,foldersAfterRemoval,menuPosition,menuStep,moveTargetUnchanged,moveTreeRows,paperMenuItems,revealFolder,sameNameFolder,submenuPosition} from '../web/src/library/paperMenuModel.js';
import {beginPaperDrag,currentDrag,endDrag} from '../web/src/library/folderDragModel.js';

const order=['a','b','c','d'];
const plan=(moved,where,list=order)=>insertionPlan({order:list,moved,where});

test('upper half of a row is before it, lower half after it',()=>{
  const rect={top:100,height:30};
  assert.equal(dropHalf(rect,100),'before');assert.equal(dropHalf(rect,114),'before');
  assert.equal(dropHalf(rect,115),'after');assert.equal(dropHalf(rect,129),'after');
});

test('reordering inside a list: before/after a row, first, last',()=>{
  assert.deepEqual(plan(['d'],{rowId:'b',half:'before'}).result,['a','d','b','c']);
  assert.deepEqual(plan(['a'],{rowId:'c',half:'after'}).result,['b','c','a','d']);
  assert.deepEqual(plan(['c'],{edge:'start'}).result,['c','a','b','d']);
  const last=plan(['a'],{edge:'end'});assert.deepEqual(last.result,['b','c','d','a']);assert.equal(last.beforeId,null);
  assert.equal(plan(['d'],{rowId:'b',half:'before'}).beforeId,'b');
});

test('dropping where the paper already is is a no-op, so nothing is written',()=>{
  assert.equal(plan(['b'],{rowId:'b',half:'before'}).noop,true);
  assert.equal(plan(['b'],{rowId:'b',half:'after'}).noop,true);
  assert.equal(plan(['b'],{rowId:'a',half:'after'}).noop,true);
  assert.equal(plan(['b'],{rowId:'c',half:'before'}).noop,true);
  assert.equal(plan(['d'],{edge:'end'}).noop,true);
  assert.equal(plan(['a'],{edge:'start'}).noop,true);
  assert.equal(plan(['a','b'],{rowId:'c',half:'before'}).noop,true);
  assert.equal(plan(['b'],{rowId:'d',half:'after'}).noop,false);
});

test('a multi-select drag keeps the relative order of the source list',()=>{
  assert.deepEqual(orderedMovedIds(['c','a'],order),['a','c']);
  assert.deepEqual(orderedMovedIds(['z','c','y','a'],order),['a','c','y','z']);
  assert.deepEqual(plan(['a','c'],{rowId:'d',half:'before'}).result,['b','a','c','d']);
  assert.deepEqual(plan(['c','a'],{edge:'end'}).result,['b','d','a','c'],'same-list reorder follows the list order, whatever the click order');
});

test('papers from other lists are inserted, not reordered, and an empty list takes the first slot',()=>{
  const into=plan(['x','y'],{rowId:'b',half:'after'});
  assert.equal(into.reorder,false);assert.equal(into.noop,false);assert.deepEqual(into.result,['a','b','x','y','c','d']);assert.equal(into.beforeId,'c');
  assert.equal(isReorder(['a','x'],order),false);assert.equal(isReorder(['a','b'],order),true);assert.equal(isReorder([],order),false);
  const empty=plan(['x'],{edge:'empty'},[]);
  assert.deepEqual(empty.result,['x']);assert.equal(empty.beforeId,null);
  assert.deepEqual(insertionLine([],empty),{rowId:null,side:'empty'});
  assert.equal(plan([],{edge:'start'}).valid,false);
  assert.equal(plan(['x'],{rowId:'gone',half:'before'}).valid,false);
});

test('the green line sits before the row that follows the dropped papers, else after the last row; none for a no-op',()=>{
  assert.deepEqual(insertionLine(order,plan(['d'],{rowId:'b',half:'before'})),{rowId:'b',side:'before'});
  assert.deepEqual(insertionLine(order,plan(['a'],{rowId:'b',half:'after'})),{rowId:'c',side:'before'});
  assert.deepEqual(insertionLine(order,plan(['a'],{edge:'end'})),{rowId:'d',side:'after'});
  assert.deepEqual(insertionLine(order,plan(['x'],{edge:'end'})),{rowId:'d',side:'after'});
  assert.equal(insertionLine(order,plan(['b'],{rowId:'b',half:'after'})),null);
});

test('a drag session carries the source list order',()=>{
  const data={},event={dataTransfer:{effectAllowed:'',setData:(k,v)=>{data[k]=v;},setDragImage:()=>{}}};
  const session=beginPaperDrag(event,'b',['b','c'],count=>'移动 '+count,['a','b','c']);
  assert.deepEqual([...currentDrag().sourceOrder],['a','b','c']);assert.equal(session.count,2);
  endDrag();
});

const paper=folder_ids=>({id:'p',title:'一篇很长的论文标题 '.repeat(8),folder_ids});

test('menu items by membership: unfiled, single and multiple folders',()=>{
  const ids=items=>actionItems(items).map(item=>item.id);
  assert.deepEqual(ids(paperMenuItems({paper:paper([]),scopeId:''})),['open','copy','rename','attachments','move','copyTo','delete']);
  assert.deepEqual(ids(paperMenuItems({paper:paper(['f1']),scopeId:'f1'})),['open','copy','rename','attachments','move','copyTo','remove','delete']);
  assert.deepEqual(ids(paperMenuItems({paper:paper(['f1','f2']),scopeId:'f2'})),['open','copy','rename','attachments','move','copyTo','remove','delete']);
  assert.equal(ids(paperMenuItems({paper:paper(['f1']),scopeId:'gone'})).includes('remove'),false,'a stale list never offers remove');
  const items=paperMenuItems({paper:paper(['f1']),scopeId:'f1'});
  assert.equal(items[items.length-2].separator,true);assert.equal(items[items.length-1].danger,true);
  assert.equal(items.find(item=>item.id==='move').submenu,true);assert.equal(items.find(item=>item.id==='copyTo').submenu,true);
});

test('removing from a folder keeps the other memberships; the last one leaves the paper unfiled',()=>{
  assert.deepEqual(foldersAfterRemoval(paper(['f1','f2']),'f1'),['f2']);
  assert.deepEqual(foldersAfterRemoval(paper(['f1']),'f1'),[]);
});

test('a move target equal to the current location cannot be confirmed',()=>{
  assert.equal(moveTargetUnchanged(paper(['f1']),'f1'),true);
  assert.equal(moveTargetUnchanged(paper(['f1','f2']),'f1'),false,'multi-membership move replaces the others');
  assert.equal(moveTargetUnchanged(paper([]),''),true);
  assert.equal(moveTargetUnchanged(paper(['f1']),''),false);
});

const folders=[{id:'a',name:'Reading',parent_id:null},{id:'b',name:'Methods',parent_id:'a'},{id:'c',name:'Methods',parent_id:null},{id:'d',name:'Deep',parent_id:'b'}];
test('move tree: arrows only expand; search shows matches with ancestors and full paths for same names',()=>{
  assert.deepEqual(moveTreeRows(folders,'',new Set()).map(row=>row.folder.id),['a','c']);
  assert.deepEqual(moveTreeRows(folders,'',new Set(['a'])).map(row=>row.folder.id),['a','b','c']);
  assert.deepEqual(moveTreeRows(folders,'',new Set(['a','b'])).map(row=>row.folder.id),['a','b','d','c']);
  const found=moveTreeRows(folders,'method',new Set());
  assert.deepEqual(found.map(row=>row.folder.id),['a','b','c']);
  assert.deepEqual(found.map(row=>row.path),['Reading','Reading / Methods','Methods']);
  assert.deepEqual(moveTreeRows(folders,'deep',new Set()).map(row=>row.folder.id),['a','b','d']);
  assert.deepEqual(moveTreeRows(folders,'zzz',new Set()),[]);
});

test('menu placement flips at the edges and stays inside the viewport',()=>{
  const view={width:800,height:600},size={width:200,height:240};
  assert.deepEqual(menuPosition({x:100,y:100},size,view),{left:100,top:100,maxHeight:584});
  const flipped=menuPosition({x:750,y:580},size,view);
  assert.equal(flipped.left,550);assert.equal(flipped.top,340);
  const tall=menuPosition({x:10,y:20},{width:200,height:900},view);assert.equal(tall.top,8);
  const tiny=menuPosition({x:0,y:0},size,{width:150,height:150});assert.ok(tiny.left>=8&&tiny.top>=8);
  const right=submenuPosition({left:100,right:300},120,{width:260,height:300},view);assert.equal(right.side,'right');assert.equal(right.left,298);
  const left=submenuPosition({left:600,right:790},120,{width:260,height:300},view);assert.equal(left.side,'left');assert.ok(left.left+260<=600+2);
  assert.equal(submenuPosition({left:100,right:300},500,{width:260,height:300},view).top,292);
});

test('arrow keys move through enabled items and wrap',()=>{
  assert.equal(menuStep(5,-1,'ArrowDown'),0);assert.equal(menuStep(5,4,'ArrowDown'),0);
  assert.equal(menuStep(5,0,'ArrowUp'),4);assert.equal(menuStep(5,2,'Home'),0);assert.equal(menuStep(5,2,'End'),4);
  assert.equal(menuStep(0,-1,'ArrowDown'),-1);assert.equal(menuStep(5,2,'x'),2);
});

// ---- PD-FLD-003 r21: compact folder menu and same-level sorting ----
const tree=[{id:'a',name:'A',parent_id:null},{id:'b',name:'B',parent_id:null},{id:'c',name:'C',parent_id:null},{id:'a1',name:'A1',parent_id:'a'},{id:'a2',name:'A2',parent_id:'a'},{id:'only',name:'Only',parent_id:'a1'}];
const enabled=folder=>folderMenuItems({folders:tree,folder}).filter(item=>!item.separator&&!item.disabled).map(item=>item.id);

test('folder menu: fixed items; first, middle, last and only item disable the impossible sibling moves',()=>{
  assert.deepEqual(folderMenuItems({folders:tree,folder:tree[0]}).map(item=>item.id),['rename','move','top','up','down','bottom','separator','delete']);
  assert.deepEqual(enabled(tree[0]),['rename','move','down','bottom','delete']);
  assert.deepEqual(enabled(tree[1]),['rename','move','top','up','down','bottom','delete']);
  assert.deepEqual(enabled(tree[2]),['rename','move','top','up','delete']);
  assert.deepEqual(enabled(tree[4]),['rename','move','top','up','delete'],'nested: last child of A');
  assert.deepEqual(enabled(tree[5]),['rename','move','delete'],'an only child cannot be sorted');
});

test('sibling moves stay inside the parent and send the expected order; impossible ones plan nothing',()=>{
  const go=(id,action)=>folderSiblingPlan({folders:tree,folderId:id,action});
  assert.deepEqual(go('c','top').result,['c','a','b']);assert.equal(go('c','top').beforeId,'a');
  assert.deepEqual(go('b','up').result,['b','a','c']);
  assert.deepEqual(go('a','down').result,['b','a','c']);assert.equal(go('a','down').beforeId,'c');
  const bottom=go('a','bottom');assert.deepEqual(bottom.result,['b','c','a']);assert.equal(bottom.beforeId,null);
  assert.equal(bottom.reparent,false);assert.equal(bottom.parentId,null);assert.deepEqual(bottom.expected,['a','b','c']);
  const nested=go('a2','up');assert.equal(nested.parentId,'a');assert.deepEqual(nested.result,['a2','a1']);
  for(const [id,action] of [['a','top'],['a','up'],['c','down'],['c','bottom'],['only','up'],['missing','up']])assert.equal(go(id,action),null,id+' '+action);
});

test('a folder cannot be moved into itself or its descendants',()=>{
  assert.deepEqual(folderMoveCandidates(tree,'a').map(folder=>folder.id),['b','c']);
  assert.deepEqual(folderMoveCandidates(tree,'a1').map(folder=>folder.id),['a','b','c','a2']);
});

test('hovering the submenu item opens it; passing over other items closes it only after a grace delay',()=>{
  const src=readFileSync(new URL('../web/src/library/PaperContextMenu.jsx',import.meta.url),'utf8');
  assert.match(src,/if\(item\.submenu\)\{if\(!item\.disabled\)openSub\(item\.id,'hover'\);\}/);
  assert.match(src,/setTimeout\(\(\)=>\{grace\.current=null;setSubOpen\(null\);\},SUBMENU_GRACE_MS\)/);
  assert.match(src,/onMouseEnter=\{onPointerEnter\}/);
});
