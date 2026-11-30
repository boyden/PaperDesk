import test from 'node:test';
import assert from 'node:assert/strict';
import {paperPath,readPaperRoute,resolvePaperRoute,canonicalPaperPath} from '../../web/src/shared/paperRoutes.js';

const first = '0123456789abcdef0123456789abcdef';
const second = 'fedcba9876543210fedcba9876543210';
const route = path => readPaperRoute(new URL(path,'http://127.0.0.1:8421'));

test('distinct documents have stable, directly reopenable addresses',()=>{
  assert.notEqual(paperPath(first),paperPath(second));
  assert.deepEqual(route(paperPath(first)),{kind:'paper',id:first});
  assert.deepEqual(route(paperPath(second)),{kind:'paper',id:second});
  assert.deepEqual(route('/'),{kind:'library'});
  assert.deepEqual(route('/index.html'),{kind:'library'});
  assert.deepEqual(route(paperPath(first)+'/'),{kind:'paper',id:first});
});

test('note links retain the target page while invalid page parameters are ignored',()=>{
  assert.deepEqual(route(paperPath(first,3)),{kind:'paper',id:first,page:3});
  for(const page of ['-2','0','1.2','Infinity','2abc','9007199254740992']){
    assert.deepEqual(route(paperPath(first)+'?page='+page),{kind:'paper',id:first});
  }
});

test('invalid IDs and unrelated paths cannot open another document',()=>{
  for(const path of ['/papers/unknown','/papers/'+first+'/pdf','/api/library']){
    assert.deepEqual(route(path),{kind:'missing'});
  }
  assert.deepEqual(route('/papers/%2e%2e'),{kind:'library'}); // Browser URL normalization.
  for(const id of ['../settings','https://example.com','',first+'/pdf']) assert.throws(()=>paperPath(id));
});

test('only stable IDs are current addresses; retired short links cannot select a paper',()=>{
 const paper={id:first};assert.equal(paperPath(paper),'/papers/'+first);
 assert.equal(resolvePaperRoute([paper],route('/papers/kqmtva')),null);
 assert.equal(resolvePaperRoute([paper],route('/papers/'+first)),paper);
 assert.equal(canonicalPaperPath(paper,route('/papers/'+first+'?page=2'),'#example'),'/papers/'+first+'?page=2#example');
 for(const id of ['abcdef','abc12d','ABCDEF','abcde','abcdefg'])assert.throws(()=>paperPath(id));
});
