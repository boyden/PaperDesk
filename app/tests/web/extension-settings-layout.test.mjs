// HOF-20261122-010: the browser-extension settings page is compact rows with on-demand details (PD-EXT-003).
import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const require=createRequire(new URL('../../package.json',import.meta.url));
const file=fileURLToPath(new URL('../../web/src/settings/ExtensionSettings.jsx',import.meta.url));
const built=await build({entryPoints:[file],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent'});
const module={exports:{}};
Function('require','module','exports',built.outputFiles[0].text)(name=>name==='react'?React:require(name),module,module.exports);
const {default:ExtensionSettings,browserLabel,connectionHints}=module.exports;
const src=readFileSync(file,'utf8'),css=readFileSync(new URL('../../web/src/settings/extension-settings.css',import.meta.url),'utf8');
const en=JSON.parse(readFileSync(new URL('../../web/src/shared/locales/en.json',import.meta.url),'utf8'));
const origin=id=>'chrome-extension://'+id.repeat(32).slice(0,32);

test('rows show the browser, not the extension name or version; same-named browsers get a short extension ID',()=>{
  assert.equal(browserLabel('Chrome · PaperDesk Importer 0.4.1'),'Chrome');
  assert.equal(browserLabel('Work laptop'),'Work laptop');
  assert.equal(browserLabel(''),'');
  const hints=connectionHints([{id:'1',name:'Chrome · PaperDesk Importer 0.4',origin:origin('a')},{id:'2',name:'Chrome · PaperDesk Importer 0.4',origin:origin('b')},{id:'3',name:'Edge',origin:origin('c')}]);
  assert.deepEqual(hints,{1:'aaaaaa',2:'bbbbbb',3:''});
});

test('first render only says it is loading; nothing is fetched during render',()=>{
  const html=renderToStaticMarkup(React.createElement(ExtensionSettings));
  assert.match(html,/正在读取扩展设置…/);assert.doesNotMatch(html,/生成配对码|extension-connections/);
});

test('version, last import, permissions and revoke sit behind the row\'s 管理; revoke needs a named confirmation',()=>{
  const row=src.slice(src.indexOf('<div className="extension-connection-line">'),src.indexOf('<div id={\'extension-detail-\'+id}'));
  assert.doesNotMatch(row,/last_import|manifest|revoke|PaperDesk Importer/,'the compact row has no facts beyond name and status');
  const revokeCall=src.indexOf("'/revoke'"),confirm=src.indexOf('<div className="extension-confirm"');
  assert.ok(confirm>0&&revokeCall>confirm,'the revoke request is sent only from the confirmation');
  assert.match(src,/tr`撤销“\$\{label\}”的连接？该扩展不能再提交PDF；已导入的论文保留。`/);
  assert.match(src,/onClick=\{\(\)=>setConfirming\(id\)\}><ShieldOff size=\{13\}\/>\{tr\('撤销连接…'\)\}/,'the first click only asks');
  assert.match(src,/if\(event\.key==='Escape'\)\{event\.preventDefault\(\);closeConfirm\(id\);\}/,'Escape cancels and focus returns to the trigger');
  assert.match(src,/autoFocus disabled=\{busy==='revoke'\} onClick=\{\(\)=>closeConfirm\(id\)\}>\{tr\('取消'\)\}/);
});

test('nothing connected: generating a code is the main action; connected: 连接另一浏览器 stays available',()=>{
  assert.match(src,/:!code&&<div className="extension-empty">[^]*\{generate\(true,'生成配对码'\)\}/);
  assert.match(src,/\{active\.length>0&&!code&&<div className="extension-more">\{generate\(false,'连接另一浏览器'\)\}<\/div>\}/);
  assert.match(src,/codeExpired\?<><span>\{tr\('配对码已过期，请重新生成。'\)\}<\/span>\{generate\(true,'生成配对码'\)\}/,'an expired code says so');
  assert.match(src,/tr\('在扩展面板中输入此码。只能使用一次，有效至'\)/);
  assert.match(src,/<details className="extension-revoked"><summary>\{tr`已撤销的连接（\$\{revoked\.length\}）`\}/,'revoked connections fold away');
  assert.match(css,/\.extension-settings \.btn\.primary\{margin-top:0\}/);
});

test('every new label has English',()=>{
  for(const key of ['安装指南','已连接的浏览器','管理','管理 {0}','扩展版本','最近导入','累计新增论文','配对时间','扩展ID','确认撤销连接','撤销“{0}”的连接？该扩展不能再提交PDF；已导入的论文保留。','撤销连接…','未连接','安装扩展后生成配对码，在扩展面板中输入即可连接。','配对码已过期，请重新生成。','配对码已作废。','连接另一浏览器','已撤销的连接（{0}）'])assert.ok(en[key],key);
  for(const key of ['扩展ID：','配对时间：','累计新增论文：','最近导入：','撤销后该扩展不能再提交，已导入的论文保留。','如何安装'])assert.equal(en[key],undefined,key);
});
