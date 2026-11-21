import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const require=createRequire(new URL('../../package.json',import.meta.url));
const output=await build({stdin:{contents:"export {ActionHint,actionHintPosition} from './shared/ActionHint.jsx';export {DictionaryMenu} from './translation/DictionaryMenu.jsx';export {DictionaryLookupButton} from './translation/DictionaryLookupButton.jsx';export {setLanguage} from './shared/i18n.js';",resolveDir:fileURLToPath(new URL('../../web/src/',import.meta.url))},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent'});
const module={exports:{}};Function('require','module','exports',output.outputFiles[0].text)(require,module,module.exports);
const {ActionHint,actionHintPosition,DictionaryMenu,DictionaryLookupButton,setLanguage}=module.exports;
const render=(C,props,...children)=>renderToStaticMarkup(React.createElement(C,props,...children));
const engines={youdao:{name:'有道词典',remote:true,available:true},local:{name:'本机词典',remote:false,available:true},missing:{name:'未配置服务',remote:true,available:false,disabled_reason:'模型尚未配置'}};
const base={engines,selected:'youdao',query:'synthetic',onLookup(){throw Error('passive render queried');},onSelect(){throw Error('passive render changed source');}};
const buttons=html=>[...html.matchAll(/<button\b[^>]*>[\s\S]*?<\/button>/g)].map(match=>match[0]);
const visibleText=html=>html.replace(/<[^>]*>/g,'').trim();

test('normal hint leaves one native tab stop and preserves the button accessible name',()=>{
  const html=render(ActionHint,{label:'复制'},React.createElement('button',{'aria-label':'复制'},React.createElement('svg')));
  assert.equal(buttons(html).length,1);assert.doesNotMatch(html,/tabindex|role="button"|role="tooltip"/);
  assert.match(html,/aria-label="复制"/);assert.equal(visibleText(html),'');
});
test('a disabled hint has one focusable outer anchor exposing the reason and no child tab stop',()=>{
  const html=render(ActionHint,{label:'查词',disabled:true,reason:'模型尚未配置'},React.createElement('button',{},React.createElement('svg')));
  assert.equal((html.match(/tabindex="0"/g)||[]).length,1);assert.match(html,/role="button" aria-disabled="true" aria-label="查词 · 模型尚未配置"/);
  assert.match(html,/<button[^>]*disabled=""[^>]*tabindex="-1"[^>]*aria-hidden="true"/);assert.equal(visibleText(html),'');
});
test('toolbar lookup has one 16px book button and no menu arrow, placeholder or extra tab stop',()=>{
  const html=render(DictionaryLookupButton,base),actual=buttons(html);
  assert.equal(actual.length,1);assert.equal(visibleText(html),'');assert.doesNotMatch(html,/disabled=""|tabindex|aria-haspopup|aria-expanded|dictionary-menu|lucide-chevron/);
  assert.match(actual[0],/aria-label="查词 · 有道词典 · 联网"/);assert.match(actual[0],/lucide-book-open/);assert.equal((html.match(/width="16"/g)||[]).length,1);
});
test('unavailable current source disables the single lookup and exposes its real reason without silently choosing another source',()=>{
  let calls=0;const props={...base,selected:'missing',onLookup:()=>calls++},html=render(DictionaryLookupButton,props),actual=buttons(html);
  assert.equal(actual.length,1);assert.match(actual[0],/disabled=""/);assert.match(html,/aria-label="查词 · 未配置服务 · 联网 · 模型尚未配置"/);
  assert.equal((html.match(/tabindex="0"/g)||[]).length,1);DictionaryLookupButton(props).props.children.props.onClick();assert.equal(calls,0);
});
test('long selection, empty selection, config loading and failure explain the one disabled action',()=>{
  for(const props of [{query:'word '.repeat(40)},{query:''},{disabled:true,disabledReason:'正在读取设置…'},{disabled:true,disabledReason:'设置读取失败，请重试'}]){
    let calls=0;const input={...base,...props,onLookup:()=>calls++},html=render(DictionaryLookupButton,input);assert.equal((html.match(/disabled=""/g)||[]).length,1);
    assert.equal((html.match(/tabindex="0"/g)||[]).length,1);assert.ok(html.includes(props.disabledReason||(props.query?'查词用于单词或短语':'请先选择单词或短语')));assert.equal(visibleText(html),'');
    DictionaryLookupButton(input).props.children.props.onClick();assert.equal(calls,0);
  }
});
test('the native book click invokes exactly one lookup action and rendering invokes none',()=>{
  let calls=0;const input={...base,onLookup:()=>calls++};render(DictionaryLookupButton,input);assert.equal(calls,0);
  const action=DictionaryLookupButton(input).props.children;assert.equal(action.type,'button');assert.equal(action.props.type,'button');assert.equal(action.props.disabled,false);
  action.props.onClick();assert.equal(calls,1);
});
test('result source context retains readable service text and locality',()=>{
  const html=render(DictionaryMenu,{...base,selected:'local'});
  assert.equal(buttons(html).length,1);assert.equal(visibleText(html),'本机词典 · 本机');assert.match(html,/dictionary-menu-source-button/);
});
test('English single lookup name is translated while the result source menu retains readable text',()=>{
  setLanguage('en');try{
    const lookup=render(DictionaryLookupButton,base);assert.match(lookup,/aria-label="Dictionary · Youdao Dictionary · Remote"/);assert.equal(visibleText(lookup),'');assert.equal(buttons(lookup).length,1);
    const source=render(DictionaryMenu,base);assert.equal(visibleText(source),'Youdao Dictionary · Remote');
  }finally{setLanguage('zh');}
});
test('hint geometry flips below a top anchor and clamps at viewport edges and visual offsets',()=>{
  for(const bounds of [{left:0,top:0,width:320,height:180},{left:100,top:60,width:180,height:120},{left:0,top:0,width:16,height:20}]){
    for(const anchor of [{left:bounds.left-40,top:bounds.top,width:32,bottom:bounds.top+32},{left:bounds.left+bounds.width,top:bounds.top+bounds.height-32,width:32,bottom:bounds.top+bounds.height}]){
      const p=actionHintPosition(anchor,bounds,{width:280,height:90});const width=Math.min(280,p.maxWidth),height=Math.min(90,p.maxHeight);
      assert.ok(p.left>=bounds.left);assert.ok(p.left+width<=bounds.left+bounds.width);assert.ok(p.top>=bounds.top);assert.ok(p.top+height<=bounds.top+bounds.height);
    }
  }
  assert.equal(actionHintPosition({left:10,top:0,width:32,bottom:32},{left:0,top:0,width:320,height:180},{width:100,height:30}).top,40);
});
test('toolbar CSS never hides or recolors generic hint wrappers through old span selectors',async()=>{
  for(const file of ['app/style.css','reader/reader.css','reader/reader-navigation-controls.css']){
    const css=await readFile(new URL('../../web/src/'+file,import.meta.url),'utf8');
    assert.doesNotMatch(css,/\.selection-(?:context-)?toolbar\s*>\s*span\b/);
  }
  const css=await readFile(new URL('../../web/src/translation/dictionary-menu.css',import.meta.url),'utf8');
  assert.doesNotMatch(css,/dictionary-menu-split|dictionary-menu-arrow|dictionary-lookup-button/);
});
