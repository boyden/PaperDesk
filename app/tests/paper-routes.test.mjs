import test from 'node:test';
import assert from 'node:assert/strict';
import {paperPath,readPaperRoute,resolvePaperRoute,canonicalPaperPath,isPlainLinkClick} from '../web/src/paperRoutes.js';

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

test('normal links use app navigation; modifier and middle clicks keep native new-tab behavior',()=>{
  const plain={button:0,defaultPrevented:false};
  assert.equal(isPlainLinkClick(plain),true);
  for(const key of ['metaKey','ctrlKey','shiftKey','altKey','defaultPrevented']) assert.equal(isPlainLinkClick({...plain,[key]:true}),false);
  assert.equal(isPlainLinkClick({...plain,button:1}),false);
});

test('six lowercase letters are used for links and both old and short links resolve the same paper',()=>{
  const paper={id:first,short_id:'kqmtva'},papers=[paper,{id:second,short_id:'abcdef'}];
  assert.equal(paperPath(paper),'/papers/kqmtva');
  assert.equal(paperPath(paper,3),'/papers/kqmtva?page=3');
  assert.equal(resolvePaperRoute(papers,route('/papers/kqmtva')),paper);
  assert.equal(resolvePaperRoute(papers,route('/papers/'+first)),paper);
  assert.equal(resolvePaperRoute(papers,route('/papers/zzzzzz')),null);
  assert.equal(canonicalPaperPath(paper,route('/papers/'+first+'?page=2'),'#example'),'/papers/kqmtva?page=2#example');
  for(const id of ['abc12d','ABCDEF','abcde','abcdefg']) assert.throws(()=>paperPath(id));
});
