import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {folderDropState,folderPath,isDescendant,edgeScrollStep,dragKind,beginPaperDrag,beginFolderDrag,currentDrag,endDrag,subscribeDrag,HOVER_EXPAND_MS,EDGE_PX,EDGE_DELAY_MS} from '../web/src/library/folderDragModel.js';

const folders=[{id:'a',name:'A',parent_id:null},{id:'b',name:'B',parent_id:'a'},{id:'c',name:'C',parent_id:'b'},{id:'d',name:'D',parent_id:null}];
const transfer=()=>{const data={};return {data,effectAllowed:'',setData:(type,value)=>{data[type]=value;},setDragImage:()=>{}};};

test('folder paths and descendants follow parent links without looping', () => {
  assert.equal(folderPath(folders,'c'),'A / B / C');
  assert.equal(isDescendant(folders,'a','c'),true);assert.equal(isDescendant(folders,'c','a'),false);
  assert.equal(folderPath([{id:'x',name:'X',parent_id:'y'},{id:'y',name:'Y',parent_id:'x'}],'x'),'Y / X');
});

test('a folder cannot drop into itself, its descendants or where it already is; top level is a real target', () => {
  assert.deepEqual(folderDropState(folders,'a','c'),{valid:false,reason:'descendant'});
  assert.deepEqual(folderDropState(folders,'a','a'),{valid:false,reason:'descendant'});
  assert.deepEqual(folderDropState(folders,'b','a'),{valid:false,reason:'unchanged'});
  assert.deepEqual(folderDropState(folders,'d',null),{valid:false,reason:'unchanged'});
  assert.deepEqual(folderDropState(folders,'c',null),{valid:true,from:'A / B / C',to:'C'});
  assert.deepEqual(folderDropState(folders,'c','d'),{valid:true,from:'A / B / C',to:'D / C'});
  assert.equal(folderDropState(folders,'c','gone').reason,'missing');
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

test('all drag sources use the shared session and folder moves are confirmed, not written on drop', () => {
  const read=name=>readFileSync(new URL('../web/src/'+name,import.meta.url),'utf8');
  for(const name of ['main.jsx','app/AppShell.jsx','reader/ReaderPage.jsx','library/PaperTable.jsx'])assert.doesNotMatch(read(name),/setData\('application\/paperdesk-paper'/);
  const tree=read('library/FolderTree.jsx');
  assert.doesNotMatch(tree,/api\('\/folders\//,'the tree never writes a folder move directly');
  assert.match(tree,/reparent\.request\(/);assert.match(read('library/FolderMoveConfirm.jsx'),/原位置：/);
});
