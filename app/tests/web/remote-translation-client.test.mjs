import test from 'node:test';
import assert from 'node:assert/strict';
import {runForegroundTranslation} from '../../web/src/translation/remoteTranslationClient.js';

test('one foreground owns every one-use capability; progress does not dispatch or reuse a token',async()=>{
  const calls=[],progress=[];
  const send=async(path,body)=>{calls.push([path,body]);return calls.length===1?{task_id:'task',dispatch_token:'second',completed:1,total:2}:{task_id:'task',completed:2,total:2};};
  const final=await runForegroundTranslation({task_id:'task',dispatch_token:'first'},send,{onProgress:r=>progress.push(r.completed)});
  assert.deepEqual(calls,[['/remote-translations/task/next',{dispatch_token:'first'}],['/remote-translations/task/next',{dispatch_token:'second'}]]);
  assert.deepEqual(progress,[1,2]);assert.equal(final.completed,2);
});

test('reader closes after page one: page two is never sent even if its capability was returned',async()=>{
  const controller=new AbortController(),calls=[];
  const send=async(path,body)=>{calls.push([path,body]);if(path.endsWith('/next')){controller.abort();return {task_id:'task',dispatch_token:'second',completed:1,total:3};}return {task_id:'task',status:'paused'};};
  await assert.rejects(runForegroundTranslation({task_id:'task',dispatch_token:'first'},send,{signal:controller.signal}),{name:'AbortError'});
  assert.deepEqual(calls.map(([path])=>path),['/remote-translations/task/next','/remote-translations/task/pause']);
  assert.equal(calls.filter(([,body])=>body.dispatch_token==='second').length,0);
});

test('new reader receives paused GET status with no capability and cannot resume implicitly',async()=>{
  let calls=0;
  const status={task_id:'task',status:'paused',completed:1,total:3};
  assert.equal(await runForegroundTranslation(status,async()=>{calls++;}),status);
  assert.equal(calls,0);
});

test('a failed network step pauses and propagates the error, without replaying a possibly sent unit',async()=>{
  const calls=[];
  await assert.rejects(runForegroundTranslation({task_id:'task',dispatch_token:'one'},async(path)=>{calls.push(path);if(path.endsWith('/next'))throw Error('connection lost');return {}; }),/connection lost/);
  assert.deepEqual(calls,['/remote-translations/task/next','/remote-translations/task/pause']);
});
