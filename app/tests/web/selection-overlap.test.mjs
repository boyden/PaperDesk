import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeSelection} from '../../web/src/shared/selectionActions.js';
import {selectionRange,rememberSelectionRange} from '../../web/src/shared/selectionRanges.js';
import {selectionSegments} from '../../web/src/viewer/SelectionAdapter.js';

// Deterministic DOM Range boundary/rectangle double. This exercises the real
// adapter and merge path, but does not claim native browser Range/clipboard QA.
function textPage(text, pageNumber=1, source={}, rotation=0) {
  let selection;
  const bounds={left:0,top:0,right:1000,bottom:1000,width:1000,height:1000};
  const layer={nodeType:1,classList:{contains:name=>name==='textLayer'},closest:selector=>selector==='.textLayer'?layer:null};
  const item={parentElement:layer,classList:{contains:()=>false},style:{getPropertyValue:name=>name==='--font-height'?'10px':''},
    closest:selector=>selector==='.textLayer'?layer:null,getBoundingClientRect:()=>({...bounds,top:10,bottom:20,height:10})};
  const node={nodeType:3,data:text,length:text.length,parentElement:item};
  class Range {
    constructor(){this.startContainer=node;this.endContainer=node;this.startOffset=0;this.endOffset=text.length;}
    selectNodeContents(n){this.startContainer=n;this.endContainer=n;this.startOffset=0;this.endOffset=n.length;}
    intersectsNode(n){return [node,layer].includes(n)&&this.startOffset<text.length&&this.endOffset>0;}
    compareBoundaryPoints(how,other){return how===0?this.startOffset-other.startOffset:this.endOffset-other.endOffset;}
    setStart(n,offset){this.startContainer=n;this.startOffset=offset;}
    setEnd(n,offset){this.endContainer=n;this.endOffset=offset;}
    get collapsed(){return this.startOffset>=this.endOffset;}
    getClientRects(){return [{left:this.startOffset*10,right:this.endOffset*10,top:10,bottom:20,width:(this.endOffset-this.startOffset)*10,height:10}];}
    getBoundingClientRect(){return this.getClientRects()[0];}
  }
  const doc={createRange:()=>new Range(),createTreeWalker:()=>({currentNode:null,nextNode(){if(this.currentNode)return false;this.currentNode=node;return true;}}),getSelection:()=>selection};
  node.ownerDocument=doc;layer.ownerDocument=doc;
  const page={dataset:{pageNumber:String(pageNumber)},closest:selector=>selector==='[data-view-rotation]'?{dataset:{viewRotation:String(rotation)}}:null,
    querySelector:selector=>selector==='.textLayer'?layer:selector===':scope > .canvasWrapper'?{getBoundingClientRect:()=>bounds}:null};
  const container={ownerDocument:doc,contains:n=>n===node,querySelectorAll:()=>[page]};
  return {source,container,capture(start,end,reverse=false){
    const range=new Range();range.setStart(node,start);range.setEnd(node,end);
    selection={rangeCount:1,isCollapsed:false,anchorNode:node,focusNode:node,anchorOffset:reverse?end:start,focusOffset:reverse?start:end,getRangeAt:()=>range};
    const segments=selectionSegments(container,selection,source);
    assert.equal(range.startOffset,start,'capture keeps the native selection range unchanged');
    assert.equal(range.endOffset,end);
    return segments;
  }};
}

test('partially overlapping appended text is copied once and highlights only the new characters',()=>{
  const text='Cells communicate through signals',pdf=textPage(text);
  const first=mergeSelection(null,pdf.capture(0,'Cells communicate'.length));
  const appended=mergeSelection(first,pdf.capture(text.indexOf('communicate'),text.length),true);
  assert.equal(appended.quote,'Cells communicate\n\nthrough signals');
  assert.equal(appended.quote.match(/communicate/g).length,1);
  assert.equal(appended.segments.length,2);
  assert.deepEqual(appended.segments[1].rects,[[text.indexOf('through')/100,.01,(text.length-text.indexOf('through'))/100,.01]]);
  assert.deepEqual(selectionRange(appended.segments[1]).start,text.indexOf('through'));
});

test('reversed drag and a contained selection preserve the accumulated identity without duplicate segments',()=>{
  const pdf=textPage('alpha beta gamma');
  const first=mergeSelection(null,pdf.capture(0,10));
  assert.equal(mergeSelection(first,pdf.capture(6,10,true),true),first);
  assert.equal(mergeSelection(first,pdf.capture(0,10,true),true),first);
});

