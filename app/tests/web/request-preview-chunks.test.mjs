import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';

const require=createRequire(new URL('../../package.json',import.meta.url));
const output=await build({entryPoints:[fileURLToPath(new URL('../../web/src/translation/UserRequestPreview.jsx',import.meta.url))],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent'});
const module={exports:{}};Function('require','module','exports',output.outputFiles[0].text)(require,module,module.exports);
const {UserRequestPreview}=module.exports;

// PD-AI-004: a chunked model page/full task shows every request before Send.
test('chunked model translation preview lists every request and the request count before Send',()=>{
  const requests=[1,2,3].map(i=>({label:`第 1 页 · 请求 ${i} / 3`,text:`文献：T\n\n[第 1 页]\npiece ${i}\n\n任务：翻译`,images:[]}));
  const preview={engine:'ai',mode:'translate_page',remote:true,token:'t',review:{complete:true,kind:'translate_page',service:'AI 翻译',host:'model.example',model:'m',target:'中文',requests:3,
    sections:[{label:'翻译要求（每次请求相同）',text:'system',images:[]},...requests]}};
  const html=renderToStaticMarkup(React.createElement(UserRequestPreview,{preview,onSend(){},onClose(){}}));
  assert.match(html,/按模型上下文分为 3 次请求，下方逐一列出；只发送这些请求。/);
  for(const i of [1,2,3]){assert.match(html,new RegExp(`第 1 页 · 请求 ${i} / 3`));assert.match(html,new RegExp(`piece ${i}`));}
  assert.match(html,/开始翻译 · Send/);
  const single=renderToStaticMarkup(React.createElement(UserRequestPreview,{preview:{...preview,review:{...preview.review,requests:1,sections:preview.review.sections.slice(0,2)}},onSend(){},onClose(){}}));
  assert.doesNotMatch(single,/分为 \d+ 次请求/);
});
