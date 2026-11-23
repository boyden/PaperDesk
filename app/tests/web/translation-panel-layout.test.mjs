// HOF-20261122-013 r1–r3 / PD-AI-007 "翻译面板布局": scope, the one 翻译 action and the engine name share one row; scope and
// engine are compact menu triggers (no native select, no second full-width control, no standing fineprint); no history at
// all is one short line; with records the heading keeps its type filter; a load failure never reads as empty.
// Menu interactions (open/close/Esc/outside/focus/choose) are in translation-panel-menus.test.mjs.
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
const built=await build({stdin:{contents:"export {TranslationPanel,translationScopeItems,translationEngineItems} from './translation/TranslationPanel';export {TranslationHistory} from './translation/TranslationHistory';export {setLanguage} from './shared/i18n';",resolveDir:fileURLToPath(new URL('../../web/src',import.meta.url)),loader:'jsx'},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent'});
const module={exports:{}};Function('require','module','exports',built.outputFiles[0].text)(require,module,module.exports);
const {TranslationPanel,translationScopeItems,translationEngineItems,TranslationHistory,setLanguage}=module.exports;
test.after(()=>setLanguage('zh'));

const settings={translation_provider:'microsoft',translation_engines:{microsoft:{name:'微软翻译'},youdao_dict:{name:'有道词典',dictionary:true},deepl:{name:'DeepL'},tencent:{name:'腾讯翻译',available:false,disabled_reason:'尚未配置密钥'}}};
const panel=(props={})=>renderToStaticMarkup(React.createElement(TranslationPanel,{pid:'synthetic',rows:[],page:3,ask(){},notify(){},reload:async()=>{},settingsOverride:settings,...props}));
const history=(props={})=>renderToStaticMarkup(React.createElement(TranslationHistory,{pid:'synthetic',rows:[],onLocate(){},notify(){},reload:async()=>{},onEditNote(){},...props}));
const row=(mode,batch)=>({id:batch,batch,mode,page:2,source_pages:[2],original:'word',translated:'释义',completeness_known:1,created:1});

test('scope, the 翻译 button and the engine name are the direct children of one row; both names are menu triggers',()=>{
  setLanguage('zh');
  const html=panel();
  const row=html.match(/^<div class="translate-next" role="group" aria-label="下一次翻译">([^]*?)<\/div><div><\/div>/);
  assert.ok(row,'the next-translation row is the panel\'s first block');
  assert.match(row[1],/^<button type="button" class="translate-scope" aria-label="翻译范围：本页 · 3" aria-haspopup="menu" aria-expanded="false"><span>本页 · 3<\/span><svg[^]*?<\/button><button class="btn primary"[^>]*>翻译<\/button><button type="button" class="translate-engine" aria-label="翻译引擎：微软翻译" title="切换本次翻译引擎" aria-haspopup="menu" aria-expanded="false"><span>微软翻译<\/span><svg[^]*<\/button>$/);
  assert.doesNotMatch(html,/<select[^>]*(translate|翻译范围|本次翻译引擎)|translate-engine-picker|fineprint|只影响本次翻译|<details|<summary|translate-hint/,'no native scope/engine select, no second line, no standing scope note');
  assert.equal(en['只影响本次翻译，不改设置。'],undefined,'the removed note has no orphan English entry');
  assert.equal(en['准备翻译'],undefined);assert.equal(en['引擎'],undefined);
  const source=read('translation/TranslationPanel.jsx');
  assert.match(source,/onClick=\{translateScope\}>\{tr\('翻译'\)\}<\/button>/,'one label for every scope; page/full still go through translateScope → preview');
  assert.doesNotMatch(source,/<select[^>]*(translate-|翻译范围|本次翻译引擎)|<option value="selection"|setSettings\(\{|translation_provider:/,'no native scope/engine select; choosing the engine for this request never writes the default');
});

test('选区 is listed only with a live selection; a lost selection keeps its scope, blocks 翻译 and says why',()=>{
  setLanguage('zh');
  assert.deepEqual(translationScopeItems(null,3).map(item=>[item.id,item.name]),[['page','本页 · 3'],['full','全文']],'no greyed placeholder');
  assert.deepEqual(translationScopeItems({quote:''},3).map(item=>item.id),['page','full']);
  assert.deepEqual(translationScopeItems({quote:'cells',key:'k'},7).map(item=>[item.id,item.name]),[['selection','选区'],['page','本页 · 7'],['full','全文']]);
  const selected=panel({selection:{quote:'cells',key:'k'}});
  assert.match(selected,/aria-label="翻译范围：选区"[^>]*><span>选区<\/span>/);
  assert.match(selected,/<button class="btn primary">翻译<\/button>/,'a live selection can be translated');
  assert.doesNotMatch(selected,/translate-hint/);
  const source=read('translation/TranslationPanel.jsx');
  assert.match(source,/useEffect\(\(\)=>\{if\(selection\?\.quote\)setScope\('selection'\);\},\[selection\?\.key\]\);/,'a new selection selects 选区; an ended one never switches scope by itself');
  assert.match(source,/selectionLost=scope==='selection'&&!selection\?\.quote/);
  assert.match(source,/disabled=\{busy\|\|jobBusy\|\|!settings\|\|selectionLost\}/);
  assert.match(source,/\{selectionLost&&<p className="translate-hint" role="status">\{tr\('重新选择文字后显示译文。'\)\}<\/p>\}/);
  assert.equal(en['重新选择文字后显示译文。'],'Select text again to see its translation.');
});

test('engine menu rows: settings default first, translation engines only, unavailable rows carry their reason',()=>{
  setLanguage('zh');
  assert.deepEqual(translationEngineItems(settings),[
    {id:'',name:'使用设置中的默认引擎'},
    {id:'microsoft',name:'微软翻译',available:true,reason:''},
    {id:'deepl',name:'DeepL',available:true,reason:''},
    {id:'tencent',name:'腾讯翻译',available:false,reason:'尚未配置密钥'}]);
  assert.deepEqual(translationEngineItems(null),[{id:'',name:'使用设置中的默认引擎'}]);
  assert.match(panel({settingsOverride:undefined}),/class="translate-engine" aria-label="翻译引擎：读取设置…"[^>]*disabled=""/,'no menu before settings load');
});

test('English: Translate, scope and engine names whose accessible names say what they choose',()=>{
  setLanguage('en');
  try{
    const html=panel();
    assert.match(html,/>Translate<\/button>/);
    assert.match(html,/aria-label="Translation scope: This page · 3"[^>]*><span>This page · 3<\/span>/);
    assert.match(html,/aria-label="Translation engine: Microsoft Translator"[^>]*><span>Microsoft Translator<\/span>/,'the visible name is part of the accessible name');
    assert.deepEqual(translationScopeItems({quote:'x'},2).map(item=>item.name),['Selection','This page · 2','Full text']);
    assert.equal(translationEngineItems(settings)[0].name,'Use default from settings');
    assert.equal(en['翻译'],'Translate');assert.equal(en['翻译引擎：{0}'],'Translation engine: {0}');assert.equal(en['翻译范围：{0}'],'Translation scope: {0}');
  }finally{setLanguage('zh');}
});

test('the row wraps in order and stays compact; menus float, so opening one adds no line',()=>{
  const css=read('translation/translation-sidebar.css');
  assert.match(css,/\.translate-next\{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:0 0 10px\}/);
  assert.match(css,/\.translate-next>\.translate-scope\{flex:0 1 auto;display:inline-flex;[^}]*min-width:0;max-width:100%;height:28px;/,'sized to its content, never wider than the panel');
  assert.match(css,/\.translate-next>\.btn\{flex:0 0 auto;height:28px;/);
  assert.match(css,/\.translate-engine\{[^}]*max-width:100%;min-height:28px;[^}]*overflow-wrap:anywhere\}/,'a long service name wraps, never truncates');
  assert.doesNotMatch(css,/translate-engine-picker|translate-next-row|\.translate-engine>summary/);
  const menu=read('translation/dictionary-menu.css');
  assert.match(menu,/\.dictionary-menu-popup\{position:fixed;[^}]*width:max-content;/,'the shared popup is fixed (out of the sidebar flow) and as wide as its names');
  assert.match(read('translation/CompactMenu.jsx'),/className="dictionary-menu-popup compact-menu-popup"/);
});

test('no history at all is one short line without heading or filter; with records the filter stays',()=>{
  setLanguage('zh');
  assert.equal(history(),'<section class="translation-history" aria-label="历史记录"><p class="history-empty">暂无翻译记录</p></section>','exactly one short line');
  const lookups=history({rows:[row('dictionary','a'),row('dictionary','b')]});
  assert.match(lookups,/<div class="history-head"><h3>历史<\/h3><select class="history-type" aria-label="历史类型筛选">/,'records keep the type filter');
  assert.match(lookups,/<p class="history-empty">暂无翻译记录 · <button type="button" class="history-switch">查看查词 \(2\)<\/button><\/p><\/section>$/,'an empty filter can still switch to the other type');
  assert.equal((lookups.match(/<p/g)||[]).length,1);
});

test('a load failure is an alert with retry, not the empty line',()=>{
  setLanguage('zh');
  const failed=history({error:'网络中断'});
  assert.match(failed,/^<section class="translation-history" aria-label="历史记录"><div class="history-head"><h3>历史<\/h3><\/div><div class="history-error" role="alert"><p>历史读取失败：网络中断<\/p><button class="btn small">重试<\/button><\/div><\/section>$/,'heading and alert; no filter over nothing');
  assert.doesNotMatch(failed,/history-empty|暂无/);
  assert.match(read('translation/TranslationHistory.jsx'),/\{!group\?!error&&<p className="history-empty">[^]*:<><select className="history-batch"/,'only the empty line yields to the failure; results already shown stay');
});
