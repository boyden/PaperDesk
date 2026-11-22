// HOF-20261122-021 / PD-RDR-004: one clockwise view rotation for the current reader, memory only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {nextViewRotation} from '../../web/src/reader/readingControlModel.js';
import {normalizeViewRotation,viewRotationOf,viewFractionForJump,storedRectToPageClient} from '../../web/src/viewer/CoordinateAdapter.js';
import {progressPatch} from '../../web/src/viewer/ReaderBridge.js';

const require=createRequire(new URL('../../package.json',import.meta.url));
const src=new URL('../../web/src/',import.meta.url);
const read=path=>readFileSync(new URL(path,src),'utf8');
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} != ${b}`);
async function component(path){
  const output=await build({entryPoints:[fileURLToPath(new URL(path,src))],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent'});
  const module={exports:{}};Function('require','module','exports',output.outputFiles[0].text)(require,module,module.exports);return module.exports;
}

test('one click turns 90° clockwise; the fourth click is the original orientation',()=>{
  const seen=[0];for(let i=0;i<4;i++)seen.push(nextViewRotation(seen.at(-1)));
  assert.deepEqual(seen,[0,90,180,270,0]);
  assert.equal(nextViewRotation(-90),0);assert.equal(nextViewRotation(450),180);assert.equal(nextViewRotation(undefined),90);
  assert.deepEqual([0,90,180,270,360,-90,30,'x'].map(normalizeViewRotation),[0,90,180,270,0,270,0,0]);
});

test('view rotation lives in reader memory only: not in progress, storage, paper fields or the PDF request',()=>{
  const page=read('reader/ReaderPage.jsx');
  assert.match(page,/\[rotation,setRotation\]=useState\(0\)/,'every reader opens in the PDF orientation');
  assert.match(page,/onRotate=\{\(\)=>setRotation\(nextViewRotation\)\}/);
  for(const file of ['reader/ReaderPage.jsx','reader/PdfDocument.jsx','viewer/PdfViewerHost.jsx','viewer/PdfViewerController.js']){
    assert.doesNotMatch(read(file),/(localStorage|sessionStorage)[^;\n]*rotation|rotation[^;\n]*(localStorage|sessionStorage)/i,file);
  }
  assert.doesNotMatch(page,/['"]rotation['"]\s*:|rotation:rotation|view_rotation/,'never sent with paper/progress patches');
  assert.doesNotMatch(read('viewer/PdfViewerController.js'),/pdf\?[^`]*rotat/i,'the PDF request has no rotation');
  // A rotated position is reported in stored coordinates; progress keeps only page/offset.
  assert.deepEqual(progressPatch({page:2,fraction:.3,x:.7}),{page:2,read_offset:.3});
});

test('jump fractions are stored page coordinates mapped through the view rotation',()=>{
  near(viewFractionForJump({fraction:.3},0),.3);
  near(viewFractionForJump({fraction:.3,x:.2},0),.3);
  near(viewFractionForJump({fraction:.3,x:.2},90),.2);
  near(viewFractionForJump({fraction:.3,x:.2},180),.7);
  near(viewFractionForJump({fraction:.3,x:.2},270),.8);
  // A page-level jump (no stored x) lands on the page's on-screen top; 180° still mirrors a known offset.
  near(viewFractionForJump({fraction:0},180),0);near(viewFractionForJump({fraction:.3},180),.7);
  near(viewFractionForJump({fraction:.3},90),0);near(viewFractionForJump({fraction:.3},270),0);
});

test('selection anchors place stored rects through the page\'s current view rotation',()=>{
  const scroller={dataset:{viewRotation:'90'}};
  const page={closest:selector=>selector==='[data-view-rotation]'?scroller:null,querySelector:()=>({getBoundingClientRect:()=>({left:100,top:50,width:400,height:300})})};
  assert.equal(viewRotationOf(page),90);
  const r=storedRectToPageClient([.1,.2,.3,.05],page);
  // 90° clockwise: x' = 1-(y+h), y' = x.
  near(r.left,100+.75*400);near(r.right,100+.8*400);near(r.top,50+.1*300);near(r.bottom,50+.4*300);
  scroller.dataset.viewRotation='0';
  const flat=storedRectToPageClient([.1,.2,.3,.05],page);
  near(flat.left,140);near(flat.top,110);near(flat.right,260);near(flat.bottom,125);
  assert.match(read('reader/SelectionToolbar.jsx'),/storedRectToPageClient\(rect,element\)/);
  assert.match(read('viewer/SelectionAdapter.js'),/viewRectToStored\(visible, rotation\)/,'selection rects are stored unrotated');
});

test('the bottom toolbar has one rotate icon button with an accurate name in both languages',async()=>{
  const {ReadingControls}=await component('reader/ReadingControls.jsx');
  const props={page:1,pages:3,zoom:100,onPage(){},onZoom(){},onPan(){},onFit(){},onPanMode(){},onRotate(){}};
  const flat=renderToStaticMarkup(React.createElement(ReadingControls,{...props,rotation:0}));
  assert.equal((flat.match(/lucide-rotate-cw/g)||[]).length,1);
  assert.match(flat,/<button class="" aria-label="顺时针旋转 90°" title="顺时针旋转 90°"><svg[^>]*lucide-rotate-cw/);
  const turned=renderToStaticMarkup(React.createElement(ReadingControls,{...props,rotation:270}));
  assert.match(turned,/class="is-active" aria-label="顺时针旋转 90°（当前 270°）"/);
  assert.doesNotMatch(renderToStaticMarkup(React.createElement(ReadingControls,{...props,onRotate:undefined})),/rotate-cw/);
  const en=JSON.parse(read('shared/locales/en.json'));
  assert.equal(en['顺时针旋转 90°'],'Rotate clockwise 90°');assert.equal(en['顺时针旋转 90°（当前 {0}°）'],'Rotate clockwise 90° (now {0}°)');
});
