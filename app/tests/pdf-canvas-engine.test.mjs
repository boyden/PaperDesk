import test from 'node:test';
import assert from 'node:assert/strict';
import {buildCanvasPlan,createCanvasRenderSession,createPdfDocumentSession,releaseCanvas} from '../web/src/pdfCanvasEngine.js';

function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};}
async function until(check){for(let n=0;n<20&&!check();n++)await Promise.resolve();assert.ok(check(),'expected asynchronous stage was not reached');}
function rendering(){
  const completion=deferred(),canvases=[],commits=[],errors=[],counts={render:0,cancel:0,cleanup:0};
  const page={rotate:0,userUnit:1,getViewport:({scale})=>({width:600*scale,height:800*scale,rotation:0}),
    render:()=>{counts.render++;return {promise:completion.promise,cancel(){counts.cancel++;}};},cleanup(){counts.cleanup++;}};
  const document={getPage:async()=>page};
  const options={pdfDocument:document,pageNumber:1,cssWidth:600,density:2,
    createCanvas:()=>{const canvas={width:0,height:0,getContext:()=>({})};canvases.push(canvas);return canvas;},
    onCommit:(canvas,plan)=>commits.push({canvas,plan}),onError:error=>errors.push(error)};
  return {completion,canvases,commits,errors,counts,page,document,options};
}

test('successful PDF render transfers one live canvas to UI and only cleans the page after completion',async()=>{
  const f=rendering(),session=createCanvasRenderSession(f.options);
  await until(()=>f.counts.render===1);
  assert.equal(f.counts.cleanup,0);assert.equal(f.commits.length,0);
  f.completion.resolve();
  assert.equal((await session.promise).status,'committed');
  assert.equal(f.commits.length,1);assert.equal(f.counts.cleanup,1);
  const displayed=f.commits[0].canvas;
  assert.equal(displayed.width,1200);assert.equal(displayed.height,1600);
  session.cancel();session.cancel();
  assert.equal(displayed.width,1200,'cancelling a completed session must not erase a displayed canvas');
  assert.equal(f.counts.cancel,0,'a settled PDF.js render task should not receive a late cancel');
  releaseCanvas(displayed);assert.equal(displayed.width,0);assert.equal(displayed.height,0);
});

test('rapid zoom cancels the superseded task and its late completion cannot replace the new canvas',async()=>{
  const old=rendering(),fresh=rendering();
  const previous=createCanvasRenderSession(old.options);
  await until(()=>old.counts.render===1);
  previous.cancel();previous.cancel();
  const current=createCanvasRenderSession({...fresh.options,density:3});
  await until(()=>fresh.counts.render===1);
  fresh.completion.resolve();assert.equal((await current.promise).status,'committed');
  old.completion.resolve();assert.equal((await previous.promise).status,'cancelled');
  assert.equal(old.counts.cancel,1);assert.equal(old.commits.length,0);assert.equal(old.errors.length,0);
  assert.equal(old.canvases[0].width,0);assert.equal(old.canvases[0].height,0);
  assert.equal(old.counts.cleanup,1);
  assert.equal(fresh.commits[0].canvas.width,1800);assert.equal(fresh.commits[0].canvas.height,2400);
});

test('cancellation while getPage is pending never renders or commits the late page',async()=>{
  const f=rendering(),pending=deferred();
  const session=createCanvasRenderSession({...f.options,pdfDocument:{getPage:()=>pending.promise}});
  session.cancel();pending.resolve(f.page);
  assert.equal((await session.promise).status,'cancelled');
  assert.equal(f.counts.render,0);assert.equal(f.canvases.length,0);
  assert.equal(f.commits.length,0);assert.equal(f.counts.cleanup,1);
});

test('PDF.js cancellation rejection is silent and releases the uncommitted bitmap',async()=>{
  const f=rendering(),session=createCanvasRenderSession(f.options);
  await until(()=>f.counts.render===1);session.cancel();
  const error=new Error('cancelled by a newer zoom request');error.name='RenderingCancelledException';f.completion.reject(error);
  assert.equal((await session.promise).status,'cancelled');
  assert.equal(f.errors.length,0);assert.equal(f.commits.length,0);
  assert.equal(f.canvases[0].width,0);assert.equal(f.counts.cleanup,1);
});

