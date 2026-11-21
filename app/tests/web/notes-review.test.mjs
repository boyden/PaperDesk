import test from 'node:test';
import assert from 'node:assert/strict';
import {REVIEW_STORAGE_KEY,reviewPreferences,loadReviewPreferences,saveReviewPreferences,
  localDayKey,sortReviewNotes,filterReviewNotes,reviewPage,groupReviewNotes,hasNoteSource,
  createVocabularyReview,vocabularyReviewAction,vocabularyReviewCard,vocabularyKeyAction,noteBelongsToSection,noteMatchesKind} from '../../web/src/notes/noteReviewModel.js';

const note=(id,values={})=>({id,kind:'excerpt',paper_id:'paper-'+id,paper_title:'Paper '+id,page:1,quote:'Evidence '+id,
  content:'Thought '+id,created:1700000000,tags:[],rects:[],...values});
const ids=rows=>rows.map(n=>n.id);

test('review days follow the local calendar, including repeated DST hours',()=>{
  const previous=process.env.TZ;process.env.TZ='America/New_York';
  try{
    assert.equal(localDayKey(Date.parse('2026-11-17T03:30:00Z')/1000),'2026-11-16');
    assert.equal(localDayKey(Date.parse('2026-11-17T05:30:00Z')/1000),'2026-11-17');
    const rows=[note('before',{created:Date.parse('2026-11-01T05:30:00Z')/1000}),note('after',{created:Date.parse('2026-11-01T06:30:00Z')/1000})];
    const groups=groupReviewNotes(rows);
    assert.equal(groups.length,1);assert.equal(groups[0].value,'2026-11-01');
    assert.deepEqual(ids(groups[0].rows),['after','before']);
  }finally{if(previous===undefined)delete process.env.TZ;else process.env.TZ=previous;}
});

test('unknown source timestamps stay in an explicit last group in either direction',()=>{
  const rows=[note('unknown',{created:null}),note('zero',{created:0}),note('invalid',{created:NaN}),note('old',{created:10}),note('new',{created:20})];
  assert.deepEqual(ids(sortReviewNotes(rows,'asc')),['old','new','invalid','unknown','zero']);
  assert.deepEqual(ids(sortReviewNotes(rows,'desc')),['new','old','invalid','unknown','zero']);
  const groups=groupReviewNotes(rows,{order:'asc'});
  assert.equal(groups.at(-1).value,null);assert.equal(groups.at(-1).date,null);
  assert.equal(groups.at(-1).rows.length,3);
  assert.equal(localDayKey(undefined),null);
});

test('tag groups use tag-name order, keep untagged last and do not collide with literal labels',()=>{
  const rows=[note('one',{tags:['Zebra','Alpha','Alpha']}),note('two',{tags:[]}),note('three',{tags:['missing']})];
  const ascending=groupReviewNotes(rows,{group:'tags',order:'asc'});
  assert.deepEqual(ascending.map(g=>g.value),['Alpha','missing','Zebra',null]);
  assert.equal(ascending[0].rows.length,1);
  assert.equal(new Set(ascending.map(g=>g.key)).size,4);
  assert.deepEqual(groupReviewNotes(rows,{group:'tags',order:'desc'}).map(g=>g.value),['Zebra','missing','Alpha',null]);
  assert.deepEqual(rows[0].tags,['Zebra','Alpha','Alpha'],'grouping must not rewrite stored tags');
});

test('paginate unique notes before repeating multi-tag cards so no note is skipped',()=>{
  const rows=Array.from({length:51},(_,i)=>note(String(i).padStart(2,'0'),{tags:['A','B'],created:100+i}));
  const filtered=filterReviewNotes([...rows,rows[0]]);
  const first=reviewPage(filtered,{page:1,size:50}),second=reviewPage(filtered,{page:2,size:50});
  assert.equal(first.total,51);assert.equal(first.items.length,50);assert.equal(second.items.length,1);
  assert.equal(first.to,50);assert.equal(second.from,51);
  const groups=groupReviewNotes(first.items,{group:'tags'});
  assert.equal(groups.reduce((n,g)=>n+g.rows.length,0),100);
  assert.equal(new Set([...first.items,...second.items].map(n=>n.id)).size,51);
  assert.equal(reviewPage(filtered,{page:900,size:50}).page,2);
  assert.equal(reviewPage(filtered,{page:NaN,size:50}).page,1);
  assert.deepEqual(reviewPage([],{page:9,size:20}),{page:1,pages:1,size:20,total:0,from:0,to:0,items:[]});
});

