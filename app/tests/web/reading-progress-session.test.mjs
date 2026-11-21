import test from 'node:test';
import assert from 'node:assert/strict';
import {createReadingProgressSession} from '../../web/src/reader/readingProgressSession.js';
const settle=()=>new Promise(resolve=>setImmediate(resolve));
function fakeClock(){
 let now=0,next=0;const jobs=new Map();
 return {schedule(fn,delay){const id=++next;jobs.set(id,{fn,at:now+delay});return id;},cancelSchedule(id){jobs.delete(id);},get now(){return now;},get pending(){return jobs.size;},
  async tick(ms){const until=now+ms;let turns=0;for(;;){const first=[...jobs].filter(([,job])=>job.at<=until).sort((a,b)=>a[1].at-b[1].at||a[0]-b[0])[0];if(!first)break;assert.ok(++turns<1000,'timer must not spin');now=first[1].at;jobs.delete(first[0]);first[1].fn();await settle();}now=until;await settle();}};
}
function fixture(overrides={}){let at={page:1,fraction:0};const clock=fakeClock(),writes=[],errors=[];const session=createReadingProgressSession({position:()=>at,write:async body=>{writes.push(body);return body;},onError:e=>errors.push(e),schedule:clock.schedule,cancelSchedule:clock.cancelSchedule,...overrides});return {session,writes,errors,clock,at:value=>{at=value;},fire:()=>clock.tick(500)};}
test('opening, layout changes, idle, closing and unknown events never save position or time',async()=>{
 const x=fixture();x.at({page:1,fraction:0});x.session.queue();assert.equal(x.session.activity('ready'),false);assert.equal(x.session.activity('zoom'),false);await x.session.flush();assert.equal(x.writes.length,0);assert.equal(x.session.pendingSnapshot(),null);
});
test('user intent is saved after the browser updates position, not the initial wheel snapshot',async()=>{
 const x=fixture();x.session.activity('scroll');x.at({page:8,fraction:.5});await x.fire();assert.deepEqual(x.writes,[{page:8,read_offset:.5,interaction:'scroll'}]);assert.equal(x.session.dirty,false);await x.session.flush();assert.equal(x.writes.length,1);
});
test('initializing viewer position never becomes a fake page one write',async()=>{
 const x=fixture();x.at(null);x.session.activity('navigate');await x.session.flush();assert.equal(x.writes.length,0);assert.equal(x.session.dirty,true);x.at({page:3,fraction:0});x.session.queue();await x.fire();assert.equal(x.writes[0].page,3);
});
test('writes serialize while a newer interaction keeps its own position and intent',async()=>{
 let release;const calls=[];const x=fixture({write:body=>{calls.push(body);return calls.length===1?new Promise(r=>{release=r;}):Promise.resolve(body);}});
 x.session.activity('selection');x.at({page:2,fraction:.2});const first=x.session.flush();await Promise.resolve();x.session.activity('resume');x.at({page:8,fraction:.4});const closing=x.session.flush();assert.equal(calls.length,1);release({});await first;await closing;assert.deepEqual(calls.map(x=>[x.page,x.interaction]),[[2,'selection'],[8,'resume']]);
});
test('a failed save stays dirty but does not retry without an explicit flush or new reading activity',async()=>{
 let fail=true,count=0;const x=fixture({write:async()=>{count++;if(fail)throw Error('offline');return {};}});x.session.activity('annotation');await assert.rejects(x.session.flush(),/offline/);assert.equal(count,1);assert.equal(x.session.dirty,true);assert.ok(x.session.pendingSnapshot());fail=false;await x.session.flush();assert.equal(count,2);assert.equal(x.session.dirty,false);
});
test('closed sessions stop deferred writes and do not reopen UI on a late acknowledgement',async()=>{
 const saved=[];let done;const x=fixture({write:()=>new Promise(r=>{done=r;}),onSaved:r=>saved.push(r)});x.session.activity('navigate');const sent=x.session.flush();await Promise.resolve();x.session.destroy();done({});await sent;assert.equal(saved.length,0);assert.equal(x.session.activity('scroll'),false);
});
test('quiet reading saves at 500ms after the last activity, never at 250ms',async()=>{
 const x=fixture();x.session.activity('scroll');x.at({page:2,fraction:.2});
 await x.clock.tick(250);assert.equal(x.writes.length,0);
 x.session.activity('selection');x.at({page:3,fraction:.4});
 await x.clock.tick(499);assert.equal(x.writes.length,0);
 await x.clock.tick(1);assert.deepEqual(x.writes,[{page:3,read_offset:.4,interaction:'selection'}]);
 assert.equal(x.clock.now,750);assert.equal(x.clock.pending,0);assert.equal(x.session.dirty,false);
});
test('continuous scrolling flushes at five seconds from the first unsaved activity',async()=>{
 const savedAt=[];const x=fixture({write:async body=>{savedAt.push([x.clock.now,body]);return body;}});
 x.session.activity('scroll');
 for(let i=1;i<=12;i++){await x.clock.tick(400);x.at({page:Math.min(i,10),fraction:.1});x.session.activity('scroll');assert.equal(savedAt.length,0);}
 await x.clock.tick(199);assert.equal(savedAt.length,0);
 await x.clock.tick(1);assert.deepEqual(savedAt,[[5000,{page:10,read_offset:.1,interaction:'scroll'}]]);
 assert.equal(x.clock.pending,0);assert.equal(x.session.dirty,false);
 await x.clock.tick(100);x.at({page:9,fraction:.2});x.session.activity('navigate');await x.clock.tick(500);
 assert.equal(savedAt.length,2);assert.equal(savedAt[1][0],5600);
});
test('pending writes coalesce timer and close flush waiters without duplicate queued requests',async()=>{
 let release;const calls=[];const x=fixture({write:body=>{calls.push(body);return calls.length===1?new Promise(resolve=>{release=resolve;}):Promise.resolve(body);}});
 x.session.activity('scroll');await x.clock.tick(500);assert.equal(calls.length,1);
 x.at({page:4,fraction:.4});x.session.activity('selection');await x.clock.tick(500);
 const close=x.session.flush(),again=x.session.flush();assert.equal(close,again);
 for(let i=0;i<20;i++)x.session.queue();await x.clock.tick(10000);
 assert.equal(calls.length,1);assert.equal(x.clock.pending,0);
 x.at({page:8,fraction:.8});x.session.activity('resume');release({});await close;
 assert.deepEqual(calls,[{page:1,read_offset:0,interaction:'scroll'},{page:8,read_offset:.8,interaction:'resume'}]);
 assert.equal(x.clock.pending,0);assert.equal(x.session.dirty,false);
});
test('failure keeps the dirty snapshot without timer or layout retries; new activity can schedule once',async()=>{
 let fail=true,count=0;const x=fixture({write:async()=>{count++;if(fail)throw Error('offline');return {};}});
 x.session.activity('annotation');await x.clock.tick(500);assert.equal(count,1);assert.equal(x.session.dirty,true);
 for(let i=0;i<10;i++)x.session.queue();await x.clock.tick(30000);
 assert.equal(count,1);assert.equal(x.errors.length,1);assert.equal(x.clock.pending,0);
 fail=false;x.at({page:7,fraction:.3});x.session.activity('scroll');await x.clock.tick(499);assert.equal(count,1);
 await x.clock.tick(1);assert.equal(count,2);assert.equal(x.session.dirty,false);
});
test('new activity during a pending write retains its first deadline until a serialized save is possible',async()=>{
 let release;const calls=[];const x=fixture({write:body=>{calls.push([x.clock.now,body]);return calls.length===1?new Promise(resolve=>{release=resolve;}):Promise.resolve(body);}});
 x.session.activity('scroll');await x.clock.tick(500);
 x.session.activity('navigate');x.at({page:2,fraction:.2});
 for(let i=0;i<12;i++){await x.clock.tick(400);x.session.activity('scroll');}
 await x.clock.tick(200);assert.equal(x.clock.now,5500);assert.equal(calls.length,1);
 release({});await settle();assert.equal(calls.length,2);assert.equal(calls[1][0],5500);
 assert.equal(x.clock.pending,0);assert.equal(x.session.dirty,false);
});
test('an early acknowledgement does not force a newer activity to save before its quiet period',async()=>{
 let release;const calls=[];const x=fixture({write:body=>{calls.push([x.clock.now,body]);return calls.length===1?new Promise(resolve=>{release=resolve;}):Promise.resolve(body);}});
 x.session.activity('scroll');await x.clock.tick(500);
 x.at({page:6,fraction:.6});x.session.activity('selection');await x.clock.tick(100);release({});await settle();
 assert.equal(calls.length,1);await x.clock.tick(399);assert.equal(calls.length,1);
 await x.clock.tick(1);assert.equal(calls.length,2);assert.equal(calls[1][0],1000);
 assert.equal(x.session.dirty,false);assert.equal(x.clock.pending,0);
});
test('destroy cancels both timers and prevents delayed or explicit writes after shutdown',async()=>{
 const x=fixture();x.session.activity('navigate');assert.equal(x.clock.pending,2);x.session.destroy();
 await x.clock.tick(10000);await x.session.flush();assert.equal(x.writes.length,0);assert.equal(x.clock.pending,0);
});
