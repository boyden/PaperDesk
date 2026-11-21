import test from 'node:test';
import assert from 'node:assert/strict';
import {COLUMN_MIN,RESIZABLE_COLUMNS,clampWidth,readColumnWidths,writeColumnWidths,defaultTitleWidth,frozenWidths,resizeColumn,resetColumn,tableWidth,keyboardWidth,WIDTH_STORAGE_KEY} from '../../web/src/library/columnWidthModel.js';

test('minimum widths follow PD-LIB-006 and stop instead of reversing or hiding', () => {
  assert.deepEqual(COLUMN_MIN,{title:280,tags:120,authors:160,year:88,journal:160,quartile:88,impact:88,importance:128,status:120,date:128});
  assert.equal(clampWidth('year',20),88);assert.equal(clampWidth('year',-500),88);assert.equal(clampWidth('authors',203.6),204);
  assert.equal(clampWidth('title',99999),1600);assert.equal(clampWidth('date',NaN),128);
});

test('stored widths are validated by stable column id; broken or foreign values fall back', () => {
  const store=value=>({getItem:key=>key===WIDTH_STORAGE_KEY?value:null});
  assert.deepEqual(readColumnWidths(store(JSON.stringify({year:120,title:400,starred:50,authors:10,journal:'wide',date:1e9}))),{year:120,title:400});
  assert.deepEqual(readColumnWidths(store('{bad json')),{});
  assert.deepEqual(readColumnWidths(store('[1,2]')),{});
  assert.deepEqual(readColumnWidths({getItem:()=>{throw new Error('denied');}}),{});
  const saved={};const storage={setItem:(k,v)=>{saved[k]=v;},removeItem:k=>{delete saved[k];}};
  assert.equal(writeColumnWidths(storage,{year:100}),true);assert.equal(saved[WIDTH_STORAGE_KEY],'{"year":100}');
  assert.equal(writeColumnWidths(storage,{}),true);assert.equal(WIDTH_STORAGE_KEY in saved,false,'reset removes the preference');
  assert.equal(writeColumnWidths({setItem:()=>{throw new Error('quota');}},{year:100}),false);
});

test('first manual change freezes measured visible widths; later changes touch only the dragged column', () => {
  const visible=['title','tags','authors','year','date'];
  const frozen=frozenWidths({},{title:512.4,tags:130,authors:170,year:90,date:140},visible);
  assert.deepEqual(frozen,{title:512,tags:130,authors:170,year:90,date:140});
  const next=resizeColumn(frozen,'authors',240);
  for(const id of visible.filter(id=>id!=='authors'))assert.equal(next[id],frozen[id]);
  assert.equal(next.authors,240);
  assert.equal(resizeColumn(frozen,'year',10).year,88);
  assert.equal(tableWidth(next,visible),512+130+240+90+140+34+78);
});

test('single-column reset uses the adaptive default for the current width and keeps other columns', () => {
  const visible=['title','tags','authors','year','journal','importance','date'];
  assert.equal(defaultTitleWidth(1400,visible),1400-(120+160+88+160+128+128+34+78));
  assert.equal(defaultTitleWidth(600,visible),280,'title never below its minimum');
  const widths={title:700,authors:300,year:150};
  assert.deepEqual(resetColumn(widths,'year',1400,visible),{title:700,authors:300,year:88});
  assert.equal(resetColumn(widths,'title',1400,visible).title,defaultTitleWidth(1400,visible));
});

test('keyboard steps are 8 px and 32 px with Shift; other keys are ignored', () => {
  assert.equal(keyboardWidth(100,'ArrowRight',false),108);assert.equal(keyboardWidth(100,'ArrowLeft',true),68);
  assert.equal(keyboardWidth(100,'Enter',false),null);
  assert.deepEqual(RESIZABLE_COLUMNS,['title','tags','authors','year','journal','quartile','impact','importance','status','date']);
});
