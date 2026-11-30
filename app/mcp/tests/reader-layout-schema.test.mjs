import test from 'node:test';
import assert from 'node:assert/strict';
import {CATALOG} from '../catalog.mjs';
import {requestKey} from './requestKey.mjs';

test('reader width schema has minima and no former360/480 product caps',()=>{
  const schema=CATALOG.get('set_reader_layout').input;
  const base={request_id:requestKey('larger-reader-width'),reader_id:'a'.repeat(32),expected_context_revision:'context'};
  for(const patch of [{left_width:400,right_width:600},{left_width:1600},{right_width:1900}])assert.equal(schema.safeParse({...base,patch}).success,true);
  for(const patch of [{left_width:179},{right_width:279},{right_width:Infinity},{right_width:NaN},{left_width:true}])assert.equal(schema.safeParse({...base,patch}).success,false);
});
