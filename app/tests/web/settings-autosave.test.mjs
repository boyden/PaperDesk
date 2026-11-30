import test from 'node:test';
import assert from 'node:assert/strict';
import {createSettingsAutosave} from '../../web/src/settings/settingsAutosaveModel.js';

const clone=value=>structuredClone(value);
function fixture({saved=null,failRead=false,failWrite=false,failStatus=null,wait=null}={}){
  let current={name:'old',target:'zh',revision:1},draft=saved,reads=0;
  const writes=[],retained=[];
  const store={async load(){return clone(draft);},async write(value){draft=clone(value);retained.push(clone(value));},async clear(){draft=null;}};
  const form=createSettingsAutosave({store,read:async()=>{reads++;if(failRead){failRead=false;throw Error('synthetic read failure');}return clone(current);},
    fromSettings:clone,submission:(baseline,value)=>Object.fromEntries(['name','target'].filter(key=>baseline[key]!==value[key]).map(key=>[key,value[key]])),
    valid:value=>!!value.name.trim(),schedule:()=>0,cancel(){},
    async write(patch){writes.push(clone(patch));if(wait){const pending=wait;wait=null;await pending;}if(failWrite){const error=Error('synthetic conflict');error.status=failStatus;throw error;}current={...current,...patch,revision:current.revision+1};return clone(current);}});
  return {form,writes,retained,readCount:()=>reads,draft:()=>draft,current:()=>current,external:values=>{current={...current,...values};},allowWrites:()=>{failWrite=false;}};
}
test('first-load failure remains actionable and retry loads without writing anything',async()=>{
  const f=fixture({failRead:true});await f.form.load();assert.match(f.form.snapshot().loadError,/read failure/);assert.equal(f.form.snapshot().loaded,false);
  await f.form.load();assert.equal(f.form.snapshot().value.name,'old');assert.equal(f.readCount(),2);assert.equal(f.writes.length,0);assert.equal(f.retained.length,0);
});
test('incomplete settings are durable drafts; reopening restores them without replacing valid configuration',async()=>{
  const f=fixture();await f.form.load();f.form.change({...f.form.snapshot().value,name:''});await f.form.flush();
  assert.equal(f.writes.length,0);assert.equal(f.draft().draft.name,'');assert.equal(f.current().name,'old');
  const next=fixture({saved:f.draft()});await next.form.load();assert.equal(next.form.snapshot().value.name,'');
  next.form.change({...next.form.snapshot().value,name:'complete'});await next.form.flush();assert.deepEqual(next.writes,[{name:'complete'}]);assert.equal(next.draft(),null);
});
test('a slow reply cannot replace later input; requests serialize and keep other fields',async()=>{
  let release;const pending=new Promise(resolve=>{release=resolve;});const f=fixture({wait:pending});await f.form.load();
  f.form.change({...f.form.snapshot().value,name:'first'});const saving=f.form.flush();
  for(let n=0;n<8;n++)await Promise.resolve();
  f.form.change({...f.form.snapshot().value,name:'latest',target:'de'});release();await saving;
  assert.equal(f.current().name,'latest');assert.equal(f.current().target,'de');assert.equal(f.form.snapshot().value.name,'latest');
  assert.deepEqual(f.writes,[{name:'first'},{name:'latest',target:'de'}]);assert.equal(f.draft(),null);
});
test('write conflict preserves the latest input and durable draft; explicit retry never creates a new form identity',async()=>{
  const f=fixture({failWrite:true});await f.form.load();f.form.change({...f.form.snapshot().value,name:'held'});
  assert.equal(await f.form.flush(),false);assert.equal(f.form.snapshot().value.name,'held');assert.equal(f.draft().draft.name,'held');assert.match(f.form.snapshot().error,/conflict/);
  f.allowWrites();assert.equal(await f.form.flush(),true);assert.equal(f.current().name,'held');assert.equal(f.draft(),null);
});
test('composition retains input but only commits the final text after composition ends',async()=>{
  const f=fixture();await f.form.load();f.form.setComposing(true);f.form.change({...f.form.snapshot().value,name:'half'});await f.form.flush();
  assert.equal(f.writes.length,0);assert.equal(f.draft().draft.name,'half');
  f.form.change({...f.form.snapshot().value,name:'完整'});f.form.setComposing(false);await f.form.flush();assert.deepEqual(f.writes,[{name:'完整'}]);
});
test('an unchanged read/view does not create a draft or send a settings update',async()=>{
  const f=fixture();await f.form.load();await f.form.flush();assert.equal(f.retained.length,0);assert.equal(f.writes.length,0);
});

