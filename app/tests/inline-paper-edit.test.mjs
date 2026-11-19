import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {saveInlineFields,saveTagChange,nextTags} from '../web/src/library/inlinePaperEdit.js';
import {planPaperEdit,normalizeDoi,PaperEditValidationError} from '../web/src/shared/paperEditModel.js';

const require=createRequire(new URL('../package.json',import.meta.url));
const built=await build({entryPoints:[fileURLToPath(new URL('../web/src/library/InlineEdit.jsx',import.meta.url))],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent'});
const ui=(()=>{const module={exports:{}};Function('require','module','exports',built.outputFiles[0].text)(name=>name==='react'?React:require(name),module,module.exports);return module.exports;})();

const paper={id:'p1',title:'Old title',authors:['A'],year:'2020',journal:'J',doi:'',tags:['x'],folder_ids:[],status:'reading',importance:2,impact_factor:'',quartile:'',metric_year:''};
function server(initial){
  let stored={...initial};const patches=[];
  return {patches,get stored(){return stored;},set stored(value){stored=value;},
    load:async()=>({...stored}),
    save:async(_latest,submission)=>{
      for(const [field,expected] of Object.entries(submission.expected_fields)){
        const current=stored[field];
        if(JSON.stringify(Array.isArray(current)?[...current].sort():String(current??''))!==JSON.stringify(Array.isArray(expected)?[...expected].sort():String(expected??''))){const error=new Error('文献信息已变化');error.status=409;throw error;}
      }
      patches.push(submission);const {expected_fields:_e,...values}=submission;stored={...stored,...values};return {...stored};
    }};
}

test('a cell edit submits only its own field with the matching expected value', async () => {
  const api=server(paper);
  const result=await saveInlineFields({paper,values:{title:'New title'},load:api.load,save:api.save});
  assert.equal(result.status,'saved');
  assert.deepEqual(api.patches,[{title:'New title',expected_fields:{title:'Old title'}}]);
  assert.equal((await saveInlineFields({paper:api.stored,values:{title:'New title'},load:api.load,save:api.save})).status,'unchanged');
  assert.equal(api.patches.length,1);
});

test('another window changing a different field is kept; the same field is a conflict until resolved', async () => {
  const api=server({...paper,importance:5});
  await saveInlineFields({paper,values:{authors:['B']},load:api.load,save:api.save});
  assert.equal(api.stored.importance,5);
  api.stored={...api.stored,year:'2021'};
  const conflict=await saveInlineFields({paper,values:{year:'2022'},load:api.load,save:api.save});
  assert.equal(conflict.status,'conflict');
  assert.deepEqual(conflict.conflicts,[{field:'year',base:'2020',latest:'2021',draft:'2022'}]);
  assert.equal(api.stored.year,'2021','nothing silently overwritten');
  const mine=await saveInlineFields({paper,values:{year:'2022'},load:api.load,save:api.save,keepMine:conflict.latest});
  assert.equal(mine.status,'saved');assert.equal(api.stored.year,'2022');
});

test('shared validation: blank title, year range, metrics without year and DOI normalization', () => {
  const plan=draft=>planPaperEdit(paper,{...paper,...draft},paper);
  const errors=draft=>{try{plan(draft);return null;}catch(error){assert.ok(error instanceof PaperEditValidationError);return error.errors;}};
  assert.deepEqual(errors({title:'   '}),{title:'标题不能为空'});
  assert.ok(errors({year:'99'}).year);assert.ok(errors({year:'2020.5'}).year);assert.ok(errors({year:'10000'}).year);
  assert.equal(errors({year:''}),null);assert.equal(errors({year:'1999'}),null);
  assert.ok(errors({impact_factor:'4.1'}).metric_year,'IF without metric year is rejected, never auto-filled');
  assert.ok(errors({quartile:'Q1'}).metric_year);
  assert.ok(errors({impact_factor:'abc',metric_year:'2024'}).impact_factor);
  assert.equal(errors({impact_factor:'4.1',quartile:'Q1',metric_year:'2024'}),null);
  assert.deepEqual(plan({doi:'https://doi.org/10.1000/ABC'}).patch,{doi:'10.1000/ABC'});
  assert.equal(normalizeDoi('doi: 10.1/x'),'10.1/x');
  const stored={...paper,doi:'https://doi.org/10.9/old'};
  assert.deepEqual(planPaperEdit(stored,{...stored,remarks:'r'},stored).patch,{remarks:'r'},'saving another field never rewrites an old DOI');
  const legacy={...paper,year:'about 2001'};
  assert.deepEqual(planPaperEdit(legacy,{...legacy,authors:['Z']},legacy).patch,{authors:['Z']},'an old invalid year does not block other edits');
});

test('tags are added or removed on top of the latest set, case-insensitive duplicates are kept once, 30 is the limit', async () => {
  assert.deepEqual(nextTags(['Alpha'],{add:'alpha'}),['Alpha']);
  assert.deepEqual(nextTags(['a','b'],{remove:'a'}),['b']);
  assert.throws(()=>nextTags(Array.from({length:30},(_,i)=>'t'+i),{add:'new'}),/30/);
  assert.throws(()=>nextTags([],{add:'  '}),/请输入标签/);
  const api=server(paper);
  let first=true;const load=async()=>{if(first){first=false;const latest=await api.load();api.stored={...api.stored,tags:['x','from-other-window']};return latest;}return api.load();};
  const result=await saveTagChange({paper,add:'new',load,save:api.save});
  assert.equal(result.status,'saved');
  assert.deepEqual(api.stored.tags,['x','from-other-window','new'],'the 409 retry merges onto the newest tags');
  await saveTagChange({paper,remove:'x',load:api.load,save:api.save});
  assert.deepEqual(api.stored.tags,['from-other-window','new']);
  assert.equal((await saveTagChange({paper,add:'NEW',load:api.load,save:api.save})).status,'unchanged');
});

test('list entries are compact (12 px glyph) and revealed per row or per cell; the reader keeps 16 px', () => {
  const field=props=>renderToStaticMarkup(React.createElement(ui.InlineField,{value:'T',editLabel:'修改标题',onSave:async()=>({}),...props}));
  const title=field({reveal:'row',display:React.createElement('a',{href:'/papers/x'},'T')});
  assert.match(title,/href="\/papers\/x"/);assert.match(title,/aria-label="修改标题"/);assert.match(title,/inline-edit reveal-row/);assert.match(title,/width="12"/);
  assert.doesNotMatch(title,/reveal-always/,'the list title is no longer always shown');
  assert.match(field({}),/inline-edit reveal-cell/);
  const reader=field({readerTitle:true,display:React.createElement('strong',null,'T')});
  assert.match(reader,/reveal-always/);assert.match(reader,/width="16"/);
  const empty=renderToStaticMarkup(React.createElement(ui.InlineField,{value:'',editLabel:'修改作者',emptyLabel:'添加作者',onSave:async()=>({})}));
  assert.match(empty,/inline-edit-add/);assert.match(empty,/添加作者/);
  const metrics=renderToStaticMarkup(React.createElement(ui.MetricsEditor,{paper:{impact_factor:'',quartile:''},field:'impact_factor',onSave:async()=>({})}));
  assert.match(metrics,/inline-edit-add/);assert.match(metrics,/reveal-cell/);
});

test('empty metric columns hide by default but an explicit column choice wins and persists', () => {
  assert.deepEqual(ui.visibleColumns({},{quartileHasData:false,impactHasData:true}).quartile,false);
  assert.equal(ui.visibleColumns({quartile:true},{quartileHasData:false,impactHasData:false}).quartile,true);
  assert.equal(ui.visibleColumns({authors:false},{quartileHasData:true,impactHasData:true}).authors,false);
  let saved=null;ui.writeColumnPreference({setItem:(_key,value)=>{saved=value;}},{quartile:true});
  assert.deepEqual(ui.readColumnPreference({getItem:()=>saved}),{quartile:true});
  assert.deepEqual(ui.readColumnPreference({getItem:()=>'{"bogus":true,"year":"no"}'}),{});
  assert.deepEqual(ui.readColumnPreference({getItem:()=>{throw new Error('denied');}}),{});
});
