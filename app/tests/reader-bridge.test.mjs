import test from 'node:test';
import assert from 'node:assert/strict';
import {progressPatch, searchResultsFromFind, referenceLinkAtTextOffset, ReaderBridge} from '../web/src/viewer/ReaderBridge.js';

test('progress preserves restore gate and normalized page offset', () => {
  assert.deepEqual(progressPatch(null), {});
  assert.deepEqual(progressPatch({page:3,fraction:.42}), {page:3,read_offset:.42});
  assert.deepEqual(progressPatch({page:3,fraction:NaN}), {});
});
test('search records derive exclusively from official matches', () => {
  const find = {pageMatches:[[],[5,13]], pageMatchesLength:[[],[3,3]]};
  const results = searchResultsFromFind(find, new Map([[2,'zero abc and abc']]));
  assert.equal(results.length,1);
  assert.equal(results[0].page,2);
  assert.equal(results[0].matchCount,2);
  assert.deepEqual(results[0].rects,[]);
  assert.match(results[0].snippet,/abc/);
});
test('real text offsets find split citations and multilingual figure links', () => {
  const text='Context [ 12 – 14 ] and Fig. 3 and 图2';
  assert.deepEqual(referenceLinkAtTextOffset(text,text.indexOf('12')), {type:'reference',labels:['12','13','14'],label:'[12,13,14]'});
  assert.deepEqual(referenceLinkAtTextOffset(text,text.indexOf('3')), {type:'figure',label:'3',table:false});
  assert.deepEqual(referenceLinkAtTextOffset(text,text.indexOf('图')), {type:'figure',label:'2',table:false});
  assert.equal(referenceLinkAtTextOffset(text,0),null);
});
test('bridge drops late snippet results after disposal', async () => {
  const handlers = new Map(), updates = [];
  let resolveText;
  const pdf = {getPage:async()=>({getTextContent:()=>new Promise(resolve=>{resolveText=resolve;})})};
  const controller = {pdfDocument:pdf,findController:{state:{query:'x'},pageMatches:[[0]],pageMatchesLength:[[1]]},
    on:(name,fn)=>{handlers.set(name,fn);return()=>handlers.delete(name);},search:()=>{}};
  const bridge = new ReaderBridge({controller,onSearchResults:r=>updates.push(r)});
  bridge.search('x');handlers.get('updatefindmatchescount')();
  await Promise.resolve();
  bridge.destroy();const count=updates.length;
  resolveText({items:[{str:'x'}]});await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(updates.length,count);assert.equal(handlers.size,0);
});