test('reopening a clean form refreshes external changes while unsynced input is never replaced',async()=>{
 const f=fixture();await f.form.load();f.external({name:'other-window'});await f.form.load();assert.equal(f.form.snapshot().value.name,'other-window');
 f.form.change({...f.form.snapshot().value,name:''});await f.form.flush();f.external({name:'server'});await f.form.load();assert.equal(f.form.snapshot().value.name,'');
});

test('a cross-window field conflict blocks automatic overwrite until the reviewed input is explicitly chosen',async()=>{
 const f=fixture({failWrite:true,failStatus:409});await f.form.load();f.external({name:'remote'});f.form.change({...f.form.snapshot().value,name:'local'});assert.equal(await f.form.flush(),false);
 assert.equal(f.form.snapshot().conflict.actual.name,'remote');assert.equal(f.form.snapshot().value.name,'local');const count=f.writes.length;
 f.allowWrites();assert.equal(await f.form.flush(),false);assert.equal(f.writes.length,count);assert.equal(f.current().name,'remote');
 assert.equal(await f.form.useInput(),true);assert.equal(f.current().name,'local');assert.equal(f.draft(),null);
});

function twoWindows(){
 let revision=0,draft=null,current={name:'old'},replaceOnClear=false;
 const calls=[];
 function store(){let seen=null;return {
   async load(){seen=revision;return clone(draft);},
   async write(value){if(seen!==revision){const error=Error('draft conflict');error.status=409;throw error;}draft=clone(value);seen=++revision;},
   async clear(){
     if(replaceOnClear){replaceOnClear=false;draft={baseline:clone(current),draft:{name:''}};revision++;}
     if(seen!==revision){const error=Error('draft conflict');error.status=409;throw error;}draft=null;seen=++revision;
   },
 };}
 const make=()=>createSettingsAutosave({store:store(),read:async()=>clone(current),fromSettings:clone,
   submission:(base,value)=>base.name===value.name?{}:{name:value.name,expected_fields:{name:base.name}},valid:value=>!!value.name,
   schedule:()=>0,cancel(){},write:async patch=>{calls.push(clone(patch));if(patch.expected_fields.name!==current.name){const error=Error('settings conflict');error.status=409;throw error;}current={name:patch.name};return clone(current);}});
 return {a:make(),b:make(),draft:()=>draft,current:()=>current,calls,conflictOnClear(){replaceOnClear=true;}};
}
test('two windows keep a conflicting private draft until a reviewed explicit choice, never automatically overwrite it',async()=>{
 const f=twoWindows();await Promise.all([f.a.load(),f.b.load()]);f.a.change({name:'window A'});
 for(let n=0;n<10;n++)await Promise.resolve();
 f.b.change({name:'window B'});await f.b.flush();assert.equal(f.b.snapshot().conflict.kind,'draft');assert.equal(f.draft().draft.name,'window A');
 f.b.change({name:'window B latest'});await f.b.flush();assert.equal(f.draft().draft.name,'window A');assert.equal(f.calls.length,0);
 assert.equal(await f.b.useInput(),true);assert.equal(f.current().name,'window B latest');assert.equal(f.draft(),null);
 await f.a.flush();assert.equal(f.current().name,'window B latest');assert.ok(f.a.snapshot().conflict,'the other writer cannot silently restore its stale setting');
});
test('a private draft clear conflict preserves the other pending input and can explicitly resume it',async()=>{
 const f=twoWindows();await f.a.load();f.a.change({name:'saved A'});f.conflictOnClear();assert.equal(await f.a.flush(),false);
 assert.equal(f.current().name,'saved A');assert.equal(f.a.snapshot().conflict.operation,'clear');assert.equal(f.draft().draft.name,'');
 const before=f.calls.length;assert.equal(await f.a.flush(),false);assert.equal(f.calls.length,before);assert.equal(f.draft().draft.name,'');
 assert.equal(await f.a.useStored(),true);assert.equal(f.a.snapshot().value.name,'');assert.equal(f.current().name,'saved A');assert.equal(f.draft().draft.name,'');
});


