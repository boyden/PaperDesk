import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {SETTINGS_CATEGORIES,settingsPath,readSettingsLocation,categoryChangeDecision,draftDirty,categoryTitle} from '../web/src/shared/settingsPagesModel.js';
import {settingsEditSubmission} from '../web/src/shared/settingsEditModel.js';

const at=(search,pathname='/')=>({pathname,search});

test('seven categories in the specified order; every sub-page has a stable address and General stays /?view=settings', () => {
  assert.deepEqual(SETTINGS_CATEGORIES.map(c=>c.label),['通用','AI 模型','翻译','词典','AI 连接（MCP）','浏览器扩展','数据与备份']);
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

test('draft guard on a category switch: stay, go on, or ask when a form holds unsaved edits', () => {
  assert.equal(categoryChangeDecision({current:'model',target:'model',formDirty:true}),'stay');
  assert.equal(categoryChangeDecision({current:'model',target:'translation',formDirty:false}),'navigate');
  assert.equal(categoryChangeDecision({current:'model',target:'translation',formDirty:true}),'confirm');
  assert.equal(categoryChangeDecision({current:'model',target:'bogus',formDirty:true}),'stay');
  const baseline={provider:'ollama',model:'m',has_key:true,settings_revision:'r'},fields=['provider','model'];
  assert.equal(draftDirty(settingsEditSubmission(baseline,{...baseline},fields)),false,'untouched form; empty key does not count');
  assert.equal(draftDirty(settingsEditSubmission(baseline,{...baseline,model:'x'},fields)),true);
  assert.equal(draftDirty(settingsEditSubmission(baseline,{...baseline,api_key:'  '},fields)),false,'blank key sends nothing');
  assert.equal(draftDirty(settingsEditSubmission(baseline,{...baseline,api_key:'k'},fields)),true);
  assert.equal(draftDirty(settingsEditSubmission(baseline,{...baseline,clear_key:true},fields)),true);
});

// --- render: each page holds its own controls and none of the others' ---------------------------
const require=createRequire(new URL('../package.json',import.meta.url));
const store={};
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>store[k]??null,setItem:(k,v)=>{store[k]=String(v);}}});
const entry=`export {SettingsPanel} from './app/SettingsPanel.jsx';export {ModelSettings} from './app/ModelSettings.jsx';export {TranslationSettings,DictionarySettings} from './translation/TranslationSettings.jsx';`;
const built=await build({stdin:{contents:entry,resolveDir:fileURLToPath(new URL('../web/src/',import.meta.url)),loader:'js'},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty','.jsx':'jsx'},jsx:'transform',logLevel:'silent'});
const mod={exports:{}};Function('require','module','exports',built.outputFiles[0].text)(require,mod,mod.exports);
const {SettingsPanel,ModelSettings,TranslationSettings,DictionarySettings}=mod.exports;

const settings={provider:'compatible',base_url:'https://x/v1',model:'m',context_chars:20000,has_key:true,settings_revision:'r',data_dir:'/d',
  translation_provider:'microsoft',translation_url:'https://t',translation_target:'zh',dictionary_provider:'microsoft',selection_action:'translate',translation_profiles:{},has_translation_key:false,
  translation_engines:{microsoft:{name:'微软翻译',url:'https://t',languages:null},model:{name:'本机模型'},deepl:{name:'DeepL',key_label:'DeepL 密钥'}}};
function page(category){
  globalThis.window={location:at(settingsPath(category).slice(1)),addEventListener(){},removeEventListener(){}};
  const element=category==='model'?React.createElement(ModelSettings,{initial:settings,notify(){}}):category==='translation'?React.createElement(TranslationSettings,{initial:settings,notify(){}}):category==='dictionary'?React.createElement(DictionarySettings,{initial:settings,notify(){}}):React.createElement(SettingsPanel,{notify(){},reload(){}});
  const html=renderToStaticMarkup(element);
  return ['model','translation','dictionary'].includes(category)?html:html.slice(html.indexOf('class="settings-page"'));
}
const markers={
  general:['界面语言'],
  model:['模型服务','API 地址','模型名称','上下文上限（字符）','API 密钥','保存模型设置','第一次使用本地 AI？'],
  translation:['翻译引擎','选中长段文字后','保存翻译设置'],
  dictionary:['查词引擎','有道词典','保存词典设置'],
  mcp:['工具清单与客户端配置说明','paperdesk_list_papers'],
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
  const html=renderToStaticMarkup(React.createElement(SettingsPanel,{notify(){},reload(){}}));
  assert.equal((html.match(/<a href="\/\?view=settings[^"]*"/g)||[]).length,7);
  assert.match(html,/<a href="\/\?view=settings&amp;section=data" aria-current="page">数据与备份<\/a>/);
  assert.equal((html.match(/aria-current="page"/g)||[]).length,1);
  assert.equal((html.match(/<select/g)||[]).length,1,'only the collapsed-nav select; the data page has none');
});

test('each category name matches its page heading, in Chinese and English (r3: Translation and Dictionary are two pages)', () => {
  assert.deepEqual(SETTINGS_CATEGORIES.map(c=>categoryTitle(c.id,'en')),['General','AI model','Translation','Dictionary','AI connections (MCP)','Browser extension','Data & backup']);
  const en=JSON.parse(readFileSync(new URL('../web/src/shared/locales/en.json',import.meta.url),'utf8'));
  // Pages titled through tr() must translate to the same English name as the navigation.
  for(const c of SETTINGS_CATEGORIES)if(en[c.label]!==undefined&&!['translation','dictionary'].includes(c.id))assert.equal(en[c.label],c.en,c.id);
  for(const {id,label} of SETTINGS_CATEGORIES) assert.match(page(id),new RegExp(`<h3[^>]*>${label.replace(/[()（）]/g,'.')}</h3>`),id);
  assert.ok(!Object.values(en).includes('Translation & lookup')&&!Object.values(en).includes('Translation & dictionary'));
});

test('translation and dictionary forms each submit only their own fields', () => {
  const src=readFileSync(new URL('../web/src/translation/TranslationSettings.jsx',import.meta.url),'utf8');
  assert.match(src,/const TRANSLATION_FIELDS=\['translation_provider','translation_url','selection_action','translation_target'\];/);
  assert.match(src,/const DICTIONARY_FIELDS=\['dictionary_provider'\];/);
  const base={...settings,dictionary_provider:'youdao_dict'};
  assert.deepEqual(settingsEditSubmission(base,{...base,dictionary_provider:'microsoft'},['dictionary_provider']),{dictionary_provider:'microsoft',expected_fields:{dictionary_provider:'youdao_dict'}});
  assert.deepEqual(settingsEditSubmission(base,{...base,translation_target:'en'},['translation_provider','translation_url','selection_action','translation_target']),{translation_target:'en',expected_fields:{translation_target:'zh'}});
});

test('dictionary engine options show names only; one capability line follows the saved choice', () => {
  const render=provider=>renderToStaticMarkup(React.createElement(DictionarySettings,{initial:{...settings,dictionary_provider:provider},notify(){}}));
  for(const [provider,shown,hidden] of [['microsoft','提供译文，不保证音标或词典释义，联网查询。','提供音标和释义，联网查询。'],['youdao_dict','提供音标和释义，联网查询。','提供译文，不保证音标或词典释义，联网查询。']]){
    const html=render(provider);
    const options=[...html.matchAll(/<option value="([^"]+)"[^>]*>([^<]*)<\/option>/g)].map(m=>[m[1],m[2]]);
    assert.deepEqual(options,[['youdao_dict','有道词典'],['microsoft','微软翻译']]);
    assert.match(html,new RegExp(`<option value="${provider}" selected="">`));
    assert.equal((html.match(/class="fineprint"/g)||[]).length,1);
    assert.ok(html.includes(shown)&&!html.includes(hidden),provider);
    const id=html.match(/aria-describedby="([^"]+)"/)[1];
    assert.ok(html.includes(`<p id="${id}" class="fineprint">${shown}</p>`));
  }
});
