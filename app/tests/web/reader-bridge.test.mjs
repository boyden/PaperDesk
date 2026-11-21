import test from 'node:test';
import assert from 'node:assert/strict';
import {progressPatch, searchResultsFromFind, referenceLinkAtTextOffset, ReaderBridge} from '../../web/src/viewer/ReaderBridge.js';

test('progress preserves restore gate and normalized page offset', () => {
  assert.deepEqual(progressPatch(null), {});
  assert.deepEqual(progressPatch({page:3,fraction:.42}), {page:3,read_offset:.42});
  assert.deepEqual(progressPatch({page:3,fraction:NaN}), {});
});
test('search records derive exclusively from official matches', () => {
  const find = {pageMatches:[[],[5,13]], pageMatchesLength:[[],[3,3]]};
  const results = searchResultsFromFind(find, new Map([[2,'zero abc and abc']]));
  assert.equal(results.length,2);
  assert.equal(results[0].page,2);
  assert.equal(results[0].matchCount,2);
  assert.deepEqual(results[0].rects,[]);
  assert.match(results[0].snippet,/abc/);
  assert.deepEqual(results.map(r=>[r.id,r.matchIndex,r.ordinal]),[['2:0',0,1],['2:1',1,2]]);
});

test('five official occurrences stay independently selectable and publish the native current cursor and wrap state',()=>{
  const handlers=new Map(),updates=[],states=[],actions=[];
  const find={state:{query:'term'},pageMatches:[[0,200,400],[3],[9]],pageMatchesLength:[[4,4,4],[4],[4]],selected:{pageIdx:0,matchIdx:2}};
  const controller={findController:find,on:(name,fn)=>{handlers.set(name,fn);return()=>handlers.delete(name);},search:q=>actions.push(['search',q]),findAgain:p=>actions.push(['again',p]),goToSearchResult:r=>actions.push(['result',r])};
  const bridge=new ReaderBridge({controller,onSearchResults:r=>updates.push(r),onSearchState:s=>states.push(s)});
  bridge.pageTexts.set(1,'term'+' '.repeat(196)+'term'+' '.repeat(196)+'term');bridge.search('term');
  handlers.get('updatefindcontrolstate')({state:0,rawQuery:'term'});
  assert.equal(updates.at(-1).length,5);assert.equal(updates.at(-1)[2].selected,true);
  assert.deepEqual(updates.at(-1).map(r=>r.ordinal),[1,2,3,4,5]);
  assert.equal(states.at(-1).current,3);assert.equal(states.at(-1).total,5);assert.equal(states.at(-1).pending,false);
  const target=updates.at(-1)[2];bridge.goToSearchResult(target);bridge.findAgain(true);
  assert.deepEqual(actions,[['search','term'],['result',target],['again',true]]);
  find.selected={pageIdx:2,matchIdx:0};handlers.get('updatefindcontrolstate')({state:2,rawQuery:'term',previous:true});
  assert.deepEqual({current:states.at(-1).current,wrapped:states.at(-1).wrapped,previous:states.at(-1).previous},{current:5,wrapped:true,previous:true});
  bridge.destroy();
});

test('changing and clearing the query reject old native states and reset only the find projection',()=>{
  const handlers=new Map(),updates=[],states=[],queries=[];
  const controller={findController:{state:{query:'old'},pageMatches:[[1]],selected:{pageIdx:0,matchIdx:0}},on:(name,fn)=>{handlers.set(name,fn);return()=>handlers.delete(name);},search:q=>queries.push(q)};
  const bridge=new ReaderBridge({controller,onSearchResults:r=>updates.push(r),onSearchState:s=>states.push(s)});
  bridge.search('old');bridge.refresh();bridge.search('new');const count=updates.length;
  handlers.get('updatefindcontrolstate')({state:0,rawQuery:'old'});handlers.get('updatefindmatchescount')();
  assert.equal(updates.length,count);assert.equal(states.at(-1).current,0);assert.equal(states.at(-1).pending,true);
  bridge.search('');assert.deepEqual(updates.at(-1),[]);assert.equal(states.at(-1).total,0);assert.equal(states.at(-1).pending,false);
  assert.deepEqual(queries,['old','new','']);bridge.destroy();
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
