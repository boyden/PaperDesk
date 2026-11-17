import test from 'node:test';
import assert from 'node:assert/strict';
import {readRenderDensity,subscribeRenderDensity,getPdfRenderPlan} from '../web/src/pdfResolution.js';

// EventTarget reproduces the event contract without pretending to generate a
// physical touchpad gesture. In particular, pinch zoom changes only the visual
// viewport scale, while display/browser zoom changes devicePixelRatio.
class TrackedTarget extends EventTarget {
  listeners = new Map();
  addEventListener(type, listener, options) {
    if (!listener) return;
    if (!this.listeners.has(type)) this.listeners.set(type,new Set());
    this.listeners.get(type).add(listener);
    super.addEventListener(type,listener,options);
  }
  removeEventListener(type, listener, options) {
    this.listeners.get(type)?.delete(listener);
    super.removeEventListener(type,listener,options);
  }
  count(type) { return type?this.listeners.get(type)?.size||0:[...this.listeners.values()].reduce((n,s)=>n+s.size,0); }
  emit(type) { this.dispatchEvent(new Event(type)); }
}

class MediaQuery extends TrackedTarget {
  constructor(media,dpr,legacy=false) {
    super();this.media=media;
    const parsed=media.match(/resolution\s*:\s*([\d.]+)dppx/);
    assert.ok(parsed,'A resolution query must watch the current pixel ratio');
    this.resolution=Number(parsed[1]);this.matches=this.resolution===dpr;
    if(legacy){this.addEventListener=undefined;this.removeEventListener=undefined;}
  }
  addListener(listener){super.addEventListener('change',listener);}
  removeListener(listener){super.removeEventListener('change',listener);}
  update(dpr){const matches=this.resolution===dpr;if(matches!==this.matches){this.matches=matches;this.emit('change');}}
}

class BrowserSurface extends TrackedTarget {
  queries=[];
  constructor({dpr=2,viewportScale=1,viewport=true,media=true,legacy=false}={}) {
    super();this.devicePixelRatio=dpr;this.legacy=legacy;
    if(viewport){this.visualViewport=new TrackedTarget();this.visualViewport.scale=viewportScale;}
    if(!media)this.matchMedia=undefined;
  }
  matchMedia(media){const query=new MediaQuery(media,this.devicePixelRatio,this.legacy);this.queries.push(query);return query;}
  pinch(scale){this.visualViewport.scale=scale;this.visualViewport.emit('resize');}
  changeDpr(dpr,{windowResize=false,mediaChange=true}={}) {
    this.devicePixelRatio=dpr;
    // Existing queries change state; newly armed queries already match the new DPR.
    if(mediaChange)for(const query of [...this.queries])query.update(dpr);
    if(windowResize)this.emit('resize');
  }
  allListenerCount(){return this.count()+(this.visualViewport?.count()||0)+this.queries.reduce((n,q)=>n+q.count(),0);}
}

const page={pageWidth:600,pageHeight:800,cssWidth:800};
const plan=density=>getPdfRenderPlan({...page,density});

test('pinch-only viewport events request more pixels without DPR or CSS-width changes; pinch reset restores target',()=>{
  const surface=new BrowserSurface(),observed=[];
  const cleanup=subscribeRenderDensity(density=>observed.push({density,target:plan(density)}),surface);
  assert.equal(observed.length,1);
  const initial=observed[0];
  surface.pinch(1.6);
  assert.equal(surface.devicePixelRatio,2);
  assert.equal(page.cssWidth,800);
  assert.equal(observed.at(-1).density,3.2);
  assert.ok(observed.at(-1).target.scale>initial.target.scale);
  assert.ok(observed.at(-1).target.scale*page.pageWidth>=page.cssWidth*3.2);
  const count=observed.length;
  surface.visualViewport.emit('resize');surface.emit('resize');
  assert.equal(observed.length,count,'unchanged density should not trigger repeat raster work');
  surface.pinch(1);
  assert.equal(observed.at(-1).density,initial.density);
  assert.equal(observed.at(-1).target.scale,initial.target.scale);
  cleanup();
});

test('browser DPR resize updates density and re-arms display-change detection',()=>{
  const surface=new BrowserSurface(),values=[];
  const cleanup=subscribeRenderDensity(density=>values.push(density),surface);
  const firstQuery=surface.queries.at(-1);
  surface.changeDpr(2.5,{windowResize:true,mediaChange:false});
  assert.equal(values.at(-1),2.5);
  assert.equal(firstQuery.count(),0);
  assert.equal(surface.queries.at(-1).resolution,2.5);
  assert.equal(surface.queries.at(-1).count('change'),1);
  cleanup();
});

