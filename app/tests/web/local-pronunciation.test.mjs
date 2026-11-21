import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createLocalPronunciation,localEnglishVoice,pronounceableWord} from '../../web/src/translation/localPronunciation.js';

const us={lang:'en-US',localService:true},uk={lang:'en-GB',localService:true},remote={lang:'en-US',localService:false,default:true};
test('pronunciation chooses only actual local voices, keeping UK and US accents distinct',()=>{
  assert.equal(localEnglishVoice([remote,uk,us],'美'),us);
  assert.equal(localEnglishVoice([us,uk],'英'),uk);
  assert.equal(localEnglishVoice([remote,uk],'美'),null);
  assert.equal(localEnglishVoice([remote,{lang:'zh-CN',localService:true}]),null);
  assert.equal(localEnglishVoice([{lang:'en_US'}],'美'),null);
});
test('speech accepts the original short English word or phrase, never the definition or IPA',()=>{
  assert.equal(pronounceableWord(' optimizing '),'optimizing');assert.equal(pronounceableWord('state-of-the-art'),'state-of-the-art');
  for(const word of ['/ˈɒptɪmaɪzɪŋ/','v. 进行优化','',Array(10).fill('word').join(' '),'a'.repeat(201)])assert.equal(pronounceableWord(word),null);
});
function fixture(voices=[us,uk,remote]){
  const spoken=[];let cancelled=0;
  const synthesis={getVoices:()=>voices,speak:u=>spoken.push(u),cancel:()=>{cancelled++;}};
  class Utterance{constructor(text){this.text=text;}}
  return {player:createLocalPronunciation(synthesis,Utterance),spoken,cancelled:()=>cancelled};
}
test('play is explicit and binds the original word to the selected local voice without any request or persistence',()=>{
  const f=fixture(),states=[];assert.equal(f.spoken.length,0);
  f.player.play('optimizing','美',state=>states.push(state));assert.equal(f.spoken.length,1);
  assert.equal(f.spoken[0].text,'optimizing');assert.equal(f.spoken[0].voice,us);assert.equal(f.spoken[0].lang,'en-US');assert.deepEqual(states,['playing']);
  f.spoken[0].onend();assert.deepEqual(states,['playing','idle']);
});
test('a new reading stops the old one; late events and an old card cleanup cannot stop its replacement',()=>{
  const f=fixture(),a=[],b=[];const first=f.player.play('first','美',s=>a.push(s));
  const second=f.player.play('second','英',s=>b.push(s));assert.equal(f.cancelled(),1);assert.deepEqual(a,['playing','idle']);
  first.stop();f.spoken[0].onerror({error:'interrupted'});assert.equal(f.cancelled(),1);assert.deepEqual(b,['playing']);
  second.stop();second.stop();assert.equal(f.cancelled(),2);assert.deepEqual(b,['playing','idle']);
});
test('missing voices never fall back to a remote service, and a playback failure can be retried',()=>{
  const f=fixture([remote]);assert.throws(()=>f.player.play('word','美'));assert.equal(f.spoken.length,0);
  const good=fixture(),states=[];good.player.play('word','美',s=>states.push(s));good.spoken[0].onerror({error:'audio-busy'});assert.deepEqual(states,['playing','error']);good.player.play('word','美');assert.equal(good.spoken.length,2);
});

const require=createRequire(new URL('../../package.json',import.meta.url));
const output=await build({stdin:{contents:"export {DictionaryResult} from './translation/DictionaryResult.jsx';",resolveDir:fileURLToPath(new URL('../../web/src/',import.meta.url))},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent',plugins:[{name:'result-composition',setup(build){build.onResolve({filter:/^react$/},()=>({path:'react',external:true}));build.onResolve({filter:/^(?:\.\.?\/)+shared\/ui$/},()=>({path:'markdown',namespace:'result-fixture'}));build.onLoad({filter:/.*/,namespace:'result-fixture'},()=>({contents:"import React from 'react'; export const Markdown=({text})=>React.createElement('div',{className:'markdown'},text);"}));}}]});
const module={exports:{}};Function('require','module','exports',output.outputFiles[0].text)(require,module,module.exports);
test('dictionary result displays selectable IPA once and retains every meaning and word form without inventing playback',()=>{
  const html=renderToStaticMarkup(React.createElement(module.exports.DictionaryResult,{word:'optimizing',text:'美 /ˈɑptɪmaɪzɪŋ/\n\nv. 进行优化\n\nadj. 优化的\n\n词形变化：\n原形：optimize'}));
  assert.match(html,/dictionary-ipa/);assert.match(html,/translate="no"/);assert.match(html,/lang="en-US"/);assert.equal(html.split('ˈɑptɪmaɪzɪŋ').length-1,1);
  for(const text of ['进行优化','优化的','原形：optimize'])assert.ok(html.includes(text));assert.doesNotMatch(html,/<button|<audio/);
});
test('translation-only response remains readable and does not fabricate IPA or a playback button',()=>{
  const html=renderToStaticMarkup(React.createElement(module.exports.DictionaryResult,{word:'optimizing',text:'进行优化'}));assert.match(html,/进行优化/);assert.doesNotMatch(html,/dictionary-phonetic|<button|<audio/);
});

test('dictionary card uses the compact type scale (PD-STC-006, HOF-20261119-005)',async()=>{
  const {readFileSync}=await import('node:fs');
  const css=readFileSync(new URL('../../web/src/translation/dictionary-result.css',import.meta.url),'utf8');
  const jsx=readFileSync(new URL('../../web/src/translation/SelectionTranslation.jsx',import.meta.url),'utf8');
  assert.match(jsx,/\(dictionary\?' dictionary-card':''\)/);
  assert.match(css,/\.dictionary-card \.selection-translation-content\{padding:10px 12px\}/);
  assert.match(css,/\.dictionary-card \.dictionary-query\{[^}]*font-size:18px;line-height:24px;font-weight:600\}/);
  assert.match(css,/\.dictionary-result \.markdown\{font-size:14px;line-height:20px\}/);
  assert.match(css,/\.dictionary-ipa\{font:14px\/20px /);
  assert.doesNotMatch(css,/\.dictionary-phonetic\{[^}]*background/);
});
