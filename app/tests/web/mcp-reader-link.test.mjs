import test from 'node:test';
import assert from 'node:assert/strict';
import {contextMatches,createMcpReaderLink,layoutNeedsGuard,takeLaunchToken} from '../../web/src/reader/mcpReaderLink.js';

const settle=()=>new Promise(resolve=>setTimeout(resolve,5));
const state={paper_id:'p1',page:1,page_count:9,zoom:100,left_open:false,right_open:true,left_width:204,right_width:360,left_tab:'outline',right_tab:'notes',left_mode:'closed',right_mode:'docked',visible:true,focused:true};
const expected={paper_id:'p1',page:1,zoom:100,left_open:false,right_open:true,left_width:204,right_width:360,right_tab:'notes'};

function fixture({commands=[],registration={},start={status:'running',approved:true},waiting={status:'waiting_user',wait_until:Date.now()/1000+600},guard=false,enabled=true}={}){
  const calls=[],applied=[],waits=[];let view={...state},polls=0;
  const request=async(path,body,{token,signal}={})=>{
    calls.push({path,body,token});
    if(path==='')return {reader_id:'r1',token:'secret',context_revision:'c1',enabled,command:null,...registration};
    if(path.endsWith('/poll')){
      polls++;
      if(commands.length)return {enabled,command:commands.shift()};
      if(!enabled)return {enabled:false,command:null};
      return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Object.assign(Error('aborted'),{name:'AbortError'}))));
    }
    if(path.includes('/commands/')){
      if(body.action==='start')return start;
      if(body.action==='waiting')return waiting;
      return {status:'succeeded'};
    }
    return {};
  };
  let pendingProceed=null;
  const host={state:()=>view,selection:()=>null,
    run:(command,proceed)=>{if(guard){pendingProceed=proceed;return;}proceed();},
    apply:async command=>{applied.push(command.operation_id);if(command.target?.page)view={...view,page:command.target.page};},
    onWaiting:(command,controls)=>waits.push(command?{id:command.operation_id,controls}:null)};
  const link=createMcpReaderLink({host,request,launch:registration.launch||null,stateDelay:0,errorRetry:1,idleRetry:1});
  return {link,calls,applied,waits,host,actions:()=>calls.filter(call=>call.path.includes('/commands/')).map(call=>call.body),
    move:changes=>{view={...view,...changes};},release:()=>{const proceed=pendingProceed;guard=false;return proceed;},polls:()=>polls};
}

test('the open_reader launch token is taken once from the address and removed',()=>{
  const replaced=[];const history={state:{a:1},replaceState:(s,t,url)=>replaced.push(url)};
  assert.equal(takeLaunchToken({href:'http://127.0.0.1:8421/papers/abcdef?page=2&mcp_open=Abc_def-1234567890'},history),'Abc_def-1234567890');
  assert.deepEqual(replaced,['/papers/abcdef?page=2']);
  assert.equal(takeLaunchToken({href:'http://127.0.0.1:8421/papers/abcdef?page=2'},history),null);
  assert.equal(takeLaunchToken({href:'http://127.0.0.1:8421/papers/abcdef?mcp_open=%3Cscript%3E'},history),null);
});

test('context and guard rules',()=>{
  assert.equal(contextMatches(state,expected),true);
  assert.equal(contextMatches({...state,page:2},expected),false);
  assert.equal(contextMatches(null,expected),false);
  assert.equal(layoutNeedsGuard({right_tab:'figures'},{rightVisible:true,rightTab:'notes'}),true);
  assert.equal(layoutNeedsGuard({right_tab:'notes',zoom:120},{rightVisible:true,rightTab:'notes'}),false);
  assert.equal(layoutNeedsGuard({right_open:false},{rightVisible:false,rightTab:'notes'}),false);
  assert.equal(layoutNeedsGuard({right_open:false},{rightVisible:true,rightTab:'notes'}),true);
});

test('a command is applied only after the start approval and answered with the new state',async()=>{
  const x=fixture({commands:[{operation_id:'op1',kind:'navigate',paper_id:'p1',expected,target:{page:4,fraction:0,precision:'page'}}]});
  await x.link.start();x.link.ready();await settle();await x.link.idle;
  assert.deepEqual(x.applied,['op1']);
  const [start,receipt]=x.actions();
  assert.equal(start.action,'start');assert.deepEqual(start.state,state);
  assert.equal(receipt.action,'receipt');assert.equal(receipt.ok,true);assert.equal(receipt.state.page,4);
  assert.ok(x.calls.filter(call=>call.path!=='').every(call=>call.token==='secret'));
  x.link.stop();await settle();
  assert.ok(x.calls.some(call=>call.path==='/r1/close'));
});

