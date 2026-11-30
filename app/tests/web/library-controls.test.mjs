import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';

const require=createRequire(new URL('../../package.json',import.meta.url));
async function component(file){
  const output=await build({stdin:{contents:`export * from './${file}'; export {setLanguage} from './shared/i18n';`,resolveDir:fileURLToPath(new URL('../../web/src/',import.meta.url))},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent'});
  const module={exports:{}};
  Function('require','module','exports',output.outputFiles[0].text)(require,module,module.exports);
  return module.exports;
}
const {BulkToolbar}=await component('library/LibraryTools.jsx');
const {LibraryActions}=await component('library/LibraryActions.jsx');
const {ReadingStatusMenu,createReadingStatusSaver,statusPopupPosition}=await component('library/ReadingStatusMenu.jsx');
const {PaperTable,setLanguage}=await component('library/PaperTable.jsx');
const rows=[{id:'a'},{id:'b'},{id:'c'}],pageRows=rows.slice(0,2);
const base={selected:[],setSelected(){},rows,pageRows,folders:[],reload(){},notify(){}};
const render=(C,props)=>renderToStaticMarkup(React.createElement(C,props));

test('an unselected list has no batch bar or duplicate page-select control',()=>{
  assert.equal(render(BulkToolbar,{...base,layout:'list'}),'');
});
test('grid selection stays available before selection without exposing batch actions',()=>{
  const html=render(BulkToolbar,{...base,layout:'grid'});
  assert.equal((html.match(/type="checkbox"/g)||[]).length,1);
  assert.match(html,/选择当前页/);assert.doesNotMatch(html,/bulk-toolbar|批量移动|导出所选/);
});
test('selected list exposes its count and explicit whole-result action without another checkbox',()=>{
  const html=render(BulkToolbar,{...base,selected:['a','b'],layout:'list'});
  assert.match(html,/已选.*2/);assert.match(html,/选择全部 3 条筛选结果/);
  assert.doesNotMatch(html,/type="checkbox"/);assert.match(html,/ids=a,b/);
});
test('selected grid has one current-page checkbox and uses the same selected export identity',()=>{
  const html=render(BulkToolbar,{...base,selected:['a','b'],layout:'grid'});
  assert.equal((html.match(/type="checkbox"/g)||[]).length,1);
  assert.match(html,/bulk-toolbar/);assert.match(html,/ids=a,b/);
});
test('closed library menus show a single import action and execute no callbacks',()=>{
  let calls=0;const html=render(LibraryActions,{onImport(){calls++;},onImportFolder(){calls++;},onRepair(){calls++;},exportHref:'/api/export/bibtex?ids=a',exportCount:1});
  assert.match(html,/导入文献/);assert.equal((html.match(/>导入文献</g)||[]).length,1);
  assert.equal((html.match(/aria-haspopup="menu"/g)||[]).length,2);
  assert.doesNotMatch(html,/role="menuitem"|导入文件夹|补全元数据/);assert.equal(calls,0);
});
test('loading the library disables the import and menu triggers',()=>{
  const html=render(LibraryActions,{disabled:true,onImport(){}});
  assert.equal((html.match(/ disabled=""/g)||[]).length,3);
});


test('reading status exposes exactly the three native choices and starts at the confirmed value',()=>{
  let calls=0;const html=render(ReadingStatusMenu,{paper:{id:'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',title:'Synthetic paper',status:'reading'},onChange(){calls++;}});
  assert.equal((html.match(/<option /g)||[]).length,3);assert.match(html,/<option value="reading" selected=""/);
  assert.match(html,/未读/);assert.match(html,/阅读中/);assert.match(html,/已读/);assert.doesNotMatch(html,/<a /);assert.equal(calls,0);
});
test('one pending status write cannot start another write and uses the chosen status',async()=>{
  const saver=createReadingStatusSaver(),calls=[];let finish;
  const first=saver.save('reading',value=>{calls.push(value);return new Promise(resolve=>{finish=resolve;});});
  const second=saver.save('done',value=>{calls.push(value);});
  assert.equal(first,second);assert.equal(saver.busy,true);await Promise.resolve();assert.deepEqual(calls,['reading']);
  finish({status:'reading'});assert.deepEqual(await first,{status:'reading'});assert.equal(saver.busy,false);
});
test('failed status writes keep the confirmed paper untouched and allow an explicit retry',async()=>{
  const paper={status:'unread'},saver=createReadingStatusSaver(),calls=[];
  await assert.rejects(saver.save('done',value=>{calls.push(value);throw Error('write failed');}),/write failed/);
  assert.equal(paper.status,'unread');assert.equal(saver.busy,false);
  await saver.save('done',value=>{calls.push(value);paper.status=value;});assert.equal(paper.status,'done');assert.deepEqual(calls,['done','done']);
});
test('paper table offers a direct status selector beside the title without changing link or selection scope',()=>{
  const paper={id:'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',status:'unread',title:'Synthetic paper',tags:[],page:1,pages:3};
  const html=render(PaperTable,{rows:[paper],selected:[],setSelected(){},sort:'title',dir:'asc',onSort(){},onStatus(){}});
  assert.match(html,/aria-label="阅读状态 · Synthetic paper"/);assert.match(html,/href="\/papers\/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" target="_blank"/);
  assert.equal((html.match(/type="checkbox"/g)||[]).length,2);assert.equal((html.match(/<select/g)||[]).length,1);
});
test('custom widths fill the container through the title until it is set, then through the actions column',()=>{
  const paper={id:'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',status:'unread',title:'Synthetic paper',tags:[]};
  const props={rows:[paper],selected:[],setSelected(){},sort:'title',dir:'asc',onSort(){},onColumnWidths(){}};
  const unset=render(PaperTable,{...props,columnWidths:{tags:150}});
  assert.match(unset,/class="paper-table[^"]*custom-widths[^"]*" style="width:max\(100%, \d+px\)"/);
  assert.match(unset,/<col class="c-title"\/>/,'unset title col stays auto so it takes the leftover');
  assert.match(unset,/<col class="c-actions"\/>/);assert.doesNotMatch(unset,/fill-actions/);
  const set=render(PaperTable,{...props,columnWidths:{title:300,tags:150}});
  assert.match(set,/<col class="c-title" style="width:300px"\/>/,'a set title shows exactly its stored width');
  assert.match(set,/<col class="c-tags" style="width:150px"\/>/);
  assert.match(set,/<col class="c-actions" style="width:auto"\/>/,'the actions column takes the leftover');
  assert.match(set,/class="paper-table[^"]*fill-actions/);
});


test('short status header keeps its reading-status accessibility in both languages',()=>{
 const paper={id:'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',status:'reading',title:'A long accessible paper title',tags:[]};
 for(const lang of ['zh','en']){
  setLanguage(lang);
  try{
   const html=render(PaperTable,{rows:[paper],selected:[],setSelected(){},sort:'title',dir:'asc',onSort(){},onStatus(){}});
   assert.match(html,lang==='en'?/<th class="pt-state">Status</:/<th class="pt-state">状态</);
   assert.match(html,lang==='en'?/aria-label="Reading status · A long accessible paper title"/:/aria-label="阅读状态 · A long accessible paper title"/);
   assert.match(html,/class="paper-table-wrap" role="region"[^>]*tabindex="0"/);
   assert.doesNotMatch(html,/pt-narrow-line/);
  }finally{setLanguage('zh');}
 }
});

test('a title-only width preference keeps all normally visible columns, while explicit hidden choices still win',()=>{
 const props={rows:[{id:'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',status:'unread',title:'Synthetic',tags:[]}],selected:[],setSelected(){},sort:'title',dir:'asc',onSort(){}};
 const widths={title:300,status:88},before=JSON.stringify(widths);
 const html=render(PaperTable,{...props,columnWidths:widths});
 const tableClass=html.match(/<table[^>]*class="([^"]+)"/)[1];
 for(const id of ['authors','year','journal','status','date','tags','importance'])assert.doesNotMatch(tableClass,new RegExp('hide-'+id+'(?: |$)'));
 assert.match(html,/<col class="c-state" style="width:88px"/);assert.equal(JSON.stringify(widths),before);
 const hidden=render(PaperTable,{...props,columnWidths:widths,columnPreference:{status:false,authors:false}});
 assert.match(hidden,/<table[^>]*class="[^"]*hide-status/);assert.match(hidden,/<table[^>]*class="[^"]*hide-authors/);
});


