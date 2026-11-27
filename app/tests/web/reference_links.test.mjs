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
test('row actions: one primary action, search only for an unlinked entry, the rest in more (PD-REF-001)',async()=>{
  const {referenceRowActions}=await import('../../web/src/shared/referenceLinks.js');
  const local=referenceRowActions({label:'1',text:'A',page:9,local_matches:[{id:'P1'}],links:[{url:'https://doi.org/10.1/a'}],search_url:'https://search.example/a'});
  assert.equal(local.primary.kind,'local');assert.equal(local.primary.match.id,'P1');
  assert.deepEqual(local.more,['details','locate','copy']);assert.ok(!local.more.includes('search'));
  const linked=referenceRowActions({label:'2',text:'B',links:[{url:'https://doi.org/10.1/b',source:'DOI'}],search_url:'https://search.example/b'});
  assert.deepEqual(linked.primary,{kind:'link',url:'https://doi.org/10.1/b',source:'DOI'},'a linked entry never offers search');
  assert.deepEqual(linked.more,['details','copy'],'no locate without a page');
  const unlinked=referenceRowActions({label:'3',text:'C',links:[],search_url:'https://search.example/c'});
  assert.deepEqual(unlinked.primary,{kind:'search',url:'https://search.example/c'});assert.equal(unlinked.state,'unlinked');
  assert.equal(referenceRowActions({label:'4',text:'D',links:[]}).primary,null,'no search URL means no primary action');
  const missing=referenceRowActions({label:'5',missing:true,page:3,search_url:'https://search.example/e'});
  assert.equal(missing.primary,null);assert.deepEqual(missing.more,['details','locate'],'nothing to copy for an unrecognised entry');
});
test('the reader panel renders compact rows without a list-level or per-row missing-link note',async()=>{
  const {readFile}=await import('node:fs/promises');
  const src=await readFile(new URL('../../web/src/reader/ReferenceCards.jsx',import.meta.url),'utf8');
  const page=await readFile(new URL('../../web/src/reader/ReaderPage.jsx',import.meta.url),'utf8');
  const panel=page.slice(page.indexOf("{tab==='references'&&"),page.indexOf("<div hidden={tab!=='ai'}"));
  assert.match(panel,/<ReferenceRow /);assert.doesNotMatch(panel,/ReferenceNoLinkNote|<ReferenceCard /);
  const row=src.slice(src.indexOf('export function ReferenceRow('),src.indexOf('export function ReferenceSourceInfo'));
  assert.match(row,/className="reference-row-title" onClick=\{\(\)=>onDetails\(item\)\}/,'the title opens details');
  assert.doesNotMatch(row,/原文无链接"\)\}<|reference-state|原文未提供/,'no repeated missing-link paragraph');
  assert.match(row,/primary\?\.kind==='search'[^\n]*原文无链接，在外部检索此标题/,'the search action says it is a search');
  const menu=src.slice(src.indexOf('function ReferenceMoreMenu('),src.indexOf('export function ReferenceRow('));
  for(const label of ['查看引文卡片','定位参考文献','复制引文'])assert.ok(menu.includes(label),label+' stays reachable in more');
  assert.match(menu,/aria-haspopup="menu"/);assert.match(menu,/role="menuitem"/);assert.match(menu,/ArrowDown/);assert.match(menu,/Escape/);
});
test('the full card keeps one locator, short real states and on-demand collection source details',async()=>{
  const {readFile}=await import('node:fs/promises');
  const src=await readFile(new URL('../../web/src/reader/ReferenceCards.jsx',import.meta.url),'utf8');
  const full='原文未提供可确定的文章链接，可检索标题或查看原文。';
  const card=src.slice(src.indexOf('export function ReferenceCard('),src.indexOf('function ReferenceMoreMenu('));
  assert.ok(!card.includes(`>{tr("${full}")}<`),'full explanation is not a per-card paragraph');
  assert.ok(card.includes('reference-state')&&card.includes('原文无链接'),'unlinked cards keep a short state');
  assert.match(card,/unlinked&&referenceTarget\(item\.search_url\)&&/);
  assert.equal((card.match(/onLocate\?\.\(item\)/g)||[]).length,1,'only the labelled page control locates');
  for(const action of ['检索文章','参考文献原文','复制引文','定位参考文献'])assert.ok(src.includes(action),action+' stays available');
  assert.equal(src.split(full).length-1,1,'one shared source disclosure carries the full explanation');
  assert.equal((src.match(/<ReferenceSourceInfo /g)||[]).length,2,'popup and popover use the same closed disclosure');
  assert.doesNotMatch(src,/<p className="fineprint">/,'no standing generic verification paragraph');
});
