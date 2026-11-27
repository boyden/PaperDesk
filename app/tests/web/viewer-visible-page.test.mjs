import test from 'node:test';
import assert from 'node:assert/strict';
import {largestVisiblePage} from '../../web/src/viewer/visiblePage.js';

const surface=(page,left,top,width,height)=>({page,bounds:{left,top,width,height}});
const viewport={left:0,top:0,width:600,height:1422};

test('fully visible last page beats the thin previous page without needing the reading anchor to move',()=>{
  assert.equal(largestVisiblePage(viewport,[surface(44,0,-1136,600,1235),surface(45,0,119,600,1235)]),45);
});

test('actual clipped area, rather than percent or vertical overlap, decides mixed page sizes',()=>{
  assert.equal(largestVisiblePage({left:0,top:0,width:600,height:600},[surface(1,0,-100,100,500),surface(2,0,400,600,500)]),2);
  assert.equal(largestVisiblePage({left:0,top:0,width:600,height:600},[surface(1,550,-100,600,500),surface(2,0,400,600,500)]),2,'horizontal clipping counts too');
});

test('equal area keeps the upper page and a blank/offscreen viewport does not invent one',()=>{
  assert.equal(largestVisiblePage({left:0,top:0,width:600,height:600},[surface(9,0,-300,600,600),surface(10,0,300,600,600)]),9);
  assert.equal(largestVisiblePage(viewport,[surface(1,0,1422,600,800)]),null);
  assert.equal(largestVisiblePage({...viewport,height:0},[surface(1,0,0,600,800)]),null);
  assert.equal(largestVisiblePage(viewport,[]),null);
});

test('document-end state overrides a complete-page tie only when the actual final page is fully visible at the bottom',()=>{
  const view={left:0,top:0,width:600,height:585},pages=[surface(43,0,-110,600,200),surface(44,0,110,600,200),surface(45,0,330,600,200)];
  assert.equal(largestVisiblePage(view,pages),44,'ordinary equal-area rule still takes the upper page');
  assert.equal(largestVisiblePage(view,pages,{lastPage:45,atBottom:false}),44);
  assert.equal(largestVisiblePage(view,pages,{lastPage:45,atBottom:true}),45);
  assert.equal(largestVisiblePage(view,pages,{lastPage:46,atBottom:true}),44,'do not invent an unloaded final page');
  assert.equal(largestVisiblePage(view,[pages[1],surface(45,0,500,600,200)],{lastPage:45,atBottom:true}),44,'a partially visible last page does not satisfy the exception');
  assert.equal(largestVisiblePage(view,[pages[1],surface(45,-30,330,630,200)],{lastPage:45,atBottom:true}),44,'horizontal clipping is not full visibility');
});

test('25–400% and quarter-turned surface geometry use the same actual viewport rule',()=>{
  for(const scale of [.25,.5,.75,1,1.5,2,4])for(const rotation of [0,90,180,270]){
    const [width,height]=(rotation%180?[800,600]:[600,800]).map(n=>n*scale);
    const view={left:20,top:30,width:Math.max(width,600),height:height+100};
    const pages=[surface(44,20,30-height+40,width,height),surface(45,20,90,width,height)];
    assert.equal(largestVisiblePage(view,pages),45,`${scale*100}% at ${rotation} degrees`);
  }
});
