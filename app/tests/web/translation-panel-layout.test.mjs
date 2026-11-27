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
const built=await build({stdin:{contents:"export {TranslationPanel,translationScopeItems,translationEngineItems,translationJobNeedsAttention} from './translation/TranslationPanel';export {TranslationHistory} from './translation/TranslationHistory';export {setLanguage} from './shared/i18n';",resolveDir:fileURLToPath(new URL('../../web/src',import.meta.url)),loader:'jsx'},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent'});
const module={exports:{}};Function('require','module','exports',built.outputFiles[0].text)(require,module,module.exports);
const {TranslationPanel,translationScopeItems,translationEngineItems,translationJobNeedsAttention,TranslationHistory,setLanguage}=module.exports;
test.after(()=>setLanguage('zh'));

const settings={translation_provider:'microsoft',translation_engines:{microsoft:{name:'微软翻译'},youdao_dict:{name:'有道词典',dictionary:true},deepl:{name:'DeepL'},tencent:{name:'腾讯翻译',available:false,disabled_reason:'尚未配置密钥'}}};
const panel=(props={})=>renderToStaticMarkup(React.createElement(TranslationPanel,{pid:'synthetic',rows:[],page:3,ask(){},notify(){},reload:async()=>{},settingsOverride:settings,...props}));
const history=(props={})=>renderToStaticMarkup(React.createElement(TranslationHistory,{pid:'synthetic',rows:[],onLocate(){},notify(){},reload:async()=>{},onViewNote(){},...props}));
const row=(mode,batch)=>({id:batch,batch,mode,page:2,source_pages:[2],original:'word',translated:'释义',completeness_known:1,created:1});

test('r7 exposes one scope, target, primary action and actual service without an empty history block',()=>{
  setLanguage('zh');const html=panel({settingsOverride:{...settings,translation_target:'zh'}});
  assert.equal((html.match(/aria-label="翻译范围：/g)||[]).length,1);
  assert.equal((html.match(/aria-label="翻译引擎：/g)||[]).length,1);
  assert.equal((html.match(/>翻译<\/button>/g)||[]).length,1);
  assert.match(html,/title="目标语言">中文/);
  assert.doesNotMatch(html,/使用设置中的默认引擎|微软翻译 · 默认|暂无翻译记录|<h3>历史/);
  assert.doesNotMatch(read('translation/TranslationPanel.jsx'),/setSettings\(\{|translation_provider:/,'temporary choice does not write settings');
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
  assert.match(source,/disabled=\{busy\|\|jobBusy\|\|!settings\|\|!configured\|\|selectionLost\}/);
  assert.match(source,/\{selectionLost&&<p className="translate-hint" role="status">\{tr\('重新选择文字后显示译文。'\)\}<\/p>\}/);
  assert.equal(en['重新选择文字后显示译文。'],'Select text again to see its translation.');
});

test('engine menu rows: configured services only, no duplicate default or dictionary entries',()=>{
  setLanguage('zh');
  assert.deepEqual(translationEngineItems(settings),[
    {id:'microsoft',name:'微软翻译',available:true,reason:''},
    {id:'deepl',name:'DeepL',available:true,reason:''}]);
  assert.deepEqual(translationEngineItems(null),[]);
  assert.match(panel({settingsOverride:undefined}),/class="translate-engine" aria-label="翻译引擎：读取设置…"[^>]*disabled=""/,'no menu before settings load');
});

test('English: Translate, scope and engine names whose accessible names say what they choose',()=>{
  setLanguage('en');
  try{
    const html=panel();
    assert.match(html,/>Translate<\/button>/);
    assert.match(html,/aria-label="Translation scope: This page · 3"[^>]*><span>This page · 3<\/span>/);
    assert.match(html,/aria-label="Translation engine: Microsoft Translator"[^>]*><span>Microsoft<\/span>/,'the visible name is part of the accessible name');
    assert.deepEqual(translationScopeItems({quote:'x'},2).map(item=>item.name),['Selection','This page · 2','Full text']);
    assert.equal(translationEngineItems(settings)[0].name,'Microsoft Translator');
    assert.equal(en['翻译'],'Translate');assert.equal(en['翻译引擎：{0}'],'Translation engine: {0}');assert.equal(en['翻译范围：{0}'],'Translation scope: {0}');
  }finally{setLanguage('zh');}
});

test('r7 empty history takes no space; records retain type and history navigation',()=>{
  setLanguage('zh');assert.equal(history(),'<section class="translation-history" aria-label="历史记录"></section>');
  const lookups=history({rows:[row('dictionary','a'),row('dictionary','b')]});
  assert.match(lookups,/aria-label="历史类型筛选"/);assert.match(lookups,/查看查词 \(2\)/);
  assert.doesNotMatch(lookups,/<h3>/);
});

test('a load failure keeps an alert and retry; existing results remain readable',()=>{
  setLanguage('zh');const failed=history({error:'网络中断'});
  assert.match(failed,/role="alert"/);assert.match(failed,/历史读取失败：网络中断/);assert.match(failed,/>重试<\/button>/);
  assert.doesNotMatch(failed,/history-empty|暂无/);
  const purify=require('dompurify'),sanitize=purify.sanitize;purify.sanitize=value=>value;
  try{const retained=history({rows:[row('translate_page','a')],error:'网络中断'});assert.match(retained,/data-result-id="a"/);assert.match(retained,/释义/);assert.match(retained,/网络中断/);}finally{purify.sanitize=sanitize;}
});

test('one complete result view: a current selection suppresses history body but retains guarded navigation and note identity',()=>{
  setLanguage('zh');
  const stored={...row('translate_selection','same-task'),id:'stable-result',note_id:'stable-note',translated:'Only one complete translation'};
  const current=history({rows:[stored],currentResultActive:true,onSelectHistory(){}});
  assert.doesNotMatch(current,/Only one complete translation|translation-pair/);
  assert.match(current,/历史批次|打开此历史结果/);
  const purify=require('dompurify'),sanitize=purify.sanitize;purify.sanitize=value=>value;
  try{const opened=history({rows:[stored],currentResultActive:false});
    assert.equal((opened.match(/Only one complete translation/g)||[]).length,1);
    assert.match(opened,/data-result-id="stable-result" data-note-id="stable-note"/);
  }finally{purify.sanitize=sanitize;}
});


test('B0 result source stays with its saved row, next service lives only inside the one more menu',()=>{
  setLanguage('zh');
  const purify=require('dompurify'),sanitize=purify.sanitize;purify.sanitize=value=>value;
  try{
    const stored={...row('translate_page','source-task'),id:'source-result',model:'Actual Model A',target:'de'};
    const next=React.createElement('button',null,'Next service B');
    const html=history({rows:[stored],serviceControl:next,taskControls:React.createElement('button',null,'Next translation')});
    assert.match(html,/<span class="history-result-provider"[^>]*>Actual Model A<\/span>/);
    assert.match(html,/class="history-more"[^>]*><summary>更多操作<\/summary><div class="history-more-menu"><div class="history-new-task">/);
    assert.match(html,/history-new-task[^]*Next translation[^]*Next service B/);
    assert.doesNotMatch(html,/翻译…/);
    assert.doesNotMatch(read('translation/translation-sidebar.css'),/history-result-provider\{[^}]*display:none/);
    const changed=history({rows:[stored],serviceControl:React.createElement('button',null,'Next service C'),taskControls:React.createElement('button',null,'Next translation')});
    assert.match(changed,/<span class="history-result-provider"[^>]*>Actual Model A<\/span>/);
    assert.match(changed,/来源第 2 页 · 德语/);
  }finally{purify.sanitize=sanitize;}
});

test('B0 completed task details collapse, but active, failed and unknown outcomes stay visible',()=>{
  assert.equal(translationJobNeedsAttention({status:'completed'}),false);
  assert.equal(translationJobNeedsAttention({status:'cancelled'}),false);
  for(const status of ['ready','running','pausing','paused','error'])assert.equal(translationJobNeedsAttention({status}),true);
  assert.equal(translationJobNeedsAttention({status:'cancelled',unknown_units:[1]}),true);
  assert.equal(translationJobNeedsAttention({status:'completed',error:'Failed final reconciliation'}),true);
});
