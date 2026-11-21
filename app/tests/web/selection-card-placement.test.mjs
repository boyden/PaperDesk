import test from 'node:test';
import assert from 'node:assert/strict';
import {placeSelectionTranslation} from '../../web/src/translation/selectionTranslation.js';

const wide={left:0,top:0,right:1200,bottom:900};
const selection={left:220,top:500,right:320,bottom:530};
const bottom=card=>card.top+card.maxHeight;
function within(card,bounds){
  assert.ok(card,'visible selection has a placement');
  for(const key of ['left','top','width','maxHeight'])assert.ok(Number.isFinite(card[key]),key);
  assert.ok(card.width>0&&card.maxHeight>0);
  assert.ok(card.left>=bounds.left&&card.top>=bounds.top);
  assert.ok(card.left+card.width<=bounds.right+1e-8&&bottom(card)<=bounds.bottom+1e-8);
}
function overlap(card,rect){
  return Math.max(0,Math.min(card.left+card.width,rect.right)-Math.max(card.left,rect.left))*
    Math.max(0,Math.min(bottom(card),rect.bottom)-Math.max(card.top,rect.top));
}

test('first placement is above-right with a 12px gap even when the side also has room',()=>{
  const card=placeSelectionTranslation(selection,wide,{height:300});
  assert.deepEqual(card,{left:332,top:188,width:360,maxHeight:300});
  assert.equal(bottom(card),selection.top-12);
  assert.equal(overlap(card,selection),0);
});

test('right edge overflow uses above-left instead of clamping a right-side card over the selection',()=>{
  const anchor={left:700,top:500,right:800,bottom:530};
  const card=placeSelectionTranslation(anchor,{...wide,right:1000},{height:300});
  assert.deepEqual(card,{left:328,top:188,width:360,maxHeight:300});
  assert.equal(card.left+card.width,anchor.left-12);
  assert.equal(bottom(card),anchor.top-12);
});

test('an upper slot shrinks the card before using a spacious lower slot',()=>{
  const anchor={left:100,top:260,right:150,bottom:290};
  const card=placeSelectionTranslation(anchor,wide,{height:400});
  assert.deepEqual(card,{left:162,top:12,width:360,maxHeight:236});
  assert.ok(card.maxHeight>=180&&card.maxHeight<400);
  assert.equal(bottom(card),anchor.top-12);
});

test('less than minimum space above falls below-right, and below-left when right cannot fit',()=>{
  const top={left:100,top:120,right:150,bottom:150};
  const right=placeSelectionTranslation(top,wide,{height:400});
  assert.deepEqual(right,{left:162,top:162,width:360,maxHeight:400});
  const rightEdge={left:800,top:120,right:850,bottom:150};
  const left=placeSelectionTranslation(rightEdge,{...wide,right:1000},{height:400});
  assert.deepEqual(left,{left:428,top:162,width:360,maxHeight:400});
});

test('narrow PDF columns keep controls reachable and choose a zero-overlap upper fallback',()=>{
  const bounds={left:0,top:0,right:360,bottom:800};
  const anchor={left:100,top:450,right:200,bottom:480};
  const card=placeSelectionTranslation(anchor,bounds,{height:320});
  within(card,bounds);
  assert.equal(card.width,336);assert.equal(card.left,12);
  assert.equal(bottom(card),anchor.top-12);assert.equal(overlap(card,anchor),0);
});

test('visual viewport offsets and a zoom-constrained CSS viewport retain the upper gap',()=>{
  const bounds={left:320,top:160,right:820,bottom:620};
  const anchor={left:580,top:430,right:620,bottom:450};
  const card=placeSelectionTranslation(anchor,bounds,{height:400});
  within(card,bounds);
  assert.equal(card.top,172);assert.equal(card.maxHeight,246);
  assert.equal(bottom(card),anchor.top-12);assert.equal(overlap(card,anchor),0);
});

test('a toolbar blocks the upper slot, so placement uses an unobstructed lower slot',()=>{
  const bounds={left:20,top:100,right:1000,bottom:850};
  const anchor={left:80,top:340,right:280,bottom:400};
  const toolbar={left:32,top:280,right:988,bottom:330};
  const card=placeSelectionTranslation(anchor,bounds,{height:300},toolbar);
  within(card,bounds);assert.equal(card.top,anchor.bottom+12);
  assert.equal(overlap(card,toolbar),0);assert.equal(overlap(card,anchor),0);
});

test('when all four positions fail, the fallback minimizes selection coverage within the PDF',()=>{
  const bounds={left:0,top:0,right:600,bottom:450};
  const anchor={...bounds};
  const card=placeSelectionTranslation(anchor,bounds,{height:320});
  within(card,bounds);
  assert.equal(card.maxHeight,180,'the minimum legal height minimizes unavoidable text coverage');
  assert.equal(overlap(card,anchor),360*180);
});

test('tiny viewports temporarily constrain remembered sizes without altering the preference',()=>{
  const preference={width:500,height:600};
  const tiny={left:20,top:40,right:260,bottom:200};
  const card=placeSelectionTranslation({left:100,top:100,right:150,bottom:120},tiny,preference);
  within(card,tiny);assert.equal(card.width,216);assert.equal(card.maxHeight,136);
  assert.deepEqual(preference,{width:500,height:600});
  const restored=placeSelectionTranslation({left:800,top:900,right:900,bottom:930},{left:0,top:0,right:2000,bottom:1400},preference);
  assert.equal(restored.width,500);assert.equal(restored.maxHeight,600);
});

test('empty, offscreen and malformed regions hide safely; partially visible fragments remain usable',()=>{
  assert.equal(placeSelectionTranslation(null,wide),null);
  assert.equal(placeSelectionTranslation({left:-200,top:100,right:-10,bottom:130},wide),null);
  assert.equal(placeSelectionTranslation({...selection,left:NaN},wide),null);
  assert.equal(placeSelectionTranslation(selection,{left:0,top:0,right:0,bottom:0}),null);
  const partial={left:-100,top:500,right:100,bottom:530};
  const card=placeSelectionTranslation(partial,wide,{width:Infinity,height:NaN});
  within(card,wide);assert.equal(card.left,112);assert.equal(bottom(card),partial.top-12);
});

test('edge selections across zoom-sized viewports never produce negative or overflowing geometry',()=>{
  for(const width of [180,320,640,1200])for(const height of [150,360,900]){
    const bounds={left:35,top:70,right:35+width,bottom:70+height};
    for(const x of [36,35+width/2,34+width])for(const y of [71,70+height/2,69+height]){
      const anchor={left:x,top:y,right:Math.min(bounds.right,x+20),bottom:Math.min(bounds.bottom,y+14)};
      within(placeSelectionTranslation(anchor,bounds,{height:480}),bounds);
    }
  }
});
