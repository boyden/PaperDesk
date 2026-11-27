import test from 'node:test';
import assert from 'node:assert/strict';
import {readerPanelLayout,readerPanelResizeBounds,readerPanelDefaultWidth,readReaderLayout,readReaderWidths,saveReaderWidth,saveReaderLayout,actionableResume} from '../../web/src/reader/readerPanelLayout.js';

test('first opening shows both panels and preserves saved preferences',()=>{
  assert.equal(readReaderLayout({getItem:()=>null},'a').leftOpen,true);
  assert.equal(readReaderLayout({getItem:()=>null},'a').rightOpen,true);
  assert.equal(readReaderLayout({getItem:()=>JSON.stringify({rightOpen:false})},'a').rightOpen,false);
  assert.equal(readReaderLayout({getItem:()=>JSON.stringify({})},'a').rightOpen,true);
  assert.equal(readReaderLayout({getItem:()=>JSON.stringify({leftOpen:false})},'a').leftOpen,false);
  assert.equal(readReaderLayout({getItem:()=>JSON.stringify({})},'a').leftOpen,true);
  assert.equal(readReaderLayout({getItem:()=>null},'a').leftWidth,null);
  const store={'paperdesk.reader.layout.paper-a':JSON.stringify({leftOpen:true,rightOpen:true,leftWidth:300,rightWidth:300,leftTab:'bad',rightTab:'ai'}),'paperdesk.reader.widths':JSON.stringify({leftWidth:1,rightWidth:900})};
  const saved=readReaderLayout({getItem:k=>store[k]??null},'paper-a');
  // Widths come only from the browser-wide preference, raised to the minimum but never cut to the old 360/480 maximum
  // (HOF-20261121-015); old per-paper widths are ignored (PD-RDR-003 r3).
  assert.equal(saved.leftWidth,180);assert.equal(saved.rightWidth,900);assert.equal(saved.leftTab,'outline');assert.equal(saved.rightTab,'ai');
});
test('panel widths are one browser-wide preference per side, shared by every PDF (PD-RDR-003 r3)',()=>{
  const data={},storage={getItem:k=>data[k]??null,setItem:(k,v)=>{data[k]=v;}};
  assert.deepEqual(readReaderWidths(storage),{leftWidth:null,rightWidth:360});
  saveReaderWidth(storage,'left',250);
  assert.equal(readReaderLayout(storage,'paper-a').leftWidth,250);assert.equal(readReaderLayout(storage,'paper-b').leftWidth,250);
  saveReaderWidth(storage,'right',420);saveReaderWidth(storage,'left',null);
  assert.deepEqual(readReaderWidths(storage),{leftWidth:null,rightWidth:420});
  saveReaderLayout(storage,'paper-a',{...readReaderLayout(storage,'paper-a'),rightOpen:false,leftWidth:999,rightWidth:999});
  assert.equal(JSON.parse(data['paperdesk.reader.layout.paper-a']).leftWidth,undefined);
  assert.equal(readReaderLayout(storage,'paper-a').rightOpen,false);assert.equal(readReaderLayout(storage,'paper-b').rightWidth,420);
});
test('malformed or unavailable preference storage keeps safe focused defaults',()=>{
  assert.equal(readReaderLayout({getItem:()=>'{bad'},'a').rightOpen,true);
  assert.equal(readReaderLayout({getItem:()=>{throw Error('denied');}},'a').rightWidth,360);
});
test('both gutters stay in the layout when the PDF is narrower than the old minimum',()=>{
  assert.deepEqual(readerPanelLayout({width:1204,leftOpen:true,rightOpen:true}),{left:'docked',right:'docked',main:600,leftWidth:228,rightWidth:360});
  assert.deepEqual(readerPanelLayout({width:1203,leftOpen:true,rightOpen:true}),{left:'docked',right:'docked',main:599,leftWidth:228,rightWidth:360});
});
test('opening the other panel uses real remaining space without a fixed PDF reserve',()=>{
  assert.deepEqual(readerPanelLayout({width:1100,leftOpen:true,rightOpen:true,lastOpened:'left'}),{left:'docked',right:'docked',main:520,leftWidth:204,rightWidth:360});
});
test('1023 uses only the latest drawer while 1024 permits a fitting dock',()=>{
  assert.deepEqual(readerPanelLayout({width:1023,leftOpen:true,rightOpen:true,lastOpened:'right'}),{left:'hidden',right:'drawer',main:1023,leftWidth:204,rightWidth:360});
  assert.deepEqual(readerPanelLayout({width:1024,leftOpen:true,rightOpen:false}),{left:'docked',right:'closed',main:812,leftWidth:204,rightWidth:360});
});
test('single sides retain widths below the old PDF minimum until their actual edge',()=>{
  assert.equal(readerPanelLayout({width:1088,rightOpen:true,rightWidth:480}).right,'docked');
  assert.equal(readerPanelLayout({width:1024,rightOpen:true,rightWidth:360}).right,'docked');
  assert.equal(readerPanelLayout({width:1024,rightOpen:true,rightWidth:417}).rightWidth,417,'saved width no longer gives room back to a fixed PDF reserve');
  assert.deepEqual(readerPanelLayout({width:1024,leftOpen:true,leftWidth:300}),{left:'docked',right:'closed',main:716,leftWidth:300,rightWidth:360});
});
test('narrowing and widening derives geometry without mutating the paper preference',()=>{
  const preference=Object.freeze({leftOpen:true,rightOpen:true,lastOpened:'left'});
  assert.equal(readerPanelLayout({...preference,width:320}).right,'hidden');
  assert.equal(readerPanelLayout({...preference,width:1440}).right,'docked');
  assert.equal(preference.rightOpen,true);
});
test('1280 drag limits use only the other panel and gutters, allowing zero PDF width',()=>{
  const input={width:1280,leftOpen:true,rightOpen:true},layout=readerPanelLayout(input);
  assert.equal(layout.main,676);
  const left=readerPanelResizeBounds({...layout,width:1280,side:'left',layout:layout.left}),right=readerPanelResizeBounds({...layout,width:1280,side:'right',layout:layout.right});
  assert.deepEqual(left,{min:180,max:904});assert.deepEqual(right,{min:280,max:1036});
  for(const [side,bounds] of [['left',left],['right',right]]){
    const preview=readerPanelLayout({...input,[side+'Width']:bounds.max});
    assert.equal(preview.left,'docked');assert.equal(preview.right,'docked');assert.equal(preview.main,0);
    assert.equal(preview[(side==='left'?'right':'left')+'Width'],side==='left'?360:228);
  }
});
test('responsive left defaults apply only when the same paper has no left preference',()=>{
  assert.equal(readerPanelDefaultWidth('left',1150),204);assert.equal(readerPanelDefaultWidth('left',1151),228);
  const saved=Object.freeze({leftWidth:300,rightWidth:400,leftOpen:true,rightOpen:true});
  const narrow=readerPanelLayout({...saved,width:320}),wide=readerPanelLayout({...saved,width:1440});
  assert.equal(narrow.rightWidth,304);assert.equal(narrow.main,320);assert.equal(wide.leftWidth,300);assert.equal(wide.rightWidth,400);assert.equal(saved.rightWidth,400);
});
test('closed and hidden panels consume neither width nor a gutter',()=>{
  assert.equal(readerPanelLayout({width:1280}).main,1280);
  assert.equal(readerPanelLayout({width:1280,leftOpen:true}).main,1044);
  const drawer=readerPanelLayout({width:800,leftOpen:true,rightOpen:true,lastOpened:'left'});
  assert.equal(drawer.right,'hidden');assert.equal(drawer.left,'drawer');assert.equal(drawer.main,800);
});
test('drawer limits use its own range and viewport minus 16 without reducing PDF width',()=>{
  assert.deepEqual(readerPanelResizeBounds({width:320,side:'right',layout:'drawer'}),{min:280,max:304});
  assert.deepEqual(readerPanelResizeBounds({width:200,side:'left',layout:'drawer'}),{min:180,max:184});
  assert.deepEqual(readerPanelResizeBounds({width:120,side:'right',layout:'drawer'}),{min:104,max:104});
  for(const rightWidth of [280,304,480])assert.equal(readerPanelLayout({width:320,rightOpen:true,rightWidth}).main,320);
});
test('only docked neighbors reduce a handle limit; one visible gutter is counted',()=>{
  assert.deepEqual(readerPanelResizeBounds({width:1024,side:'right',layout:'docked',left:'closed',right:'docked',leftWidth:360,rightWidth:360}),{min:280,max:1016});
  assert.deepEqual(readerPanelResizeBounds({width:1280,side:'left',layout:'docked',left:'docked',right:'drawer',rightWidth:480}),{min:180,max:1272});
});
test('a drawer keeps its mode during a resize without reducing the PDF',()=>{
  const input={width:800,leftOpen:true,rightOpen:true,leftWidth:228,rightWidth:360,lastOpened:'right'};
  const before=readerPanelLayout(input),resizeLayout=Object.freeze({left:before.left,right:before.right});
  assert.equal(before.right,'drawer');assert.equal(before.left,'hidden');
  for(const rightWidth of [280,360,784]){
    const actual=readerPanelLayout({...input,rightWidth,resizeLayout});
    assert.equal(actual.right,'drawer');assert.equal(actual.left,'hidden');assert.equal(actual.main,800);
  }
});
test('resize snapshots are validated, never stored, and reject overflowing dock geometry',()=>{
  const input={width:1280,leftOpen:true,rightOpen:true,leftWidth:228,rightWidth:360},natural=readerPanelLayout(input);
  for(const resizeLayout of [{left:'docked'},{left:'docked',right:'drawer',extra:true},{left:'bad',right:'drawer'},{left:'drawer',right:'drawer'},{left:'closed',right:'docked'},{left:'hidden',right:'docked'},['docked','drawer']])assert.deepEqual(readerPanelLayout({...input,resizeLayout}),natural);
  assert.equal(readerPanelLayout({...input,width:1023,resizeLayout:{left:'docked',right:'docked'}}).main,1023);
  assert.equal(readerPanelLayout({...input,width:1203,resizeLayout:{left:'docked',right:'docked'}}).right,'docked');
  const oversized=readerPanelLayout({...input,leftWidth:1000,rightWidth:1000,resizeLayout:{left:'docked',right:'docked'}});assert.ok(oversized.main>=0);assert.ok(oversized.leftWidth+oversized.rightWidth+16<=1280);
  const saved=readReaderLayout({getItem:()=>JSON.stringify({...input,resizeLayout:{left:'drawer',right:'docked'}})},'one');assert.equal(Object.hasOwn(saved,'resizeLayout'),false);
});
test('both widths round trip in the existing per-paper preference and defaults reset independently',()=>{
  const preference={leftOpen:true,rightOpen:true,leftWidth:304,rightWidth:436,leftTab:'search',rightTab:'translation',lastOpened:'left',pinnedFigureId:'synthetic-figure-id'};
  assert.deepEqual(readReaderLayout({getItem:()=>JSON.stringify(preference)},'one'),preference);
  const resetLeft=readReaderLayout({getItem:()=>JSON.stringify({...preference,leftWidth:null})},'one');
  assert.equal(resetLeft.leftWidth,null);assert.equal(resetLeft.rightWidth,436);assert.equal(resetLeft.leftTab,'search');assert.equal(resetLeft.pinnedFigureId,'synthetic-figure-id');
  const resetRight=readReaderLayout({getItem:()=>JSON.stringify({...preference,rightWidth:null})},'one');
  assert.equal(resetRight.leftWidth,304);assert.equal(resetRight.rightWidth,360);
});
test('a pinned figure uses the same paper preference and rejects non-string or empty identities',()=>{
  assert.equal(readReaderLayout({getItem:()=>null},'one').pinnedFigureId,null);
  for(const pinnedFigureId of [null,undefined,1,false,{},[], '','  '])assert.equal(readReaderLayout({getItem:()=>JSON.stringify({pinnedFigureId})},'one').pinnedFigureId,null);
  assert.equal(readReaderLayout({getItem:()=>JSON.stringify({pinnedFigureId:'figure-42'})},'one').pinnedFigureId,'figure-42');
});
test('diagnostics alone never create an actionable resume banner',()=>{
  assert.equal(actionableResume({reason:'unknown_position',warnings:['source_conflict']},8),null);
  assert.equal(actionableResume({reason:'explicit',resume:{page:8,offset:.4}},8),null);
});
test('only stale or uncertain times with a valid fixed target offer resume',()=>{
  for(const reason of ['stale','unknown_time','future_time']){
    const target={page:8,offset:.4};assert.equal(actionableResume({reason,resume:target},8),target);
  }
});
test('a saved first-page top never offers an ineffective resume after an age or time fallback',()=>{
  for(const reason of ['stale','unknown_time','future_time']){
    const target=Object.freeze({page:1,offset:0});
    const opening=Object.freeze({initial_page:1,initial_offset:0,resume:target,reason,position_known:true,server_now:1800000000,warnings:Object.freeze([])});
    assert.equal(actionableResume(opening,10),null);
    assert.equal(opening.resume,target);assert.deepEqual(target,{page:1,offset:0});
  }
});
test('the first page still offers resume for any saved nonzero offset, retaining the exact fixed snapshot',()=>{
  for(const reason of ['stale','unknown_time','future_time'])for(const offset of [Number.EPSILON,.4,.999]){
    const target=Object.freeze({page:1,offset}),opening=Object.freeze({initial_page:1,initial_offset:0,resume:target,reason});
    assert.equal(actionableResume(opening,10),target);
  }
});
test('recent restoration and explicit page or source opening never acquire a resume prompt',()=>{
  for(const reason of ['recent','explicit_page','source']){
    const target=Object.freeze({page:8,offset:.4});
    assert.equal(actionableResume({initial_page:8,initial_offset:.4,resume:target,reason},10),null);
  }
});
test('malformed saved targets are not clamped into invented resume actions',()=>{
  for(const resume of [{page:0,offset:0},{page:9,offset:0},{page:1.5,offset:0},{page:8,offset:1},{page:8,offset:NaN},null])assert.equal(actionableResume({reason:'stale',resume},8),null);
});

