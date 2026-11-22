import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';

const require=createRequire(new URL('../../package.json',import.meta.url));
async function component(file){
  const output=await build({entryPoints:[fileURLToPath(new URL('../../web/src/'+file,import.meta.url))],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent'});
  const module={exports:{}};
  Function('require','module','exports',output.outputFiles[0].text)(require,module,module.exports);
  return module.exports;
}
const {BulkToolbar}=await component('library/LibraryTools.jsx');
const {LibraryActions}=await component('library/LibraryActions.jsx');
const {ReadingStatusMenu,createReadingStatusSaver}=await component('library/ReadingStatusMenu.jsx');
const {PaperTable}=await component('library/PaperTable.jsx');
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
  let calls=0;const html=render(ReadingStatusMenu,{paper:{id:'abcdef',title:'Synthetic paper',status:'reading'},onChange(){calls++;}});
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
  const paper={id:'abcdef',status:'unread',title:'Synthetic paper',tags:[],page:1,pages:3};
  const html=render(PaperTable,{rows:[paper],selected:[],setSelected(){},sort:'title',dir:'asc',onSort(){},onStatus(){}});
  assert.match(html,/aria-label="阅读状态 · Synthetic paper"/);assert.match(html,/href="\/papers\/abcdef" target="_blank"/);
  assert.equal((html.match(/type="checkbox"/g)||[]).length,2);assert.equal((html.match(/<select/g)||[]).length,1);
});
test('custom widths fill the container through the title until it is set, then through the actions column',()=>{
  const paper={id:'abcdef',status:'unread',title:'Synthetic paper',tags:[]};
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
