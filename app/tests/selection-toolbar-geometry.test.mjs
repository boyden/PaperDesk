import test from 'node:test';
import assert from 'node:assert/strict';
import {placeSelectionToolbar} from '../web/src/selectionToolbarGeometry.js';
const bounds={left:200,top:100,right:800,bottom:700},size={width:300,height:40};
test('toolbar appears centered above an in-view selection',()=>assert.deepEqual(placeSelectionToolbar({left:400,top:300,right:500,bottom:320},bounds,size),{x:300,y:252,placement:'above',maxWidth:584}));
test('selection at the top places the toolbar below instead of outside the reading region',()=>assert.deepEqual(placeSelectionToolbar({left:400,top:105,right:500,bottom:125},bounds,size),{x:300,y:133,placement:'below',maxWidth:584}));
test('left and right boundaries keep the entire toolbar inside the reading area',()=>{
  assert.equal(placeSelectionToolbar({left:201,top:300,right:220,bottom:320},bounds,size).x,208);
  assert.equal(placeSelectionToolbar({left:780,top:300,right:799,bottom:320},bounds,size).x,492);
});
test('fully off-screen selections hide the toolbar while partially visible selection still anchors',()=>{
  assert.equal(placeSelectionToolbar({left:400,top:701,right:500,bottom:730},bounds,size),null);
  assert.equal(placeSelectionToolbar({left:10,top:300,right:100,bottom:320},bounds,size),null);
  assert.equal(placeSelectionToolbar({left:150,top:90,right:400,bottom:120},bounds,size).placement,'below');
});
test('narrow and short reading areas never produce negative or clipped toolbar coordinates',()=>{
  const narrow={left:0,top:0,right:240,bottom:150},result=placeSelectionToolbar({left:10,top:50,right:230,bottom:140},narrow,{width:300,height:60});
  assert.deepEqual(result,{x:8,y:8,placement:'overlap',maxWidth:224});
  assert.equal(placeSelectionToolbar({left:10,top:10,right:20,bottom:20},{left:0,top:0,right:100,bottom:30},size),null);
});
