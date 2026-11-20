import test from 'node:test';
import assert from 'node:assert/strict';
import {presentReaderDetails,readerFolderNames} from '../web/src/reader/readerDetailsModel.js';

test('reader summary hides only empty fields while keeping zero and user values',()=>{
  assert.deepEqual(presentReaderDetails({title:'Paper',year:'',doi:null,score:0,notes:'  ',status:'Reading'}),[['title','Paper'],['score',0],['status','Reading']]);
});

test('folder details use paths and never display internal identifiers',()=>{
  const folders=[{id:'parent',name:'研究',parent_id:null},{id:'child',name:'病理',parent_id:'parent'}];
  assert.equal(readerFolderNames(['child','missing'],folders,'暂不可用'),'研究 / 病理、暂不可用');
  assert.equal(readerFolderNames(['child'],[],'暂不可用'),'暂不可用');
  assert.equal(readerFolderNames([],folders,'暂不可用'),'');
});
