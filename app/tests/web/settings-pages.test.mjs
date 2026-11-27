import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {SETTINGS_CATEGORIES,settingsPath,readSettingsLocation,categoryChangeDecision,draftDirty,categoryTitle} from '../../web/src/settings/settingsPagesModel.js';
import {settingsEditSubmission} from '../../web/src/shared/settingsEditModel.js';

const at=(search,pathname='/')=>({pathname,search});

test('seven categories in the specified order; every sub-page has a stable address and General stays /?view=settings', () => {
  assert.deepEqual(SETTINGS_CATEGORIES.map(c=>c.label),['通用','翻译','词典','AI 模型','AI 连接','浏览器扩展','数据管理']);
  assert.equal(settingsPath('general'),'/?view=settings');
  const paths=SETTINGS_CATEGORIES.map(c=>settingsPath(c.id));
  assert.equal(new Set(paths).size,7);
  for(const {id} of SETTINGS_CATEGORIES)assert.deepEqual(readSettingsLocation(at(settingsPath(id).slice(1))),{category:id},id);
});

test('legacy view=settings opens General; unknown sections fall back; other addresses are not settings', () => {
  assert.deepEqual(readSettingsLocation(at('?view=settings')),{category:'general'});
  assert.deepEqual(readSettingsLocation(at('?view=settings&section=general')),{category:'general'});
  assert.deepEqual(readSettingsLocation(at('?view=settings&section=nope')),{category:'general'});
  assert.equal(readSettingsLocation(at('')),null);
  assert.equal(readSettingsLocation(at('?section=model')),null);
  assert.equal(readSettingsLocation(at('?view=settings','/papers/abcdef')),null);
});

test('an address carries only the page id, never values', () => {
  for(const {id} of SETTINGS_CATEGORIES)assert.match(settingsPath(id),/^\/\?view=settings(&section=[a-z]+)?$/);
  assert.equal(settingsPath('model&api_key=x'),'/?view=settings');
});

test('ordinary draft edits do not add a leave confirmation when switching categories', () => {
  assert.equal(categoryChangeDecision({current:'model',target:'model',formDirty:true}),'stay');
  assert.equal(categoryChangeDecision({current:'model',target:'translation',formDirty:false}),'navigate');
  assert.equal(categoryChangeDecision({current:'model',target:'translation',formDirty:true}),'navigate');
  assert.equal(categoryChangeDecision({current:'model',target:'bogus',formDirty:true}),'stay');
  const baseline={provider:'ollama',model:'m',has_key:true,settings_revision:'r'},fields=['provider','model'];
  assert.equal(draftDirty(settingsEditSubmission(baseline,{...baseline},fields)),false,'untouched form; empty key does not count');
  assert.equal(draftDirty(settingsEditSubmission(baseline,{...baseline,model:'x'},fields)),true);
  assert.equal(draftDirty(settingsEditSubmission(baseline,{...baseline,api_key:'  '},fields)),false,'blank key sends nothing');
  assert.equal(draftDirty(settingsEditSubmission(baseline,{...baseline,api_key:'k'},fields)),true);
  assert.equal(draftDirty(settingsEditSubmission(baseline,{...baseline,clear_key:true},fields)),true);
});

