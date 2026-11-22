// HOF-20261122-013 / PD-AI-007 "翻译面板布局": scope, the one 翻译 action and the engine name share one row; the history
// heading sits beside its type filter; an empty filter is one short line; a load failure never reads as empty.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';

const read=name=>readFileSync(new URL('../../web/src/'+name,import.meta.url),'utf8');
const require=createRequire(new URL('../../package.json',import.meta.url));
const en=JSON.parse(read('shared/locales/en.json'));
const built=await build({stdin:{contents:"export {TranslationPanel} from './translation/TranslationPanel';export {TranslationHistory} from './translation/TranslationHistory';export {setLanguage} from './shared/i18n';",resolveDir:fileURLToPath(new URL('../../web/src',import.meta.url)),loader:'jsx'},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent'});
const module={exports:{}};Function('require','module','exports',built.outputFiles[0].text)(require,module,module.exports);
const {TranslationPanel,TranslationHistory,setLanguage}=module.exports;
test.after(()=>setLanguage('zh'));

const settings={translation_provider:'microsoft',translation_engines:{microsoft:{name:'微软翻译'},youdao_dict:{name:'有道词典',dictionary:true},deepl:{name:'DeepL'}}};
const panel=(props={})=>renderToStaticMarkup(React.createElement(TranslationPanel,{pid:'synthetic',rows:[],page:3,ask(){},notify(){},reload:async()=>{},settingsOverride:settings,...props}));
const history=(props={})=>renderToStaticMarkup(React.createElement(TranslationHistory,{pid:'synthetic',rows:[],onLocate(){},notify(){},reload:async()=>{},onEditNote(){},...props}));
const row=(mode,batch)=>({id:batch,batch,mode,page:2,source_pages:[2],original:'word',translated:'释义',completeness_known:1,created:1});

test('scope, the 翻译 button and the engine name are the direct children of one row; no standalone Engine row',()=>{
  setLanguage('zh');
  const html=panel();
  const row=html.match(/^<div class="translate-next" role="group" aria-label="下一次翻译">([^]*?)<\/div><div><\/div>/);
  assert.ok(row,'the next-translation row is the panel\'s first block');
  assert.match(row[1],/^<select class="translate-scope" aria-label="翻译范围">[^]*<\/select><button class="btn primary"[^>]*>翻译<\/button><button type="button" class="translate-engine" aria-label="翻译引擎：微软翻译" title="切换本次翻译引擎" aria-expanded="false"[^>]*><span>微软翻译<\/span><svg[^]*<\/button>$/);
  assert.doesNotMatch(html,/准备翻译|<details|<summary|translate-next-row/,'no second row, no Engine disclosure');
  assert.equal(en['准备翻译'],undefined);assert.equal(en['引擎'],undefined);
  for(const scope of ['selection','page','full'])assert.match(read('translation/TranslationPanel.jsx'),new RegExp(`'${scope}'`));
  const source=read('translation/TranslationPanel.jsx');
  assert.match(source,/onClick=\{translateScope\}>\{tr\('翻译'\)\}<\/button>/,'one label for every scope; page/full still go through translateScope → preview');
  assert.match(source,/<option value="">\{tr\('使用设置中的默认引擎'\)\}<\/option>[^]*<p className="fineprint">\{tr\('只影响本次翻译，不改设置。'\)\}<\/p>/,'the on-demand picker keeps the this-request-only scope');
  assert.doesNotMatch(source,/setSettings\(\{|translation_provider:/,'choosing the engine for this request never writes the default');
});

test('English: Translate and an engine name whose accessible name says it is the translation engine',()=>{
  setLanguage('en');
  try{
    const html=panel();
    assert.match(html,/>Translate<\/button>/);
    assert.match(html,/aria-label="Translation engine: Microsoft Translator"[^>]*><span>Microsoft Translator<\/span>/,'the visible name is part of the accessible name');
    assert.equal(en['翻译'],'Translate');assert.equal(en['翻译引擎：{0}'],'Translation engine: {0}');
  }finally{setLanguage('zh');}
});

test('the row wraps in order and stays compact; the picker takes its own line only when opened',()=>{
  const css=read('translation/translation-sidebar.css');
  assert.match(css,/\.translate-next\{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:0 0 10px\}/);
  assert.match(css,/\.translate-next>\.translate-scope\{flex:0 1 auto;min-width:0;max-width:100%;height:28px;/,'sized to its content, never wider than the panel');
  assert.match(css,/\.translate-next>\.btn\{flex:0 0 auto;height:28px;/);
  assert.match(css,/\.translate-engine\{[^}]*max-width:100%;min-height:28px;[^}]*overflow-wrap:anywhere\}/,'a long service name wraps, never truncates');
  assert.match(css,/\.translate-engine-picker\{flex:1 0 100%;/);
  assert.doesNotMatch(css,/translate-next-row|\.translate-engine>summary/);
});

test('history heading and type filter share the header; an empty filter is one line that can still switch to lookups',()=>{
  setLanguage('zh');
  const empty=history();
  assert.match(empty,/<div class="history-head"><h3>历史<\/h3><select class="history-type" aria-label="历史类型筛选">/);
  assert.match(empty,/<\/div><p class="history-empty">暂无翻译记录<\/p><\/section>$/,'exactly one short line');
  const lookups=history({rows:[row('dictionary','a'),row('dictionary','b')]});
  assert.match(lookups,/<p class="history-empty">暂无翻译记录 · <button type="button" class="history-switch">查看查词 \(2\)<\/button><\/p><\/section>$/);
  assert.equal((lookups.match(/<p/g)||[]).length,1);
});

test('a load failure is an alert with retry, not the empty line',()=>{
  setLanguage('zh');
  const failed=history({error:'网络中断'});
  assert.match(failed,/<div class="history-error" role="alert"><p>历史读取失败：网络中断<\/p><button class="btn small">重试<\/button><\/div><\/section>$/);
  assert.doesNotMatch(failed,/history-empty|暂无/);
  assert.match(read('translation/TranslationHistory.jsx'),/\{!group\?!error&&<p className="history-empty">[^]*:<><select className="history-batch"/,'only the empty line yields to the failure; results already shown stay');
});
