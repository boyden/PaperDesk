import test from 'node:test';
import assert from 'node:assert/strict';
import {createPaperAutosave} from '../../web/src/shared/paperAutosave.js';
import {paperEditForm,paperEditSnapshot} from '../../web/src/shared/paperEditModel.js';
import React from 'react';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const clone=value=>structuredClone(value),tick=()=>new Promise(resolve=>setImmediate(resolve));
const paper={id:'paper',title:'Original title',authors:['A','B'],year:'2026',journal:'Original journal',doi:'',tags:['old'],folder_ids:['a'],status:'reading',importance:3,keywords:['stored'],affiliations:[],remarks:'',takeaway:''};
function fixture(){
  let latest=clone(paper),held=null;const writes=[],conflicts=[],saved=[];
  const store={load:async()=>clone(held),write:async value=>{held=clone(value);},clear:async()=>{held=null;}};
  const options={paper,store,delay:60000,load:async()=>clone(latest),save:async body=>{writes.push(clone(body));for(const [field,expected] of Object.entries(body.expected_fields))assert.deepEqual(paperEditSnapshot(latest)[field],expected);const {expected_fields,...patch}=body;latest={...latest,...patch};return clone(latest);},onConflict:value=>conflicts.push(value),onSaved:value=>saved.push(clone(value))};
  return {options,writes,conflicts,saved,get latest(){return latest;},set latest(value){latest=value;},get held(){return held;}};
}

test('full paper edit close retains latest text and serially updates the same paper without stale fields',async()=>{
  const f=fixture();let release;const gate=new Promise(resolve=>release=resolve),save=f.options.save;f.options.save=async body=>{await gate;return save(body);};
  const edit=createPaperAutosave(f.options);
  try{
    await edit.restore();edit.update({...edit.state().draft,title:'Edited title'});
    assert.equal(await edit.leave(),true);assert.equal(f.held.draft.title,'Edited title');
    edit.update({...edit.state().draft,title:'Latest title'});release();await edit.sync();
    assert.equal(f.latest.id,paper.id);assert.equal(f.latest.title,'Latest title');
    assert.ok(f.writes.every(body=>Object.keys(body).sort().join(',')==='expected_fields,title'));
    assert.deepEqual(f.latest.authors,paper.authors);assert.equal(f.held,null);
  }finally{edit.dispose();}
});

test('invalid full-form year survives close and reopen without replacing effective paper fields',async()=>{
  const f=fixture();let edit=createPaperAutosave(f.options);
  try{
    await edit.restore();edit.update({...edit.state().draft,year:'20'});assert.equal(await edit.leave(),true);await edit.sync();
    assert.equal(f.writes.length,0);assert.equal(f.latest.year,'2026');assert.equal(f.held.draft.year,'20');
    edit.dispose();edit=createPaperAutosave({...f.options,paper:f.latest});await edit.restore();assert.equal(edit.state().draft.year,'20');
    edit.update({...edit.state().draft,year:'2025'});assert.equal(await edit.sync(),true);assert.equal(f.latest.year,'2025');assert.equal(f.held,null);
  }finally{edit.dispose();}
});

test('same-field metadata conflict requires an explicit choice and preserves unrelated newer fields',async()=>{
  const f=fixture(),edit=createPaperAutosave(f.options);
  try{
    await edit.restore();edit.update({...edit.state().draft,title:'My title'});f.latest={...f.latest,title:'Other title',journal:'Other journal'};
    assert.equal(await edit.sync(),false);assert.equal(f.writes.length,0);assert.equal(f.conflicts.at(-1).conflicts[0].field,'title');assert.equal(f.held.draft.title,'My title');
    assert.equal(await edit.resolve({title:'draft'}),true);assert.equal(f.latest.title,'My title');assert.equal(f.latest.journal,'Other journal');assert.equal(f.writes[0].expected_fields.title,'Other title');
  }finally{edit.dispose();}
});

test('another edit after the conflict review is not silently overwritten by the prior choice',async()=>{
  const f=fixture(),edit=createPaperAutosave(f.options);
  try{
    await edit.restore();edit.update({...edit.state().draft,title:'My title'});f.latest={...f.latest,title:'Other title'};await edit.sync();
    f.latest={...f.latest,title:'Newer title'};assert.equal(await edit.resolve({title:'draft'}),false);
    assert.equal(f.writes.length,0);assert.equal(f.latest.title,'Newer title');assert.equal(f.conflicts.at(-1).conflicts[0].latest,'Newer title');
  }finally{edit.dispose();}
});

test('when private retention and domain save both fail the form cannot claim a safe close',async()=>{
  const f=fixture();f.options.store.write=async()=>{throw Error('Private storage unavailable');};f.options.save=async()=>{throw Error('Domain save unavailable');};
  const edit=createPaperAutosave(f.options);
  try{
    await edit.restore();edit.update({...edit.state().draft,title:'Keep this input'});assert.equal(await edit.leave(),false);
    assert.equal(edit.state().draft.title,'Keep this input');assert.equal(f.latest.title,paper.title);assert.ok(edit.state().error);
  }finally{edit.dispose();}
});

