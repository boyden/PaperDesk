import test from 'node:test';
import assert from 'node:assert/strict';
import {paperEditSnapshot,paperEditForm,paperEditPatch,planPaperEdit,resolvePaperEdit,paperEditSubmission} from '../../web/src/shared/paperEditModel.js';

const paper={id:'paper-a',title:'Original',authors:['Author'],remarks:'Old note',tags:['method','review'],folder_ids:['a'],status:'reading',importance:2,note_count:0,page:3,read_offset:.5};

test('editing remarks submits only that field, excluding stale star and runtime position',()=>{
  const form=paperEditForm(paper);form.remarks='New note';
  assert.deepEqual(paperEditPatch(paper,form),{remarks:'New note'});
  const latest={...paper,note_count:5,page:9,read_offset:.9,status:'done'};
  assert.deepEqual(planPaperEdit(paper,form,latest),{patch:{remarks:'New note'},conflicts:[]});
});

test('tags and folder membership compare as sets and empty folder_ids does not restore legacy folder_id',()=>{
  const form=paperEditForm({...paper,folder_id:'old'});form.tags=' review，method, review ';form.folder_ids=['a'];
  assert.deepEqual(paperEditPatch(paper,form),{});
  form.tags='review';form.folder_ids=[];
  assert.deepEqual(paperEditPatch(paper,form),{tags:['review'],folder_ids:[]});
  assert.deepEqual(paperEditSnapshot({folder_id:'old',folder_ids:[]}).folder_ids,[]);
});

test('same-field conflicts preserve baseline, latest and draft without mutating input',()=>{
  const form={...paperEditForm(paper),title:'My title',tags:'method'};
  const latest={...paper,title:'Other title',tags:['review'],note_count:5};
  const plan=planPaperEdit(paper,form,latest);
  assert.deepEqual(plan.conflicts,[{field:'title',base:'Original',latest:'Other title',draft:'My title'},{field:'tags',base:['method','review'],latest:['review'],draft:['method']}]);
  assert.equal(form.title,'My title');assert.equal(latest.title,'Other title');
  assert.throws(()=>resolvePaperEdit(paper,form,latest,{}),/逐项选择/);
});

test('explicit conflict decisions rebase before another save and retain unrelated dirty fields',()=>{
  const form={...paperEditForm(paper),title:'My title',remarks:'My explanation'};
  const latest={...paper,title:'Other title',note_count:5,status:'done'};
  const resolved=resolvePaperEdit(paper,form,latest,{title:'latest'});
  assert.equal(resolved.form.title,'Other title');assert.equal(resolved.form.remarks,'My explanation');assert.equal(resolved.form.note_count,5);
  assert.deepEqual(paperEditPatch(resolved.baseline,resolved.form),{remarks:'My explanation'});
  const keep=resolvePaperEdit(paper,form,latest,{title:'draft'});
  assert.deepEqual(paperEditPatch(keep.baseline,keep.form),{title:'My title',remarks:'My explanation'});
  assert.equal(planPaperEdit(keep.baseline,keep.form,{...latest,title:'Third title'}).conflicts[0].latest,'Third title');
});

test('a concurrent writer who already saved the same value is not a conflict or repeated patch',()=>{
  const form={...paperEditForm(paper),title:'Same final value'};
  assert.deepEqual(planPaperEdit(paper,form,{...paper,title:'Same final value'}),{patch:{},conflicts:[]});
});

test('all editable metadata fields use one dirty rule, while unrecognized metadata is excluded',()=>{
  const form={...paperEditForm(paper),folder_ids:['b'],status:'done',importance:'4',year:'2025',metric_year:'2024',impact_factor:'8.2',quartile:'Q1',doi:'10.1/new',takeaway:'My reason\nSecond line',abstract:'Not an editor field'};
  assert.deepEqual(paperEditPatch(paper,form),{year:'2025',doi:'10.1/new',takeaway:'My reason\nSecond line',folder_ids:['b'],status:'done',importance:4,impact_factor:'8.2',quartile:'Q1',metric_year:'2024'});
});

test('atomic-save expectations cover exactly submitted dirty fields and use the reviewed latest baseline',()=>{
  const draft={...paperEditForm(paper),remarks:'My note',tags:'method'};
  const latest={...paper,note_count:5,page:8,read_offset:.8};
  const {patch,conflicts}=planPaperEdit(paper,draft,latest);
  assert.equal(conflicts.length,0);
  assert.deepEqual(paperEditSubmission(patch,latest),{remarks:'My note',tags:['method'],expected_fields:{remarks:'Old note',tags:['method','review']}});
  assert.throws(()=>paperEditSubmission({page:1},latest),/可编辑/);
});

test('status and importance quick actions bind only the value actually displayed to their conditional write',async()=>{
  const original={...paper,status:'unread',importance:2};
  assert.deepEqual(paperEditSubmission({status:'done'},original),{status:'done',expected_fields:{status:'unread'}});
  assert.deepEqual(paperEditSubmission({importance:5},original),{importance:5,expected_fields:{importance:2}});
  assert.equal(original.status,'unread');assert.equal(original.importance,2);
  const {readFileSync}=await import('node:fs');
  const shell=readFileSync(new URL('../../web/src/app/AppShell.jsx',import.meta.url),'utf8');
  assert.match(shell,/onStatus=\{\(p,status\)=>update\(p,paperEditSubmission\(\{status\},p\)\)\}/,'table status uses the rendered baseline');
  assert.match(shell,/onStatus=\{\(paper,status\)=>update\(paper,paperEditSubmission\(\{status\},paper\)\)\}/,'card status uses the same contract');
  assert.match(shell,/onImportance=\{\(p, importance\) => update\(p, paperEditSubmission\(\{importance\},p\)\)/,'rating never falls back to an unconditional patch');
});
