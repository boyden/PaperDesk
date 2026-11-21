import test from 'node:test';
import assert from 'node:assert/strict';
import {routeMetadata} from '../../web/src/app/routeMetadata.js';

test('a warm open refreshes one paper from the server without waiting for the library',async()=>{
  const cached={id:'a'.repeat(32),short_id:'abcdef',page:8},calls=[];
  const current=await routeMetadata({kind:'paper',id:'abcdef',page:3},async path=>{calls.push(path);return {id:cached.id,opening_position:{initial_page:3,initial_offset:0}};});
  assert.equal(current.opening_position.initial_page,3);assert.deepEqual(calls,['/papers/abcdef?page=3']);
});
test('a cold deep link fetches just one paper and preserves lookup errors',async()=>{
  const requested=[];
  assert.deepEqual(await routeMetadata({kind:'paper',id:'abcdef'},async path=>{requested.push(path);return {id:'local'};}),{id:'local'});
  assert.deepEqual(requested,['/papers/abcdef']);
  await assert.rejects(routeMetadata({kind:'paper',id:'abcdef'},async()=>{throw Error('missing');}),/missing/);
  assert.equal(routeMetadata({kind:'library'},()=>assert.fail('unexpected request')),null);
});
