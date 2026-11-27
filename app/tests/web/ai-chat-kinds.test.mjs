// HOF-20261122-019 r1 (PD-AI-001, PD-AI-007): the AI page shows the conversation GET /papers/{id}/chats returns, which
// is AI questions/answers and old rows of unknown kind (backend chat_kinds.CONVERSATION); lookups and translations
// stay in the translation history. The web keeps no second rule: no text pattern, no single-word guess.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';

const require=createRequire(new URL('../../package.json',import.meta.url));
const entry=`export {AiChatMessage} from './reader/AiChatMessage.jsx';export * from './reader/aiPendingAsk.js';`;
const built=await build({stdin:{contents:entry,resolveDir:fileURLToPath(new URL('../../web/src/',import.meta.url)),loader:'js'},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty','.jsx':'jsx'},jsx:'transform',logLevel:'silent'});
const mod={exports:{}};Function('require','module','exports',built.outputFiles[0].text)(require,mod,mod.exports);
const {AiChatMessage,pendingAsk,reconcilePending}=mod.exports;
const read=path=>readFileSync(new URL('../../'+path,import.meta.url),'utf8');

test('the AI page lists exactly the conversation the chats endpoint returns, with no text-pattern filter of its own',()=>{
  const reader=read('web/src/reader/ReaderPage.jsx');
  assert.equal((reader.match(/api\('\/papers\/' ?\+ ?p\.id ?\+ ?'\/chats'\)/g)||[]).length,2);
  assert.match(reader,/\{messages\.map\(m => \{/);
  assert.doesNotMatch(reader,/查询所选内容|翻译所选文字|messages\.filter/);
  // The kind is read only to mark an unfinished answer (HOF-20261122-024), never to hide a row.
  assert.deepEqual(reader.match(/m\.kind[^ }]*/g),["m.kind==='ai_unfinished'"]);
  const backend=read('backend/translation/chat_records.py');
  assert.match(backend,/FROM chats WHERE paper_id=\? AND ' \+ chat_kinds\.SHOWN/);
  const kinds=read('backend/translation/chat_kinds.py');
  assert.match(kinds,/CONVERSATION = "\(kind IS NULL OR kind='ai'\)"/);
  assert.match(kinds,/SHOWN = "\(kind IS NULL OR kind IN \('ai','ai_unfinished'\)\)"/);
});

test('a one-word AI question replaces its pending copy once saved, and an unknown old row shows like any question',()=>{
  const sent=pendingAsk({question:'entropy',body:{},knownIds:['old']});
  const saved=[{id:'old',role:'user',content:'Why?',kind:null},{id:'q',role:'user',content:'entropy',kind:'ai'},{id:'a',role:'assistant',content:'熵…',kind:'ai'}];
  assert.deepEqual(reconcilePending([sent],saved),[]);
  const html=renderToStaticMarkup(React.createElement(AiChatMessage,{message:saved[0]},React.createElement('div',{className:'markdown'},'Why?')));
  assert.match(html,/Why\?/);
});