test('an enclosing appended range adds its two uncovered pieces in append order',()=>{
  const text='alpha beta gamma',pdf=textPage(text);
  const middle=mergeSelection(null,pdf.capture(6,10));
  const union=mergeSelection(middle,pdf.capture(0,text.length),true);
  assert.equal(union.quote,'beta\n\nalpha\n\ngamma');
  assert.deepEqual(union.segments.map(s=>[selectionRange(s).start,selectionRange(s).end]),[[6,10],[0,5],[11,16]]);
  assert.equal(mergeSelection(union,pdf.capture(0,text.length),true),union);
});

test('same text from another page or PDF is not deduplicated',()=>{
  const source={},a=textPage('repeated text',3,source),b=textPage('repeated text',1,source),c=textPage('repeated text',3);
  const first=mergeSelection(null,a.capture(0,13));
  const next=mergeSelection(first,b.capture(0,13),true);
  const result=mergeSelection(next,c.capture(0,13),true);
  assert.deepEqual(result.segments.map(s=>s.page),[3,1,3]);
  assert.equal(result.quote,'repeated text\n\nrepeated text\n\nrepeated text');
});

test('equal words at different text offsets on the same page remain separate sources',()=>{
  const pdf=textPage('same same');
  const first=mergeSelection(null,pdf.capture(0,4));
  const next=mergeSelection(first,pdf.capture(5,9),true);
  assert.equal(next.quote,'same\n\nsame');
  assert.equal(next.segments.length,2);
});

test('overlap trimming keeps the newly selected characters in native stored coordinates after a view turn',()=>{
  const pdf=textPage('alpha beta gamma',1,{},90);
  const first=mergeSelection(null,pdf.capture(0,10));
  const next=mergeSelection(first,pdf.capture(6,16),true);
  assert.equal(next.quote,'alpha beta\n\ngamma');
  // Visible gamma [x=.11,y=.01,w=.05,h=.01], inverse 90° -> [.01,.84,.01,.05].
  for(const [actual,expected] of next.segments[1].rects[0].map((n,i)=>[n,[.01,.84,.01,.05][i]]))assert.ok(Math.abs(actual-expected)<1e-9);
});

test('internal text offsets never change the persisted segment/request protocol',()=>{
  const pdf=textPage('🧪 cafe\u0301 biology');
  const segments=pdf.capture(3,8),first=mergeSelection(null,segments);
  assert.equal(first.quote,'cafe\u0301');
  const payload=JSON.parse(JSON.stringify(first.segments));
  assert.deepEqual(Object.keys(payload[0]).sort(),['page','quote','rects']);
  assert.equal(JSON.stringify(payload).includes('biology'),false,'unselected page text is not serialized');
  assert.equal(selectionRange(payload[0]),undefined);
  const legacy=mergeSelection(null,payload);
  assert.equal(mergeSelection(legacy,structuredClone(payload),true),legacy);
});

test('unverified old segments are not guessed from repeated strings or intersecting rectangles',()=>{
  const old={page:1,quote:'Cells communicate',rects:[[0,.01,.17,.01]]};
  const first=mergeSelection(null,[old]);
  const result=mergeSelection(first,[{page:1,quote:'communicate through signals',rects:[[.06,.01,.27,.01]]}],true);
  assert.equal(result.segments.length,2);
  assert.equal(result.quote,'Cells communicate\n\ncommunicate through signals');
});

test('changed page text cannot be merged using stale character offsets',()=>{
  const source={},range=(text,start,end)=>{
    const create=(a,b)=>rememberSelectionRange({page:1,quote:text.slice(a,b),rects:[[a/100,.1,(b-a)/100,.1]]},{source,page:1,text,start:a,end:b,slice:create});
    return create(start,end);
  };
  const old=mergeSelection(null,[range('alpha beta',0,5)]);
  const next=mergeSelection(old,[range('other beta',0,5)],true);
  assert.equal(next.quote,'alpha\n\nother');
});

test('recycled geometry never discards newly captured text when overlap cannot be safely sliced',()=>{
  const source={},old=rememberSelectionRange({page:1,quote:'alpha',rects:[[0,0,.05,.01]]},{source,page:1,text:'alpha beta',start:0,end:5,slice:()=>undefined});
  const incoming=rememberSelectionRange({page:1,quote:'alpha beta',rects:[[0,0,.1,.01]]},{source,page:1,text:'alpha beta',start:0,end:10,slice:()=>undefined});
  const next=mergeSelection(mergeSelection(null,[old]),[incoming],true);
  assert.equal(next.segments.length,2,'without a measurable novel range, preserve the captured original source');
  assert.equal(next.segments[1],incoming);
});
