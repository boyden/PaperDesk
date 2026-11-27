import test from 'node:test';
import assert from 'node:assert/strict';
import {createDiscoverSearch,initialDiscoverSearchState} from '../../web/src/library/discoverSearchState.js';

const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
function fixture(){
  let state=initialDiscoverSearchState();const calls=[],notifications=[],states=[];
  const model=createDiscoverSearch({request:(path,body)=>{const d=deferred();calls.push({path,body,...d});return d.promise;},onChange:next=>{state=next;states.push(next);},onError:error=>notifications.push(error.message)});
  return {model,calls,notifications,states,get state(){return state;}};
}
async function preview(f,query,token){const preparing=f.model.prepare(query);f.calls.at(-1).resolve({query,token});await preparing;}

test('idle, preview preparation, reviewed send and successful empty are distinct; each token is sent only once',async()=>{
  const f=fixture();assert.equal(f.state.status,'idle');await f.model.send();assert.equal(f.calls.length,0);
  const preparing=f.model.prepare('  sample query  ');assert.equal(f.state.status,'loading-preview');
  assert.deepEqual(f.calls[0].body,{query:'sample query'});assert.equal(f.calls[0].path,'/discover/preview');
  f.calls[0].resolve({query:'sample query',token:'first'});await preparing;
  assert.equal(f.state.status,'preview');assert.equal(f.calls.length,1,'preview does not submit externally');
  const sending=f.model.send();assert.equal(f.state.status,'loading-results');assert.equal(f.state.preview,null);
  await f.model.send();assert.equal(f.calls.length,2,'double click cannot consume the same token twice');
  assert.deepEqual(f.calls[1].body,{token:'first',approval:'Send'});
  f.calls[1].resolve([]);await sending;assert.equal(f.state.status,'success-empty');assert.deepEqual(f.state.rows,[]);
});

test('repeated 503/offline errors remain failure with submitted query after notification dismissal; retry prepares a fresh review',async()=>{
  const f=fixture();
  for(const [index,message] of ['Crossref temporarily unavailable (503)','Failed to fetch'].entries()){
    await preview(f,'original query','review-'+index);
    const sending=f.model.send();f.calls.at(-1).reject(new Error(message));await sending;
    assert.equal(f.state.status,'error');assert.equal(f.state.query,'original query');assert.equal(f.state.error,message);assert.deepEqual(f.state.rows,[]);
    f.notifications.length=0;
    assert.equal(f.state.error,message,'toast lifetime does not own the main failure');
    if(index===0){
      const before=f.calls.length,preparing=f.model.prepare(f.state.query);
      assert.equal(f.calls.length,before+1);assert.equal(f.calls.at(-1).path,'/discover/preview');
      f.calls.at(-1).resolve({query:'original query',token:'fresh'});await preparing;
      assert.equal(f.state.status,'preview');assert.equal(f.state.preview.token,'fresh');
      assert.equal(f.calls.filter(c=>c.path==='/discover/run').length,1,'retry does not reuse the consumed approval');
      f.model.cancelPreview();assert.equal(f.state.status,'idle');
    }
  }
});

test('a later failing query never shows successful rows from an earlier query',async()=>{
  const f=fixture();await preview(f,'first','one');const first=f.model.send();f.calls.at(-1).resolve([{title:'first result'}]);await first;
  assert.equal(f.state.status,'success');assert.equal(f.state.query,'first');assert.equal(f.state.rows.length,1);
  await preview(f,'second','two');assert.deepEqual(f.state.rows,[]);
  const second=f.model.send();f.calls.at(-1).reject(new Error('503'));await second;
  assert.equal(f.state.status,'error');assert.equal(f.state.query,'second');assert.deepEqual(f.state.rows,[]);
});

test('edits and concurrent searches isolate late previews, results and failures without another external request',async()=>{
  const f=fixture();const oldPreview=f.model.prepare('old');f.model.invalidate();await preview(f,'new','new-token');
  f.calls[0].resolve({query:'old',token:'old-token'});await oldPreview;assert.equal(f.state.preview.token,'new-token');
  const oldRun=f.model.send(),oldCall=f.calls.at(-1);f.model.invalidate();await preview(f,'latest','latest-token');
  const newRun=f.model.send();f.calls.at(-1).resolve([{title:'latest answer'}]);await newRun;
  oldCall.resolve([{title:'stale answer'}]);await oldRun;assert.equal(f.state.rows[0].title,'latest answer');
  const obsolete=f.model.prepare('obsolete'),obsoleteCall=f.calls.at(-1);f.model.invalidate();
  obsoleteCall.reject(new Error('old error'));await obsolete;assert.equal(f.state.status,'idle');assert.deepEqual(f.notifications,[]);
  assert.equal(f.calls.filter(call=>call.path==='/discover/run').length,2);
});

test('unmount drops pending state/notifications; effect remount accepts only a new generation',async()=>{
  const f=fixture(),old=f.model.prepare('old'),oldCall=f.calls.at(-1);f.model.dispose();f.model.activate();
  await preview(f,'after remount','new');oldCall.reject(new Error('unmounted'));await old;
  assert.equal(f.state.preview.token,'new');assert.deepEqual(f.notifications,[]);
  f.model.dispose();const before=f.calls.length;await f.model.prepare('disposed');await f.model.send();assert.equal(f.calls.length,before);
});
