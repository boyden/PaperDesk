import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {actionableResume} from '../../web/src/reader/readerPanelLayout.js';

const require=createRequire(new URL('../../package.json',import.meta.url));
const output=await build({entryPoints:[fileURLToPath(new URL('../../web/src/reader/ResumePrompt.jsx',import.meta.url))],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent'});
const module_={exports:{}};
Function('require','module','exports',output.outputFiles[0].text)(name=>require(name),module_,module_.exports);
const {ResumePrompt}=module_.exports;
const source=name=>readFile(new URL('../../web/src/reader/'+name,import.meta.url),'utf8');

test('prompt shows for a valid old position away from the opening spot, including unknown time',()=>{
  for(const reason of ['stale','unknown_time','future_time'])assert.deepEqual(actionableResume({reason,resume:{page:8,offset:.4}},10),{page:8,offset:.4});
});
test('prompt is hidden without a valid old position or when it equals the opening spot; conflicts never add notices',()=>{
  assert.equal(actionableResume({reason:'unknown_position',warnings:['source_conflict']},10),null);
  assert.equal(actionableResume({reason:'stale',resume:{page:1,offset:0}},10),null);
  assert.equal(actionableResume({reason:'stale',resume:null},10),null);
  assert.equal(renderToStaticMarkup(React.createElement(ResumePrompt,{resume:null})),'');
});
test('toolbar prompt keeps full accessible names, shows page 1 not page 0, and offers one-click resume and close',()=>{
  const html=renderToStaticMarkup(React.createElement(ResumePrompt,{resume:{page:1,offset:.5},onResume(){},onDismiss(){}}));
  assert.match(html,/已从头打开/);assert.match(html,/aria-label="继续上次阅读 · 第1页"/);assert.doesNotMatch(html,/第0页/);
  assert.match(html,/aria-label="收起续读提示"/);assert.match(html,/续读/);
  assert.doesNotMatch(html,/原记录保留|默认首页与源进度冲突|迁移记录/);
});
test('prompt is rendered inside the primary toolbar, not the PDF overlay',async()=>{
  const page=await source('ReaderPage.jsx');
  const toolbar=page.slice(page.indexOf('className="reader-toolbar primary-reader-toolbar"'),page.indexOf('className="reader-pdf-overlays"'));
  assert.match(toolbar,/<ResumePrompt /);
  const overlays=page.slice(page.indexOf('className="reader-pdf-overlays"'));
  assert.doesNotMatch(overlays,/<ResumePrompt|已从头打开/);
});
test('narrowing is container-driven in em units: note, then full text, then icon only',async()=>{
  const css=await source('reader-ux.css');
  const queries=[...css.matchAll(/@container resume \(max-width:([\d.]+)em\)\{([^@]*?)\}\s*(?=\n|$)/g)].map(m=>[Number(m[1]),m[2]]);
  assert.equal(queries.length,3);
  const [note,short,icon]=queries.sort((a,b)=>b[0]-a[0]);
  assert.match(note[1],/toolbar-resume-note\{display:none/);assert.match(short[1],/toolbar-resume-full\{display:none/);assert.match(icon[1],/toolbar-resume-short\{display:none/);
  assert.match(css,/\.toolbar-resume\{[^}]*container-type:inline-size/);assert.doesNotMatch(css,/@container resume[^{]*px/);
});
