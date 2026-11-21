import test from 'node:test';
import assert from 'node:assert/strict';
import {initialFigureFrame,clampFigureFrame,moveFigureFrame,resizeFigureFrame} from '../../web/src/reader/figureWindowGeometry.js';

const viewport=Object.freeze({width:1200,height:900});
const frame=Object.freeze({x:200,y:150,width:600,height:450});
const sides=f=>({left:f.x,top:f.y,right:f.x+f.width,bottom:f.y+f.height});

test('initial window uses the requested proportions, caps and centered position',()=>{
  assert.deepEqual(initialFigureFrame(viewport),{x:240,y:150,width:720,height:600});
  assert.deepEqual(initialFigureFrame({width:1000,height:600}),{x:140,y:16,width:720,height:568});
});

test('movement clamps the whole window at every boundary without changing its dimensions',()=>{
  assert.deepEqual(moveFigureFrame(frame,-10000,-10000,viewport),{x:8,y:8,width:600,height:450});
  assert.deepEqual(moveFigureFrame(frame,10000,10000,viewport),{x:592,y:442,width:600,height:450});
  assert.deepEqual(moveFigureFrame(frame,30,-20,viewport),{x:230,y:130,width:600,height:450});
  assert.deepEqual(frame,{x:200,y:150,width:600,height:450});
});

for(const edge of ['n','ne','e','se','s','sw','w','nw']){
  test(`resize ${edge} moves only the requested edges and preserves opposite anchors`,()=>{
    const original=sides(frame),result=resizeFigureFrame(frame,edge,37,29,viewport),actual=sides(result);
    assert.equal(actual.left,original.left+(edge.includes('w')?37:0));
    assert.equal(actual.right,original.right+(edge.includes('e')?37:0));
    assert.equal(actual.top,original.top+(edge.includes('n')?29:0));
    assert.equal(actual.bottom,original.bottom+(edge.includes('s')?29:0));
  });
}

test('corner shrinking reaches the minimum while keeping the opposite corner fixed',()=>{
  assert.deepEqual(resizeFigureFrame(frame,'nw',10000,10000,viewport),{x:480,y:360,width:320,height:240});
  assert.deepEqual(resizeFigureFrame(frame,'se',-10000,-10000,viewport),{x:200,y:150,width:320,height:240});
});

test('corner growth stops at the margins and keeps the opposite corner fixed',()=>{
  assert.deepEqual(resizeFigureFrame(frame,'nw',-10000,-10000,viewport),{x:8,y:8,width:792,height:592});
  assert.deepEqual(resizeFigureFrame(frame,'se',10000,10000,viewport),{x:200,y:150,width:992,height:742});
});

test('a small viewport reduces the minimum window to its usable interior',()=>{
  const small={width:320,height:240},expected={x:8,y:8,width:304,height:224};
  assert.deepEqual(initialFigureFrame(small),expected);
  assert.deepEqual(clampFigureFrame(frame,small),expected);
  assert.deepEqual(moveFigureFrame(frame,300,-300,small),expected);
  for(const edge of ['n','ne','e','se','s','sw','w','nw'])assert.deepEqual(resizeFigureFrame(expected,edge,500,-500,small),expected);
});

test('shrinking the viewport recovers an off-screen persisted window',()=>{
  assert.deepEqual(clampFigureFrame({x:1800,y:900,width:900,height:700},{width:800,height:600}),{x:8,y:8,width:784,height:584});
});

test('invalid persisted values, invalid deltas and invalid edges produce finite safe frames',()=>{
  const fallback=initialFigureFrame(viewport);
  for(const bad of [null,undefined,{},'not a frame',{x:NaN,y:Infinity,width:-1,height:'large'}])assert.deepEqual(clampFigureFrame(bad,viewport),fallback);
  assert.deepEqual(moveFigureFrame(frame,NaN,Infinity,viewport),frame);
  assert.deepEqual(resizeFigureFrame(frame,'se',NaN,Infinity,viewport),frame);
  assert.deepEqual(resizeFigureFrame(frame,'invalid',100,100,viewport),frame);
  assert.deepEqual(clampFigureFrame({x:-Infinity,y:NaN,width:500,height:400},viewport),{x:350,y:250,width:500,height:400});
});

test('degenerate viewport dimensions never create negative, infinite or off-screen frames',()=>{
  for(const small of [{width:0,height:0},{width:10,height:12},{width:15,height:50}]){
    const result=clampFigureFrame(frame,small);
    assert.ok(Object.values(result).every(Number.isFinite));
    assert.ok(result.width>=0&&result.height>=0&&result.x>=0&&result.y>=0);
    assert.ok(result.x+result.width<=small.width&&result.y+result.height<=small.height);
    assert.deepEqual(moveFigureFrame(result,100,-100,small),result);
  }
});