test('choosing latest metadata does not resubmit the discarded personal value',async()=>{
  const f=fixture(),edit=createPaperAutosave(f.options);
  try{
    await edit.restore();edit.update({...edit.state().draft,title:'My title',remarks:'Keep this text'});f.latest={...f.latest,title:'Other title'};await edit.sync();
    assert.equal(await edit.resolve({title:'latest'}),true);assert.deepEqual(f.writes,[{remarks:'Keep this text',expected_fields:{remarks:''}}]);assert.equal(f.latest.title,'Other title');
  }finally{edit.dispose();}
});

test('unknown patch reply retries by checking current metadata instead of rewriting confirmed same value',async()=>{
  const f=fixture(),save=f.options.save;let fail=true;f.options.save=async body=>{const result=await save(body);if(fail){fail=false;throw Error('Unknown reply');}return result;};
  const edit=createPaperAutosave(f.options);
  try{
    await edit.restore();edit.update({...edit.state().draft,remarks:'Retained edit'});assert.equal(await edit.sync(),false);assert.equal(f.held.draft.remarks,'Retained edit');
    assert.equal(await edit.sync(),true);assert.equal(f.writes.length,1);assert.equal(f.latest.remarks,'Retained edit');assert.equal(f.held,null);
  }finally{edit.dispose();}
});

test('composition input remains a private draft until composition ends',async()=>{
  const f=fixture(),edit=createPaperAutosave(f.options);
  try{
    await edit.restore();edit.composition(true);edit.update({...edit.state().draft,title:'输入'});assert.equal(await edit.leave(),true);await tick();assert.equal(f.writes.length,0);assert.equal(f.held.draft.title,'输入');
    edit.composition(false);await edit.sync();assert.equal(f.latest.title,'输入');
  }finally{edit.dispose();}
});

test('explicit keyword additions rebase only keywords while preserving unfinished ordinary edits',async()=>{
  const f=fixture(),edit=createPaperAutosave(f.options);
  try{
    await edit.restore();edit.update({...edit.state().draft,keywords:'stored\npersonal',remarks:'My explanation'});
    f.latest={...f.latest,keywords:['stored','queried']};edit.keywordsSaved(f.latest,['stored','queried'],['queried']);
    assert.equal(await edit.sync(),true);assert.deepEqual(f.latest.keywords,['stored','personal','queried']);assert.equal(f.latest.remarks,'My explanation');
    assert.deepEqual(f.writes[0].expected_fields.keywords,['stored','queried']);
  }finally{edit.dispose();}
});

test('metadata hook reopening another entry during a slow save shows the latest session and never rebases from stale props',async()=>{
  const output=await build({entryPoints:[fileURLToPath(new URL('../../web/src/shared/paperAutosave.js',import.meta.url))],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',logLevel:'silent'});
  const require=createRequire(new URL('../../package.json',import.meta.url));let activeHarness;
  const hooks={...React,useState(initial){const h=activeHarness,i=h.index++;h.slots[i]??={value:typeof initial==='function'?initial():initial};return [h.slots[i].value,next=>h.slots[i].value=typeof next==='function'?next(h.slots[i].value):next];},useRef(value){const h=activeHarness,i=h.index++;return h.slots[i]??={current:value};},useEffect(fn,deps){const h=activeHarness,i=h.index++,old=h.slots[i];if(!old||deps.some((v,n)=>v!==old.deps[n])){h.slots[i]={deps,cleanup:old?.cleanup};h.effects.push(()=>{old?.cleanup?.();h.slots[i].cleanup=fn();});}}};
  const module={exports:{}};Function('require','module','exports',output.outputFiles[0].text)(name=>name==='react'?hooks:require(name),module,module.exports);
  const f=fixture();let release;const gate=new Promise(resolve=>release=resolve),save=f.options.save;let first=true;
  const props={paper:f.latest,load:f.options.load,save:async body=>{if(first){first=false;await gate;}return save(body);}};
  const harness=()=>({index:0,slots:[],effects:[],value:null,render(){activeHarness=this;this.index=0;this.value=module.exports.usePaperAutosave(props);while(this.effects.length)this.effects.shift()();return this.value;},close(){for(const slot of this.slots)slot?.cleanup?.();}});
  const priorFetch=globalThis.fetch;let draft=null,revision=0;
  globalThis.fetch=async(_url,options)=>{
    if(options.method==='PUT'){const body=JSON.parse(options.body);assert.equal(body.expected_revision,revision);draft=body.value;revision++;}
    if(options.method==='DELETE'){assert.equal(JSON.parse(options.body).expected_revision,revision);draft=null;revision++;}
    return {ok:true,json:async()=>({value:clone(draft),revision})};
  };
  let firstEntry,secondEntry;
  try{
    firstEntry=harness();firstEntry.render();await tick();let view=firstEntry.render();assert.equal(view.ready,true);
    view.update({...view.form,title:'Latest unsynced title'});assert.equal(await view.leave(),true);firstEntry.close();
    secondEntry=harness();secondEntry.render();await tick();view=secondEntry.render();assert.equal(view.ready,true);assert.equal(view.form.title,'Latest unsynced title');
    release();await tick();await tick();view=secondEntry.render();view.update({...view.form,remarks:'After reopen'});await view.retry();
    assert.equal(f.latest.title,'Latest unsynced title');assert.equal(f.latest.remarks,'After reopen');assert.deepEqual(f.writes.at(-1),{remarks:'After reopen',expected_fields:{remarks:''}});
  }finally{release?.();firstEntry?.close();secondEntry?.close();globalThis.fetch=priorFetch;}
});
