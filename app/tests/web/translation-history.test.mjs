import test from 'node:test';
import assert from 'node:assert/strict';
import {historyBatches,historyPages,historyResultPages,historySelectedPage,historyMode,historyCompleteness,historyNoteKinds,historyDefaultNoteKind} from '../../web/src/translation/translationHistoryModel.js';
const rows=[
  {id:'d',batch:'dictionary',mode:'dictionary',provider:'shared',created:2,page:2,source_pages:[2],completeness_known:1},
  {id:'s',batch:'selection',mode:'translate_selection',provider:'shared',created:3,page:0,source_pages:[2,3],completeness_known:1},
  {id:'p',batch:'page',mode:'translate_page',created:4,page:2,source_pages:[2],partial:1,completed:1,total:2,completeness_known:1},
  {id:'f1',batch:'full',mode:'translate_full',created:1,page:1,source_pages:[1,2,3],completeness_known:1},
  {id:'f2',batch:'full',mode:'translate_full',created:1,page:3,source_pages:[1,2,3],completeness_known:1},
  {id:'u',batch:'unknown',provider:'youdao_dict',created:5,page:null,raw_page:999},
];
test('default history contains only explicit translation modes; dictionaries and unknowns remain accessible',()=>{
  assert.deepEqual(historyBatches(rows).map(g=>g.batch),['page','selection','full']);
  assert.deepEqual(historyBatches(rows,'dictionary').map(g=>g.batch),['dictionary']);
  assert.deepEqual(historyBatches(rows,'unknown').map(g=>g.batch),['unknown']);
  assert.equal(historyBatches(rows,'all').length,5);assert.equal(historyBatches(rows).at(-1).rows.length,2);
  assert.equal(historyMode(rows.at(-1)),'unknown'); // Provider cannot establish task scope.
});
test('cross-page overall results keep all sources and unknown pages never borrow the current PDF page',()=>{
  assert.deepEqual(historyPages(rows[1]),[2,3]);assert.deepEqual(historyPages(rows.at(-1)),[]);
  assert.deepEqual(historyPages({source_pages:[2,2,0,-1,3,null]}),[2,3]);
});
test('per-page full translation results expose their actual source while export retains request scope',()=>{
  assert.deepEqual(historyResultPages(rows[3]),[1]);
  assert.deepEqual(historyResultPages(rows[4]),[3]);
  assert.deepEqual(historyPages(rows[3]),[1,2,3]);
  assert.deepEqual(historyResultPages(rows[1]),[2,3]);
  assert.deepEqual(historyResultPages(rows.at(-1)),[]);
});
test('history page stays with its batch and empty or new batches never inherit another batch offset',()=>{
  const full=historyBatches(rows).find(g=>g.batch==='full');
  assert.equal(historySelectedPage(undefined,null),undefined);
  assert.equal(historySelectedPage(full,null),1);
  assert.equal(historySelectedPage(full,{batch:'full',page:3}),3);
  assert.equal(historySelectedPage(full,{batch:'selection',page:3}),1);
  assert.equal(historySelectedPage(full,{batch:'full',page:2}),1); // No result on requested page 2.
});
test('legacy default partial=0 and 1/1 counters do not prove completeness',()=>{
  assert.equal(historyCompleteness({partial:0,completed:1,total:1}),'unknown');
  assert.equal(historyCompleteness(rows[2]),'partial');assert.equal(historyCompleteness(rows[1]),'complete');
  assert.deepEqual(historyNoteKinds(rows.at(-1)),{vocabulary:false,excerpt:false,summary:true});
  assert.equal(historyNoteKinds(rows[2]).excerpt,false);assert.equal(historyNoteKinds(rows[1]).excerpt,true);
});
test('unknown tasks require a choice and known tasks with no reliable source can only become ordinary notes',()=>{
  assert.equal(historyDefaultNoteKind(rows.at(-1)),'');
  assert.equal(historyDefaultNoteKind(rows[0]),'vocabulary');
  assert.equal(historyDefaultNoteKind({...rows[0],page:null,source_pages:[]}), 'summary');
  assert.equal(historyDefaultNoteKind(rows[2]),'summary');
  assert.deepEqual(historyNoteKinds({...rows[0],page:null,source_pages:[]}), {vocabulary:false,excerpt:false,summary:true});
});
