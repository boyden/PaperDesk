import test from 'node:test';
import assert from 'node:assert/strict';
import {canMoveNotePage,noteEditorDraft,noteEditorDirty,noteEditorValues,parseNoteTags,suggestedNoteTags} from '../../web/src/notes/noteEditorModel.js';
import {filterReviewNotes,reviewPreferences,reviewPage} from '../../web/src/notes/noteReviewModel.js';

const anchored={id:'original-note',paper_id:'same-paper',page:3,kind:'highlight',content:'My observation #方法',quote:'Original quotation',tags:['方法'],color:'yellow',rects:[[.1,.2,.3,.04]],segments:[{page:3,quote:'Original quotation',rects:[[.1,.2,.3,.04]]}],geometry:{},created:100};

test('editing updates only changed personal fields and never submits source or a replacement ID',()=>{
  const original=structuredClone(anchored),draft=noteEditorDraft(original);
  draft.content='Revised observation';draft.tags='Revised, revised, #Later';draft.color='pink';draft.page='12';
  const values=noteEditorValues(original,draft,20);
  assert.deepEqual(values,{content:'Revised observation',tags:['Revised','Later'],color:'pink'});
  assert.deepEqual(original,anchored);assert.equal(canMoveNotePage(original),false);
  assert.equal(noteEditorDirty(original,draft),true);
  assert.deepEqual(noteEditorValues(original,noteEditorDraft(original),20),{});
});

test('deleted independent tags do not reappear from unchanged body hashtags on another save',()=>{
  const draft=noteEditorDraft(anchored);draft.tags='';
  const values=noteEditorValues(anchored,draft,20);
  assert.deepEqual(values,{tags:[]});
  const saved={...anchored,...values},second=noteEditorDraft(saved);second.content+=' More text.';
  assert.deepEqual(noteEditorValues(saved,second,20),{content:'My observation #方法 More text.'});
  assert.equal(noteEditorDraft({page:1,content:'#方法',tags:[]}).tags,'','new suggestions are not silently selected');
  assert.deepEqual(suggestedNoteTags('Text #方法 #Method `#code` https://example.test/#hidden\n```\n# fenced\n```'),['方法','Method']);
});

test('existing free note outside an unknown page limit can edit text without moving',()=>{
  const note={id:'free',kind:'summary',page:12,content:'Text',tags:[],color:'blue',rects:[],segments:[],geometry:{}};
  assert.equal(canMoveNotePage(note),true);
  const draft=noteEditorDraft(note);draft.content='Changed';
  assert.deepEqual(noteEditorValues(note,draft),{content:'Changed'});
  draft.page='13';assert.throws(()=>noteEditorValues(note,draft),/总页数/);
  assert.deepEqual(noteEditorValues(note,draft,20),{content:'Changed',page:13});
  draft.page='21';assert.throws(()=>noteEditorValues(note,draft,20),/1–20/);
  draft.page='12.5';assert.throws(()=>noteEditorValues(note,draft,20),/整数/);
});

test('unknown pages preserve unknown provenance while allowing personal edits',()=>{
  const unknown={...anchored,page:0,rects:[],segments:[],quote:'',kind:'summary'};
  const draft=noteEditorDraft(unknown);draft.content='A clearer explanation';draft.tags='Changed';draft.page='1';
  assert.equal(canMoveNotePage(unknown),false);
  assert.deepEqual(noteEditorValues(unknown,draft,20),{content:'A clearer explanation',tags:['Changed']});
  const unlocated={page:0,kind:'excerpt',content:'Imported text',tags:[]};
  const fresh=noteEditorDraft(unlocated);
  assert.equal(fresh.kind,'summary');
  assert.deepEqual(noteEditorValues(unlocated,fresh),{content:'Imported text',tags:[],color:'yellow',kind:'summary',page:0});
});

test('source-only highlights may keep empty explanations but empty free notes cannot be saved',()=>{
  const draft=noteEditorDraft(anchored);draft.content='';
  assert.equal(noteEditorValues(anchored,draft,20).content,'');
  assert.throws(()=>noteEditorValues({page:1},noteEditorDraft({page:1}),3),/填写笔记/);
  assert.deepEqual(parseNoteTags('Research, research, #方法, 方法'),['Research','方法']);
  assert.throws(()=>noteEditorValues(anchored,{...draft,tags:'x'.repeat(61)},20),/60/);
});

test('saving out of a tag or color filter changes membership without changing the remaining context',()=>{
  const preferences=reviewPreferences({section:'notes',kind:'excerpt',tag:'方法',color:'yellow',group:'tags',order:'asc',size:20});
  assert.equal(filterReviewNotes([anchored],preferences).length,1);
  const updated={...anchored,tags:[],color:'pink'};
  assert.equal(filterReviewNotes([updated],preferences).length,0);
  assert.equal(preferences.tag,'方法');assert.equal(preferences.color,'yellow');
  assert.equal(reviewPage(Array.from({length:41},(_,id)=>({...anchored,id})),{page:2,size:20}).page,2);
});