test('external display DPR changes work repeatedly with only media-query change events',()=>{
  const surface=new BrowserSurface(),values=[];
  const cleanup=subscribeRenderDensity(density=>values.push(density),surface);
  for(const dpr of [1,1.5,2,3,1]){
    surface.changeDpr(dpr);
    assert.equal(values.at(-1),dpr);
    assert.equal(surface.queries.at(-1).resolution,dpr);
    assert.equal(surface.queries.reduce((n,q)=>n+q.count('change'),0),1,'only the current DPR query may remain subscribed');
  }
  assert.deepEqual(values,[2,1,1.5,2,3,1]);
  cleanup();
});

test('cleanup removes viewport, window and media listeners; remounting adds no duplicates',()=>{
  const surface=new BrowserSurface(),values=[];
  let cleanup=subscribeRenderDensity(value=>values.push(value),surface);
  surface.pinch(1.25);surface.changeDpr(3);
  cleanup();cleanup();
  assert.equal(surface.allListenerCount(),0);
  const before=values.length;
  surface.pinch(2);surface.changeDpr(1,{windowResize:true});
  assert.equal(values.length,before);
  cleanup=subscribeRenderDensity(value=>values.push(value),surface);
  assert.equal(surface.count('resize'),1);
  assert.equal(surface.visualViewport.count('resize'),1);
  assert.equal(surface.queries.reduce((n,q)=>n+q.count('change'),0),1);
  assert.equal(values.at(-1),2);
  surface.pinch(1);
  assert.equal(values.length,before+2);
  cleanup();
  assert.equal(surface.allListenerCount(),0);
});

test('legacy media-query listeners and missing visualViewport are supported and cleaned',()=>{
  const surface=new BrowserSurface({dpr:1,viewport:false,legacy:true}),values=[];
  const cleanup=subscribeRenderDensity(density=>values.push(density),surface);
  surface.changeDpr(2);
  assert.deepEqual(values,[1,2]);
  cleanup();
  assert.equal(surface.allListenerCount(),0);
  const noMedia=new BrowserSurface({dpr:2,media:false});
  const seen=[],remove=subscribeRenderDensity(density=>seen.push(density),noMedia);
  noMedia.changeDpr(3,{windowResize:true});
  assert.deepEqual(seen,[2,3]);
  remove();
  assert.equal(noMedia.allListenerCount(),0);
});

test('missing or invalid density factors cannot create NaN raster requests',()=>{
  assert.equal(readRenderDensity({}),1);
  for(const invalid of [undefined,NaN,Infinity,-Infinity,0,-1]){
    assert.equal(readRenderDensity({devicePixelRatio:invalid,visualViewport:{scale:2}}),2);
    assert.equal(readRenderDensity({devicePixelRatio:2,visualViewport:{scale:invalid}}),2);
  }
  assert.equal(readRenderDensity({devicePixelRatio:2.5,visualViewport:{scale:1.2}}),3);
});

test('raster scale covers demand at ordinary zoom and never exceeds backend dimension or memory limits',()=>{
  for(const geometry of [page,{pageWidth:595,pageHeight:842,cssWidth:720},{pageWidth:1200,pageHeight:200,cssWidth:1200},{pageWidth:100000,pageHeight:100000,cssWidth:800}]){
    for(const density of [1,1.25,2,3,10,1000]){
      const result=getPdfRenderPlan({...geometry,density});
      assert.ok(Number.isFinite(result.scale)&&result.scale>0);
      assert.ok(result.scale<=8);
      assert.ok(Math.max(geometry.pageWidth,geometry.pageHeight)*result.scale<=6000+1e-8);
      assert.ok(geometry.pageWidth*geometry.pageHeight*result.scale**2<=24_000_000+1e-6);
      if(!result.limited)assert.ok(geometry.pageWidth*result.scale>=geometry.cssWidth*density,'a nonlimited bitmap must cover its actual on-screen pixel demand');
      if(density===1000)assert.equal(result.limited,true);
    }
  }
  assert.ok(plan(3).scale>plan(1).scale);
  assert.equal(plan(1).limited,false);
});
