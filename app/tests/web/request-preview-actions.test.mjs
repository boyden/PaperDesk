import test from 'node:test';
import assert from 'node:assert/strict';
import {dictionarySections,hasReadableReview,runReviewedRequest,runDictionaryLookup} from '../../web/src/shared/requestPreviewActions.js';

const preview=(remote=true)=>({token:'single-use-token',engine:'translation',remote,review:{complete:true,sections:[{label:'查询的文字',text:'evidence',images:[]}]}});

test('a remote translation cannot submit without a visible complete review and an explicit Send',async()=>{
  const calls=[],send=async(...args)=>{calls.push(args);return {content:'actual response'};};
  await assert.rejects(runReviewedRequest(preview(),send),/Send/);
  assert.equal(calls.length,0);
  const missing=preview();delete missing.review;
  await assert.rejects(runReviewedRequest(missing,send,{approval:'Send'}),/完整内容/);
  assert.equal(calls.length,0);
  const result=await runReviewedRequest(preview(),send,{approval:'Send'});
  assert.equal(result.content,'actual response');
  assert.equal(calls.length,1);
  assert.equal(calls[0][0],'/translation/run');
  assert.deepEqual(calls[0][1],{token:'single-use-token',approval:'Send'});
});

test('a local preview runs without the remote confirmation and forwards cancellation',async()=>{
  const controller=new AbortController(),local=preview(false);local.engine='ai';local.mode='translate_full';let actual;
  await runReviewedRequest(local,async(...args)=>{actual=args;return {};},{signal:controller.signal});
  assert.equal(actual[0],'/ai/run');assert.equal(actual[1].approval,'');assert.equal(actual[2],controller.signal);
});

test('readable review must include every section as text rather than a hidden JSON payload',()=>{
  assert.equal(hasReadableReview(preview()),true);
  const invalid=preview();invalid.review.sections=[{label:'Hidden data',payload:{text:'not shown'}}];
  assert.equal(hasReadableReview(invalid),false);
  invalid.review.sections=[{text:'This request has an unpreviewable image',images:[{src:'https://example.org/unseen-image.png'}]}];
  assert.equal(hasReadableReview(invalid),false);
  invalid.review.sections=[{text:'',images:[]}];
  assert.equal(hasReadableReview(invalid),false);
});

test('pronunciation is shown only when actually present; meanings retain source punctuation',()=>{
  assert.deepEqual(dictionarySections('英 /ˈevɪdəns/\n\n美 /ˈɛvɪdəns/\n\nn. 证据；依据'),{pronunciation:['英 /ˈevɪdəns/','美 /ˈɛvɪdəns/'],meanings:['n. 证据；依据'],wordForms:[]});
  assert.deepEqual(dictionarySections('n. 证据；依据'),{pronunciation:[],meanings:['n. 证据；依据'],wordForms:[]});
});

const dictionary=()=>({...preview(),mode:'dictionary',review:{complete:true,kind:'dictionary',query:'aligns',sections:[{text:'aligns',images:[]}]}});

test('the dictionary toolbar action queries directly without a second Send',async()=>{
  const calls=[],controller=new AbortController();
  await runDictionaryLookup(dictionary(),async(...args)=>{calls.push(args);return {content:'v. 对齐'};},{signal:controller.signal});
  assert.equal(calls.length,1);
  assert.deepEqual(calls[0],['/translation/run',{token:'single-use-token',action:'lookup'},controller.signal]);
});

test('dictionary action cannot be reused for translations, hidden content or long text',async()=>{
  let calls=0;const send=async()=>calls++;
  for(const invalid of [preview(),{...dictionary(),mode:'translate_full'}, {...dictionary(),review:{...dictionary().review,query:'word '.repeat(9)}}, {...dictionary(),review:null}]){
    await assert.rejects(runDictionaryLookup(invalid,send),/单词或短语/);
  }
  assert.equal(calls,0);
});

test('dictionary retains generic IPA, every sense and separate word forms',()=>{
 assert.deepEqual(dictionarySections('音标 /test/\n\nn. 测试\n\nv. 检验\n\n词形变化：\n复数：tests\n过去式：tested'),{pronunciation:['音标 /test/'],meanings:['n. 测试','v. 检验'],wordForms:['复数：tests','过去式：tested']});
});

test('an absent or unknown preview engine cannot fall through to the model executor',async()=>{
  let calls=0;
  for(const engine of [undefined,'model','obsolete']){
    const invalid={...preview(false),engine};
    await assert.rejects(runReviewedRequest(invalid,async()=>{calls++;}),/完整内容/);
  }
  assert.equal(calls,0);
});
