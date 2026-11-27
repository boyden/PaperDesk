import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const require=createRequire(new URL('../../package.json',import.meta.url));
const descriptor=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
let store={},blocked=false;
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:key=>store[key]??null,setItem:(key,value)=>{if(blocked)throw new Error('denied');store[key]=String(value);}}});
test.after(()=>{if(descriptor)Object.defineProperty(globalThis,'localStorage',descriptor);else delete globalThis.localStorage;});
const bundled=await build({entryPoints:[fileURLToPath(new URL('../../web/src/shared/i18n.js',import.meta.url))],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',logLevel:'silent'});
const i18n=(()=>{const module={exports:{}};Function('require','module','exports',bundled.outputFiles[0].text)(require,module,module.exports);return module.exports;})();

test('choosing a language switches and reports whether the browser kept it', () => {
  blocked=false;
  assert.deepEqual(i18n.setLanguage('en'),{changed:true,stored:true});
  assert.equal(store['paperdesk.ui.language'],'en');assert.equal(i18n.getLanguage(),'en');
  blocked=true;
  assert.deepEqual(i18n.setLanguage('zh'),{changed:true,stored:false},'still switches when storage is blocked');
  assert.equal(i18n.getLanguage(),'zh');
  assert.deepEqual(i18n.setLanguage('fr'),{changed:false,stored:false});
  blocked=false;
});

test('another tab saving a language is picked up; invalid saved values are ignored', () => {
  store['paperdesk.ui.language']='en';i18n.syncLanguageFromStorage();assert.equal(i18n.getLanguage(),'en');
  store['paperdesk.ui.language']='xx';i18n.syncLanguageFromStorage();assert.equal(i18n.getLanguage(),'en');
  store['paperdesk.ui.language']='zh';i18n.syncLanguageFromStorage();assert.equal(i18n.getLanguage(),'zh');
});

test('settings has the single language control; no top bar keeps one', async () => {
  const built=await build({entryPoints:[fileURLToPath(new URL('../../web/src/settings/LanguageSettings.jsx',import.meta.url))],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',external:['../shared/i18n'],loader:{'.css':'empty'},logLevel:'silent'});
  const module={exports:{}};Function('require','module','exports',built.outputFiles[0].text)(name=>name==='react'?React:name==='../shared/i18n'?i18n:require(name),module,module.exports);
  const html=renderToStaticMarkup(React.createElement(module.exports.GeneralSettings));
  assert.equal((html.match(/<select/g)||[]).length,1);
  assert.match(html,/通用/);assert.match(html,/界面语言/);assert.match(html,/<option value="en">English<\/option><option value="zh" selected="">简体中文<\/option>/);
  const read=name=>readFileSync(new URL('../../web/src/'+name,import.meta.url),'utf8');
  for(const name of ['main.jsx','app/AppShell.jsx','reader/ReaderPage.jsx','settings/SettingsPanel.jsx'])assert.doesNotMatch(read(name),/language-picker|Interface language"|onChange=\{e=>setLanguage/,name);
  // PD-QLT-005 adds a guarded admin-page link to General; its props do not add another language control.
  assert.match(read('settings/SettingsPanel.jsx'),/<GeneralSettings\b/);
  assert.match(html,/href="\/feature-tree\?node=ROOT"/);
});
