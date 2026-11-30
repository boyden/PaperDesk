import test from 'node:test';
import assert from 'node:assert/strict';
import {createLibrarySearch} from '../../web/src/library/librarySearch.js';
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(){let state;const calls=[],timers=new Map(),updates=[],delays=[];let token=0;const model=createLibrarySearch({search:(query,signal)=>{const d=deferred();calls.push({query,signal,...d});return d.promise;},onChange:value=>{state=value;updates.push(value);},setTimer:(fn,delay)=>{delays.push(delay);timers.set(++token,fn);return token;},clearTimer:id=>timers.delete(id)});return {model,calls,timers,updates,delays,get state(){return state;}};}
test('query B immediately discards A full-text matches, late transports and failures never reinstall them',async()=>{
 const f=fixture();const a=f.model.submit('alpha');await tick();f.calls[0].resolve(['only-alpha']);await a;assert.deepEqual(f.state.matches,['only-alpha']);
 f.model.setQuery('beta');assert.deepEqual(f.state.matches,[]);assert.equal(f.state.query,'beta');assert.equal(f.state.status,'loading');
 const b=f.model.submit('beta');await tick();assert.equal(f.timers.size,0);f.calls[1].reject(new Error('503 synthetic'));await b;assert.equal(f.state.status,'error');assert.deepEqual(f.state.matches,[]);
 const retry=f.model.retry();await tick();f.calls[2].resolve(['only-beta']);await retry;assert.deepEqual(f.state.matches,['only-beta']);
 const slow=f.model.submit('slow');await tick();f.model.setQuery('');f.calls[3].resolve(['old']);await slow;assert.equal(f.state.status,'idle');assert.deepEqual(f.state.matches,[]);
});
test('Enter bypasses one debounce, repeated Enter shares the in-flight call, disposal rejects late updates',async()=>{
 const f=fixture();f.model.setQuery('beta');assert.equal(f.timers.size,1);const a=f.model.submit('beta'),b=f.model.submit('beta');await tick();assert.equal(f.calls.length,1);assert.equal(f.timers.size,0);
 f.calls[0].resolve([]);await Promise.all([a,b]);assert.equal(f.state.status,'ready');const pending=f.model.submit('gamma');await tick();const state=f.state;f.model.dispose();f.calls[1].resolve(['gamma']);await pending;assert.equal(f.state,state);assert.equal(f.calls[1].signal.aborted,true);
});

test('late old success and finally cannot replace B or release its in-flight Enter dedupe',async()=>{
 const f=fixture();const a=f.model.submit('alpha');await tick();const b=f.model.submit('beta');await tick();
 assert.equal(f.calls[0].signal.aborted,true);assert.equal(f.calls.length,2);
 f.calls[0].resolve(['stale-alpha']);await a;
 assert.equal(f.state.query,'beta');assert.equal(f.state.status,'loading');assert.deepEqual(f.state.matches,[]);
 assert.equal(f.model.submit('beta'),b);await tick();assert.equal(f.calls.length,2);
 f.calls[1].resolve(['only-beta']);await b;
 assert.deepEqual(f.state.matches,['only-beta']);assert.equal(f.state.query,'beta');
});

test('late old failure and finally cannot overwrite ready B or trigger another request',async()=>{
 const f=fixture();const a=f.model.submit('alpha');await tick();const b=f.model.submit('beta');await tick();
 f.calls[1].resolve(['only-beta']);await b;const ready=f.state,updateCount=f.updates.length;
 f.calls[0].reject(new Error('old alpha failed'));await a;
 assert.equal(f.state,ready);assert.equal(f.updates.length,updateCount);await f.model.submit('beta');assert.equal(f.calls.length,2);
});

test('queued cancelled debounce cannot dispatch or erase the newest timer',async()=>{
 const f=fixture();f.model.setQuery('alpha');const oldCallback=[...f.timers.values()][0];
 f.model.setQuery('beta');assert.deepEqual(f.delays,[250,250]);oldCallback();await tick();
 assert.equal(f.calls.length,0);assert.equal(f.timers.size,1);assert.equal(f.state.query,'beta');
 const b=f.model.submit('beta');await tick();assert.equal(f.timers.size,0);assert.equal(f.calls.length,1);assert.equal(f.calls[0].query,'beta');
 f.calls[0].resolve(['beta']);await b;
});

test('query superseded before transport dispatch never calls the cancelled search',async()=>{
 const f=fixture();const a=f.model.submit('alpha'),b=f.model.submit('beta');await tick();
 assert.equal(f.calls.length,1);assert.equal(f.calls[0].query,'beta');f.calls[0].resolve(['beta']);await Promise.all([a,b]);
 assert.equal(f.state.query,'beta');assert.deepEqual(f.state.matches,['beta']);
});

test('clear and dispose prevent queued callbacks, late errors and future submissions from publishing',async()=>{
 const f=fixture();f.model.setQuery('alpha');const stale=[...f.timers.values()][0];f.model.setQuery('');const cleared=f.state,updates=f.updates.length;
 stale();await tick();assert.equal(f.calls.length,0);assert.equal(f.state,cleared);assert.equal(f.updates.length,updates);
 const pending=f.model.submit('beta');await tick();f.model.setQuery('');f.calls[0].reject(new Error('late beta'));await pending;
 assert.equal(f.state.status,'idle');assert.equal(f.state.query,'');assert.deepEqual(f.state.matches,[]);
 f.model.setQuery('gamma');const disposedCallback=[...f.timers.values()][0];const beforeDispose=f.state,beforeCount=f.updates.length;
 f.model.dispose();disposedCallback();await Promise.all([f.model.submit('delta'),f.model.retry()]);await tick();
 assert.equal(f.calls.length,1);assert.equal(f.state,beforeDispose);assert.equal(f.updates.length,beforeCount);assert.equal(f.timers.size,0);
});

test('error retains the original envelope and Enter retry executes latest query only once',async()=>{
 const f=fixture();const failed=f.model.submit('first');await tick();
 const error=Object.assign(new Error('localized presentation'),{rawMessage:'网络连接失败，请重试。',status:503});
 f.calls[0].reject(error);await failed;assert.equal(f.state.error,error);assert.equal(f.state.error.rawMessage,'网络连接失败，请重试。');assert.equal(f.state.error.status,503);
 f.model.setQuery('latest');const retried=f.model.retry(),entered=f.model.submit('latest');assert.equal(retried,entered);await tick();
 assert.equal(f.calls.length,2);assert.equal(f.calls[1].query,'latest');assert.equal(f.state.error,'');
 f.calls[1].resolve(['latest']);await Promise.all([retried,entered]);await f.model.submit('latest');assert.equal(f.calls.length,2);
});

test('a long complete Unicode query survives debounce, Enter and retry without truncation or duplicate fetch',async()=>{
 const f=fixture();const text=('ab中文🧬'.repeat(3000))+' final-DOI-10.1234/end';f.model.setQuery('  '+text+'  ');
 assert.equal(f.state.query,text);const sent=f.model.submit(text),duplicate=f.model.submit(text);await tick();assert.equal(f.calls.length,1);assert.equal(f.calls[0].query,text);
 f.calls[0].reject(new Error('temporary'));await Promise.all([sent,duplicate]);const retry=f.model.retry();await tick();assert.equal(f.calls.length,2);assert.equal(f.calls[1].query,text);
 f.calls[1].resolve([]);await retry;assert.equal(f.state.status,'ready');assert.deepEqual(f.state.matches,[]);
});
