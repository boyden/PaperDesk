// HOF-20261120-016 r1 items 5-7 in the web app: the paper-not-found page (PD-RDR-001), a folder that is already gone
// (PD-FLD-004) and the paper tag rule shared with the server (PD-LIB-004).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {folderMissing,settleMissingFolder,MISSING_FOLDER} from '../../web/src/library/libraryFolderActions.js';
import {nextTags} from '../../web/src/library/inlinePaperEdit.js';
import {distinctTagCount,paperTagText,planPaperEdit,paperEditSubmission} from '../../web/src/shared/paperEditModel.js';

const require=createRequire(new URL('../../package.json',import.meta.url));
// One bundle, so the page and setLanguage share the same i18n module.
const bundled=await build({stdin:{contents:"export {PaperNotFound,paperMissing} from './app/PaperNotFound.jsx';export {setLanguage} from './shared/i18n.js';",resolveDir:fileURLToPath(new URL('../../web/src/',import.meta.url)),loader:'jsx'},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent'});
const loaded={exports:{}};Function('require','module','exports',bundled.outputFiles[0].text)(require,loaded,loaded.exports);
const {PaperNotFound,paperMissing,setLanguage}=loaded.exports;
const read=name=>readFileSync(new URL('../../web/src/'+name,import.meta.url),'utf8');

test('the not-found page: one title, one line, one primary button back to the library, a decorative illustration',()=>{
  let back=0;
  const element=React.createElement(PaperNotFound,{onBack:()=>back++});
  const html=renderToStaticMarkup(element);
  assert.match(html,/<h1 id="paper-not-found-title" tabindex="-1">找不到这篇文献<\/h1>/);
  assert.match(html,/<p>它可能已被删除，或链接有误<\/p>/);
  assert.deepEqual([...html.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map(m=>m[1]),['返回文献库']);
  assert.match(html,/<button type="button" class="btn primary">/);
  assert.match(html,/<section class="paper-not-found" aria-labelledby="paper-not-found-title">/);
  assert.match(html,/<svg class="paper-not-found-art"[^>]*aria-hidden="true"/,'the illustration is decorative');
  assert.match(html,/var\(--brand\)/,'brand colours');
  assert.doesNotMatch(html,/[a-f0-9]{32}|Error|stack|undefined/i,'no IDs or technical detail');
  assert.match(read('app/PaperNotFound.jsx'),/<button type="button" className="btn primary" onClick=\{onBack\}>/,'the button only goes back');
  assert.equal(back,0,'rendering does not navigate');
  setLanguage('en');
  try{
    const english=renderToStaticMarkup(React.createElement(PaperNotFound,{onBack(){}}));
    assert.match(english,/>Paper not found<\/h1>/);assert.match(english,/It may have been deleted, or the link is wrong/);assert.match(english,/>Back to library<\/button>/);
  }finally{setLanguage('zh');}
  const css=read('app/paper-not-found.css');
  assert.match(css,/\.paper-not-found\{[^}]*max-width:420px[^}]*padding:0 16px/,'fits narrow windows');
  assert.match(css,/prefers-reduced-motion:no-preference/,'motion only when allowed');
});

test('only a real 404 opens the not-found page; network, 403 and 503 keep their reason and retry; no PDF is not a 404',()=>{
  assert.equal(paperMissing(Object.assign(new Error('文献不存在'),{status:404})),true);
  for(const error of [new TypeError('Failed to fetch'),Object.assign(new Error('forbidden'),{status:403}),Object.assign(new Error('unavailable'),{status:503}),null])assert.equal(paperMissing(error),false);
  const shell=read('app/AppShell.jsx');
  assert.match(shell,/if\(paperMissing\(e\)\)\{setRouteReady\(route\);return;\}setRouteError\(e\.message\);setRouteReady\(route\);/);
  assert.doesNotMatch(shell,/setRouteError\(e\.message\);setRouteReady\(route\);notify\(e\.message\)/,'the route owns its error and retry without repeating it in a toast');
  assert.match(shell,/routeError \? <Empty title=\{tr\("暂时无法打开文献"\)\} text=\{routeError\}><button className="btn" onClick=\{\(\)=>route\.kind==='paper'\?openPaperRoute\(route\.id,route\.page\):openLibrary\(\)\}>\{tr\("重试"\)\}<\/button><\/Empty>/);
  assert.match(shell,/: reader \? <Empty title=\{reader\.title\} text=\{tr\("这篇文献尚未添加 PDF。/,'an existing paper without a PDF keeps its add-PDF page');
  assert.match(shell,/ : <PaperNotFound onBack=\{openLibrary\}\/>\}<\/div>\}/);
  assert.doesNotMatch(shell,/未找到这篇文献/);
});

test('deleting a folder that is already gone: says so, drops its view, refreshes, and is not a network error',async()=>{
  assert.equal(folderMissing(Object.assign(new Error('文件夹不存在或已删除'),{status:404})),true);
  assert.equal(folderMissing(new TypeError('Failed to fetch')),false);
  assert.equal(folderMissing(Object.assign(new Error('x'),{status:500})),false);
  const steps=[];
  await settleMissingFolder({folderId:'f1',reload:async()=>{steps.push('reload');throw new Error('offline');},onDeleted:id=>steps.push('deleted:'+id),onClose:()=>steps.push('close'),notify:text=>steps.push('notify:'+text)});
  assert.deepEqual(steps,['deleted:f1','close','notify:'+MISSING_FOLDER,'reload']);
  assert.equal(MISSING_FOLDER,'文件夹不存在或已删除');
  const tools=read('library/LibraryTools.jsx');
  assert.equal((tools.match(/folderMissing\(error\)\)\{await settleMissingFolder\(\{folderId:folder\.id,reload,onDeleted,onClose,notify,label:tr\}\);return;\}/g)||[]).length,2,'both delete entries');
  const en=JSON.parse(read('shared/locales/en.json'));
  assert.ok(en[MISSING_FOLDER]);
});

test('the web tag rule matches the server: # dropped, case-insensitive repeats counted once, 30 allowed and 31 refused',()=>{
  assert.equal(paperTagText('  ##Deep  '),'Deep');
  const thirty=Array.from({length:30},(_,i)=>'t'+i);
  assert.equal(distinctTagCount([...thirty,'T0','#t1']),30);
  assert.deepEqual(nextTags(thirty.slice(0,29),{add:'#New'}),[...thirty.slice(0,29),'New']);
  assert.deepEqual(nextTags(['ML'],{add:'#ml'}),['ML'],'an existing tag in another case is not added again');
  assert.throws(()=>nextTags(thirty,{add:'extra'}),/最多 30 个/);
  assert.throws(()=>nextTags(['a'],{add:'#'}),/请输入标签/);
  const paper={id:'p',title:'T',tags:thirty.slice(0,29)};
  assert.deepEqual(planPaperEdit(paper,{...paper,tags:[...thirty.slice(0,29),'T0']},paper).patch,{tags:[...thirty.slice(0,29),'T0']},'a case repeat does not count toward the limit');
  assert.throws(()=>planPaperEdit(paper,{...paper,tags:[...thirty,'x']},paper),/最多 30 个/);
  assert.throws(()=>paperEditSubmission({tags:[...thirty,'x']},paper),/最多 30 个/);
});