test('table of contents is compact: 4px vertical padding, 28px minimum row (PD-RDR-011, HOF-20261119-008 r6)',async()=>{
  const {readFileSync}=await import('node:fs');
  const css=readFileSync(new URL('../../web/src/reader/reader.css',import.meta.url),'utf8');
  const rule=css.match(/\.navigation-content \.toc-item\{[^}]*\}/)[0];
  assert.match(rule,/padding-top:4px;padding-bottom:4px;/);
  assert.match(rule,/min-height:28px;margin:0;/);
  assert.doesNotMatch(rule,/padding-top:9px/);
});

// HOF-20261121-015/r3: no fixed PDF reserve. Both 8 px gutters remain independent at the actual space boundary.
test('a wide window lets either side use the whole remaining space without collapsing its neighbor',()=>{
  const input={width:1920,leftOpen:true,rightOpen:true,leftWidth:228,rightWidth:360},layout=readerPanelLayout(input);
  const left=readerPanelResizeBounds({...layout,width:1920,side:'left',layout:layout.left}),right=readerPanelResizeBounds({...layout,width:1920,side:'right',layout:layout.right});
  assert.deepEqual(left,{min:180,max:1544});assert.deepEqual(right,{min:280,max:1676});
  for(const [side,bounds] of [['left',left],['right',right]]){
    const preview=readerPanelLayout({...input,[side+'Width']:bounds.max,resizeLayout:{left:'docked',right:'docked'}});
    assert.equal(preview.left,'docked');assert.equal(preview.right,'docked','reaching the limit never turns a side into a drawer');
    assert.equal(preview.main,0);assert.equal(preview[side+'Width'],bounds.max);
    assert.equal(preview[side==='left'?'rightWidth':'leftWidth'],side==='left'?360:228,'the other side is unchanged');
    assert.equal(readerPanelLayout({...input,[side+'Width']:bounds.max}).main,0,'the natural layout agrees after release');
  }
});
test('saved widths beyond the old caps are restored uncut; a narrower window only narrows the display',()=>{
  const data={'paperdesk.reader.widths':JSON.stringify({leftWidth:700,rightWidth:900})},storage={getItem:k=>data[k]??null,setItem:(k,v)=>{data[k]=v;}};
  const saved=readReaderWidths(storage);assert.deepEqual(saved,{leftWidth:700,rightWidth:900});
  const preference=Object.freeze({leftOpen:true,rightOpen:true,lastOpened:'right',...saved});
  const narrow=readerPanelLayout({...preference,width:1440});
  // Both stay docked; saved widths only give back space they actually lack, with no PDF reservation.
  assert.deepEqual(narrow,{left:'docked',right:'docked',main:0,leftWidth:700,rightWidth:724});
  const laptop=readerPanelLayout({...preference,leftWidth:228,width:1440});
  assert.equal(laptop.right,'docked');assert.equal(laptop.rightWidth,900);assert.equal(laptop.main,296);
  const wide=readerPanelLayout({...preference,leftWidth:228,width:2400});assert.equal(wide.rightWidth,900);assert.equal(wide.main,2400-228-900-16);
  assert.equal(preference.rightWidth,900);assert.equal(data['paperdesk.reader.widths'],JSON.stringify({leftWidth:700,rightWidth:900}),'nothing was written back');
});
test('the former left stop at 283 now allows another 600px before the actual boundary',()=>{
  // The former 283 stop was a PDF reservation; the new limit is the actual neighboring side plus gutters.
  const at=(width,rightWidth,leftWidth=228)=>{const layout=readerPanelLayout({width,leftOpen:true,rightOpen:true,leftWidth,rightWidth});return readerPanelResizeBounds({...layout,width,side:'left',layout:layout.left}).max;};
  assert.equal(at(1379,480),883);assert.equal(readerPanelLayout({width:1379,leftOpen:true,rightOpen:true,leftWidth:883,rightWidth:480}).main,0);
  assert.equal(at(1379,360),1003,'a narrower right panel frees the same space for the left, beyond the removed 360 cap');
  assert.equal(at(1920,480),1424,'in a wide window the left passes 360 even with the right at 480');
});

