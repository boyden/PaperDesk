import test from 'node:test';
import assert from 'node:assert/strict';
import {COLUMN_MIN,RESIZABLE_COLUMNS,clampWidth,readColumnWidths,writeColumnWidths,defaultTitleWidth,frozenWidths,resizeColumn,resetColumn,tableWidth,displayWidths,dragStartWidths,keyboardWidth,WIDTH_STORAGE_KEY} from '../../web/src/library/columnWidthModel.js';

test('minimum widths follow PD-LIB-006 and stop instead of reversing or hiding', () => {
  assert.deepEqual(COLUMN_MIN,{title:280,tags:120,authors:160,year:88,journal:160,quartile:88,impact:88,importance:128,status:88,date:128});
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
  assert.equal(tableWidth(next,visible),512+130+240+90+140+34+40);
});

test('single-column reset uses the adaptive default for the current width and keeps other columns', () => {
  const visible=['title','tags','authors','year','journal','importance','date'];
  assert.equal(defaultTitleWidth(1400,visible),1400-(120+160+88+160+128+128+34+40));
  assert.equal(defaultTitleWidth(600,visible),280,'title never below its minimum');
  const widths={title:700,authors:300,year:150};
  assert.deepEqual(resetColumn(widths,'year',1400,visible),{title:700,authors:300,year:88});
  assert.deepEqual(resetColumn(widths,'title',1400,visible),{authors:300,year:150},'title reset drops the stored width; the display fills it');
  assert.equal(displayWidths({},visible,1400).title,defaultTitleWidth(1400,visible),'an unstored title shows the adaptive default');
});

test('r33: leftover container width goes to the title for display only; wider totals keep stored widths', () => {
  const visible=['title','tags','authors','date'];
  const saved={title:400,tags:150,authors:200,date:128};
  const stored=tableWidth(saved,visible);
  assert.equal(stored,400+150+200+128+34+40);
  const wide=displayWidths(saved,visible,1500);
  assert.deepEqual(wide,{title:400+(1500-stored),tags:150,authors:200,date:128});
  assert.equal(Object.values(wide).reduce((a,b)=>a+b,0)+34+40,1500,'display total equals the container: actions on the right edge');
  assert.deepEqual(saved,{title:400,tags:150,authors:200,date:128},'display never writes back');
  assert.deepEqual(displayWidths(saved,visible,stored),saved,'exactly full: no change');
  assert.deepEqual(displayWidths(saved,visible,600),saved,'narrower container: stored widths, the table scrolls');
  assert.equal(displayWidths({tags:150},visible,1500).title,1500-(150+160+128+34+40),'unstored title fills from its minimum');
  // Continuity: widening another column while filled shrinks the displayed title 1:1 until the stored width.
  for(const dx of [0,50,100,1500-stored,1500-stored+40]){
    const d=displayWidths(resizeColumn(saved,'tags',150+dx),visible,1500);
    assert.equal(d.title,Math.max(400,400+(1500-stored)-dx));
  }
});

test('r33: manual changes store only the changed column; a title change starts from its displayed edge', () => {
  const visible=['title','tags','authors','year'];
  const measured={title:900.4,tags:120,authors:160,year:88};
  const first=dragStartWidths({},measured,visible,'tags',1302);
  assert.deepEqual(first,{tags:120,authors:160,year:88},'first non-title change does not freeze the filled title');
  assert.equal(displayWidths(first,visible,1302).title,1302-(120+160+88+34+40),'no jump on the first change');
  const title=dragStartWidths({tags:200},measured,visible,'title',1302);
  assert.equal(title.title,1302-(200+160+88+34+40),'title starts from the displayed width');
  assert.equal(dragStartWidths({title:300,tags:200},measured,visible,'title',2000).title,2000-(200+160+88+34+40));
  assert.equal(dragStartWidths({title:300,tags:200},measured,visible,'tags',2000).title,300,'a saved title is kept as is');
  assert.equal(dragStartWidths({title:1200},measured,visible,'title',800).title,1200,'overflowing title starts from its stored width');
});

test('keyboard steps are 8 px and 32 px with Shift; other keys are ignored', () => {
  assert.equal(keyboardWidth(100,'ArrowRight',false),108);assert.equal(keyboardWidth(100,'ArrowLeft',true),68);
  assert.equal(keyboardWidth(100,'Enter',false),null);
  assert.deepEqual(RESIZABLE_COLUMNS,['title','tags','authors','year','journal','quartile','impact','importance','status','date']);
});
