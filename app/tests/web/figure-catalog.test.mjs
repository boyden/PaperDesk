import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const require=createRequire(new URL('../../package.json',import.meta.url));
const output=await build({entryPoints:[fileURLToPath(new URL('../../web/src/reader/FigureCatalog.jsx',import.meta.url))],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent'});
const module={exports:{}};Function('require','module','exports',output.outputFiles[0].text)(require,module,module.exports);
const {FigureCatalog,FigureRegionEditor}=module.exports;
const figure={id:'stable-figure',page:2,rect:[.1,.2,.5,.3],caption:'Table 2. Synthetic table',kind:'table',source:'grid',cells:[['Name','Value'],['=A1','5']]};
const noop=()=>{},base={pid:'synthetic-paper',figures:[figure],onFigure:noop,onLocate:noop,onPin:noop,onCapture:noop,reload:noop,notify:noop};
const render=(C,props)=>renderToStaticMarkup(React.createElement(C,props));

test('a card uses its source number and puts correction controls in the single closed menu',()=>{
  const html=render(FigureCatalog,base);
  assert.match(html,/catalog-label[^>]*>Table 2</);assert.match(html,/第 .*2.* 页/);
  const menu=html.match(/<details class="catalog-menu">([\s\S]*?)<\/details>/)?.[1];
  assert.ok(menu);for(const action of ['编辑图表','重新框选','隐藏','固定查看'])assert.ok(menu.includes(action));
  assert.equal((html.match(/图表操作/g)||[]).length,2);assert.doesNotMatch(html,/<details class="catalog-menu" open/);
  assert.equal((html.match(/>编辑图表</g)||[]).length,1);
});
test('cell actions and algorithm metadata each remain inside a closed details section',()=>{
  const html=render(FigureCatalog,base),table=html.match(/<details class="catalog-table">([\s\S]*?)<\/details>/)?.[1];
  assert.ok(table?.includes('复制表格'));assert.ok(table?.includes('/table.csv'));assert.ok(table?.includes('避免电子表格执行公式'));
  assert.doesNotMatch(html.replace(/<details class="catalog-table">[\s\S]*?<\/details>/,''),/复制表格|table\.csv/);
  const details=html.match(/<details class="catalog-figure-details">([\s\S]*?)<\/details>/)?.[1];
  assert.ok(details?.includes('网格表格'));assert.doesNotMatch(html.replace(/<details class="catalog-figure-details">[\s\S]*?<\/details>/,''),/网格表格/);
});
test('uncertain table extraction keeps its crop and exposes no copy or CSV action',()=>{
  const html=render(FigureCatalog,{...base,figures:[{...figure,caption:'Unknown table region',cells:[],corrected:true}]});
  assert.match(html,/catalog-label[^>]*>已校正图表</);assert.doesNotMatch(html,/未匹配图号/);assert.match(html,/figure-preview-button/);assert.match(html,/未识别出可靠单元格/);assert.doesNotMatch(html,/复制表格|table\.csv/);
});
test('an empty catalog shows no placeholder card and keeps the add entry',()=>{
  const html=render(FigureCatalog,{...base,figures:[]});
  assert.doesNotMatch(html,/catalog-card/);assert.match(html,/暂无此类图表/);assert.match(html,/添加/);assert.match(html,/全部 <small>0<\/small>/);
});
test('one editor exposes number, caption, kind, same-page redraw and accessible precision inputs',()=>{
  const html=render(FigureRegionEditor,{pid:'synthetic-paper',figure:{...figure,startReframe:true},onClose:noop,onSaved:noop});
  assert.match(html,/value="Table 2"/);assert.match(html,/>Synthetic table<\/textarea>/);assert.match(html,/value="table" selected/);
  assert.match(html,/region-redraw-page/);assert.match(html,/横向起点/);assert.match(html,/原 PDF 和已有截图笔记来源保持原样/);
  assert.equal((html.match(/type="submit"/g)||[]).length,1);assert.doesNotMatch(html,/maxLength/);
});
