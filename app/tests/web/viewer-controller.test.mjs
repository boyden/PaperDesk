import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';

// Bundle the actual controller while substituting only browser library imports.
// The controller's async/lifecycle implementation is not copied into these tests.
const built = await build({entryPoints:[fileURLToPath(new URL('../../web/src/viewer/PdfViewerController.js', import.meta.url))], bundle:true, write:false, format:'esm', platform:'node', plugins:[{
  name:'browser-library-boundary', setup(builder) {
    builder.onResolve({filter:/^pdfjs-dist\//}, args => ({path:args.path, namespace:'pdf-test'}));
    builder.onLoad({filter:/.*/, namespace:'pdf-test'}, () => ({contents:'export const AnnotationMode={ENABLE_FORMS:2},AnnotationEditorType={DISABLE:-1},LinkTarget={BLANK:2}; export class PDFViewer{}; export class EventBus{}; export class PDFLinkService{}; export class PDFFindController{}; export class DownloadManager{}; export const getDocument=()=>{};', loader:'js'}));
  },
}]});
const {PdfViewerController} = await import('data:text/javascript;base64,' + Buffer.from(built.outputFiles[0].text).toString('base64'));
const deferred = () => { let resolve,reject; const promise=new Promise((a,b)=>{resolve=a;reject=b;}); return {promise,resolve,reject}; };
async function ticks(n=8){ for(let i=0;i<n;i++)await Promise.resolve(); }
class Bus {
  listeners=new Map();
  on(name,fn,options={}) { if(options.signal?.aborted)return; const item={fn,once:options.once}; if(!this.listeners.has(name))this.listeners.set(name,new Set());this.listeners.get(name).add(item);options.signal?.addEventListener('abort',()=>this.off(name,fn),{once:true}); }
  off(name,fn){for(const item of this.listeners.get(name)||[])if(item.fn===fn)this.listeners.get(name).delete(item);}
  dispatch(name,event){for(const item of [...(this.listeners.get(name)||[])]){if(item.once)this.off(name,item.fn);item.fn(event);}}
}
function fixture() {
  let nextFrame=1; const frames=new Map(), tasks=[], errors=[], ready=[], pages=[], activities=[];
  const old={raf:globalThis.requestAnimationFrame,caf:globalThis.cancelAnimationFrame,ro:globalThis.ResizeObserver};
  globalThis.requestAnimationFrame=fn=>{const id=nextFrame++;frames.set(id,fn);return id;};
  globalThis.cancelAnimationFrame=id=>frames.delete(id);
  globalThis.ResizeObserver=class {constructor(fn){this.callback=fn;}observe(){}disconnect(){this.disconnected=true;}};
  const container=Object.assign(new EventTarget(),{dataset:{},clientWidth:600,scrollTop:0,getBoundingClientRect:()=>({top:0,left:0,width:600,height:500}),focus(){},scrollBy(){}});
  class Viewer {
    constructor(options){Object.assign(this,options);this.documents=[];this.pagesCount=0;this.currentScale=1;this.currentPageNumber=1;this.renderingQueue={onIdle:()=>{}};this.l10n={destroy:async()=>{this.l10nDestroyed=true;}};}
    setDocument(doc){this.documents.push(doc);this.pdfDocument=doc;this.pagesCount=doc?.numPages||0;this.views=Array.from({length:this.pagesCount},(_,index)=>({pdfPage:doc.pageLoaded?{}:null,setPdfPage(page){this.pdfPage=page;},div:{getBoundingClientRect:()=>({left:0,top:24+index*(800*this.currentScale+20)-container.scrollTop,height:800*this.currentScale,width:(doc.widths?.[index]||600)*this.currentScale}),querySelector:selector=>selector.includes('canvasWrapper')?{getBoundingClientRect:()=>({left:0,top:24+index*(800*this.currentScale+20)-container.scrollTop,height:800*this.currentScale,width:(doc.widths?.[index]||600)*this.currentScale})}:null}}));this.pagesPromise=doc?.pagesReady?.promise||Promise.resolve();if(doc&&!doc.noInit)queueMicrotask(()=>this.eventBus.dispatch('pagesinit',{}));}
    set currentScaleValue(value){this.scaleValue=value;if(value==='page-width')this.currentScale=container.clientWidth/(this.pdfDocument?.widths?.[this.currentPageNumber-1]||600);}
    getPageView(index){return this.views[index];}
    scrollPageIntoView({pageNumber}){this.lastScrollPage=pageNumber;}
    update(){}
  }
  class Links {setViewer(viewer){this.viewer=viewer;}setDocument(doc){this.document=doc;}}
  class Find {setDocument(doc){this.document=doc;}}
  const controller=new PdfViewerController({container,viewerElement:{},onReady:doc=>ready.push(doc),onError:e=>errors.push(e),onPage:n=>pages.push(n),onReadingActivity:e=>activities.push(e),dependencies:{PDFViewer:Viewer,EventBus:Bus,PDFLinkService:Links,PDFFindController:Find,DownloadManager:class {},getDocument(options){const d=deferred(),task={...d,options,destroys:0,destroy:async()=>{task.destroys++;}};tasks.push(task);return task;}}});
  const frame=async()=>{const current=[...frames.values()];frames.clear();current.forEach(fn=>fn());await ticks();};
  const doc=(extra={})=>({numPages:5,pageLoaded:true,getPage:async()=>({}),...extra});
  const cleanup=async()=>{await controller.dispose();globalThis.requestAnimationFrame=old.raf;globalThis.cancelAnimationFrame=old.caf;globalThis.ResizeObserver=old.ro;};
  return {controller,container,tasks,errors,ready,pages,activities,frames,frame,doc,cleanup};
}

test('displayed page is the largest visible surface, while restoration events retain their original top anchor',async()=>{
  const f=fixture();try{
    const loading=f.controller.load('forty-five-pages',{page:45});f.tasks[0].resolve(f.doc({numPages:45}));await ticks();await f.frame();await loading;
    f.container.clientHeight=1422;f.container.scrollTop=43*820+24+701;
    const before=f.controller.position(),scrollTop=f.container.scrollTop,anchors=[];
    assert.equal(before.page,44);assert.equal(f.controller.visiblePage(),45);
    f.controller.eventBus.on('paperdeskposition',value=>anchors.push(value));
    f.controller.schedulePosition();await f.frame();
    assert.equal(f.pages.at(-1),45);assert.equal(f.container.scrollTop,scrollTop,'display correction never scrolls the viewport');
    assert.deepEqual(f.controller.position(),before);assert.equal(anchors.at(-1).page,44);assert.equal(anchors.at(-1).fraction,before.fraction);
    await f.controller.jumpTo(7,.35);assert.equal(f.controller.position().page,7);assert.ok(Math.abs(f.controller.position().fraction-.35)<1e-9);
  }finally{await f.cleanup();}
});

test('at 25% the stable scroll bottom selects fully visible page 45 over the tied page 44 without changing the saved anchor',async()=>{
  const f=fixture();try{
    const loading=f.controller.load('small-forty-five-pages');f.tasks[0].resolve(f.doc({numPages:45}));await ticks();await f.frame();await loading;
    f.controller.setZoom(25);Object.assign(f.container,{clientHeight:585,scrollHeight:9920,scrollTop:9330});
    assert.equal(f.controller.visiblePage(),44,'five pixels before the end keeps the ordinary upper-page tie');
    f.container.scrollTop=9335;
    const anchor=f.controller.position(),scrollTop=f.container.scrollTop,anchors=[];
    assert.equal(anchor.page,43);assert.equal(f.controller.visiblePage(),45);
    f.controller.eventBus.on('paperdeskposition',value=>anchors.push(value));
    for(let i=0;i<3;i++){f.controller.schedulePosition();await f.frame();assert.equal(f.pages.at(-1),45);}
    assert.equal(f.container.scrollTop,scrollTop);assert.deepEqual(f.controller.position(),anchor);
    assert.equal(anchors.at(-1).page,anchor.page);assert.equal(anchors.at(-1).fraction,anchor.fraction);
  }finally{await f.cleanup();}
});

test('ctrl+wheel zooms through the shared scale path once per frame; plain wheel is untouched and no reading activity',async()=>{
  const f=fixture();try{
    const loading=f.controller.load('paper',{page:2,fraction:.3});f.tasks[0].resolve(f.doc());await ticks();await f.frame();await loading;
    const zooms=[];f.controller.onZoom=z=>zooms.push(z);Object.assign(f.container,{scrollLeft:0,scrollWidth:600,clientHeight:500,scrollHeight:5000});
    const send=init=>{const e=Object.assign(new Event('wheel',{cancelable:true}),{deltaMode:0,clientX:300,clientY:100,...init});f.container.dispatchEvent(e);return e;};
    assert.equal(send({ctrlKey:false,deltaY:-100}).defaultPrevented,false);await f.frame();assert.deepEqual(zooms,[]);
    assert.equal(send({ctrlKey:true,deltaY:-100}).defaultPrevented,true);assert.equal(send({ctrlKey:true,deltaY:-100}).defaultPrevented,true);
    assert.equal(f.controller.zoom,100);await f.frame();
    assert.deepEqual(zooms,[120]);assert.equal(f.controller.zoom,120);assert.equal(f.controller.viewer.currentScale,1.2);
    for(const deltaY of [-3,-2.5,-4])assert.equal(send({ctrlKey:true,deltaY}).defaultPrevented,true);await f.frame();
    assert.deepEqual(zooms,[120]);assert.equal(f.controller.zoom,120);
    for(const deltaY of [-6.5,-6.5,-6.5])send({ctrlKey:true,deltaY});await f.frame();assert.deepEqual(zooms,[120,130]);
    assert.deepEqual(f.activities,[]);
  }finally{await f.cleanup();}
});

test('saved normalized offset cannot be observed until every page size and restoration frame settle',async()=>{
  const f=fixture();try{
    const sizes=deferred(),loading=f.controller.load('paper',{page:3,fraction:.37});
    assert.equal(f.controller.position(),null);f.tasks[0].resolve(f.doc({pagesReady:sizes}));await ticks();
    assert.equal(f.controller.position(),null);assert.deepEqual(f.pages,[]);
    sizes.resolve();await ticks();assert.equal(f.controller.position(),null);
    await f.frame();await loading;
    const p=f.controller.position();assert.equal(p.page,3);assert.ok(Math.abs(p.fraction-.37)<1e-9);assert.equal(f.ready.length,1);
  }finally{await f.cleanup();}
});

test('explicit fit width follows resize; manual input including 100% keeps its own reference',async()=>{
  const f=fixture();try{
    const loading=f.controller.load('paper',{page:4,fraction:.62});f.tasks[0].resolve(f.doc());await ticks();await f.frame();await loading;
    for(const zoom of [25,35,150,400,75,100,125,100]){f.controller.setZoom(zoom);const p=f.controller.position();assert.equal(p.page,4);assert.ok(Math.abs(p.fraction-.62)<1e-9);assert.equal(f.controller.viewer.currentScale,zoom/100);}
    assert.equal(f.controller.zoomMode,'manual');
    f.container.clientWidth=900;f.controller.resizeObserver.callback();await f.frame();assert.equal(f.controller.viewer.currentScale,1);assert.equal(f.controller.position().page,4);
    f.controller.fitWidth();assert.equal(f.controller.zoomMode,'fit');assert.equal(f.controller.viewer.currentScale,1.5);
    f.container.clientWidth=300;f.controller.resizeObserver.callback();await f.frame();assert.equal(f.controller.viewer.currentScale,.5);
  }finally{await f.cleanup();}
});

test('a manual side resize through zero width preserves the original paper scale and page point',async()=>{
  const f=fixture();try{
    const loading=f.controller.load('paper',{page:3,fraction:.37});f.tasks[0].resolve(f.doc());await ticks();await f.frame();await loading;
    f.controller.setZoom(110);
    // Model a real browser: shrinking page heights can make the document shorter than its viewport and clamp scrollTop.
    let top=f.container.scrollTop,scale=f.controller.viewer.currentScale;
    const maxTop=()=>Math.max(0,5*(800*scale+20)+24-500);
    Object.defineProperty(f.container,'scrollTop',{configurable:true,get:()=>top,set:value=>{top=Math.min(maxTop(),Math.max(0,value));}});
    Object.defineProperty(f.controller.viewer,'currentScale',{configurable:true,get:()=>scale,set:value=>{scale=value;top=Math.min(top,maxTop());}});
    const target={...f.controller.position()};assert.equal(target.page,3);
    f.controller.preserveResizePosition();
    for(const width of [100,4,0]){
      f.container.clientWidth=width;f.controller.resizeObserver.callback();await f.frame();await f.frame();
      assert.deepEqual(f.controller.position(),target);assert.equal(f.pages.at(-1),3);assert.equal(f.controller.zoom,110);
    }
    assert.ok(top>0,'manual paper dimensions stay fixed even when the viewport becomes narrow');
    assert.equal(scale,1.1);
    f.container.clientWidth=600;f.controller.resizeObserver.callback();await f.frame();await f.frame();
    const bounds=f.controller.getPageView(target.page).div.getBoundingClientRect();
    assert.ok(Math.abs(bounds.top+target.fraction*bounds.height-24)<1e-8,'the actual PDF point returns to the reading line');
    assert.equal(scale,1.1);assert.deepEqual(f.controller.position(),target);assert.deepEqual(f.activities,[]);
    await f.controller.jumpTo(4,.2);const next={...f.controller.position()};assert.equal(next.page,4);
    f.controller.preserveResizePosition();f.container.clientWidth=0;f.controller.resizeObserver.callback();await f.frame();
    f.container.clientWidth=600;f.controller.resizeObserver.callback();await f.frame();await f.frame();
    assert.deepEqual(f.controller.position(),next,'explicit navigation replaces the earlier resize anchor');
    f.controller.readingActivity('scroll');f.container.scrollTop=0;f.controller.schedulePosition();await f.frame();
    assert.equal(f.controller.position().page,1,'actual reading movement is not pinned to the resize anchor');
  }finally{await f.cleanup();}
});

test('replacement cancels pending load and its late completion cannot install a stale document',async()=>{
  const f=fixture();try{
    const first=f.controller.load('first');const a=f.tasks[0];
    const second=f.controller.load('second',{page:2,fraction:.25});await ticks();
    assert.equal(a.destroys,1);const current=f.doc();f.tasks[1].resolve(current);await ticks();await f.frame();await second;await first;
    a.resolve(f.doc());await ticks();assert.equal(a.destroys,1);assert.equal(f.controller.pdfDocument,current);assert.equal(f.ready.length,1);assert.equal(f.controller.position().page,2);
  }finally{await f.cleanup();}
});

test('dispose before pagesinit settles load, releases worker once and prevents callbacks',async()=>{
  const f=fixture();try{
    const loading=f.controller.load('paper'),sizes=deferred();f.tasks[0].resolve(f.doc({noInit:true,pagesReady:sizes}));await ticks();
    await f.controller.dispose();await loading;await f.controller.dispose();
    assert.equal(f.tasks[0].destroys,1);assert.equal(f.controller.position(),null);assert.equal(f.ready.length,0);assert.equal(f.errors.length,0);assert.ok(f.controller.resizeObserver.disconnected);assert.equal(f.controller.viewer.renderingQueue.onIdle,null);assert.ok(f.controller.viewer.l10nDestroyed);
  }finally{await f.cleanup();}
});

test('failed load releases its worker and later disposal is idempotent',async()=>{
  const f=fixture();try{
    const loading=f.controller.load('broken'),failure=new Error('invalid PDF');f.tasks[0].reject(failure);await loading;
    assert.deepEqual(f.errors,[failure]);assert.equal(f.controller.loadingTask,null);assert.equal(f.controller.position(),null);assert.equal(f.tasks[0].destroys,1);
    await f.controller.dispose();assert.equal(f.tasks[0].destroys,1);
  }finally{await f.cleanup();}
});

test('navigation requested while loading replaces saved restore target without early progress',async()=>{
  const f=fixture();try{
    const loading=f.controller.load('paper',{page:4,fraction:.4});await f.controller.jumpTo(2,.71);assert.equal(f.controller.position(),null);
    f.tasks[0].resolve(f.doc());await ticks();await f.frame();await loading;
    assert.equal(f.controller.position().page,2);assert.ok(Math.abs(f.controller.position().fraction-.71)<1e-9);
  }finally{await f.cleanup();}
});

test('search sends one official find command and snapshots the same match arrays',async()=>{
  const f=fixture();try{
    const events=[];f.controller.on('find',e=>events.push(e));f.controller.search('café');f.controller.findAgain(true);
    assert.equal(events.length,2);assert.equal(events[0].query,'café');assert.equal(events[0].highlightAll,true);assert.equal(events[1].type,'again');assert.equal(events[1].findPrevious,true);
    const matches=[[12],[3,8]],lengths=[[4],[4,4]];Object.assign(f.controller.findController,{pageMatches:matches,pageMatchesLength:lengths});
    assert.equal(f.controller.searchSnapshot().pageMatches,matches);assert.equal(f.controller.searchSnapshot().pageMatchesLength,lengths);
    assert.equal(f.controller.viewer.annotationEditorMode,-1);assert.equal(f.controller.viewer.annotationMode,2);
  }finally{await f.cleanup();}
});


test('fit mode follows mixed page widths; manual scale and its reference stay fixed across navigation',async()=>{
  const f=fixture();try{
    const loading=f.controller.load('mixed',{page:3,fraction:.37});
    f.tasks[0].resolve(f.doc({widths:[600,600,900,600,600]}));await ticks();await f.frame();await loading;
    assert.equal(f.controller.viewer.currentScale,2/3);
    await f.controller.jumpTo(1,.2);assert.equal(f.controller.viewer.currentScale,1);
    await f.controller.jumpTo(3,.4);assert.equal(f.controller.viewer.currentScale,2/3);
    f.controller.setZoom(150);assert.equal(f.controller.zoomMode,'manual');assert.equal(f.controller.viewer.currentScale,1);
    await f.controller.jumpTo(1,.11);assert.equal(f.controller.viewer.currentScale,1,'manual mode never refits just because a page is wider or narrower');
    f.controller.setZoom(100);assert.ok(Math.abs(f.controller.viewer.currentScale-2/3)<1e-12,'manual percent keeps the same reference');
    f.controller.fitWidth();assert.equal(f.controller.viewer.currentScale,1);
    await f.controller.jumpTo(3,.4);assert.equal(f.controller.viewer.currentScale,2/3);
    f.controller.viewer.currentPageNumber=1;f.controller.setZoom(150);
    assert.equal(f.controller.viewer.currentScale,1);assert.equal(f.controller.position().page,3);
    assert.ok(Math.abs(f.controller.position().fraction-.4)<1e-9);
  }finally{await f.cleanup();}
});

test('first page becomes ready without waiting for unrelated page dimensions',async()=>{
 const f=fixture();try{const sizes=deferred(),loading=f.controller.load('paper');f.tasks[0].resolve(f.doc({pagesReady:sizes}));await ticks();await f.frame();await loading;assert.equal(f.ready.length,1);assert.equal(f.controller.position().page,1);}finally{await f.cleanup();}
});
test('stalled document fails with a timeout and releases the worker',async()=>{
 const f=fixture();try{f.controller.loadTimeout=5;await f.controller.load('stalled');assert.equal(f.errors.length,1);assert.match(f.errors[0].message,/timed out/);assert.equal(f.tasks[0].destroys,1);assert.equal(f.controller.position(),null);}finally{await f.cleanup();}
});

test('restore, ordinary scroll, zoom, resize and programmatic navigation never announce reading',async()=>{
  const f=fixture();try{
    assert.equal(f.controller.readingActivity('scroll'),false);
    const loading=f.controller.load('paper',{page:4,fraction:.4});
    f.tasks[0].resolve(f.doc());await ticks();await f.frame();await loading;await f.frame();
    assert.deepEqual(f.activities,[]);
    f.container.dispatchEvent(new Event('scroll'));await f.frame();
    f.controller.setZoom(150);await f.frame();
    f.container.clientWidth=900;f.controller.resizeObserver.callback();await f.frame();await f.frame();
    await f.controller.jumpTo(2,.25);await f.frame();
    assert.deepEqual(f.activities,[]);assert.equal(f.controller.position().page,2);
    assert.equal(f.controller.readingActivity('resize'),false);
    assert.deepEqual(f.activities,[]);
  }finally{await f.cleanup();}
});

test('explicit reading intent precedes the changed page observation and is silent after disposal',async()=>{
  const f=fixture();try{
    const loading=f.controller.load('paper',{page:1,fraction:.1});
    f.tasks[0].resolve(f.doc());await ticks();await f.frame();await loading;await f.frame();
    const events=[];
    f.controller.onReadingActivity=e=>{f.activities.push(e);events.push('intent');};
    f.controller.onPage=n=>events.push(`page-${n}`);
    assert.equal(f.controller.readingActivity('scroll'),true);
    assert.deepEqual(events,['intent']);assert.equal(f.activities[0].page,1);
    // Default browser scroll happens after native intent. Delayed persistence
    // must sample this new position, not the snapshot in the intent callback.
    f.container.scrollTop=820+800*.6;
    f.container.dispatchEvent(new Event('scroll'));await f.frame();
    assert.deepEqual(events,['intent','page-2']);
    assert.equal(f.controller.position().page,2);
    assert.ok(Math.abs(f.controller.position().fraction-.6)<1e-9);
    for(const type of ['navigate','selection','annotation','resume'])assert.equal(f.controller.readingActivity(type),true);
    assert.deepEqual(f.activities.map(e=>e.type),['scroll','navigate','selection','annotation','resume']);
    await f.controller.dispose();assert.equal(f.controller.readingActivity('scroll'),false);
    assert.equal(f.activities.length,5);
  }finally{await f.cleanup();}
});

function nativeFindCursor(f,{defer=false}={}){
  const selected={pageIdx:0,matchIdx:0},matches=[[0,40,80],[20],[30]],lengths=[[4,4,4],[4],[4]],ordered=[[0,0],[0,1],[0,2],[1,0],[2,0]],commands=[];
  Object.assign(f.controller.findController,{pageMatches:matches,pageMatchesLength:lengths,selected});
  f.controller.viewer.views=Array.from({length:5},()=>({div:{querySelector:()=>null,querySelectorAll:()=>[]}}));
  f.controller.pdfDocument={numPages:3};
  f.controller.ready=true;f.controller.search('term');
  const pending=[];
  f.controller.on('find',event=>{
    if(event.type!=='again')return;commands.push(event);
    const advance=()=>{const from=ordered.findIndex(([p,m])=>p===selected.pageIdx&&m===selected.matchIdx),next=(from+(event.findPrevious?-1:1)+5)%5;[selected.pageIdx,selected.matchIdx]=ordered[next];f.controller.eventBus.dispatch('updatefindcontrolstate',{state:next===0||next===4?2:0,rawQuery:event.query,previous:event.findPrevious});};
    f.controller.eventBus.dispatch('updatefindcontrolstate',{state:3,rawQuery:event.query});
    if(defer)pending.push(advance);else queueMicrotask(advance);
  });
  return {selected,matches,lengths,commands,pending};
}
test('clicking the third same-page occurrence moves the official cursor exactly there using public find commands',async()=>{
  const f=fixture();try{
    const native=nativeFindCursor(f);
    assert.equal(await f.controller.goToSearchResult({page:1,matchIndex:2}),true);
    assert.deepEqual(native.selected,{pageIdx:0,matchIdx:2});assert.equal(native.commands.length,2);
    assert.ok(native.commands.every(event=>event.type==='again'&&event.highlightAll===true&&event.query==='term'));
    assert.equal(f.controller.findController.pageMatches,native.matches);assert.equal(f.controller.findController.pageMatchesLength,native.lengths);
    assert.equal(f.controller.viewer.lastScrollPage,undefined); // No page-top substitute for a hit.
    assert.equal(await f.controller.goToSearchResult({page:3,matchIndex:0}),true);
    assert.deepEqual(native.selected,{pageIdx:2,matchIdx:0});
    assert.equal(native.commands.at(-1).findPrevious,false);
    await f.controller.goToSearchResult({page:1,matchIndex:0});
    await f.controller.goToSearchResult({page:3,matchIndex:0});
    assert.equal(native.commands.at(-1).findPrevious,true); // Last from first uses the nearest official cyclic route.
  }finally{await f.cleanup();}
});
test('old page-only and nonexistent hit targets are rejected without moving the cursor',async()=>{
  const f=fixture();try{
    const native=nativeFindCursor(f);
    for(const target of [1,{page:1,matchIndex:3},{page:0,matchIndex:0},{page:1,matchIndex:-1},{page:1,matchIndex:.5}])assert.equal(await f.controller.goToSearchResult(target),false);
    assert.equal(native.commands.length,0);assert.deepEqual(native.selected,{pageIdx:0,matchIdx:0});
  }finally{await f.cleanup();}
});
test('a changed query or explicit next command cancels a pending row selection rather than continuing its old chain',async()=>{
  const f=fixture();try{
    const native=nativeFindCursor(f,{defer:true});
    const selecting=f.controller.goToSearchResult({page:1,matchIndex:2});assert.equal(native.commands.length,1);
    f.controller.search('replacement');assert.equal(await selecting,false);
    native.pending.shift()();await ticks();assert.equal(native.commands.length,1);
    f.controller.search('term');const again=f.controller.goToSearchResult({page:2,matchIndex:0});
    f.controller.findAgain(true);assert.equal(await again,false);
    const count=native.commands.length;for(const advance of native.pending.splice(0))advance();await ticks();assert.equal(native.commands.length,count);
  }finally{await f.cleanup();}
});
test('temporary search outline expires after two seconds and clearing search does not mutate permanent highlights',async()=>{
  const f=fixture(),realTimeout=globalThis.setTimeout,realClear=globalThis.clearTimeout;
  try{
    const native=nativeFindCursor(f),classes=new Set(['highlight','selected']),permanent=new Set(['permanent-highlight']);let expire,delay;
    const element={classList:{add:c=>classes.add(c),remove:c=>classes.delete(c)}};
    f.controller.viewer.views=[{div:{querySelectorAll:()=>[element]}}];
    globalThis.setTimeout=(callback,ms)=>{expire=callback;delay=ms;return 42;};globalThis.clearTimeout=()=>{};
    f.controller.flashSearchResult();assert.equal(delay,2000);assert.ok(classes.has('paperdesk-search-flash'));expire();assert.ok(!classes.has('paperdesk-search-flash'));
    f.controller.flashSearchResult();f.controller.search('');assert.deepEqual([...classes],['highlight','selected']);assert.deepEqual([...permanent],['permanent-highlight']);
    assert.equal(f.controller.findController.pageMatches,native.matches);
  }finally{globalThis.setTimeout=realTimeout;globalThis.clearTimeout=realClear;await f.cleanup();}
});

test('disposing a viewer cancels an in-flight exact-hit selection and its late native event cannot continue',async()=>{
  const f=fixture();try{
    const native=nativeFindCursor(f,{defer:true}),selecting=f.controller.goToSearchResult({page:1,matchIndex:2});
    await f.controller.dispose();assert.equal(await selecting,false);
    native.pending.shift()();await ticks();assert.equal(native.commands.length,1);
  }finally{await f.cleanup();}
});

// HOF-20261122-021 / PD-RDR-004: the reader-wide view rotation goes through PDF.js pagesRotation, refits width,
// keeps the page, reports stored coordinates and returns exactly after four turns without scrolling.
test('view rotation refits, keeps the page, reports stored positions and four turns restore the view',async()=>{
  const f=fixture();try{
    Object.assign(f.container,{scrollLeft:0,clientHeight:500,scrollHeight:5000});
    const loading=f.controller.load('paper',{page:3,fraction:.25});f.tasks[0].resolve(f.doc());await ticks();await f.frame();await loading;
    assert.equal(f.container.dataset.viewRotation,'0');
    const start=f.controller.container.scrollTop,before=f.controller.position();
    const turns=[];
    for(const rotation of [90,180,270,0]){
      f.controller.viewer.scaleValue=null;f.controller.setRotation(rotation);
      turns.push([f.controller.viewer.pagesRotation,f.container.dataset.viewRotation,f.controller.viewer.scaleValue,f.controller.position().page]);
    }
    assert.deepEqual(turns,[[90,'90','page-width',3],[180,'180','page-width',3],[270,'270','page-width',3],[0,'0','page-width',3]]);
    assert.ok(Math.abs(f.container.scrollTop-start)<1e-6,'four turns without scrolling land where the reader started');
    assert.ok(Math.abs(f.controller.position().fraction-before.fraction)<1e-9);
    // At 180° the reading line's stored offset is mirrored, and x is reported for jumps/zoom anchors.
    f.controller.setRotation(180);const turned=f.controller.position();
    assert.equal(turned.page,3);assert.ok(Number.isFinite(turned.x));
    const top=f.container.getBoundingClientRect().top+24,page=f.controller.getPageView(3).div.getBoundingClientRect();
    assert.ok(Math.abs(turned.fraction-(1-(top-page.top)/page.height))<1e-9);
    // Manual zoom percentage survives a turn; jumps take stored coordinates.
    f.controller.setZoom(150);f.controller.setRotation(270);assert.equal(f.controller.zoom,150);assert.equal(f.controller.viewer.currentScale,1.5);
    await f.controller.jumpTo(2,.4,.1);const jumped=f.controller.position();assert.equal(jumped.page,2);
    assert.ok(Math.abs(jumped.x-.1)<1e-6,'the stored x of the target sits on the reading line at 270°');
    assert.deepEqual(f.activities,[],'rotation is not reading activity');
  }finally{await f.cleanup();}
});

test('a rotation chosen before the document is ready is applied when it loads; same value is a no-op',async()=>{
  const f=fixture();try{
    f.controller.setRotation(90);assert.equal(f.container.dataset.viewRotation,'90');assert.equal(f.controller.viewer.pagesRotation,undefined);
    const loading=f.controller.load('paper',{page:1,fraction:0});f.tasks[0].resolve(f.doc());await ticks();await f.frame();await loading;
    assert.equal(f.controller.viewer.pagesRotation,90);
    f.controller.viewer.pagesRotation='untouched';f.controller.setRotation(450);assert.equal(f.controller.viewer.pagesRotation,'untouched');
  }finally{await f.cleanup();}
});


test('fit/manual changes are explicit, and reopening manual mode recalculates the fit reference for that window',async()=>{
  const f=fixture();try{
    const loading=f.controller.load('manual-origin',{page:3,fraction:.37});f.tasks[0].resolve(f.doc());await ticks();await f.frame();await loading;
    f.controller.setZoom(144);const target={...f.controller.position()};assert.equal(f.controller.viewer.currentScale,1.44);
    for(const width of [900,250,0,800]){f.container.clientWidth=width;f.controller.resizeObserver.callback();await f.frame();assert.equal(f.controller.viewer.currentScale,1.44);assert.deepEqual(f.controller.position(),target);}
    f.controller.setZoom(154);assert.equal(f.controller.viewer.currentScale,1.54,'next manual step keeps the original base after a sidebar resize');
    f.controller.fitWidth();assert.equal(f.controller.zoom,100);assert.equal(f.controller.zoomMode,'fit');assert.equal(f.controller.viewer.currentScale,800/600);
    f.container.clientWidth=300;f.controller.resizeObserver.callback();await f.frame();assert.equal(f.controller.viewer.currentScale,.5);
    f.controller.setZoom(100);assert.equal(f.controller.zoomMode,'manual');
    f.container.clientWidth=900;f.controller.resizeObserver.callback();await f.frame();assert.equal(f.controller.viewer.currentScale,.5,'manual 100% is distinct from fit');
    const again=f.controller.load('manual-reopen',{page:2,fraction:.25});await ticks();f.tasks[1].resolve(f.doc());await ticks();await f.frame();await again;
    assert.equal(f.controller.zoomMode,'manual');assert.equal(f.controller.viewer.currentScale,1.5,'new document/window reference is measured at reopen');
    assert.deepEqual(f.activities,[]);
  }finally{await f.cleanup();}
});

test('fit mode still restores its real reading anchor when narrow paper sizes clamp the browser scroll range',async()=>{
  const f=fixture();try{
    const loading=f.controller.load('fit-origin',{page:3,fraction:.37});f.tasks[0].resolve(f.doc());await ticks();await f.frame();await loading;
    let top=f.container.scrollTop,scale=f.controller.viewer.currentScale;
    const maxTop=()=>Math.max(0,5*(800*scale+20)+24-500);
    Object.defineProperty(f.container,'scrollTop',{configurable:true,get:()=>top,set:value=>{top=Math.min(maxTop(),Math.max(0,value));}});
    Object.defineProperty(f.controller.viewer,'currentScale',{configurable:true,get:()=>scale,set:value=>{scale=value;top=Math.min(top,maxTop());}});
    const target={...f.controller.position()};f.controller.preserveResizePosition();
    for(const width of [100,4,0]){f.container.clientWidth=width;f.controller.resizeObserver.callback();await f.frame();await f.frame();assert.deepEqual(f.controller.position(),target);}
    assert.equal(top,0);
    f.container.clientWidth=600;f.controller.resizeObserver.callback();await f.frame();await f.frame();
    const bounds=f.controller.getPageView(target.page).div.getBoundingClientRect();assert.ok(Math.abs(bounds.top+target.fraction*bounds.height-24)<1e-8);assert.equal(scale,1);
  }finally{await f.cleanup();}
});
