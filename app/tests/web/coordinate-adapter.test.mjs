import test from 'node:test';
import assert from 'node:assert/strict';
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';
import {CoordinateAdapter,clientRectToNormalized,clientPointToNormalized,pageNumberToIndex,pageIndexToNumber,notesForPage} from '../../web/src/viewer/CoordinateAdapter.js';
const near=(a,b)=>{assert.equal(a.length,b.length);a.forEach((v,i)=>assert.ok(Math.abs(v-b[i])<1e-9,`${a} != ${b}`));};
function pdf(rotation,unit) {
  const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>',`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 500 700] /CropBox [40 60 440 660] /Rotate ${rotation} /UserUnit ${unit} /Resources << >> /Contents 4 0 R >>`,'<< /Length 0 >>\nstream\n\nendstream'];
  let source='%PDF-1.7\n';const offsets=[0];
  objects.forEach((o,i)=>{offsets.push(source.length);source+=`${i+1} 0 obj\n${o}\nendobj\n`;});
  const xref=source.length;source+='xref\n0 5\n0000000000 65535 f \n'+offsets.slice(1).map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('');
  source+=`trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(source);
}
for(const rotation of [0,90,180,270])for(const unit of [1,2])test(`real PDF.js CropBox, rotation ${rotation}, UserUnit ${unit}`,async()=>{
  const task=getDocument({data:pdf(rotation,unit)});
  try {
    const doc=await task.promise,page=await doc.getPage(1);
    const nativeViewport=page.getViewport({scale:1});
    const viewport=page.getViewport({scale:2.5,rotation:(rotation+90)%360});
    const adapter=new CoordinateAdapter({nativeViewport,viewport});
    near([nativeViewport.width,nativeViewport.height],(rotation%180?[600,400]:[400,600]).map(n=>n*unit));
    const expected={0:[.1,.1],90:[.9,.1],180:[.9,.9],270:[.1,.9]}[rotation];
    near(adapter.pdfPointToStored([80,600]),expected);
    near(adapter.storedPointToPdf(expected),[80,600]);
    near(adapter.storedPointToDisplay([.13,.27]),[.73,.13]);
    near(adapter.displayPointToStored([.73,.13]),[.13,.27]);
    const rect=[.13,.27,.25,.06],display=adapter.storedRectToDisplay(rect);
    near(display,[.67,.13,.06,.25]);near(adapter.displayRectToStored(display),rect);
    const bounds={left:22,top:37,width:viewport.width/2,height:viewport.height/2};
    const client=adapter.storedRectToClient(rect,bounds);
    near(adapter.clientRectToStored(client,bounds),rect);
  } finally {await task.destroy();}
});
test('screen selection clipping and page number conversion have explicit boundaries',()=>{
  near(clientRectToNormalized({left:0,top:10,right:80,bottom:90},{left:20,top:30,width:100,height:200}),[0,0,.6,.3]);
  assert.equal(clientRectToNormalized({left:0,top:0,right:5,bottom:5},{left:20,top:30,width:100,height:200}),null);
  near(clientPointToNormalized([-20,600],{left:0,top:0,width:100,height:200}),[0,1]);
  assert.equal(pageNumberToIndex(1),0);assert.equal(pageIndexToNumber(0),1);
  assert.throws(()=>pageNumberToIndex(0),RangeError);assert.throws(()=>pageIndexToNumber(-1),RangeError);
});
test('legacy notes and cross-page segments are projected without mutating stored business fields',()=>{
  const notes=[{id:'legacy',page:1,rects:[[.1,.2,.3,.04]],geometry:{type:'pen',points:[[.1,.1],[.2,.2]]}},{id:'multi',page:1,rects:[],segments:[{page:1,rects:[[.2,.3,.2,.02]],quote:'a'},{page:2,rects:[[.3,.4,.2,.02]],quote:'b'}]}];
  const before=structuredClone(notes);
  assert.equal(notesForPage(notes,1).length,2);
  assert.deepEqual(notesForPage(notes,2)[0].rects,notes[1].segments[1].rects);
  assert.deepEqual(notesForPage(notes,1)[0].geometry,notes[0].geometry);
  assert.deepEqual(notes,before);
});

test('multiple accumulated excerpts on one page share one overlay note identity',()=>{
  const note={id:'multi',page:1,segments:[{page:1,rects:[[.1,.2,.3,.04]]},{page:1,rects:[[.5,.6,.2,.04]]},{page:2,rects:[[.1,.1,.1,.1]]}]};
  const result=notesForPage([note],1);assert.equal(result.length,1);assert.equal(result[0].rects.length,2);assert.equal(note.segments.length,3);
});

// HOF-20261122-021 / PD-RDR-004: the temporary reader view rotation is added on top of a page's own /Rotate.
// The DOM-only helpers must agree with real PDF.js viewports for every combination.
for(const rotation of [0,90,180,270])test(`view rotation helpers match PDF.js on a page with /Rotate ${rotation}`,async()=>{
  const {storedPointToView,viewPointToStored,storedRectToView,viewRectToStored}=await import('../../web/src/viewer/CoordinateAdapter.js');
  const task=getDocument({data:pdf(rotation,1)});
  try {
    const page=await (await task.promise).getPage(1);
    const nativeViewport=page.getViewport({scale:1,rotation:page.rotate});
    for(const view of [0,90,180,270]){
      const adapter=new CoordinateAdapter({nativeViewport,viewport:page.getViewport({scale:1.7,rotation:(page.rotate+view)%360})});
      for(const point of [[.13,.27],[0,0],[1,.5],[.9,.95]]){
        near(storedPointToView(point,view),adapter.storedPointToDisplay(point));
        near(viewPointToStored(storedPointToView(point,view),view),point);
      }
      const rect=[.13,.27,.25,.06];
      near(storedRectToView(rect,view),adapter.storedRectToDisplay(rect));
      near(viewRectToStored(storedRectToView(rect,view),view),rect);
    }
  } finally {await task.destroy();}
});
