import test from 'node:test';
import assert from 'node:assert/strict';
import {pdfWordStyle,clippedWordRect} from '../web/src/pdfWordGeometry.js';

const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-8,`${actual} vs ${expected}`);
const word={x:.13,y:.27,w:.21,h:.036},pageWidth=842,pageHeight=595;
for(const angle of [0,90,180,270]){
  test(`rotation ${angle}: transformed word corners recover the displayed source bbox`,()=>{
    const style=pdfWordStyle(word,pageWidth,pageHeight,angle);
    const left=parseFloat(style.left)/100*pageWidth,top=parseFloat(style.top)/100*pageHeight;
    const radians=angle*Math.PI/180,c=Math.cos(radians),s=Math.sin(radians);
    const corners=[[0,0],[style.width,0],[0,style.height],[style.width,style.height]].map(([x,y])=>[left+x*c-y*s,top+x*s+y*c]);
    near(Math.min(...corners.map(p=>p[0])),word.x*pageWidth);
    near(Math.max(...corners.map(p=>p[0])),(word.x+word.w)*pageWidth);
    near(Math.min(...corners.map(p=>p[1])),word.y*pageHeight);
    near(Math.max(...corners.map(p=>p[1])),(word.y+word.h)*pageHeight);
    near(style.fontSize,(angle%180?word.w*pageWidth:word.h*pageHeight)*.76);
    assert.equal(style.transformOrigin,'0 0');
  });
}
test('selection ranges are clipped to both rotated word bounds and the page',()=>{
  const page={left:10,top:20,right:610,bottom:820,width:600,height:800};
  const bounds={left:80,top:100,right:95,bottom:180};
  assert.deepEqual(clippedWordRect({left:75,top:90,right:100,bottom:190},bounds,page),[70/600,80/800,15/600,80/800]);
  assert.equal(clippedWordRect({left:0,top:0,right:5,bottom:5},bounds,page),null);
});
