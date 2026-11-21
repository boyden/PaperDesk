import test from 'node:test';
import assert from 'node:assert/strict';
import {wordBoundaryAt, textItemRect, SelectionAdapter} from '../../web/src/viewer/SelectionAdapter.js';

test('a PDF.js text item containing a full sentence yields the caret word, not the span', () => {
  const text = 'Multiple words live in one PDF text item.';
  const bounds = wordBoundaryAt(text, text.indexOf('words') + 2);
  assert.equal(text.slice(...bounds), 'words');
  assert.equal(wordBoundaryAt(text, text.indexOf(' ')), null);
  assert.equal(wordBoundaryAt(text, text.length - 1), null);
});

test('selection offsets preserve Unicode code units and combining marks', () => {
  const text = '🧪 cafe\u0301 biology';
  const bounds = wordBoundaryAt(text, text.indexOf('cafe') + 3);
  assert.equal(text.slice(...bounds), 'cafe\u0301');
  assert.equal(wordBoundaryAt(text, 0), null);
});

test('Chinese has meaningful word boundaries without whitespace', () => {
  const text = '中文论文阅读器';
  const bounds = wordBoundaryAt(text, 3, 'zh');
  assert.ok(bounds && bounds[0] <= 3 && bounds[1] > 3);
  assert.ok(bounds[1] - bounds[0] < text.length);
});

test('partial-word rect keeps its character edges and clips extra line height through search wrappers', () => {
  const item={classList:{contains:()=>false},style:{getPropertyValue:()=> '10px'}, getBoundingClientRect:()=>({left:0,right:300,top:12,bottom:22})};
  const searchHighlight={classList:{contains:()=>false},style:{getPropertyValue:()=>''},parentElement:item};
  assert.deepEqual(textItemRect({left:50,right:85,top:9,bottom:25}, {parentElement:searchHighlight}),
    {left:50,right:85,top:12,bottom:22,width:35,height:10});
});

function gestureFixture({moved=false,detail=1,ctrlKey=false,gap=false}={}){
 let clears=0,captures=0,wordSelections=0,linkChecks=0;
 const layer={},target={closest:selector=>selector==='.textLayer'?layer:null};
 const adapter={gesture:{moved,layer:gap?null:layer},options:{onClearSelection:()=>clears++},document:{getSelection:()=>({removeAllRanges(){}})},cancel(){this.gesture=null;},capture(){captures++;return [];},selectWord(e,l,linkOnly){if(linkOnly)linkChecks++;else wordSelections++;}};
 SelectionAdapter.prototype.finish.call(adapter,{button:0,detail,ctrlKey,target});
 return {clears,captures,wordSelections,linkChecks};
}
test('single click clears outside text or page gaps without selecting a word',()=>{
 for(const gap of [false,true]){const result=gestureFixture({gap});assert.equal(result.clears,1);assert.equal(result.captures,0);assert.equal(result.wordSelections,0);}
});
test('drag captures exact native range; double-click is handled once by dblclick',()=>{
 assert.equal(gestureFixture({moved:true}).captures,1);
 const double=gestureFixture({detail:2});assert.equal(double.clears,0);assert.equal(double.captures,0);
});
test('modifier single click preserves accumulated selection without adding a word',()=>{
 const result=gestureFixture({ctrlKey:true});assert.equal(result.clears,0);assert.equal(result.captures,0);assert.equal(result.wordSelections,0);
});
