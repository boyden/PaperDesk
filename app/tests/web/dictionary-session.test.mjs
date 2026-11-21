import test from 'node:test';
import assert from 'node:assert/strict';
import {createDictionarySession} from '../../web/src/translation/dictionarySession.js';
function setup(){
  const jobs=[],states=[],successes=[],complete=[];
  const source={key:'word',page:2,quote:'intensity',segments:[{page:2,quote:'intensity',rects:[[.1,.2,.1,.02]]}]};
  const session=createDictionarySession({paperId:'paper',selection:source,request(){},onState:s=>states.push(s),onSourceSuccess:e=>successes.push(e),onComplete:r=>complete.push(r),start:options=>{const job={...options,cancelled:false,cancel(){this.cancelled=true;},read(){this.reads=(this.reads||0)+1;}};jobs.push(job);options.onState({status:'waiting'});return job;}});
  return {session,jobs,states,successes,complete,source};
}
test('only explicit source changes query; each uses the same immutable word and source, with independent tasks',()=>{
  const x=setup();assert.equal(x.jobs.length,0);x.session.select('microsoft');assert.equal(x.jobs.length,1);
  assert.equal(x.session.select('microsoft'),false);assert.equal(x.jobs.length,1);
  x.jobs[0].onState({status:'success',token:'B',content:'B result',provider:'B'});
  x.session.select('youdao_dict');assert.equal(x.jobs.length,2);assert.equal(x.jobs[0].cancelled,true);
  for(const j of x.jobs){assert.equal(j.selection,x.source);assert.equal(j.mode,'dictionary');assert.equal(j.paperId,'paper');}
  assert.equal(x.states.at(-1).content,'B result');assert.equal(x.states.at(-1).lookupEngine,'youdao_dict');assert.equal(x.states.at(-1).resultEngine,'microsoft');assert.equal(x.session.busy,true);
  x.jobs[1].onState({status:'success',token:'C',content:'C result',provider:'C'});
  assert.deepEqual(x.successes,['youdao_dict']);assert.equal(x.states.at(-1).token,'C');assert.equal(x.states.at(-1).resultEngine,'youdao_dict');
});
test('failed switch restores the actual successful source; explicit retry alone makes another request',()=>{
  const x=setup();x.session.select('microsoft');x.jobs[0].onState({status:'success',token:'B',content:'B result',provider:'B'});
  x.session.select('youdao_dict');x.jobs[1].onState({status:'error',error:'unavailable',recoverable:true});
  const state=x.states.at(-1);assert.equal(state.lookupEngine,'microsoft');assert.equal(state.resultEngine,'microsoft');assert.equal(state.provider,'B');assert.equal(state.token,'B');assert.equal(state.switchError.engine,'youdao_dict');assert.deepEqual(x.successes,[]);
  x.session.read();assert.equal(x.jobs[1].reads,1);assert.equal(x.jobs.length,2);
  x.session.retry();assert.equal(x.jobs.length,3);assert.equal(x.jobs[2].engine,'youdao_dict');
});
test('a slow cancelled query never overwrites newer results or reports a successful source',()=>{
  const x=setup();x.session.select('microsoft');x.session.select('youdao_dict');
  x.jobs[1].onState({status:'success',token:'new',content:'new result'});const count=x.states.length;
  x.jobs[0].onState({status:'success',token:'late',content:'late'});x.jobs[0].onComplete({token:'late'});
  assert.equal(x.states.length,count);assert.deepEqual(x.successes,['youdao_dict']);assert.equal(x.complete.length,0);
  x.session.cancel();x.jobs[1].onState({status:'success',token:'closed'});assert.equal(x.states.length,count);
});
test('a first failure cannot invent a fallback result and selecting the same source is still a no-op',()=>{
  const x=setup();x.session.select('youdao_dict');x.jobs[0].onState({status:'error',error:'empty'});
  assert.equal(x.states.at(-1).content,undefined);assert.equal(x.states.at(-1).lookupEngine,'youdao_dict');
  assert.equal(x.session.select('youdao_dict'),false);x.session.retry();assert.equal(x.jobs.length,2);
});
