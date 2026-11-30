import test from 'node:test';
import assert from 'node:assert/strict';
import {readerLayoutCommand} from '../../web/src/reader/readerLayoutCommand.js';

const input=Object.freeze({width:1280,leftOpen:true,rightOpen:true,leftWidth:228,rightWidth:360,lastOpened:'right',left:'docked',right:'docked'});
test('MCP widths400/600 use the actual workspace and keep both panels docked',()=>{
  const actual=readerLayoutCommand({left_width:400,right_width:600},input);
  assert.equal(actual.leftWidth,400);assert.equal(actual.rightWidth,600);assert.equal(actual.main,264);
  assert.equal(actual.left,'docked');assert.equal(actual.right,'docked');
});
test('the same real gutter boundary applies to either MCP width and rejects unreachable requests before changes',()=>{
  for(const [side,limit] of [['left',904],['right',1036]]){
    const actual=readerLayoutCommand({[side+'_width']:limit},input);
    assert.equal(actual.main,0);assert.equal(actual[side+'Width'],limit);
    assert.equal(actual[side==='left'?'rightWidth':'leftWidth'],side==='left'?360:228);
    assert.throws(()=>readerLayoutCommand({[side+'_width']:limit+1},input),RangeError);
  }
  assert.throws(()=>readerLayoutCommand({left_width:900,right_width:900},input),RangeError);
  assert.equal(input.leftWidth,228);assert.equal(input.rightWidth,360);
});
test('an MCP change preserves the other displayed width after a temporary viewport clamp',()=>{
  const actual=readerLayoutCommand({left_width:400},{...input,leftWidth:700,rightWidth:564});
  assert.equal(actual.leftWidth,400);assert.equal(actual.rightWidth,564);assert.equal(actual.main,300);
});
test('narrow drawers share their viewport boundary without compressing the PDF',()=>{
  const narrow={...input,width:800,left:'hidden',right:'drawer'};
  const actual=readerLayoutCommand({right_width:784},narrow);
  assert.equal(actual.right,'drawer');assert.equal(actual.rightWidth,784);assert.equal(actual.main,800);
  assert.throws(()=>readerLayoutCommand({right_width:785},narrow),RangeError);
});
test('opening a panel and changing its width use one resulting geometry',()=>{
  const actual=readerLayoutCommand({left_open:true,left_width:400},{...input,leftOpen:false,left:'closed'});
  assert.equal(actual.left,'docked');assert.equal(actual.leftWidth,400);assert.equal(actual.rightWidth,360);
});