test('render failure and failed commit both release private canvases and report a real error',async()=>{
  for(const failCommit of [false,true]){
    const f=rendering(),failure=new Error(failCommit?'UI commit failed':'PDF operator failed');
    const session=createCanvasRenderSession({...f.options,...(failCommit?{onCommit(){throw failure;}}:{})});
    await until(()=>f.counts.render===1);
    failCommit?f.completion.resolve():f.completion.reject(failure);
    const result=await session.promise;
    assert.equal(result.status,'error');assert.equal(result.error,failure);
    assert.deepEqual(f.errors,[failure]);assert.equal(f.canvases[0].width,0);assert.equal(f.canvases[0].height,0);
    assert.equal(f.counts.cleanup,1);
  }
});

test('document cancellation destroys its loading task exactly once and suppresses late load/error callbacks',async()=>{
  for(const reject of [false,true]){
    const pending=deferred(),loads=[],errors=[];let destroys=0;
    const session=createPdfDocumentSession({getDocument:()=>({promise:pending.promise,destroy:async()=>{destroys++;}}),options:{url:'/api/papers/local/pdf'},onLoad:doc=>loads.push(doc),onError:error=>errors.push(error)});
    await Promise.all([session.cancel(),session.cancel()]);
    reject?pending.reject(new Error('worker stopped')):pending.resolve({numPages:3});
    assert.equal((await session.promise).status,'cancelled');
    assert.equal(destroys,1);assert.equal(loads.length,0);assert.equal(errors.length,0);
  }
});

test('closing a loaded document destroys its worker once without changing callback ownership',async()=>{
  const document={numPages:3},loads=[],errors=[];let destroys=0;
  const session=createPdfDocumentSession({getDocument:()=>({promise:Promise.resolve(document),destroy:async()=>{destroys++;}}),options:{},onLoad:doc=>loads.push(doc),onError:error=>errors.push(error)});
  const result=await session.promise;
  assert.equal(result.status,'loaded');assert.deepEqual(loads,[document]);assert.equal(destroys,0);
  await Promise.all([session.cancel(),session.cancel()]);
  assert.equal(destroys,1);assert.equal(errors.length,0);
});

test('failed document load releases its worker before reporting the error',async()=>{
  const failure=new Error('invalid PDF bytes'),errors=[];let destroys=0;
  const session=createPdfDocumentSession({getDocument:()=>({promise:Promise.reject(failure),destroy:async()=>{destroys++;}}),options:{},onLoad:()=>assert.fail('failed load cannot commit'),onError:error=>{assert.equal(destroys,1);errors.push(error);}});
  assert.equal((await session.promise).status,'error');
  assert.deepEqual(errors,[failure]);
  await session.cancel();assert.equal(destroys,1);
});

test('closing during failed-load cleanup suppresses the obsolete error callback',async()=>{
  const teardown=deferred(),errors=[];let destroys=0;
  const session=createPdfDocumentSession({getDocument:()=>({promise:Promise.reject(new Error('invalid PDF')),destroy:()=>{destroys++;return teardown.promise;}}),options:{},onLoad:()=>assert.fail('failed load cannot commit'),onError:error=>errors.push(error)});
  await until(()=>destroys===1);
  const closing=session.cancel();teardown.resolve();await closing;
  assert.equal((await session.promise).status,'cancelled');
  assert.equal(errors.length,0);assert.equal(destroys,1);
});

test('canvas plans respect PDF.js rotated and UserUnit-normalized viewports exactly once',()=>{
  const viewportCalls=[],page={rotate:90,userUnit:2,getViewport:options=>{
    viewportCalls.push(options);return {width:1600*options.scale,height:1200*options.scale,rotation:90};
  }};
  const plan=buildCanvasPlan(page,800,2);
  assert.equal(plan.width,1600);assert.equal(plan.height,1200);
  assert.equal(plan.rotation,90);assert.equal(plan.userUnit,2);
  assert.equal(plan.baseWidth,1600);assert.equal(plan.baseHeight,1200);
  assert.ok(viewportCalls.every(options=>options.rotation===undefined),'the helper must retain PDF.js default page rotation');
  const capped=buildCanvasPlan(page,800,100);
  assert.ok(capped.width<=6000&&capped.height<=6000);
  assert.ok(capped.width*capped.height<=24_000_000);
  assert.equal(capped.limited,true);
});
