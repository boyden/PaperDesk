import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const require=createRequire(new URL('../../package.json',import.meta.url));
const output=await build({stdin:{contents:"export {FigureCatalog,FigureRegionEditor} from './reader/FigureCatalog.jsx';export {setLanguage} from './shared/i18n.js';",resolveDir:fileURLToPath(new URL('../../web/src/',import.meta.url))},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent'});
const module={exports:{}};Function('require','module','exports',output.outputFiles[0].text)(require,module,module.exports);
const {FigureCatalog,FigureRegionEditor,setLanguage}=module.exports;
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
test('source labels identify the same image in headings, accessible buttons and thumbnails regardless of list position',()=>{
  const items=[{...figure,id:'t',page:2,caption:'Table 7. Earlier table'},
    {...figure,id:'i',page:4,kind:'image',caption:'Figure 1. Original source figure'},
    {...figure,id:'s',page:8,kind:'image',caption:'Figure S3. Supplement'}];
  for(const language of ['zh','en']){
    setLanguage(language);
    try{
      for(const figures of [items,items.filter(f=>f.kind==='image'),[items[2]]]){
        const html=render(FigureCatalog,{...base,figures});
        const buttons=[...html.matchAll(/class="figure-preview-button" aria-label="([^"]+)"[^]*?<img[^]*?alt="([^"]+)"/g)];
        assert.equal(buttons.length,figures.length);
        figures.forEach((item,i)=>{
          const label=item.caption.split('. ')[0];
          assert.equal(buttons[i][1],language==='en'?`Open page ${item.page} ${label}`:`打开第 ${item.page} 页 ${label}`);
          assert.equal(buttons[i][2],label);
          assert.ok(html.includes('catalog-label">'+label+'<'));
        });
      }
    }finally{setLanguage('zh');}
  }
});
test('unnumbered user figures retain the displayed manual or corrected name instead of inventing a number',()=>{
  const html=render(FigureCatalog,{...base,figures:[{...figure,id:'m',page:3,caption:'My crop',manual:true},
    {...figure,id:'c',page:6,caption:'Corrected crop',corrected:true}]});
  assert.match(html,/aria-label="打开第 3 页 手动框选"/);assert.match(html,/alt="手动框选"/);
  assert.match(html,/aria-label="打开第 6 页 已校正图表"/);assert.match(html,/alt="已校正图表"/);
});
test('cell actions and algorithm metadata each remain inside a closed details section',()=>{
  const html=render(FigureCatalog,base),table=html.match(/<details class="catalog-table">([\s\S]*?)<\/details>/)?.[1];
  assert.ok(table?.includes('复制表格'));assert.ok(table?.includes('/table.csv'));assert.ok(table?.includes('避免电子表格执行公式'));
  assert.doesNotMatch(html.replace(/<details class="catalog-table">[\s\S]*?<\/details>/,''),/复制表格|table\.csv/);
  // QA A18: detection details (type, method) live only inside the card's closed ⋯ menu; a short caption has no toggle.
  const menu=html.match(/<details class="catalog-menu">([\s\S]*?)<\/details>/)?.[1];
  assert.match(menu,/<div class="catalog-figure-details"><p>类型：表格<\/p><p>识别方式：网格表格<\/p><\/div>/);
  assert.doesNotMatch(html.replace(/<details class="catalog-menu">[\s\S]*?<\/details>/,''),/网格表格|catalog-figure-details/);
  assert.doesNotMatch(html,/catalog-details-toggle|识别详情|展开图注/,'no toggle when the caption is not truncated');
  assert.doesNotMatch(html,/点击放大/,'no per-card zoom label; the image itself opens');
});
test('long captions show about two lines with an accessible expand; short captions show in full (PD-FIG-001)',async()=>{
  const {figureCaptionPreview}=await import('../../web/src/reader/figureEditing.js');
  assert.deepEqual(figureCaptionPreview('Short caption.'),{text:'Short caption.',truncated:false});
  assert.deepEqual(figureCaptionPreview(''),{text:'',truncated:false});
  const long='Overview of the synthetic pipeline with several stages and repeated wording '.repeat(4);
  const preview=figureCaptionPreview(long);
  assert.equal(preview.truncated,true);assert.ok(preview.text.endsWith('…'));assert.ok(preview.text.length<=101);
  assert.ok(long.startsWith(preview.text.slice(0,-1)),'the preview is a prefix cut at a word');
  const cjk=figureCaptionPreview('合成图注'.repeat(20));
  assert.equal(cjk.truncated,true);assert.ok(cjk.text.length<=51,'wide characters count double');
  const html=render(FigureCatalog,{...base,figures:[{...figure,kind:'image',source:'vector',caption:'Figure 3. '+long+'with a distinctive closing clause.'}]});
  assert.match(html,/<p id="([^"]+)" class="catalog-caption">[^<]*…<\/p><button type="button" class="catalog-details-toggle" aria-expanded="false" aria-controls="\1">[^]*?展开图注<\/button>/);
  assert.doesNotMatch(html,/distinctive closing clause/,'the full caption is not rendered until expanded');
  assert.match(html.match(/<details class="catalog-menu">([\s\S]*?)<\/details>/)[1],/识别方式：矢量图/,'details stay reachable from the menu');
});
test('uncertain table extraction keeps its crop and exposes no copy or CSV action',()=>{
  const html=render(FigureCatalog,{...base,figures:[{...figure,caption:'Unknown table region',cells:[],corrected:true}]});
  assert.match(html,/catalog-label[^>]*>已校正图表</);assert.doesNotMatch(html,/未匹配图号/);assert.match(html,/figure-preview-button/);assert.match(html,/未识别出可靠单元格/);assert.doesNotMatch(html,/复制表格|table\.csv/);
});
test('an empty catalog shows no placeholder card and keeps the add entry',()=>{
  const html=render(FigureCatalog,{...base,figures:[]});
  assert.doesNotMatch(html,/catalog-card/);assert.match(html,/添加/);
  // QA A16/A17: no always-on explanation, no zero-count chips, one grey line and one button.
  assert.match(html,/<div class="side-empty" role="status"><p>尚未识别出图表<\/p><div class="side-empty-actions"><button class="btn small">[^]*框选图表<\/button>/);
  assert.doesNotMatch(html,/catalog-filters|side-description|empty-icon|点击图表放大查看/);
});
test('figure filter chips skip empty categories and show only when there is a real choice (QA A16)',async()=>{
  const {figureFilters}=await import('../../web/src/reader/figureEditing.js');
  const image={id:'i',kind:'image'},table={id:'t',kind:'table'};
  assert.deepEqual(figureFilters([image,image]).chips,[],'one category: no filter row');
  assert.deepEqual(figureFilters([table]).chips,[]);
  assert.deepEqual(figureFilters([image,table]).chips,[['all','全部',2],['image','图片',1],['table','表格',1]]);
  const stale=figureFilters([image],'table');
  assert.equal(stale.active,'all','a filter whose category emptied falls back to all');assert.deepEqual(stale.visible,[image]);
  assert.deepEqual(figureFilters([image,table],'table').visible,[table]);
  assert.doesNotMatch(render(FigureCatalog,base),/catalog-filters/,'a single table: no chips');
  assert.match(render(FigureCatalog,{...base,figures:[figure,{...figure,id:'img',kind:'image',caption:'Figure 1. Synthetic'}]}),/class="catalog-filters"[^]*图片 <small>1<\/small>[^]*表格 <small>1<\/small>/);
});
test('one editor exposes number, caption, kind, same-page redraw and accessible precision inputs',()=>{
  const html=render(FigureRegionEditor,{pid:'synthetic-paper',figure:{...figure,startReframe:true},onClose:noop,onSaved:noop});
  assert.match(html,/value="Table 2"/);assert.match(html,/>Synthetic table<\/textarea>/);assert.match(html,/value="table" selected/);
  assert.match(html,/region-redraw-page/);assert.match(html,/横向起点/);assert.match(html,/原 PDF 和已有截图笔记来源保持原样/);
  assert.equal((html.match(/type="submit"/g)||[]).length,1);assert.doesNotMatch(html,/maxLength/);
});
