import test from 'node:test';
import assert from 'node:assert/strict';
import {createSettingsAutosave} from '../../web/src/settings/settingsAutosaveModel.js';
const copy=value=>structuredClone(value),tick=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
function windows(){
 let actual={target:'fr',provider:'original'},saved=null,revision=0,failRead=false,failWrite=false,wait=null;
 const writes=[],draftWrites=[];
 function store(){let seen=0;return {async load(){seen=revision;return copy(saved);},async write(value){if(seen!==revision)throw Object.assign(Error('draft409'),{status:409});saved=copy(value);draftWrites.push(copy(value));seen=++revision;},async clear(){if(seen!==revision)throw Object.assign(Error('draft409'),{status:409});saved=null;seen=++revision;}};}
 const make=()=>createSettingsAutosave({store:store(),read:async()=>{if(failRead)throw Error('settings503');return copy(actual);},fromSettings:copy,
  submission:(base,value)=>{const fields=['target','provider'].filter(key=>base[key]!==value[key]);return fields.length?{...Object.fromEntries(fields.map(k=>[k,value[k]])),expected_fields:Object.fromEntries(fields.map(k=>[k,base[k]]))}:{};},
  schedule:()=>0,cancel(){},async write(patch){writes.push(copy(patch));if(wait){const pending=wait;wait=null;await pending;}if(failWrite)throw Error('settings503');for(const [key,value] of Object.entries(patch.expected_fields))if(actual[key]!==value)throw Object.assign(Error('settings409'),{status:409});actual={...actual,...Object.fromEntries(Object.entries(patch).filter(([key])=>key!=='expected_fields'))};return copy(actual);}});
 return {a:make(),b:make(),actual:()=>actual,saved:()=>saved,writes,draftWrites,readFailure:v=>{failRead=v;},writeFailure:v=>{failWrite=v;},external:patch=>{actual={...actual,...patch};},draft:target=>{saved={baseline:copy(actual),draft:{...actual,target}};revision++;},delay:promise=>{wait=promise;}};
}
async function conflicting(){const f=windows();await Promise.all([f.a.load(),f.b.load()]);f.a.change({...f.a.snapshot().value,target:'ja'});await tick();f.b.change({...f.b.snapshot().value,target:'en'});assert.equal(await f.b.flush(),false);assert.equal(f.b.snapshot().conflict.kind,'draft');assert.equal(f.b.snapshot().conflict.actual.target,'ja');await f.a.flush();assert.equal(f.actual().target,'ja');assert.equal(f.saved(),null);return f;}

test('A07: one choice resolves the same ja/en pair across cleared draft and settings CAS',async()=>{
 const f=await conflicting();assert.equal(await f.b.useInput(),true);assert.equal(f.actual().target,'en');assert.equal(f.saved(),null);assert.equal(f.b.snapshot().conflict,null);
 assert.deepEqual(f.writes,[{target:'ja',expected_fields:{target:'fr'}},{target:'en',expected_fields:{target:'ja'}}]);
 assert.equal(f.a.snapshot().value.target,'ja','the other window input remains available');
});
test('a genuinely new saved value is shown before writing, then one new choice completes',async()=>{
 const f=await conflicting();f.external({target:'de'});const count=f.writes.length;
 assert.equal(await f.b.useInput(),false);assert.equal(f.writes.length,count);assert.equal(f.b.snapshot().conflict.actual.target,'de');assert.equal(f.b.snapshot().value.target,'en');
 assert.equal(await f.b.useInput(),true);assert.equal(f.actual().target,'en');assert.equal(f.writes.at(-1).expected_fields.target,'de');
});
test('a genuinely new pending input is retained until reviewed and does not repeat old saved-value confirmation',async()=>{
 const f=await conflicting();f.draft('es');const count=f.writes.length;
 assert.equal(await f.b.useInput(),false);assert.equal(f.saved().draft.target,'es');assert.equal(f.writes.length,count);assert.equal(f.b.snapshot().conflict.actual.target,'es');
 assert.equal(await f.b.useInput(),true);assert.equal(f.actual().target,'en');assert.equal(f.saved(),null);
});
test('the one confirmed field keeps an unrelated newer setting',async()=>{
 const f=await conflicting();f.external({provider:'new elsewhere'});assert.equal(await f.b.useInput(),true);
 assert.equal(f.actual().provider,'new elsewhere');assert.equal(f.b.snapshot().value.provider,'new elsewhere');assert.deepEqual(f.writes.at(-1),{target:'en',expected_fields:{target:'ja'}});
});
test('a failed reconciliation read keeps both visible inputs and makes no write',async()=>{
 const f=await conflicting();f.readFailure(true);const count=f.writes.length;assert.equal(await f.b.useInput(),false);assert.equal(f.writes.length,count);assert.equal(f.b.snapshot().value.target,'en');assert.equal(f.b.snapshot().conflict.actual.target,'ja');
 f.readFailure(false);assert.equal(await f.b.useInput(),true);assert.equal(f.actual().target,'en');
});
test('a failed write and later typing remain recoverable without losing a confirmed choice',async()=>{
 const f=await conflicting();f.writeFailure(true);assert.equal(await f.b.useInput(),false);assert.equal(f.saved().draft.target,'en');assert.equal(f.actual().target,'ja');
 f.b.change({...f.b.snapshot().value,target:'it'});f.writeFailure(false);assert.equal(await f.b.flush(),true);assert.equal(f.actual().target,'it');assert.equal(f.saved(),null);
});

test('a reviewed settings conflict compares the displayed form values, including redacted credential inputs',async()=>{
 let actual={name:'old',settings_revision:'r1'},draft=null,seen=0,revision=0,first=true;const writes=[];
 const store={async load(){seen=revision;return copy(draft);},async write(value){assert.equal(seen,revision);draft=copy(value);seen=++revision;},async clear(){assert.equal(seen,revision);draft=null;seen=++revision;}};
 const form=createSettingsAutosave({store,read:async()=>copy(actual),fromSettings:value=>({...value,api_key:value.api_key||'',clear_key:!!value.clear_key}),submission:(base,value)=>value.api_key?{api_key:value.api_key,expected_revision:base.settings_revision,expected_fields:{}}:{},schedule:()=>0,cancel(){},write:async body=>{writes.push(copy(body));if(first){first=false;actual={...actual,settings_revision:'r2'};throw Object.assign(Error('settings409'),{status:409});}assert.equal(body.expected_revision,actual.settings_revision);actual={...actual,settings_revision:'r3'};return copy(actual);}});
 await form.load();form.change({...form.snapshot().value,api_key:'new synthetic secret'});assert.equal(await form.flush(),false);
 assert.equal(await form.useInput(),true);assert.equal(form.snapshot().conflict,null);assert.equal(writes.length,2);assert.equal(writes.at(-1).expected_revision,'r2');
});

test('typing during the confirmed slow write saves the latest value under the same serialized writer',async()=>{
 const f=await conflicting();let release;f.delay(new Promise(resolve=>{release=resolve;}));const pending=f.b.useInput();await tick();
 f.b.change({...f.b.snapshot().value,target:'it'});release();assert.equal(await pending,true);assert.equal(f.actual().target,'it');assert.equal(f.saved(),null);
 assert.deepEqual(f.writes.slice(-2),[{target:'en',expected_fields:{target:'ja'}},{target:'it',expected_fields:{target:'en'}}]);assert.equal(f.a.snapshot().value.target,'ja');
});
