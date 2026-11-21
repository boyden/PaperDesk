import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {selectionIntent,mergeSelection} from '../../web/src/shared/selectionActions.js';
import {defaultSelectionWidth} from '../../web/src/translation/selectionWindow.js';

// HOF-20261121-005 r1 / PD-SEL-006 / PD-STC-002: one toolbar entry, local classification, explicit card correction.
const require=createRequire(new URL('../../package.json',import.meta.url));
const storageDescriptor=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem(){return null;},setItem(){}}});
test.after(()=>{if(storageDescriptor)Object.defineProperty(globalThis,'localStorage',storageDescriptor);else delete globalThis.localStorage;});
const output=await build({stdin:{contents:"export {SelectionLookupButton,selectionLookupTarget,selectionService} from './translation/SelectionLookupButton.jsx';export {SelectionTranslation} from './translation/SelectionTranslation.jsx';export {setLanguage} from './shared/i18n.js';",resolveDir:fileURLToPath(new URL('../../web/src/',import.meta.url))},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent',plugins:[{name:'ssr-portal-surface',setup(build){build.onResolve({filter:/^react-dom$/},()=>({path:'portal',namespace:'synthetic-surface'}));build.onLoad({filter:/.*/,namespace:'synthetic-surface'},()=>({contents:'export const createPortal = children => children;'}));}}]});
const module={exports:{}};Function('require','module','exports',output.outputFiles[0].text)(require,module,module.exports);
const {SelectionLookupButton,selectionLookupTarget,SelectionTranslation,setLanguage}=module.exports;
const render=(C,props)=>renderToStaticMarkup(React.createElement(C,props));
const buttons=html=>[...html.matchAll(/<button\b[^>]*>[\s\S]*?<\/button>/g)].map(m=>m[0]);
const visibleText=html=>html.replace(/<[^>]*>/g,'').trim();
const dictionaries={youdao:{name:'有道词典',remote:true,available:true},missing:{name:'未配置词典',remote:true,available:false,disabled_reason:'词典尚未配置'}};
const translators={local:{name:'本机翻译',available:true},down:{name:'远程翻译',available:false,disabled_reason:'密钥未配置'}};
const sources={dictionaryEngines:dictionaries,dictionaryEngine:'youdao',translationEngines:translators,translationEngine:'local'};
const never=()=>{throw Error('passive render performed an action');};

test('classifier: words and phrases look up; sentences and long passages translate',()=>{
  for(const text of ['robustness','contextual learning','lack of robustness across medical centers','state-of-the-art','Fig. 3','et al.','e.g.','U.S.','robustness.'])assert.equal(selectionIntent(text),'dictionary',text);
  for(const text of ['The model fails.','It works!','Does it generalise?','We test it. Results follow','"It fails."','A local reader should preserve the complete original document content and layout.'])assert.equal(selectionIntent(text),'translate',text);
});
test('classifier: short sentences are not treated as phrases by word count, abbreviations are not sentence ends',()=>{
  assert.equal(selectionIntent('It fails.'),'translate');
  assert.equal(selectionIntent('as shown by Smith et al.'),'dictionary');
  assert.equal(selectionIntent('see Fig. 2 for details'),'dictionary');
  assert.equal(selectionIntent('compared with Eq. 4'),'dictionary');
});
test('classifier: CJK uses sentence punctuation and the PD-STC-001 24-character threshold',()=>{
  assert.equal(selectionIntent('鲁棒性'),'dictionary');
  assert.equal(selectionIntent('方法。'),'dictionary','too short to be a sentence');
  assert.equal(selectionIntent('模型效果很好。'),'translate');
  assert.equal(selectionIntent('这'.repeat(23)),'dictionary');
  assert.equal(selectionIntent('这'.repeat(24)),'translate');
});
test('classifier: line breaks and cross-page segments are judged as one text',()=>{
  const phrase=mergeSelection(null,[{page:3,quote:'medical',rects:[]},{page:4,quote:'centers',rects:[]}]);
  assert.equal(selectionIntent(phrase.quote),'dictionary');
  const sentence=mergeSelection(null,[{page:3,quote:'The model',rects:[]},{page:4,quote:'fails here.',rects:[]}]);
  assert.equal(selectionIntent(sentence.quote),'translate');
  assert.equal(selectionIntent('lack of robustness\nacross centers'),'dictionary');
});
test('classifier: unpunctuated, ambiguous, empty and long inputs',()=>{
  assert.equal(selectionIntent('we propose a novel method for'),'dictionary','no punctuation, short: user can switch');
  assert.equal(selectionIntent('In this paper, we propose'),'dictionary','ambiguous clause stays a lookup');
  assert.equal(selectionIntent('one two three four five six seven eight nine'),'translate','over 8 words');
  assert.equal(selectionIntent('a'.repeat(201)),'translate');
  for(const text of ['','   ','\n\n','.,;'])assert.equal(selectionIntent(text),null,JSON.stringify(text));
});

test('toolbar entry is one 16px translate icon whose label names the classified task and its default service',()=>{
  const word=render(SelectionLookupButton,{...sources,query:'robustness',onActivate:never});
  assert.equal(buttons(word).length,1);assert.equal(visibleText(word),'');assert.match(word,/lucide-languages/);assert.doesNotMatch(word,/lucide-book-open|aria-haspopup|lucide-chevron|disabled=""|联网/);
  assert.match(word,/aria-label="查词与翻译 · 查词 · 有道词典"/);
  const sentence=render(SelectionLookupButton,{...sources,query:'The model fails.',onActivate:never});
  assert.match(sentence,/aria-label="查词与翻译 · 翻译 · 本机翻译"/);
});
test('one click activates exactly once with the classified task; rendering activates nothing',()=>{
  for(const [query,intent] of [['robustness','dictionary'],['The model fails.','translate']]){
    const calls=[],input={...sources,query,onActivate:value=>calls.push(value)};
    render(SelectionLookupButton,input);assert.deepEqual(calls,[]);
    SelectionLookupButton(input).props.children.props.onClick();assert.deepEqual(calls,[intent]);
  }
});
test('an unavailable default disables the entry with its reason and never switches to the other service',()=>{
  const cases=[[{query:'robustness',dictionaryEngine:'missing'},'词典尚未配置'],[{query:'The model fails.',translationEngine:'down'},'密钥未配置'],[{query:''},'请先选择文字'],[{query:'word',disabled:true,disabledReason:'正在读取设置…'},'正在读取设置…']];
  for(const [props,reason] of cases){
    let calls=0;const input={...sources,...props,onActivate:()=>calls++},html=render(SelectionLookupButton,input);
    assert.equal((html.match(/disabled=""/g)||[]).length,1);assert.ok(html.includes(reason),reason);
    SelectionLookupButton(input).props.children.props.onClick();assert.equal(calls,0);
  }
  // A word with an unavailable dictionary is not silently translated, and vice versa.
  assert.equal(selectionLookupTarget({...sources,query:'robustness',dictionaryEngine:'missing'}).intent,'dictionary');
  assert.equal(selectionLookupTarget({...sources,query:'The model fails.',translationEngine:'down'}).intent,'translate');
});
test('English names for the entry and the card switch',()=>{
  setLanguage('en');try{
    assert.match(render(SelectionLookupButton,{...sources,query:'robustness',onActivate:never}),/aria-label="Look up or translate · Dictionary · /);
  }finally{setLanguage('zh');}
});

test('toolbar has seven icons in PD-SEL-006 order, with the merged entry between excerpt and ask',()=>{
  const page=readFileSync(new URL('../../web/src/reader/ReaderPage.jsx',import.meta.url),'utf8'),bar=page.slice(page.indexOf('<SelectionToolbar '),page.indexOf('</SelectionToolbar>'));
  const order=['aria-label={tr(\'复制\')}','aria-label={tr(\'高亮\')}','aria-label={tr(\'摘录\')}','<SelectionLookupButton ','aria-label={tr(\'提问\')}','aria-label={tr(\'翻译设置\')}','aria-label={tr(\'取消文字选区\')}'];
  const at=order.map(item=>bar.indexOf(item));assert.ok(at.every(i=>i>=0),JSON.stringify(at));assert.deepEqual([...at].sort((a,b)=>a-b),at);
  assert.equal((bar.match(/<button\b/g)||[]).length,6,'six direct buttons plus the merged entry');
  assert.doesNotMatch(page,/DictionaryLookupButton|BookOpen size=\{16\}/);
  assert.match(bar,/onActivate=\{intent=>openSelectionCard\(intent==='dictionary'\?'dictionary':'translate_selection'\)\}/);
});

const card={paperId:'synthetic',paperTitle:'Synthetic paper',engine:'youdao',containerRef:{current:{}},onClose:never,onSave:never,dictionaryEngines:dictionaries,onSwitchMode:never};
const short={key:'one',quote:'robustness',page:2,segments:[{page:2,quote:'robustness',rects:[]}]};
test('result card offers the explicit switch to the other mode; rendering switches nothing',()=>{
  const dictionary=render(SelectionTranslation,{...card,selection:short,mode:'dictionary'});
  assert.match(dictionary,/selection-mode-switch/);assert.match(dictionary,/翻译此内容/);assert.match(dictionary,/lucide-languages/);
  const translation=render(SelectionTranslation,{...card,selection:short,mode:'translate_selection',startImmediately:false});
  assert.match(translation,/改为查词/);assert.doesNotMatch(translation,/翻译此内容/);
  const blocked=render(SelectionTranslation,{...card,selection:short,mode:'translate_selection',startImmediately:false,switchReason:'查词用于单词或短语'});
  const switchHtml=blocked.slice(blocked.indexOf('selection-mode-switch'));assert.match(switchHtml,/disabled=""/);assert.match(switchHtml,/查词用于单词或短语/);
  assert.doesNotMatch(render(SelectionTranslation,{...card,onSwitchMode:undefined,selection:short,mode:'dictionary'}),/selection-mode-switch/);
});
test('a switch is one new task with the other default service, guarded, keeping a moved spot but not the size',()=>{
  const page=readFileSync(new URL('../../web/src/reader/ReaderPage.jsx',import.meta.url),'utf8');
  assert.match(page,/function switchSelectionMode\(mode,manual\)\{if\(!selection\|\|selectionRequest\?\.key!==selection\.key\)return;setSelectionRequest\(\{key:selection\.key,mode,presentation:'card',engine:mode==='dictionary'\?lookupEngine:readerSettings\?\.translation_provider,manual\}\);\}/);
  assert.match(page,/key=\{selection\.key\+selectionMode\+\(selectionRequest\.engine\|\|''\)\}/,'a new mode remounts one card, whose mount performs the one request');
  const source=readFileSync(new URL('../../web/src/translation/SelectionTranslation.jsx',import.meta.url),'utf8');
  assert.match(source,/guard\.current\(\(\)=>\{const manual=geometry\.current\.manual;onSwitchMode\?\.\(dictionary\?'translate_selection':'dictionary',manual\?\{left:manual\.left,top:manual\.top\}:null\);\}\)/);
});
test('card width follows the mode (320 lookup / 360 translation) unless the user resized',()=>{
  assert.equal(defaultSelectionWidth(true),320);assert.equal(defaultSelectionWidth(false),360);
  const source=readFileSync(new URL('../../web/src/translation/SelectionTranslation.jsx',import.meta.url),'utf8');
  assert.match(source,/size=model\.size\|\|\(model\.manual\?\.width\?model\.manual:null\)\|\|\{width:defaultSelectionWidth\(dictionary\),height:naturalHeight\}/);
  assert.match(source,/manual:initialManual,size:readSelectionWindowSize\(\)/);
});
