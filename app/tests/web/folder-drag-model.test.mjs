import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dropZone,folderInsertionLine,folderInsertionPlan,folderMoveSummary} from '../../web/src/library/sidebarOrderModel.js';
import {folderPath,isDescendant,edgeScrollStep,dragKind,beginPaperDrag,beginFolderDrag,currentDrag,endDrag,subscribeDrag,HOVER_EXPAND_MS,EDGE_PX,EDGE_DELAY_MS} from '../../web/src/library/folderDragModel.js';

const folders=[{id:'a',name:'A',parent_id:null},{id:'b',name:'B',parent_id:'a'},{id:'c',name:'C',parent_id:'b'},{id:'d',name:'D',parent_id:null}];
const transfer=()=>{const data={};return {data,effectAllowed:'',setData:(type,value)=>{data[type]=value;},setDragImage:()=>{}};};

test('folder paths and descendants follow parent links without looping', () => {
  assert.equal(folderPath(folders,'c'),'A / B / C');
  assert.equal(isDescendant(folders,'a','c'),true);assert.equal(isDescendant(folders,'c','a'),false);
  assert.equal(folderPath([{id:'x',name:'X',parent_id:'y'},{id:'y',name:'Y',parent_id:'x'}],'x'),'Y / X');
});

const plan=(dragId,where)=>folderInsertionPlan({folders,dragId,where});

test('25/50/25 drop zones on a folder row', () => {
  const rect={top:100,height:40};
  assert.equal(dropZone(rect,100),'before');assert.equal(dropZone(rect,109.9),'before');
  assert.equal(dropZone(rect,110),'inside');assert.equal(dropZone(rect,120),'inside');assert.equal(dropZone(rect,130),'inside');
  assert.equal(dropZone(rect,130.1),'after');assert.equal(dropZone(rect,139.9),'after');
});

test('a folder cannot be placed beside, before, after or inside itself or its descendants', () => {
  for(const zone of ['before','inside','after']){
    assert.equal(plan('a',{rowId:'a',zone}).valid,false);
    assert.deepEqual(plan('a',{rowId:'c',zone}),{valid:false,reason:'descendant'});
  }
  assert.equal(plan('c',{rowId:'gone',zone:'inside'}).reason,'missing');
  assert.equal(plan('gone',{root:true}).reason,'missing');
});

test('inside appends as the last child; before/after become siblings at the shown position', () => {
  const inside=plan('d',{rowId:'a',zone:'inside'});
  assert.deepEqual([inside.valid,inside.parentId,inside.beforeId,inside.reparent,inside.expected,inside.result],[true,'a',null,true,['b'],['b','d']]);
  const before=plan('c',{rowId:'a',zone:'before'});
  assert.deepEqual([before.parentId,before.beforeId,before.reparent,before.expected,before.result],[null,'a',true,['a','d'],['c','a','d']]);
  const after=plan('c',{rowId:'a',zone:'after'});  // behind A (and its whole expanded subtree), before D
  assert.deepEqual([after.parentId,after.beforeId,after.result],[null,'d',['a','c','d']]);
  const last=plan('c',{rowId:'d',zone:'after'});
  assert.deepEqual([last.beforeId,last.result],[null,['a','d','c']]);
});

test('same-parent reorder is a change; the unchanged position is a no-op without a write', () => {
  assert.equal(plan('d',{rowId:'a',zone:'before'}).noop,false);
  assert.equal(plan('d',{rowId:'a',zone:'before'}).reparent,false);
  assert.equal(plan('a',{rowId:'d',zone:'before'}).noop,true);   // already right before D
  assert.equal(plan('d',{rowId:'a',zone:'after'}).noop,true);    // already right after A
  assert.equal(plan('d',{root:true}).noop,true);                 // D is already the last top-level folder
  assert.equal(plan('a',{root:true}).noop,false);
  assert.equal(plan('b',{rowId:'a',zone:'inside'}).noop,true);   // only child, already last
  assert.equal(plan('c',{root:true}).reparent,true);
});

test('the green line sits at the target row, only for a real change, never for inside', () => {
  assert.deepEqual(folderInsertionLine(plan('c',{rowId:'a',zone:'before'})),{rowId:'a',side:'before'});
  assert.deepEqual(folderInsertionLine(plan('c',{rowId:'a',zone:'after'})),{rowId:'a',side:'after'});
  assert.equal(folderInsertionLine(plan('c',{rowId:'a',zone:'inside'})),null);
  assert.equal(folderInsertionLine(plan('d',{rowId:'a',zone:'after'})),null);
  assert.equal(folderInsertionLine(plan('a',{rowId:'c',zone:'after'})),null);
});