test('preferences survive re-entry without persisting the search or practice reveal state',()=>{
  const values=new Map(),storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)};
  assert.equal(saveReviewPreferences({kind:'vocabulary',tag:'ReadPaper',paper:'p',group:'tags',order:'asc',size:20,color:'pink',source:'with',q:'private search',revealed:[1]},storage),true);
  assert.deepEqual(loadReviewPreferences(storage),{section:'notes',kind:'vocabulary',tag:'ReadPaper',paper:'p',group:'tags',order:'asc',size:20,color:'pink',source:'with'});
  assert.equal(values.get(REVIEW_STORAGE_KEY).includes('private search'),false);
  assert.equal(values.get(REVIEW_STORAGE_KEY).includes('revealed'),false);
  values.set(REVIEW_STORAGE_KEY,'broken json');assert.deepEqual(loadReviewPreferences(storage),reviewPreferences());
  const blocked={getItem(){throw new Error('blocked');},setItem(){throw new Error('blocked');}};
  assert.deepEqual(loadReviewPreferences(blocked),reviewPreferences());assert.equal(saveReviewPreferences({},blocked),false);
  assert.deepEqual(reviewPreferences({size:-1,group:'other',order:'new',kind:'invented'}),reviewPreferences());
});

test('pure and copied-text highlights do not inflate organized notes; actual thoughts do',()=>{
  const pure=Array.from({length:10},(_,i)=>note('pure-'+i,{kind:'highlight',content:i===0?'  Evidence   pure-0 ':''}));
  const thoughts=Array.from({length:3},(_,i)=>note('thought-'+i,{kind:'highlight'}));
  assert.equal(filterReviewNotes([...pure,...thoughts]).length,3);
  assert.equal(filterReviewNotes([...pure,...thoughts],{kind:'excerpt'}).length,3);
  assert.equal(filterReviewNotes(pure,{kind:'highlight'}).length,10,'annotation filtering retains pure highlights');
});

test('note and annotation parents share original objects, with thoughts also present in excerpts',()=>{
  const pure=note('pure',{kind:'highlight',content:''}),thought=note('thought',{kind:'highlight'}),image=note('image',{kind:'screenshot'}),drawing=note('drawing',{kind:'drawing'});
  const rows=[pure,thought,image,drawing];
  assert.deepEqual(ids(filterReviewNotes(rows,{section:'notes',kind:'all'})),['image','thought']);
  assert.deepEqual(ids(filterReviewNotes(rows,{section:'notes',kind:'excerpt'})),['image','thought']);
  assert.deepEqual(ids(filterReviewNotes(rows,{section:'marks',kind:'all'})),['drawing','pure','thought']);
  assert.equal(filterReviewNotes(rows,{section:'marks',kind:'highlight'}).find(n=>n.id==='thought'),thought);
  assert.equal(noteBelongsToSection(pure,'notes'),false);assert.equal(noteBelongsToSection(pure,'marks'),true);
  assert.equal(noteMatchesKind(drawing,'all'),true,'kind matching does not secretly choose a parent');
  const scope=reviewPreferences({section:'marks',kind:'highlight',tag:'Topic',color:'pink',source:'with'});
  const next=reviewPreferences({...scope,section:'notes',kind:'all'});
  assert.equal(next.tag,'Topic');assert.equal(next.color,'pink');assert.equal(next.source,'with');
});

test('paper, tags, color, source and query filters intersect without changing original notes',()=>{
  const rows=[note('match',{paper_id:'one',color:'pink',tags:['Topic']}),note('other-color',{paper_id:'one',color:'blue',tags:['Topic']}),
    note('free',{paper_id:'one',quote:'',rects:[],tags:['Topic'],color:null}),note('screenshot',{kind:'screenshot',quote:'',rects:[[.1,.2,.3,.1]],color:'yellow'})];
  const snapshot=JSON.stringify(rows);
  assert.deepEqual(ids(filterReviewNotes(rows,{paper:'one',tag:'Topic',color:'pink',source:'with',q:'Thought'})),['match']);
  assert.deepEqual(ids(filterReviewNotes(rows,{color:'none',source:'without'})),['free']);
  assert.equal(hasNoteSource(rows[2]),false,'a free note page alone does not imply a source fragment');
  assert.equal(hasNoteSource(rows[3]),true,'a screenshot can have coordinates without source text');
  assert.equal(hasNoteSource(note('lost',{source_available:false})),false);
  assert.equal(hasNoteSource(note('page-unknown',{page:null,segments:[]})),false);
  assert.equal(JSON.stringify(rows),snapshot);
});

