import test from 'node:test';
import assert from 'node:assert/strict';
import {createLibrarySearch} from '../../web/src/library/librarySearch.js';
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(){let state;const calls=[],timers=new Map();let token=0;const model=createLibrarySearch({search:(query,signal)=>{const d=deferred();calls.push({query,signal,...d});return d.promise;},onChange:value=>{state=value;},setTimer:fn=>{timers.set(++token,fn);return token;},clearTimer:id=>timers.delete(id)});return {model,calls,timers,get state(){return state;}};}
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
