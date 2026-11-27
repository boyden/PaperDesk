import test from 'node:test';
import assert from 'node:assert/strict';
import {createEditDraftStore} from '../../web/src/shared/editDrafts.js';
test('one private draft path serializes write/clear revisions and copies input before pending save',async()=>{
 let server={revision:0,value:null};const calls=[];
 const store=createEditDraftStore('note:test:one',{fetchImpl:async(url,request)=>{calls.push({url,...request});const body=request.body?JSON.parse(request.body):null;if(request.method!=='GET'){assert.equal(body.expected_revision,server.revision);server={revision:server.revision+1,value:request.method==='DELETE'?null:body.value};}return {ok:true,json:async()=>structuredClone(server)};}});
 const value={text:'first'};const a=store.write(value);value.text='mutated';const b=store.write({text:'second'});const c=store.clear();await Promise.all([a,b,c]);assert.deepEqual(calls.map(c=>c.method),['GET','PUT','PUT','DELETE']);assert.equal(JSON.parse(calls[1].body).value.text,'first');assert.ok(calls.slice(1).every(call=>call.keepalive===true));assert.deepEqual(server,{revision:3,value:null});assert.equal(await store.load(),null);
});
test('a stale draft conflict is visible and is never silently reloaded to overwrite another window',async()=>{
 const calls=[];const store=createEditDraftStore('settings-model',{fetchImpl:async(url,r)=>{calls.push(r.method);return r.method==='GET'?{ok:true,json:async()=>({value:{draft:'newer'},revision:4})}:{ok:false,status:409,json:async()=>({detail:'changed in another window'})};}});
 assert.deepEqual(await store.load(),{draft:'newer'});await assert.rejects(store.write({draft:'old'}),e=>e.status===409);assert.deepEqual(calls,['GET','PUT']);
});