test('a changed reader reports CONTEXT_CHANGED and never starts; a refused start never applies',async()=>{
  const x=fixture({commands:[{operation_id:'op1',kind:'navigate',paper_id:'p1',expected:{...expected,page:7},target:{page:4}}]});
  x.link.ready();await settle();await x.link.idle;
  assert.deepEqual(x.actions(),[{action:'receipt',ok:false,code:'CONTEXT_CHANGED'}]);assert.deepEqual(x.applied,[]);x.link.stop();
  const y=fixture({commands:[{operation_id:'op2',kind:'navigate',paper_id:'p1',expected,target:{page:4}}],start:{status:'failed',approved:false}});
  y.link.ready();await settle();await y.link.idle;
  assert.deepEqual(y.actions().map(a=>a.action),['start']);assert.deepEqual(y.applied,[]);y.link.stop();
});

test('an unsaved draft makes the command wait; cancel answers CANCELLED and continue applies after the decision',async()=>{
  const command={operation_id:'op1',kind:'layout',paper_id:'p1',expected,patch:{right_tab:'figures'}};
  const x=fixture({commands:[command],guard:true});
  x.link.ready();await settle();
  assert.deepEqual(x.actions(),[{action:'waiting'}]);assert.equal(x.waits[0].id,'op1');
  x.waits[0].controls.cancel();await x.link.idle;
  assert.deepEqual(x.actions().at(-1),{action:'receipt',ok:false,code:'CANCELLED'});assert.deepEqual(x.applied,[]);assert.equal(x.waits.at(-1),null);x.link.stop();

  const y=fixture({commands:[{...command,operation_id:'op2'}],guard:true});
  y.link.ready();await settle();
  const proceed=y.release();proceed();await y.link.idle;   // the user chose save/discard and continue in the editor
  assert.deepEqual(y.actions().map(a=>a.action),['waiting','start','receipt']);assert.deepEqual(y.applied,['op2']);assert.equal(y.waits.at(-1),null);y.link.stop();
});

test('an open_reader launch runs after the PDF is ready, and a disabled MCP only idles',async()=>{
  const x=fixture({registration:{launch:'launch-token-123456',command:{operation_id:'open1',kind:'open',paper_id:'p1',target:{page:3}}}});
  await x.link.start();
  assert.equal(x.calls[0].body.launch,'launch-token-123456');
  assert.deepEqual(x.applied,[]);
  x.link.ready();await settle();await x.link.idle;
  assert.deepEqual(x.actions().map(a=>a.action),['start','receipt']);assert.deepEqual(x.actions()[0],{action:'start'});assert.deepEqual(x.applied,['open1']);x.link.stop();
  const y=fixture({enabled:false});
  y.link.ready();await settle();await settle();
  assert.ok(y.polls()>=2);assert.equal(y.calls.filter(call=>call.path.endsWith('/state')).length,0);y.link.stop();
});

test('a background tab never holds a connection: it short-polls, and hiding a tab releases its long poll at once',async()=>{
  let shown=true,listener=null;const calls=[];let held=0,released=0;
  const request=async(path,body,{signal}={})=>{
    if(path==='')return {reader_id:'r1',token:'t',enabled:true,command:null};
    if(path.endsWith('/poll')){calls.push('long');held++;
      return new Promise((_,reject)=>signal.addEventListener('abort',()=>{released++;reject(Object.assign(Error('aborted'),{name:'AbortError'}));}));}
    if(path.endsWith('/poll?wait=0')){calls.push('short');return {enabled:true,command:null};}
    return {};
  };
  const host={state:()=>state,selection:()=>null,run:(c,p)=>p(),apply:async()=>{},onWaiting:()=>{}};
  const link=createMcpReaderLink({host,request,stateDelay:0,errorRetry:1,idleRetry:1,hiddenInterval:5,
    visible:()=>shown,onVisibility:fn=>{listener=fn;return()=>{listener=null;};}});
  link.ready();await settle();
  assert.deepEqual(calls,['long'],'a visible tab long-polls');
  shown=false;listener();await settle();await settle();
  assert.equal(released,1,'hiding the tab aborts the held request');
  assert.ok(calls.slice(1).length>=1&&calls.slice(1).every(kind=>kind==='short'),'hidden: only short polls');
  shown=true;listener();await settle();
  assert.equal(calls.at(-1),'long','visible again: long poll resumes');
  link.stop();assert.equal(listener,null,'stop removes the visibility listener');
});
