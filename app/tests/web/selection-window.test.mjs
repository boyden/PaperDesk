import test from 'node:test';
import assert from 'node:assert/strict';
import {changeSelectionWindow,defaultSelectionWidth,fitSelectionWindow,readSelectionWindowSize,writeSelectionWindowSize} from '../../web/src/translation/selectionWindow.js';
const bounds={left:100,top:80,right:1100,bottom:780},base={left:400,top:200,width:360,height:300};
test('eight resize directions hold their opposite edges and stop before inversion',()=>{
  for(const edge of ['n','ne','e','se','s','sw','w','nw']){
    const r=changeSelectionWindow(base,edge,25,35,bounds);
    if(!edge.includes('w'))assert.equal(r.left,base.left);
    if(!edge.includes('n'))assert.equal(r.top,base.top);
    if(!edge.includes('e'))assert.equal(r.left+r.width,base.left+base.width);
    if(!edge.includes('s'))assert.equal(r.top+r.height,base.top+base.height);
    const small=changeSelectionWindow(base,edge,edge.includes('w')?500:-500,edge.includes('n')?500:-500,bounds);
    assert.ok(small.width>=280&&small.height>=96,'no fixed 180 px floor; the header and a line stay (PD-STC-004)');assert.equal(small.height,edge==='e'||edge==='w'?base.height:96);
    const large=changeSelectionWindow(base,edge,edge.includes('w')?-5000:5000,edge.includes('n')?-5000:5000,bounds);
    assert.ok(large.left>=112&&large.top>=92&&large.left+large.width<=1088&&large.top+large.height<=768);
  }
});
test('move clamps all boundaries; resize perpendicular keyboard input does nothing',()=>{
  for(const [dx,dy] of [[-5000,-5000],[5000,5000]]){
    const r=changeSelectionWindow(base,'move',dx,dy,bounds);
    assert.equal(r.width,360);assert.equal(r.height,300);
    assert.ok(r.left>=112&&r.top>=92&&r.left+r.width<=1088&&r.top+r.height<=768);
  }
  assert.deepEqual(changeSelectionWindow(base,'n',30,0,bounds),base);
  assert.deepEqual(changeSelectionWindow(base,'w',0,30,bounds),base);
});
test('tiny viewports temporarily constrain preferred size without mutating it',()=>{
  const preferred={...base,width:800,height:600};
  const fitted=fitSelectionWindow(preferred,{left:0,top:0,right:240,bottom:160});
  assert.deepEqual(fitted,{left:12,top:12,width:216,height:136});
  assert.equal(preferred.width,800);assert.equal(fitSelectionWindow(preferred,bounds).width,800);
});
test('size preferences persist and reset; malformed or forbidden storage does not break cards',()=>{
  let data;const storage={getItem:()=>data,setItem:(key,value)=>{data=value;},removeItem:()=>{data=null;}};
  writeSelectionWindowSize({width:500,height:300},storage);assert.deepEqual(readSelectionWindowSize(storage),{width:500,height:300});
  writeSelectionWindowSize(null,storage);assert.equal(readSelectionWindowSize(storage),null);
  for(const value of ['bad','{"width":-1,"height":200}','{"width":500,"height":"300"}']){data=value;assert.equal(readSelectionWindowSize(storage),null);}
  const forbidden={getItem(){throw Error('blocked');},setItem(){throw Error('blocked');}};
  assert.equal(readSelectionWindowSize(forbidden),null);assert.doesNotThrow(()=>writeSelectionWindowSize({width:500,height:300},forbidden));
});

test('default card widths: dictionary 320, selection translation 360; a saved manual size still wins (PD-STC-004/006)',async()=>{
  assert.equal(defaultSelectionWidth(true),320);
  assert.equal(defaultSelectionWidth(false),360);
  const {readFileSync}=await import('node:fs');
  const source=readFileSync(new URL('../../web/src/translation/SelectionTranslation.jsx',import.meta.url),'utf8');
  assert.match(source,/model\.size\|\|\{width:model\.manual\?\.width\|\|defaultSelectionWidth\(dictionary\)/);
  const css=readFileSync(new URL('../../web/src/translation/selection-translation.css',import.meta.url),'utf8');
  assert.match(css,/\.selection-translation-card\.dictionary-card\{width:320px\}/);
});