test('vocabulary review reveals only stored meanings and preserves separate contexts for the same term',()=>{
  const rows=[note('a',{kind:'vocabulary',quote:'evidence',content:'证据',segments:[{page:1,quote:'This evidence supports the claim.'}]}),
    note('b',{kind:'vocabulary',quote:'evidence',content:'依据',paper_id:'other',segments:[{page:2,quote:'We need more evidence.'}]}),note('not-a-word')];
  const snapshot=JSON.stringify(rows);let state=createVocabularyReview(rows);
  assert.equal(state.entries.length,2,'equal terms from different sources remain separate');
  assert.equal(vocabularyReviewCard(state).definition,null);
  assert.deepEqual(vocabularyReviewCard(state).context,['This evidence supports the claim.']);
  state=vocabularyReviewAction(state,{type:'reveal'});assert.equal(vocabularyReviewCard(state).definition,'证据');
  state=vocabularyReviewAction(state,{type:'next'});assert.equal(vocabularyReviewCard(state).definition,null);
  assert.deepEqual(vocabularyReviewCard(state).context,['We need more evidence.']);
  state=vocabularyReviewAction(state,{type:'show-all'});assert.equal(vocabularyReviewCard(state).definition,'依据');
  state=vocabularyReviewAction(state,{type:'previous'});assert.equal(vocabularyReviewCard(state).definition,'证据');
  state=vocabularyReviewAction(state,{type:'hide-all'});assert.equal(vocabularyReviewCard(state).definition,null);
  state=vocabularyReviewAction(state,{type:'context',value:false});assert.deepEqual(vocabularyReviewCard(state).context,[]);
  assert.equal(JSON.stringify(rows),snapshot,'revealing and hiding do not alter stored notes');
});

test('a term alone does not masquerade as a source sentence and missing definitions are not generated',()=>{
  const state=createVocabularyReview([note('empty',{kind:'vocabulary',quote:'evidence',content:'',segments:[{page:1,quote:'evidence'}]})]);
  const card=vocabularyReviewCard(vocabularyReviewAction(state,{type:'reveal'}));
  assert.equal(card.hasDefinition,false);assert.equal(card.definition,'');assert.deepEqual(card.context,[]);
  assert.equal(vocabularyReviewCard(createVocabularyReview([])),null);
});

test('vocabulary practice actions stay local and navigation clamps at both ends',()=>{
  const original=globalThis.fetch;globalThis.fetch=()=>{throw new Error('Review must not query any service');};
  try{
    let state=createVocabularyReview([note('term',{kind:'vocabulary',content:'saved definition'})]);
    for(const type of ['previous','next','reveal','show-all','hide-all'])state=vocabularyReviewAction(state,{type});
    assert.equal(state.index,0);assert.equal(vocabularyReviewCard(state).definition,null);
  }finally{globalThis.fetch=original;}
});

test('one non-repeated key reveals or moves once; editing controls keep their normal keys',()=>{
  const blank={closest:()=>null},input={closest:()=>({tagName:'INPUT'})};
  assert.equal(vocabularyKeyAction({key:' ',target:blank}),'reveal');
  assert.equal(vocabularyKeyAction({key:'ArrowRight',target:blank}),'next');
  assert.equal(vocabularyKeyAction({key:'ArrowLeft',target:blank}),'previous');
  assert.equal(vocabularyKeyAction({key:'ArrowRight',target:blank,repeat:true}),null);
  assert.equal(vocabularyKeyAction({key:' ',target:input}),null);
  assert.equal(vocabularyKeyAction({key:'ArrowRight',target:blank,isComposing:true}),null);
  assert.equal(vocabularyKeyAction({key:'ArrowRight',target:blank,ctrlKey:true}),null);
});
