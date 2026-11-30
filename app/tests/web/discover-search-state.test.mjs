import test from 'node:test';
import assert from 'node:assert/strict';
import {createDiscoverSearch,initialDiscoverSearchState} from '../../web/src/library/discoverSearchState.js';

const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
function fixture(){
  let state=initialDiscoverSearchState();const calls=[],states=[];
  const model=createDiscoverSearch({request:(path,body)=>{const d=deferred();calls.push({path,body,...d});return d.promise;},onChange:next=>{state=next;states.push(next);}});
  return {model,calls,states,get state(){return state;}};
}
async function succeed(f,query,rows){const running=f.model.search(query);f.calls.at(-1).resolve(rows);await running;}

test('one explicit search submits only the frozen query once and true empty results remain distinct',async()=>{
  const f=fixture();assert.equal(f.state.status,'idle');await f.model.search(' ');assert.equal(f.calls.length,0);
  const running=f.model.search('  sample query  ');assert.equal(f.state.status,'loading');
  assert.deepEqual(f.calls[0].body,{query:'sample query'});assert.equal(f.calls[0].path,'/discover');
  await f.model.search('sample query');assert.equal(f.calls.length,1,'double click does not submit twice');
  assert.ok(!f.states.some(state=>state.status.includes('preview')));
  f.calls[0].resolve([]);await running;assert.equal(f.state.status,'success-empty');assert.deepEqual(f.state.rows,[]);
});

test('503/offline are persistent in-place failures; explicit retry sends the original query directly',async()=>{
  const f=fixture();
  for(const message of ['Crossref temporarily unavailable (503)','Failed to fetch']){
    const running=f.model.search('original query');f.calls.at(-1).reject(new Error(message));await running;
    assert.equal(f.state.status,'error');assert.equal(f.state.query,'original query');assert.equal(f.state.error,message);assert.deepEqual(f.state.rows,[]);
    assert.equal(f.state.status,'error','failure is not tied to a transient toast or reclassified as empty');
  }
  assert.equal(f.calls.length,2);assert.ok(f.calls.every(call=>call.path==='/discover'));
  const retry=f.model.search(f.state.query);f.calls.at(-1).resolve([{title:'recovered'}]);await retry;
  assert.equal(f.state.status,'success');assert.equal(f.state.rows[0].title,'recovered');
});

test('pending and failed queries retain old rows with their real owning query; success replaces them',async()=>{
  const f=fixture();await succeed(f,'first',[{title:'first result'}]);
  const second=f.model.search('second');assert.equal(f.state.query,'second');assert.equal(f.state.resultsQuery,'first');assert.equal(f.state.rows[0].title,'first result');
  f.calls.at(-1).reject(new Error('503'));await second;
  assert.equal(f.state.status,'error');assert.equal(f.state.query,'second');assert.equal(f.state.resultsQuery,'first');assert.equal(f.state.rows[0].title,'first result');
  await succeed(f,'second',[]);assert.equal(f.state.status,'success-empty');assert.equal(f.state.resultsQuery,'second');assert.deepEqual(f.state.rows,[]);
});

test('edits isolate late responses/failures and only a new click sends changed words',async()=>{
  const f=fixture();const old=f.model.search('old'),oldCall=f.calls[0];f.model.invalidate();assert.equal(f.calls.length,1);assert.equal(f.state.status,'idle');
  await succeed(f,'new',[{title:'new result'}]);oldCall.resolve([{title:'stale result'}]);await old;
  assert.equal(f.state.rows[0].title,'new result');assert.equal(f.state.resultsQuery,'new');
  const obsolete=f.model.search('obsolete'),obsoleteCall=f.calls.at(-1);f.model.invalidate();obsoleteCall.reject(new Error('old error'));await obsolete;
  assert.equal(f.state.status,'success');assert.equal(f.state.resultsQuery,'new');assert.equal(f.state.error,'');assert.equal(f.calls.length,3);
});

test('a newer submitted query wins out-of-order responses without replacing input-bound results',async()=>{
  const f=fixture(),first=f.model.search('one'),a=f.calls[0],second=f.model.search('two'),b=f.calls[1];
  b.resolve([{title:'two'}]);await second;a.resolve([{title:'one'}]);await first;
  assert.equal(f.state.query,'two');assert.equal(f.state.resultsQuery,'two');assert.equal(f.state.rows[0].title,'two');
});

test('unmount ignores pending completion and remount permits the same query again',async()=>{
  const f=fixture(),old=f.model.search('same'),oldCall=f.calls.at(-1);f.model.dispose();f.model.activate();
  const latest=f.model.search('same');assert.equal(f.calls.length,2);f.calls.at(-1).resolve([{title:'after remount'}]);await latest;
  oldCall.reject(new Error('unmounted'));await old;assert.equal(f.state.rows[0].title,'after remount');assert.equal(f.state.error,'');
  f.model.dispose();const before=f.calls.length;await f.model.search('disposed');assert.equal(f.calls.length,before);
});

test('malformed remote data is a retryable failure rather than a false empty/success result',async()=>{
  const f=fixture(),running=f.model.search('query');f.calls[0].resolve({items:[]});await running;
  assert.equal(f.state.status,'error');assert.equal(f.state.error,'搜索结果无法读取，请重试');
});