test('status feedback positioning stays inside desktop and narrow viewports without changing the table scroll',()=>{
 for(const viewport of [{width:1280,height:720},{width:320,height:360}]){
  const rect={left:viewport.width-30,top:viewport.height-32,bottom:viewport.height-4};
  const position=statusPopupPosition(rect,280,64,viewport);
  assert.ok(position.left>=8&&position.left+Math.min(280,viewport.width-16)<=viewport.width-8);
  assert.ok(position.top>=8&&position.top+64<=viewport.height-8);
  assert.ok(position.top<rect.top,'bottom-edge feedback fits above its anchor');
  const upper=statusPopupPosition({left:42,top:5,bottom:25},280,64,viewport);
  assert.equal(upper.top,29);assert.ok(upper.left>=8);
 }
});


test('status error fits the actual workspace beside navigation, not merely the viewport',()=>{
 const viewport={width:320,height:720},workspace={left:44,right:320,top:0,bottom:720};
 const position=statusPopupPosition({left:250,top:309.5,bottom:337.5},280,36,viewport,workspace);
 assert.equal(position.maxWidth,260);assert.ok(position.left>=workspace.left+8);
 assert.ok(position.left+position.maxWidth<=workspace.right-8);
 assert.equal(position.top,341.5);
 for(const {viewport,workspace,height} of [
  {viewport:{width:390,height:720},workspace:{left:73,right:390,top:0,bottom:720},height:90},
  {viewport:{width:320,height:360},workspace:{left:61,right:320,top:28,bottom:360},height:180},
  {viewport:{width:1280,height:720},workspace:{left:240,right:1280,top:20,bottom:1100},height:64},
  {viewport:{width:320,height:120},workspace:{left:44,right:320,top:0,bottom:120},height:300}]){
   const position=statusPopupPosition({left:viewport.width-24,top:viewport.height-32,bottom:viewport.height-4},280,height,viewport,workspace);
   assert.ok(position.left>=Math.max(0,workspace.left)+8);
   assert.ok(position.left+position.maxWidth<=Math.min(viewport.width,workspace.right)-8);
   assert.ok(position.top>=Math.max(0,workspace.top)+8);
   assert.ok(position.top+Math.min(height,position.maxHeight)<=Math.min(viewport.height,workspace.bottom)-8);
 }
});
