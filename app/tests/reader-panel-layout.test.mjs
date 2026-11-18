import test from 'node:test';
import assert from 'node:assert/strict';
import {readerPanelLayout,readReaderLayout,actionableResume} from '../web/src/readerPanelLayout.js';

test('first opening is focused and paper preference is scoped and validated',()=>{
  assert.equal(readReaderLayout({getItem:()=>null},'a').leftOpen,false);
  let key;const saved=readReaderLayout({getItem:k=>{key=k;return JSON.stringify({leftOpen:true,rightOpen:true,rightWidth:900,leftTab:'bad',rightTab:'ai'});}},'paper-a');
  assert.equal(key,'paperdesk.reader.layout.paper-a');assert.equal(saved.rightWidth,480);assert.equal(saved.leftTab,'outline');assert.equal(saved.rightTab,'ai');
});
test('malformed or unavailable preference storage keeps safe focused defaults',()=>{
  assert.equal(readReaderLayout({getItem:()=>'{bad'},'a').rightOpen,false);
  assert.equal(readReaderLayout({getItem:()=>{throw Error('denied');}},'a').rightWidth,360);
});
test('two panels dock at exactly 600px body and the new right panel overlays below it',()=>{
  assert.deepEqual(readerPanelLayout({width:1188,leftOpen:true,rightOpen:true}),{left:'docked',right:'docked',main:600});
  assert.deepEqual(readerPanelLayout({width:1187,leftOpen:true,rightOpen:true}),{left:'docked',right:'drawer',main:959});
});
test('a new left panel preserves the existing right dock when both cannot fit',()=>{
  assert.deepEqual(readerPanelLayout({width:1100,leftOpen:true,rightOpen:true,lastOpened:'left'}),{left:'drawer',right:'docked',main:740});
});
test('1023 uses only the latest drawer while 1024 permits a fitting dock',()=>{
  assert.deepEqual(readerPanelLayout({width:1023,leftOpen:true,rightOpen:true,lastOpened:'right'}),{left:'hidden',right:'drawer',main:1023});
  assert.deepEqual(readerPanelLayout({width:1024,leftOpen:true,rightOpen:false}),{left:'docked',right:'closed',main:796});
});
test('single side has exact 600/599 dock boundary for its requested width',()=>{
  assert.equal(readerPanelLayout({width:1080,rightOpen:true,rightWidth:480}).right,'docked');
  assert.equal(readerPanelLayout({width:1079,rightOpen:true,rightWidth:480}).right,'drawer');
});
test('narrowing and widening derives geometry without mutating the paper preference',()=>{
  const preference=Object.freeze({leftOpen:true,rightOpen:true,lastOpened:'left'});
  assert.equal(readerPanelLayout({...preference,width:320}).right,'hidden');
  assert.equal(readerPanelLayout({...preference,width:1440}).right,'docked');
  assert.equal(preference.rightOpen,true);
});
test('diagnostics alone never create an actionable resume banner',()=>{
  assert.equal(actionableResume({reason:'unknown_position',warnings:['source_conflict']},8),null);
  assert.equal(actionableResume({reason:'explicit',resume:{page:8,offset:.4}},8),null);
});
test('only stale or uncertain times with a valid fixed target offer resume',()=>{
  for(const reason of ['stale','unknown_time','future_time']){
    const target={page:8,offset:.4};assert.equal(actionableResume({reason,resume:target},8),target);
  }
});
test('malformed saved targets are not clamped into invented resume actions',()=>{
  for(const resume of [{page:0,offset:0},{page:9,offset:0},{page:1.5,offset:0},{page:8,offset:1},{page:8,offset:NaN},null])assert.equal(actionableResume({reason:'stale',resume},8),null);
});