test('alternating side bounds leave separate gutters and never overlap either docked panel',()=>{
  let leftWidth=228,rightWidth=360;
  for(const width of [1280,1440,1920]){
    for(const side of ['left','right','left','right']){
      const input={width,leftOpen:true,rightOpen:true,leftWidth,rightWidth};
      const shown=readerPanelLayout(input),bounds=readerPanelResizeBounds({...shown,width,side,layout:shown[side]});
      const other=side==='left'?'right':'left';
      const atEdge=readerPanelLayout({...input,leftWidth:shown.leftWidth,rightWidth:shown.rightWidth,[side+'Width']:bounds.max,resizeLayout:{left:'docked',right:'docked'}});
      assert.equal(atEdge.main,0);assert.equal(atEdge[other+'Width'],shown[other+'Width']);
      const leftEnd=atEdge.leftWidth,rightStart=width-atEdge.rightWidth;
      assert.equal(rightStart-leftEnd,16,'the two adjacent gutters still each own 8px');
      const back=readerPanelLayout({...input,leftWidth:atEdge.leftWidth,rightWidth:atEdge.rightWidth,[side+'Width']:bounds.max-40,resizeLayout:{left:'docked',right:'docked'}});
      assert.equal(back.main,40);assert.equal(back[other+'Width'],shown[other+'Width']);
      ({leftWidth,rightWidth}=back);
    }
  }
});
