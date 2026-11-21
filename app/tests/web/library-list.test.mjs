import test from 'node:test';
import assert from 'node:assert/strict';
import {sortPapers,defaultDirection,pageSlice,pageNumbers,folderChain,pageSelection,togglePageSelection} from '../../web/src/library/libraryList.js';

const papers=[
  {id:'a',title:'Beta',authors:['Zed'],year:'2020',impact_factor:'12.5',importance:3,created:30,updated:300},
  {id:'b',title:'alpha',authors:[],year:'',impact_factor:'',importance:0,created:10,updated:100},
  {id:'c',title:'Gamma',authors:['Amy'],year:'2023',impact_factor:'4',importance:5,created:20,updated:200},
];
const ids=rows=>rows.map(p=>p.id).join('');

test('each column has its natural default direction', () => {
  assert.equal(defaultDirection('title'),'asc');
  assert.equal(defaultDirection('year'),'desc');
  assert.equal(defaultDirection('unknown'),'desc');
});

test('missing values sort last in both directions', () => {
  assert.equal(ids(sortPapers(papers,'year','desc')),'cab');
  assert.equal(ids(sortPapers(papers,'year','asc')),'acb');
  assert.equal(ids(sortPapers(papers,'impact','asc')),'cab');
  assert.equal(ids(sortPapers(papers,'importance','desc')),'cab');
  assert.equal(ids(sortPapers(papers,'authors','asc')),'cab');
  assert.equal(ids(sortPapers(papers,'authors','desc')),'acb');
});

test('text and timestamp sorts toggle direction', () => {
  assert.equal(ids(sortPapers(papers,'title','asc')),'bac');
  assert.equal(ids(sortPapers(papers,'title','desc')),'cab');
  assert.equal(ids(sortPapers(papers,'created')),'acb');
  assert.equal(ids(sortPapers(papers,'updated','asc')),'bca');
  assert.equal(papers[0].id,'a','input array is not mutated');
});

test('continue reading uses reading time independently of metadata updates', () => {
  const rows=[{id:'a',last_read_at:10,updated:900},{id:'b',last_read_at:20,updated:1},{id:'c',updated:1000}];
  assert.equal(ids(sortPapers(rows,'last_read')),'bac');
  assert.equal(ids(sortPapers(rows,'last_read','asc')),'abc');
});

test('equal values and missing values use a fixed paper ID tie-breaker in either direction', () => {
  const rows=[{id:'c',year:'2024',updated:900},{id:'b',year:'2024',updated:1},{id:'a',updated:1000},{id:'d',updated:2}];
  assert.equal(ids(sortPapers(rows,'year','desc')),'bcad');
  assert.equal(ids(sortPapers(rows,'year','asc')),'bcad');
  rows[0].updated=0;rows[1].updated=2000;
  assert.equal(ids(sortPapers(rows,'year','desc')),'bcad');
});

test('page selection adds only the visible page and preserves selections on other pages', () => {
  const rows=Array.from({length:100},(_,i)=>({id:String(i)})),first=rows.slice(0,20),second=rows.slice(20,40);
  const selected=togglePageSelection([],first,true);
  assert.equal(selected.length,20);
  assert.deepEqual(pageSelection(first,selected),{all:true,some:false});
  assert.deepEqual(pageSelection(second,selected),{all:false,some:false});
  const acrossPages=togglePageSelection(selected,[second[0]],true);
  assert.equal(acrossPages.length,21);
  assert.deepEqual(pageSelection(second,acrossPages),{all:false,some:true});
  assert.deepEqual(togglePageSelection(acrossPages,first,false),['20']);
  assert.equal(togglePageSelection(selected,first,true).length,20,'repeated selection never duplicates IDs');
  assert.equal(rows.map(p=>p.id).length,100,'selecting all filtered rows is a separate explicit action');
  assert.deepEqual(pageSelection([],selected),{all:false,some:false});
});

test('pages clamp and report the visible range', () => {
  const rows=Array.from({length:120},(_,i)=>i);
  assert.deepEqual({...pageSlice(rows,3,50),items:undefined},{pages:3,page:3,items:undefined,from:101,to:120});
  assert.equal(pageSlice(rows,9,50).page,3);
  assert.equal(pageSlice(rows,0,50).from,1);
  assert.deepEqual(pageSlice([],1,50),{pages:1,page:1,items:[],from:0,to:0});
});

test('page buttons keep first, last and neighbours with gaps', () => {
  assert.deepEqual(pageNumbers(1,1),[1]);
  assert.deepEqual(pageNumbers(1,24),[1,2,'…24',24]);
  assert.deepEqual(pageNumbers(10,24),[1,'…9',9,10,11,'…24',24]);
  assert.deepEqual(pageNumbers(3,4),[1,2,3,4]);
});

test('folder breadcrumb follows parents and stops on cycles', () => {
  const folders=[{id:'r',parent_id:null},{id:'m',parent_id:'r'},{id:'l',parent_id:'m'},{id:'x',parent_id:'y'},{id:'y',parent_id:'x'}];
  assert.deepEqual(folderChain(folders,folders[2]).map(f=>f.id),['r','m','l']);
  assert.deepEqual(folderChain(folders,folders[3]).map(f=>f.id),['y','x']);
});
