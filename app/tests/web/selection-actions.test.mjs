import test from 'node:test';
import assert from 'node:assert/strict';
import {isLongSelection,mergeSelection} from '../../web/src/shared/selectionActions.js';

test('short words and phrases stay on the dictionary path; sentence and CJK passages translate',()=>{
  for(const text of ['', 'aligns', 'contextual learning', 'one two three four five six seven eight'])assert.equal(isLongSelection(text),false);
  for(const text of ['A local reader should preserve the complete original document content.', '这个段落介绍了研究方法以及实验结果，同时分析了模型的局限性。', 'a'.repeat(201)])assert.equal(isLongSelection(text),true);
});
test('repeated selection notifications keep the same identity without dropping page geometry',()=>{
  const segments=[{page:2,quote:'source text',rects:[[.1,.2,.3,.04]]}];
  const first=mergeSelection(null,segments);
  assert.equal(mergeSelection(first,structuredClone(segments)),first);
  const next=mergeSelection(first,[{page:3,quote:'second source',rects:[[.2,.3,.4,.04]]}],true);
  assert.equal(next.quote,'source text\n\nsecond source');
  assert.deepEqual(next.segments[0],segments[0]);
  assert.equal(mergeSelection(next,segments,true),next);
  assert.notEqual(mergeSelection(next,segments),next);
  assert.equal(mergeSelection(next,[]),null);
});

test('length threshold counts Unicode code points',()=>{assert.equal(isLongSelection('🧪'.repeat(200)),false);assert.equal(isLongSelection('🧪'.repeat(201)),true);});