// --- render: each page holds its own controls and none of the others' ---------------------------
const require=createRequire(new URL('../../package.json',import.meta.url));
const store={};
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>store[k]??null,setItem:(k,v)=>{store[k]=String(v);}}});
const entry=`export {SettingsPanel} from './settings/SettingsPanel.jsx';export {ReadPaperMigrationReport} from './library/ReadPaperMigrationReport.jsx';export {NoteEditor} from './notes/NoteEditor.jsx';export {ModelSettings,modelAdvanced} from './settings/ModelSettings.jsx';export {TranslationSettings,DictionarySettings,translationAdvanced} from './settings/TranslationSettings.jsx';`;
const built=await build({stdin:{contents:entry,resolveDir:fileURLToPath(new URL('../../web/src/',import.meta.url)),loader:'js'},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty','.jsx':'jsx'},jsx:'transform',logLevel:'silent'});
const mod={exports:{}};Function('require','module','exports',built.outputFiles[0].text)(require,mod,mod.exports);
const {SettingsPanel,ModelSettings,TranslationSettings,DictionarySettings,modelAdvanced,translationAdvanced}=mod.exports;
// The data page shows the ReadPaper migration report (library) composed with the note editor (notes), as AppShell does (ADR-08 E2).
const MigrationReport=props=>React.createElement(mod.exports.ReadPaperMigrationReport,{...props,NoteEditor:mod.exports.NoteEditor});

const settings={provider:'compatible',base_url:'https://x/v1',model:'m',context_window:0,has_key:true,settings_revision:'r',data_dir:'/d',
  translation_provider:'microsoft',translation_url:'https://t',translation_target:'zh',dictionary_provider:'microsoft',selection_action:'translate',translation_profiles:{},has_translation_key:false,
  translation_engines:{microsoft:{name:'微软翻译',url:'https://t',languages:null},model:{name:'本机模型'},deepl:{name:'DeepL',key_label:'DeepL 密钥'}}};
function page(category){
  globalThis.window={location:at(settingsPath(category).slice(1)),addEventListener(){},removeEventListener(){}};
  const element=category==='model'?React.createElement(ModelSettings,{initial:settings,notify(){}}):category==='translation'?React.createElement(TranslationSettings,{initial:settings,notify(){}}):category==='dictionary'?React.createElement(DictionarySettings,{initial:settings,notify(){}}):React.createElement(SettingsPanel,{notify(){},reload(){},MigrationReport});
  const html=renderToStaticMarkup(element);
  return ['model','translation','dictionary'].includes(category)?html:html.slice(html.indexOf('class="settings-page"'));
}
const markers={
  general:['界面语言'],
  model:['模型服务','API 地址','模型名称','模型窗口（token）','API 密钥','第一次使用本地 AI？'],
  translation:['翻译引擎','选中长段文字后'],
  dictionary:['查词引擎','有道词典'],
  mcp:['让信任的本机AI客户端读取资料'],
  extension:['PaperDesk Importer'],
  data:['数据目录','导出完整备份','从备份合并恢复','ReadPaper 迁移记录'],
};

test('each sub-page renders its own controls and none of another page', () => {
  for(const [id,own] of Object.entries(markers)){
    const html=page(id);
    for(const text of own)assert.ok(html.includes(text),`${id} lacks ${text}`);
    for(const [other,theirs] of Object.entries(markers))if(other!==id)for(const text of theirs)assert.ok(!html.includes(text),`${id} should not contain ${other}'s ${text}`);
  }
});

test('the model page is titled only for the model; credentials and the migration report are not on it', () => {
  const html=page('model');
  assert.match(html,/<h3>AI 模型<\/h3>/);
  assert.doesNotMatch(html,/AI 与翻译|独立翻译服务|ReadPaper|数据目录/);
  assert.equal((html.match(/type="password"/g)||[]).length,1);
});

test('the panel shows the category list with the current page marked, plus the narrow-screen select', () => {
  globalThis.window={location:at('?view=settings&section=data'),addEventListener(){},removeEventListener(){}};
  const html=renderToStaticMarkup(React.createElement(SettingsPanel,{notify(){},reload(){},MigrationReport}));
  assert.equal((html.match(/<a href="\/\?view=settings[^"]*"/g)||[]).length,7);
  assert.match(html,/<a href="\/\?view=settings&amp;section=data" aria-current="page">数据管理<\/a>/);
  assert.equal((html.match(/aria-current="page"/g)||[]).length,1);
  assert.equal((html.match(/<select/g)||[]).length,1,'only the collapsed-nav select; the data page has none');
});

test('each category name matches its page heading, in Chinese and English (r3: Translation and Dictionary are two pages)', () => {
  assert.deepEqual(SETTINGS_CATEGORIES.map(c=>categoryTitle(c.id,'en')),['General','Translation','Dictionary','AI model','AI connections','Browser extension','Data management']);
  const en=JSON.parse(readFileSync(new URL('../../web/src/shared/locales/en.json',import.meta.url),'utf8'));
  // Pages titled through tr() must translate to the same English name as the navigation.
  for(const c of SETTINGS_CATEGORIES)if(en[c.label]!==undefined&&!['translation','dictionary'].includes(c.id))assert.equal(en[c.label],c.en,c.id);
  for(const {id,label} of SETTINGS_CATEGORIES) assert.match(page(id),new RegExp(`<h3[^>]*>${label.replace(/[()（）]/g,'.')}</h3>`),id);
  assert.ok(!Object.values(en).includes('Translation & lookup')&&!Object.values(en).includes('Translation & dictionary'));
});

test('translation and dictionary forms each submit only their own fields', () => {
  const src=readFileSync(new URL('../../web/src/settings/TranslationSettings.jsx',import.meta.url),'utf8');
  assert.match(src,/const TRANSLATION_FIELDS=\['translation_provider','translation_url','selection_action','translation_target'\];/);
  assert.match(src,/const DICTIONARY_FIELDS=\['dictionary_provider'\];/);
  const base={...settings,dictionary_provider:'youdao_dict'};
  assert.deepEqual(settingsEditSubmission(base,{...base,dictionary_provider:'microsoft'},['dictionary_provider']),{dictionary_provider:'microsoft',expected_fields:{dictionary_provider:'youdao_dict'}});
  assert.deepEqual(settingsEditSubmission(base,{...base,translation_target:'en'},['translation_provider','translation_url','selection_action','translation_target']),{translation_target:'en',expected_fields:{translation_target:'zh'}});
});

test('dictionary engine options show names only; one capability line follows the saved choice', () => {
  const render=provider=>renderToStaticMarkup(React.createElement(DictionarySettings,{initial:{...settings,dictionary_provider:provider},notify(){}}));
  for(const [provider,shown,hidden] of [['microsoft','提供译文，不保证音标或词典释义，联网查询。','提供音标和释义，联网查询。'],['youdao_dict','提供音标和释义，联网查询。','提供译文，不保证音标或词典释义，联网查询。'],['bing_dict','英汉释义、英美音标和原声；解析必应网页，非官方，可能失效，联网查询。','提供音标和释义，联网查询。']]){
    const html=render(provider);
    const options=[...html.matchAll(/<option value="([^"]+)"[^>]*>([^<]*)<\/option>/g)].map(m=>[m[1],m[2]]);
    assert.deepEqual(options,[['youdao_dict','有道词典'],['microsoft','微软翻译'],['free_dictionary','Free Dictionary'],['merriam_webster','韦氏词典'],['bing_dict','必应词典']]);
    assert.match(html,new RegExp(`<option value="${provider}" selected="">`));
    assert.equal((html.match(/class="fineprint"/g)||[]).length,1);
    assert.ok(html.includes(shown)&&!html.includes(hidden),provider);
    const id=html.match(/aria-describedby="([^"]+)"/)[1];
    assert.ok(html.includes(`<p id="${id}" class="fineprint">${shown}</p>`));
  }
});

test('Merriam-Webster shows its own key field (never the saved key); other dictionaries show none', () => {
  const render=(provider,has)=>renderToStaticMarkup(React.createElement(DictionarySettings,{initial:{...settings,dictionary_provider:provider,
    translation_profiles:has?{merriam_webster:{url:'https://www.dictionaryapi.com/api/v3/references/collegiate/json',has_key:true}}:{}},notify(){}}));
  assert.ok(!render('free_dictionary',false).includes('type="password"'));
  const empty=render('merriam_webster',false),saved=render('merriam_webster',true);
  assert.ok(empty.includes('type="password"')&&empty.includes('dictionaryapi.com')&&!empty.includes('清除已保存的密钥'));
  assert.ok(saved.includes('已保存密钥；留空保留')&&saved.includes('清除已保存的密钥'));
});

// --- PD-NET-004: service and next step first; technical fields behind "高级" ------------------------
const advancedBlock=html=>html.match(/<details class="settings-advanced"[^>]*>[\s\S]*?<\/details>/)?.[0]||'';
const engines={...settings.translation_engines,libretranslate:{name:'LibreTranslate API',url:'https://libretranslate.com/translate',key_label:'API 密钥（按实例需要）',custom_url:true}};

test('model page: the address sits in a collapsed, editable "高级"; custom values stay visible; no character limit', () => {
  const render=values=>renderToStaticMarkup(React.createElement(ModelSettings,{initial:{...settings,...values},notify(){}}));
  const local=render({provider:'ollama',base_url:'http://127.0.0.1:11434/v1',context_window:32768,has_key:false});
  const block=advancedBlock(local);
  assert.ok(block&&!/<details[^>]*open/.test(block),'collapsed by default');
  assert.ok(block.includes('API 地址'));
  assert.ok(!local.includes('上下文上限'),'HOF-20261121-009: the character limit field is removed');
  assert.ok(!/<summary[^>]*>[\s\S]*<code>/.test(block),'nothing custom to show for the defaults');
  assert.ok(local.indexOf('模型名称')<local.indexOf('<details'),'service, model and next step come first');
  assert.doesNotMatch(local,/class="settings-next">下一步：确认 Ollama 已运行/,"configured Ollama offers an explicit connection test without a standing installation instruction");
  const remote=render({});
  assert.match(advancedBlock(remote),/<summary>高级<span class="settings-advanced-custom"><span>API 地址 <code>https:\/\/x\/v1<\/code><\/span><\/span><\/summary>/);
  assert.equal((remote.match(/type="password"/g)||[]).length,1,'key stays outside "高级"');
  assert.match(render({base_url:''}),/<details class="settings-advanced" open="">/,'an empty required address opens it');
  assert.equal(modelAdvanced({...settings,base_url:' '}).attention,true);
  assert.equal(modelAdvanced({...settings,provider:'ollama',base_url:'http://127.0.0.1:11434/v1'}).custom.length,0);
});

test('translation page: service and next step first; endpoint behind "高级"; custom or missing endpoint not hidden', () => {
  const render=values=>renderToStaticMarkup(React.createElement(TranslationSettings,{initial:{...settings,translation_engines:engines,...values},notify(){}}));
  const html=render({translation_url:'https://t'});
  const block=advancedBlock(html);
  assert.ok(block.includes('翻译接口完整地址')&&!/<details[^>]*open/.test(block));
  assert.ok(html.indexOf('翻译引擎')<html.indexOf('settings-next')&&html.indexOf('settings-next')<html.indexOf('<details'));
  for(const gone of ['在线翻译与本机 AI 问答分别配置。','只处理选区，译文可编辑','开启后选中的长段文字','此接口无需填写专用密钥'])assert.ok(!html.includes(gone),gone);
  const custom=render({translation_provider:'libretranslate',translation_url:'https://my.example/translate',has_translation_key:true});
  assert.match(advancedBlock(custom),/<summary>高级<span class="settings-advanced-custom"><span>翻译接口完整地址 <code>https:\/\/my.example\/translate<\/code>/);
  assert.match(custom,/placeholder="此引擎已保存凭据；留空保留"/,'credential entry stays visible with keep-on-empty');
  assert.match(render({translation_provider:'libretranslate',translation_url:''}),/<details class="settings-advanced" open="">/);
  assert.deepEqual(translationAdvanced({...settings,translation_engines:engines,translation_provider:'model'}),{attention:false,custom:[]});
});

test('model-based translation keeps the independent target-language setting and has no ordinary Save button',()=>{
 const html=renderToStaticMarkup(React.createElement(TranslationSettings,{initial:{...settings,translation_provider:'model'},notify(){}}));
 assert.match(html,/aria-label="翻译目标语言"/);assert.match(html,/<option value="de">Deutsch<\/option>/);assert.doesNotMatch(html,/>保存<\/button>|type="password"/);
});