const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
function delayedReloads(){
 let current={name:'saved-D',target:'zh'},draft=null;
 const reads=[],writes=[],clears=[];
 const form=createSettingsAutosave({
  store:{async load(){return clone(draft);},async write(next){draft=clone(next);},async clear(){clears.push(clone(draft));draft=null;}},
  read(){const pending=deferred();reads.push(pending);return pending.promise;},fromSettings:clone,
  submission:(base,value)=>Object.fromEntries(['name','target'].filter(key=>base[key]!==value[key]).map(key=>[key,value[key]])),
  valid:value=>!!value.name.trim(),schedule:()=>0,cancel(){},
  async write(patch){writes.push(clone(patch));current={...current,...patch};return clone(current);}
 });
 return {form,reads,writes,clears,draft:()=>draft,current:()=>current};
}
test('a delayed clean focus read cannot replace or clear the fully persisted later invalid draft',async()=>{
 const f=delayedReloads();await f.form.load(f.current());const pending=f.form.load();
 f.form.change({name:'',target:'latest-B'});await f.form.flush();assert.equal(f.draft().draft.target,'latest-B');
 f.reads[0].resolve({name:'saved-D',target:'zh'});await pending;await f.form.flush();
 assert.deepEqual(f.form.snapshot().value,{name:'',target:'latest-B'});
 assert.deepEqual(f.draft().draft,{name:'',target:'latest-B'});assert.equal(f.writes.length,0);assert.equal(f.clears.length,0);
});
test('a failed obsolete focus read does not replace current draft state with a loading error',async()=>{
 const f=delayedReloads();await f.form.load(f.current());const pending=f.form.load();
 f.form.change({name:'',target:'latest-B'});await f.form.flush();f.reads[0].reject(Error('obsolete read503'));await pending;
 assert.equal(f.form.snapshot().loadError,'');assert.equal(f.form.snapshot().value.target,'latest-B');assert.equal(f.draft().draft.target,'latest-B');
});
for(const oldFails of [false,true])test(`new clean reload after a write ACK owns its success/error/finally while older read ${oldFails?'fails':'succeeds'}`,async()=>{
 const f=delayedReloads();await f.form.load(f.current());const old=f.form.load();
 f.form.change({name:'saved-B',target:'de'});await f.form.flush();assert.equal(f.current().name,'saved-B');assert.equal(f.draft(),null);
 const newer=f.form.load();assert.equal(f.reads.length,2,'a clean reload must not reuse the pre-edit read');
 if(oldFails)f.reads[0].reject(Error('obsolete read503'));else f.reads[0].resolve({name:'saved-D',target:'zh'});
 await old;assert.equal(f.form.snapshot().loading,true,'old finally cannot end the current reload');
 assert.equal(f.form.snapshot().value.name,'saved-B');assert.equal(f.form.snapshot().loadError,'');
 f.reads[1].resolve({name:'external-C',target:'en'});await newer;
 assert.deepEqual(f.form.snapshot().value,{name:'external-C',target:'en'});assert.equal(f.form.snapshot().loading,false);
});
test('unchanged concurrent focus reads coalesce and clean focus still applies a real external update',async()=>{
 const f=delayedReloads();await f.form.load(f.current());const one=f.form.load(),two=f.form.load();
 assert.equal(f.reads.length,1);f.reads[0].resolve({name:'external-D',target:'en'});await Promise.all([one,two]);
 assert.equal(f.form.snapshot().value.name,'external-D');assert.equal(f.form.snapshot().loading,false);assert.equal(f.writes.length,0);
});

test('an older read cannot erase a newer load failure, whose own retry remains usable',async()=>{
 const f=delayedReloads();await f.form.load(f.current());const old=f.form.load();
 f.form.change({name:'saved-B',target:'de'});await f.form.flush();const newer=f.form.load();
 f.reads[1].reject(Error('current read503'));await newer;
 f.reads[0].resolve({name:'saved-D',target:'zh'});await old;
 assert.match(f.form.snapshot().loadError,/current read503/);assert.equal(f.form.snapshot().value.name,'saved-B');
 const retry=f.form.load();assert.equal(f.reads.length,3);f.reads[2].resolve({name:'external-C',target:'en'});await retry;
 assert.equal(f.form.snapshot().value.name,'external-C');assert.equal(f.form.snapshot().loadError,'');
});

test('a newer successful reload remains applied after an older read fails',async()=>{
 const f=delayedReloads();await f.form.load(f.current());const old=f.form.load();
 f.form.change({name:'saved-B',target:'de'});await f.form.flush();const newer=f.form.load();
 f.reads[1].resolve({name:'external-C',target:'en'});await newer;f.reads[0].reject(Error('obsolete read503'));await old;
 assert.equal(f.form.snapshot().value.name,'external-C');assert.equal(f.form.snapshot().loadError,'');assert.equal(f.form.snapshot().loading,false);
});
