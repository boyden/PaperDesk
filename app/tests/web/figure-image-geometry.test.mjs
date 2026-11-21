import test from 'node:test';
import assert from 'node:assert/strict';
import {clampFigureImage,clampFigureScale,stepFigureScale,zoomFigureImage,resizeFigureImage,figureViewerKeyAction} from '../../web/src/reader/figureImageGeometry.js';
const stage={width:400,height:300},image={width:360,height:240};
test('buttons add exactly 25 percentage points and every zoom path clamps to 25–800 percent',()=>{
  assert.equal(stepFigureScale(1,1),1.25);assert.equal(stepFigureScale(1,-1),.75);assert.equal(stepFigureScale(1.17,1),1.42);
  assert.equal(stepFigureScale(8,1),8);assert.equal(stepFigureScale(.25,-1),.25);
  assert.equal(clampFigureScale(1000),8);assert.equal(clampFigureScale(0),.25);assert.equal(clampFigureScale(NaN),1);
  assert.equal(clampFigureScale(Infinity),8);assert.equal(clampFigureScale(-Infinity),.25);
});
test('fully fitting image axes stay centered; overflowing images cannot be panned away from the canvas',()=>{
  assert.deepEqual(clampFigureImage({scale:1,x:100000,y:-100000},stage,image),{scale:1,x:0,y:0});
  assert.deepEqual(clampFigureImage({scale:2,x:100000,y:-100000},stage,image),{scale:2,x:160,y:-90});
  const oneAxis=clampFigureImage({scale:1.5,x:100000,y:100000},stage,{width:360,height:150});
  assert.deepEqual(oneAxis,{scale:1.5,x:70,y:0});
});
test('wheel anchor stays under its cursor until a true image edge limits the transform',()=>{
  const anchor={x:20,y:15},view={scale:2,x:10,y:5};
  const zoom=zoomFigureImage(view,3,anchor,stage,image);
  assert.equal((anchor.x-zoom.x)/zoom.scale,(anchor.x-view.x)/view.scale);
  assert.equal((anchor.y-zoom.y)/zoom.scale,(anchor.y-view.y)/view.scale);
  assert.deepEqual(zoomFigureImage(view,.25,anchor,stage,image),{scale:.25,x:0,y:0});
});
test('stage resize keeps relative zoom and clamps translated coordinates to its new fitted image',()=>{
  const view={scale:4,x:500,y:-400},next={width:200,height:120};
  const resized=resizeFigureImage(view,stage,next,{width:180,height:88});
  assert.equal(resized.scale,4);assert.equal(resized.x,250);assert.equal(resized.y,-116);
  assert.deepEqual(resizeFigureImage({...view,scale:1},stage,next,{width:180,height:88}),{scale:1,x:0,y:0});
});
test('keyboard commands ignore IME, editing, modifiers and unfocused windows; Esc cancels before closing',()=>{
  const target={closest:()=>null},key={key:'Escape',target};
  assert.equal(figureViewerKeyAction(key,{focused:true,gestureActive:true}),'cancel');
  assert.equal(figureViewerKeyAction(key,{focused:true}),'close');
  for(const event of [{...key,isComposing:true},{...key,keyCode:229},{...key,ctrlKey:true},{...key,target:{closest:()=>({})}},{...key,defaultPrevented:true}])assert.equal(figureViewerKeyAction(event,{focused:true}),null);
  assert.equal(figureViewerKeyAction(key,{focused:false}),null);
  for(const [key,expected] of [['+','in'],['=','in'],['-','out'],['0','fit']])assert.equal(figureViewerKeyAction({key,target},{focused:true}),expected);
});
