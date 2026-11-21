import assert from 'node:assert/strict';
import test from 'node:test';
import {parseReferenceLabels,referenceLinkForWord} from '../../web/src/shared/referenceLinks.js';
const words=t=>t.map(text=>({text}));
test('number lists and ranges preserve exact labels',()=>{
  assert.deepEqual(parseReferenceLabels('[1, 2; 3–5]'),['1','2','3','4','5']);
  assert.deepEqual(parseReferenceLabels('[4-2]'),[]);
  assert.deepEqual(parseReferenceLabels('[0]'),[]);
  assert.deepEqual(parseReferenceLabels('[1-2-3]'),[]);
});
test('attached marker and split spans activate exactly their citations',()=>{
  assert.deepEqual(referenceLinkForWord(words(['CONCH[3]']),0).labels,['3']);
  const split=words(['Method','[1,','2,','3–5]','continues']);
  for(const i of [1,2,3])assert.deepEqual(referenceLinkForWord(split,i).labels,['1','2','3','4','5']);
  assert.equal(referenceLinkForWord(split,0),null);assert.equal(referenceLinkForWord(split,4),null);
});
test('author years resolve only bibliography matches and preserve ambiguity',()=>{
  const refs=[{id:'a',author_key:'smith',year:'2024'},{id:'b',author_key:'smith',year:'2024'},{id:'c',author_key:'jones',year:'2023'}];
  const w=words(['(Smith','et','al.,','2024)','and','Jones','(2023)']);
  for(const i of [0,1,2,3])assert.deepEqual(referenceLinkForWord(w,i,refs).referenceIds,['a','b']);
  assert.deepEqual(referenceLinkForWord(w,5,refs).referenceIds,['c']);
  assert.equal(referenceLinkForWord(words(['Unknown','(2024)']),0,refs),null);
});
test('card link state separates unrecognised, unlinked and linked entries',async()=>{
  const {referenceLinkState}=await import('../../web/src/shared/referenceLinks.js');
  assert.equal(referenceLinkState({label:'4',missing:true}),'missing');
  assert.equal(referenceLinkState({label:'1',text:'A. Paper. 2020.',links:[]}),'unlinked');
  assert.equal(referenceLinkState({label:'2',text:'B',search_url:'https://search.example'}),'unlinked','a search entry is not a source link');
  assert.equal(referenceLinkState({label:'3',links:[{url:'https://doi.org/10.1/x'}]}),'linked');
  assert.equal(referenceLinkState({label:'5',links:[],local_matches:[{id:'P1'}]}),'linked');
});
test('the no-link explanation appears once per list while each card keeps a short state and its actions',async()=>{
  const {readFile}=await import('node:fs/promises');
  const src=await readFile(new URL('../../web/src/reader/ReferenceCards.jsx',import.meta.url),'utf8');
  const page=await readFile(new URL('../../web/src/reader/ReaderPage.jsx',import.meta.url),'utf8');
  const full='原文未提供可确定的文章链接，可检索标题或查看原文。';
  const card=src.slice(src.indexOf('export function ReferenceCard('),src.indexOf('export function ReferenceNoLinkNote'));
  assert.ok(!card.includes(`>{tr("${full}")}<`),'full explanation is not a per-card paragraph');
  assert.ok(card.includes('reference-state')&&card.includes('原文无链接'),'unlinked cards keep a short state');
  for(const action of ['检索文章','参考文献原文','复制引文','定位参考文献'])assert.ok(card.includes(action),action+' stays on each card');
  assert.equal(src.split(full).length-1,1,'one shared note component carries the full explanation');
  assert.equal((src.match(/<ReferenceNoLinkNote /g)||[]).length,2,'popup and popover show it once');
  assert.ok(page.includes('<ReferenceNoLinkNote items={refs.items}'),'reference panel shows it once');
});
