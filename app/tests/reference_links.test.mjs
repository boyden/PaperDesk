import assert from 'node:assert/strict';
import test from 'node:test';
import {parseReferenceLabels,referenceLinkForWord} from '../web/src/shared/referenceLinks.js';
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