test('the move summary names old path, new path and the sibling it goes before', () => {
  assert.deepEqual(folderMoveSummary(folders,plan('c',{rowId:'d',zone:'before'})),{from:'A / B / C',to:'C',beforeName:'D'});
  assert.deepEqual(folderMoveSummary(folders,plan('c',{rowId:'d',zone:'inside'})),{from:'A / B / C',to:'D / C',beforeName:null});
});

test('edge scrolling only starts inside the 24 px band and grows towards the edge', () => {
  const rect={top:100,bottom:500};
  assert.equal(EDGE_PX,24);assert.equal(EDGE_DELAY_MS,150);assert.equal(HOVER_EXPAND_MS,600);
  assert.equal(edgeScrollStep(300,rect),0);assert.equal(edgeScrollStep(125,rect),0);
  assert.ok(edgeScrollStep(110,rect)<0&&edgeScrollStep(101,rect)<edgeScrollStep(110,rect));
  assert.ok(edgeScrollStep(490,rect)>0&&edgeScrollStep(499,rect)>edgeScrollStep(490,rect));
  assert.equal(edgeScrollStep(50,rect),0);
});

test('a paper drag freezes the whole selection only when the dragged paper is selected', () => {
  const seen=[];const stop=subscribeDrag(value=>seen.push(value));
  const first=transfer();
  assert.deepEqual(beginPaperDrag({dataTransfer:first},'p2',['p1','p2','p3'],n=>`${n}`).ids,['p1','p2','p3']);
  assert.equal(first.data['application/paperdesk-paper'],'p2');assert.equal(first.effectAllowed,'move');
  assert.deepEqual(beginPaperDrag({dataTransfer:transfer()},'p9',['p1'],n=>`${n}`).ids,['p9']);
  assert.equal(Object.isFrozen(currentDrag().ids),true);
  beginFolderDrag({dataTransfer:transfer()},{id:'a',name:'A'},n=>n);
  assert.equal(currentDrag().kind,'folder');
  endDrag();assert.equal(currentDrag(),null);stop();
  assert.equal(seen.at(-1),null);
});

test('drag kinds distinguish folders, papers and external files', () => {
  assert.equal(dragKind(['application/paperdesk-folder']),'folder');
  assert.equal(dragKind(['application/paperdesk-paper','text/plain']),'papers');
  assert.equal(dragKind(['Files']),'files');assert.equal(dragKind(['text/plain']),null);
});

test('all drag sources use the shared session and folder moves go through the one move path (r26: no confirm step)', () => {
  const read=name=>readFileSync(new URL('../../web/src/'+name,import.meta.url),'utf8');
  for(const name of ['main.jsx','app/AppShell.jsx','reader/ReaderPage.jsx','library/PaperTable.jsx'])assert.doesNotMatch(read(name),/setData\('application\/paperdesk-paper'/);
  const tree=read('library/FolderTree.jsx');
  assert.doesNotMatch(tree,/api\('\/folders\//,'the tree never writes a folder move directly');
  assert.match(tree,/reparent\.request\(/);assert.match(read('library/folderMoves.js'),/export async function moveFolder/);
});

test('folder drags show no visible hint bar: slot and target words are screen-reader only (r20)',async()=>{
  const {readFileSync}=await import('node:fs');
  const src=readFileSync(new URL('../../web/src/library/FolderTree.jsx',import.meta.url),'utf8');
  assert.match(src,/const fslotHint=folder=>fslot\?\.key===folder\.id&&<span className="folder-slot-status" role="status">/);
  assert.match(src,/hover\.folder\?<span className="folder-slot-status" role="status">/);
  assert.match(src,/\{key:folder\.id,valid,label,folder:true\}/);
});

test('folder row: count and More are apart (>=8px) and More keeps a 28x28 hit area (PD-FLD-001 r23)',()=>{
  const css=readFileSync(new URL('../../web/src/library/library-sidebar.css',import.meta.url),'utf8');
  assert.match(css,/\.sidebar-more\.icon-btn\{width:28px;height:28px;flex:0 0 28px;margin-left:4px;/);
  assert.match(css,/\.folder-link>small\{flex-shrink:0;/);
});
