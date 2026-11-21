import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';

const require=createRequire(new URL('../../package.json',import.meta.url));
const output=await build({entryPoints:[fileURLToPath(new URL('../../web/src/reader/AnnotatedPdfExport.jsx',import.meta.url))],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent'});
const module={exports:{}};Function('require','module','exports',output.outputFiles[0].text)(require,module,module.exports);
const {annotatedPdfReportView,AnnotatedPdfReport}=module.exports;

const report={total:4,exported:1,
  simplified:[{id:'rich',kind:'summary',page:2,excerpt:'**Key** $x$',in_notes_export:true,reasons:[{code:'markdown',label:'Markdown 格式以源文本写入批注'},{code:'formula',label:'公式以 TeX 源文本写入批注'}]}],
  skipped:[{id:'lost',kind:'summary',page:0,excerpt:'history thought',in_notes_export:true,reasons:[{code:'unknown_page',label:'来源页码未知，未猜测页面'}]},
           {id:'mark',kind:'highlight',page:0,excerpt:'only a mark',in_notes_export:false,reasons:[{code:'unknown_page',label:'来源页码未知，未猜测页面'}]}]};

test('report view validates the backend list and counts what the notes export can carry',()=>{
  const view=annotatedPdfReportView(report);
  assert.equal(view.clean,false);assert.equal(view.inNotes,2);assert.equal(view.marksOnly,1);
  assert.equal(annotatedPdfReportView({total:1,exported:1,simplified:[],skipped:[]}).clean,true);
  for(const bad of [null,{},{...report,skipped:null},{...report,simplified:[{id:'x',page:'1',reasons:[]}]}])assert.equal(annotatedPdfReportView(bad),null);
});

test('ready list names each simplified and unwritten note with its reasons and the full notes exports',()=>{
  const html=renderToStaticMarkup(React.createElement(AnnotatedPdfReport,{paperId:'abcdef',state:{status:'ready',view:annotatedPdfReportView(report)},onRetry(){}}));
  assert.match(html,/共 4 条笔记与标注，其中 1 条按原样写入 PDF 批注。/);
  assert.match(html,/1 条以简化形式写入/);assert.match(html,/2 条不会写入 PDF/);
  assert.match(html,/第 2 页/);assert.equal((html.match(/未关联页码/g)||[]).length,2);
  assert.match(html,/Markdown 格式以源文本写入批注；公式以 TeX 源文本写入批注/);assert.match(html,/来源页码未知，未猜测页面/);
  assert.match(html,/href="\/api\/papers\/abcdef\/export\/md"/);assert.match(html,/href="\/api\/papers\/abcdef\/export\/html"/);
  assert.match(html,/其中 1 条是没有个人正文的纯标注/);
});

test('a clean export lists nothing, and loading or failure never shows a list',()=>{
  const clean=renderToStaticMarkup(React.createElement(AnnotatedPdfReport,{paperId:'abcdef',state:{status:'ready',view:annotatedPdfReportView({total:2,exported:2,simplified:[],skipped:[]})},onRetry(){}}));
  assert.match(clean,/共 2 条笔记与标注，其中 2 条按原样写入/);assert.doesNotMatch(clean,/<ul|export\/md/);
  assert.match(renderToStaticMarkup(React.createElement(AnnotatedPdfReport,{paperId:'abcdef',state:{status:'loading'},onRetry(){}})),/role="status"/);
  const failed=renderToStaticMarkup(React.createElement(AnnotatedPdfReport,{paperId:'abcdef',state:{status:'error',message:'boom'},onRetry(){}}));
  assert.match(failed,/role="alert"/);assert.match(failed,/boom/);assert.match(failed,/重试/);
});
