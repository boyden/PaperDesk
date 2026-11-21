import test from 'node:test';
import assert from 'node:assert/strict';
import {settingsEditSubmission} from '../../web/src/shared/settingsEditModel.js';
import {figureContext,resolveFigureContext} from '../../web/src/reader/figureContext.js';
import {validatePageInput} from '../../web/src/reader/readingControlModel.js';
import {planPaperEdit,paperEditSubmission} from '../../web/src/shared/paperEditModel.js';
import {noteEditSubmission} from '../../web/src/notes/noteEditSubmission.js';

test('settings edits omit untouched stale fields and compare only the fields actually changed',()=>{
  const baseline={translation_provider:'microsoft',translation_target:'zh',settings_revision:'r1'};
  assert.deepEqual(settingsEditSubmission(baseline,{...baseline,translation_target:'ja'},['translation_provider','translation_target']),{translation_target:'ja',expected_fields:{translation_target:'zh'}});
  assert.deepEqual(settingsEditSubmission(baseline,baseline,['translation_provider']),{});
});
test('credential writes use a revision and empty password input never clears stored credentials',()=>{
  assert.deepEqual(settingsEditSubmission({settings_revision:'r1'},{api_key:'',clear_key:false},[]),{});
  assert.deepEqual(settingsEditSubmission({settings_revision:'r1'},{api_key:'new'},[]),{api_key:'new',expected_revision:'r1'});
  assert.deepEqual(settingsEditSubmission({settings_revision:'r1'},{clear_translation_key:true},[]),{clear_translation_key:true,expected_revision:'r1'});
});
test('filtered figure navigation uses live IDs and cannot navigate into unrelated figures',()=>{
  const figures=[{id:'a',kind:'table',caption:'A'},{id:'b',kind:'image'},{id:'c',kind:'table',caption:'C'}];
  const context=figureContext(figures[0],figures,[figures[0],figures[2]]);
  const current=resolveFigureContext(context,[{...figures[0],caption:'A edited'},figures[1],figures[2]]);
  assert.deepEqual(current.items.map(f=>f.id),['a','c']);assert.equal(current.figure.caption,'A edited');assert.equal(current.index,0);
  const removed=resolveFigureContext(context,[figures[1],figures[2]]);assert.equal(removed.figure,null);assert.deepEqual(removed.items.map(f=>f.id),['c']);
});
test('anonymous screenshot crops remain snapshots without pretending to be a catalog object',()=>{
  const crop={page:3,rect:[.1,.2,.3,.4]};assert.deepEqual(resolveFigureContext(figureContext(crop,[]),[]),{figure:crop,items:[],index:-1});
});
test('invalid page entry is rejected instead of rounding or clamping to another location',()=>{
  for(const value of ['0','1.5','11','','abc',Infinity])assert.ok(validatePageInput(value,10).error);
  assert.deepEqual(validatePageInput(' 8 ',10),{page:8,error:''});
});
test('paper tags reject too many distinct values before submission and keep the full draft',()=>{
  const tags=Array.from({length:31},(_,i)=>'tag'+i),draft={title:'Paper',tags:tags.join(', ')};
  assert.throws(()=>planPaperEdit({title:'Paper',tags:[]},draft,{title:'Paper',tags:[]}),/30/);
  assert.equal(draft.tags.split(',').length,31);assert.throws(()=>paperEditSubmission({tags},{tags:[]}),/30/);
  assert.equal(planPaperEdit({tags:[]},{tags:[...tags.slice(0,30),'tag0']},{tags:[]}).patch.tags.length,30);
});
test('note edits submit only changed personal fields and their original values',()=>{
  const note={id:'note',content:'Original',tags:['method'],color:'yellow',page:3,quote:'Source'};
  assert.deepEqual(noteEditSubmission(note,{content:'Original',tags:['method','review'],quote:'Invented'}),{tags:['method','review'],expected_fields:{tags:['method']}});
  assert.deepEqual(noteEditSubmission(note,{content:'Updated'}),{content:'Updated',expected_fields:{content:'Original'}});
  assert.deepEqual(noteEditSubmission(note,{content:'Original'}),{});
  assert.equal(note.quote,'Source');
});
