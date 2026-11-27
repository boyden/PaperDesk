import test from 'node:test';
import assert from 'node:assert/strict';
import {readReaderZoom,writeReaderZoom} from '../../web/src/reader/readerZoomPreference.js';
test('manual 100 remains distinct from fit and paper preferences survive a new reader',()=>{
 const values=new Map(),storage={getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value)};
 writeReaderZoom(storage,'paper-a','manual',100);writeReaderZoom(storage,'paper-b','fit',144);
 assert.deepEqual(readReaderZoom(storage,'paper-a'),{mode:'manual',zoom:100});assert.deepEqual(readReaderZoom(storage,'paper-b'),{mode:'fit',zoom:100});
 const other=JSON.parse(JSON.stringify(Object.fromEntries(values)));assert.deepEqual(readReaderZoom({getItem:key=>other[key]},'paper-a'),{mode:'manual',zoom:100});
 assert.deepEqual(readReaderZoom({getItem:()=>'{"mode":"manual","zoom":999}'},'paper-a'),{mode:'fit',zoom:100});assert.equal(writeReaderZoom({setItem:()=>{throw Error('blocked');}},'a','manual',150),false);
});
