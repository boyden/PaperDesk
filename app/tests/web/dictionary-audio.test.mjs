import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {build} from 'esbuild';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {createDictionaryAudio} from '../../web/src/translation/dictionaryAudio.js';
import {dictionaryAudioSource,dictionaryCopyText,dictionaryPhonetic,dictionaryPronunciations,dictionarySections} from '../../web/src/shared/requestPreviewActions.js';
import {historyNoteContent} from '../../web/src/translation/translationHistoryModel.js';

// HOF-20261122-015 / HOF-20261122-014 (PD-STC-006): Merriam-Webster audio plays only on click, stops on every exit,
// never re-queries, and a failure offers local speech only as an explicit choice. Audio, speech and the API are fakes;
// no dictionary or audio service is contacted.
const MW='https://media.merriam-webster.com/audio/prons/en/us/mp3/i/intens05.mp3';
const audios=[];let nextPlay=null;
class FakeAudio{constructor(){audios.push(this);this.paused=true;this.plays=0;}play(){this.plays++;this.paused=false;const result=nextPlay;nextPlay=null;return result||Promise.resolve();}pause(){this.paused=true;}removeAttribute(name){if(name==='src')this.src='';}}
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
const require=createRequire(new URL('../../package.json',import.meta.url));
const key='__paperdeskDictionaryAudioTest';
globalThis[key]={React,api:()=>assert.fail('playback must not query')};
const built=await build({stdin:{contents:"export {DictionaryResult} from './translation/DictionaryResult';export {TranslationHistory} from './translation/TranslationHistory';",resolveDir:fileURLToPath(new URL('../../web/src',import.meta.url)),loader:'jsx'},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent',plugins:[{name:'controlled',setup(builder){
  builder.onResolve({filter:/^react$/},()=>({path:'react',namespace:'controlled'}));
  builder.onResolve({filter:/^(?:\.\.?\/)+shared\/ui$/},()=>({path:'ui',namespace:'controlled'}));
  builder.onLoad({filter:/.*/,namespace:'controlled'},args=>({loader:'js',contents:args.path==='react'?`const R=globalThis.${key}.React;export default R;export const {Children,cloneElement,createElement}=R;export const useState=(...a)=>globalThis.${key}.hooks.state(...a),useRef=(...a)=>globalThis.${key}.hooks.ref(...a),useEffect=(...a)=>globalThis.${key}.hooks.effect(...a),useLayoutEffect=useEffect,useId=()=>"test-id",useSyncExternalStore=(s,g)=>g();`:`import React from 'react';export const api=(...a)=>globalThis.${key}.api(...a);export const json=body=>({body:JSON.stringify(body)});export const Markdown=({text})=>React.createElement('div',{className:'markdown'},text);export const Modal=({children})=>React.createElement('div',null,children);export const Empty=({title})=>React.createElement('p',null,title);`}));
}}]});
const module={exports:{}};Function('require','module','exports',built.outputFiles[0].text)(require,module,module.exports);
const {DictionaryResult,TranslationHistory}=module.exports;

const MWP='https://media.merriam-webster.com/audio/prons/en/us/mp3/p/';
const YD='https://dict.youdao.com/dictvoice?audio=';
test('the result line keeps Merriam-Webster notation and its official audio; anything else is not playable audio',()=>{
  assert.deepEqual(dictionaryPhonetic('韦氏 \\in-ˈten(t)-sə-tē\\ '+MW),{label:'韦氏',pos:'',notation:'\\in-ˈten(t)-sə-tē\\',text:'韦氏 \\in-ˈten(t)-sə-tē\\',variants:[{text:'in-ˈten(t)-sə-tē',sep:'',audio:MW}]});
  assert.deepEqual(dictionaryPhonetic('韦氏 \\in-ˈten-sə-tē\\').variants,[{text:'in-ˈten-sə-tē',sep:'',audio:''}]);
  for(const url of ['https://example.com/a.mp3','http://media.merriam-webster.com/audio/prons/en/us/mp3/i/a.mp3','https://media.merriam-webster.com/audio/prons/en/us/mp3/i/../x.mp3',YD+'a&type=1'])
    assert.equal(dictionaryPhonetic('韦氏 \\a\\ '+url),null,url);
  assert.deepEqual(dictionaryPhonetic('美 /a/'),{label:'美',pos:'',notation:'/a/',text:'美 /a/',variants:[{text:'a',sep:'',audio:''}]});
  const text='韦氏 \\in-ˈten(t)-sə-tē\\ '+MW+'\n\nnoun\n1. extreme degree of strength';
  assert.deepEqual(dictionarySections(text).pronunciation,['韦氏 \\in-ˈten(t)-sə-tē\\ '+MW]);
  assert.equal(dictionaryCopyText(text),'韦氏 \\in-ˈten(t)-sə-tē\\\n\nnoun\n1. extreme degree of strength','copy keeps the pronunciation, not the address');
  assert.equal(dictionaryAudioSource(MW),'merriam_webster');assert.equal(dictionaryAudioSource(YD+'take%20off&type=2'),'youdao');
  for(const url of [YD+'a&type=3',YD+'a b&type=1','http://dict.youdao.com/dictvoice?audio=a&type=1',YD+'a&type=1&x=1','https://dict.youdao.com.evil/dictvoice?audio=a&type=1',''])assert.equal(dictionaryAudioSource(url),'',url);
});

// HOF-20261122-015 r3: one Merriam-Webster group per line, the official pajama example and an assumed neutrophil shape.
test('a Merriam-Webster group keeps its variants together, each with only its own audio',()=>{
  const pajama=dictionaryPhonetic('韦氏 \\pə-ˈjä-mə, -ˈja-\\ '+MWP+'pajama02.mp3 '+MWP+'pajama01.mp3');
  assert.equal(pajama.notation,'\\pə-ˈjä-mə, -ˈja-\\');
  assert.deepEqual(pajama.variants,[{text:'pə-ˈjä-mə',sep:'',audio:MWP+'pajama02.mp3'},{text:'-ˈja-',sep:',',audio:MWP+'pajama01.mp3'}]);
  const neutrophil=dictionaryPhonetic('韦氏 \\ˈnü-trə-ˌfil, ˈnyü-\\ https://media.merriam-webster.com/audio/prons/en/us/mp3/n/neutro01.mp3 -');
  assert.deepEqual(neutrophil.variants.map(v=>v.audio),['https://media.merriam-webster.com/audio/prons/en/us/mp3/n/neutro01.mp3',''],'the fragment never borrows the full pronunciation\'s audio');
  const verb=dictionaryPhonetic('韦氏 verb \\ri-ˈkȯrd\\ '+MW);assert.equal(verb.pos,'verb');assert.equal(verb.text,'韦氏 verb \\ri-ˈkȯrd\\');
  const labelled=dictionaryPhonetic('韦氏 \\ˈrüt; also ˈrau̇t chiefly British\\ - '+MW);
  assert.deepEqual(labelled.variants,[{text:'ˈrüt',sep:'',audio:''},{text:'also ˈrau̇t chiefly British',sep:';',audio:MW}]);
  assert.deepEqual(dictionaryPhonetic('韦氏 \\a, b\\ '+MW).variants.map(v=>v.audio),['',''],'tokens that do not match the variants play nothing');
  assert.equal(dictionaryCopyText('韦氏 \\pə-ˈjä-mə, -ˈja-\\ '+MWP+'pajama02.mp3 '+MWP+'pajama01.mp3\n\nnoun'),'韦氏 \\pə-ˈjä-mə, -ˈja-\\\n\nnoun');
  assert.equal(historyNoteContent({mode:'dictionary',translated:'韦氏 noun \\ˈre-kərd, ˈre-ˌkȯrd\\ '+MW+' -\n\nnoun\n1. x'}),'韦氏 noun \\ˈre-kərd, ˈre-ˌkȯrd\\\n\nnoun\n1. x');
});

test('old history lines (one variant per line) still read, and a lone fragment joins the line before it',()=>{
  const old=['韦氏 \\ˈnü-trə-ˌfil\\ '+MW,'韦氏 \\ˈnyü-\\'];
  const [group,...rest]=dictionaryPronunciations(old);assert.equal(rest.length,0);
  assert.equal(group.notation,'\\ˈnü-trə-ˌfil, ˈnyü-\\');assert.deepEqual(group.variants.map(v=>v.audio),[MW,'']);
  assert.equal(dictionaryPronunciations(['韦氏 \\in-ˈten(t)-sə-tē\\','韦氏 \\in-ˈten-sə-tē\\']).length,2,'two complete old lines stay two lines');
  assert.equal(dictionaryPronunciations(['韦氏 noun \\ˈre-kərd\\','韦氏 verb \\ri-ˈkȯrd-\\']).length,2,'new groups named by part of speech never merge');
  assert.equal(dictionaryPronunciations(['英 /a/','韦氏 \\-ˈja-\\']).length,2);
  assert.equal(dictionaryCopyText(old.join('\n\n')),'韦氏 \\ˈnü-trə-ˌfil\\\n\n韦氏 \\ˈnyü-\\','stored text is copied as stored, without addresses');
});

// HOF-20261122-015 r2: Youdao UK/US audio rides on its own accent's line only.
test('Youdao UK/US lines accept only their own accent\'s dictvoice address, and copies drop it',()=>{
  assert.deepEqual(dictionaryPhonetic('英 /ˈevɪdəns/ '+YD+'evidence&type=1').variants,[{text:'ˈevɪdəns',sep:'',audio:YD+'evidence&type=1'}]);
  assert.equal(dictionaryPhonetic('美 /ˈevɪdəns/ '+YD+'evidence&type=2').variants[0].audio,YD+'evidence&type=2');
  for(const line of ['英 /a/ '+YD+'a&type=2','美 /a/ '+YD+'a&type=1','音标 /a/ '+YD+'a&type=1','英 /a/ '+MW,'英 /a/ https://example.com/a.mp3'])assert.equal(dictionaryPhonetic(line),null,line);
  assert.equal(dictionaryCopyText('英 /ˈevɪdəns/ '+YD+'evidence&type=1\n\n美 /ˈevɪdəns/ '+YD+'evidence&type=2\n\nn. 证据'),'英 /ˈevɪdəns/\n\n美 /ˈevɪdəns/\n\nn. 证据');
  assert.deepEqual(dictionaryPhonetic('英 /a/b/').variants[0].text,'a/b','an IPA with a slash still reads');
});

test('the audio player fetches nothing until play, plays only the official address, and each handle stops only itself',async()=>{
  audios.length=0;const player=createDictionaryAudio(FakeAudio);assert.equal(audios.length,0);
  assert.throws(()=>player.play('https://example.com/a.mp3'));assert.equal(audios.length,0);
  const a=[],b=[];const first=player.play(MW,s=>a.push(s));
  assert.equal(audios.length,1);assert.equal(audios[0].src,MW);assert.equal(audios[0].preload,'none');assert.deepEqual(a,['playing']);
  const second=player.play(MW,s=>b.push(s));assert.equal(audios[0].paused,true);assert.deepEqual(a,['playing','idle']);
  first.stop();audios[0].onerror?.();assert.deepEqual(b,['playing'],'a stale handle and late event cannot stop the replacement');
  audios[1].onended();assert.deepEqual(b,['playing','idle']);second.stop();assert.deepEqual(b,['playing','idle']);
  const failed=[];nextPlay=Promise.reject(Object.assign(Error('blocked'),{name:'NotAllowedError'}));player.play(MW,s=>failed.push(s));await tick();
  assert.deepEqual(failed,['playing','error']);
  const errored=[];player.play(MW,s=>errored.push(s));audios.at(-1).onerror();assert.deepEqual(errored,['playing','error']);
});

function lifecycle(Component,initial){
  const slots=[],effects=[];let cursor=0,queued=[],props=initial;
  const hooks={state(initial){const i=cursor++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return [slots[i],value=>{slots[i]=typeof value==='function'?value(slots[i]):value;}];},ref(initial){const i=cursor++;return slots[i]??=({current:initial});},effect(setup,deps){const i=cursor++,old=effects[i];if(!old||!deps||deps.some((value,index)=>!Object.is(value,old.deps?.[index])))queued.push(()=>{old?.cleanup?.();effects[i]={deps,cleanup:setup()};});}};
  return {render(next=props){props=next;cursor=0;queued=[];globalThis[key].hooks=hooks;const tree=Component(props);for(const commit of queued)commit();return tree;},destroy(){for(const effect of effects)effect?.cleanup?.();effects.length=0;}};
}
const nodes=(tree,predicate)=>{const result=[];function visit(node){if(!node||typeof node!=='object')return;if(predicate(node))result.push(node);React.Children.forEach(node.props?.children,visit);}visit(tree);return result;};
const text=node=>typeof node==='string'||typeof node==='number'?String(node):React.Children.toArray(node?.props?.children).map(text).join('');
const speakers=tree=>nodes(tree,node=>node.type==='button'&&node.props.className==='dictionary-speak');
const choice=tree=>nodes(tree,node=>node.type==='button'&&node.props.className==='dictionary-speech-choice')[0];
const alerts=tree=>nodes(tree,node=>node.props?.role==='alert').map(text);
// One fake speech engine for the file: the component keeps one shared local player.
const voices=[],spoken=[];let cancelled=0;
const synthesis={getVoices:()=>voices,speak:u=>spoken.push(u),cancel(){cancelled++;},addEventListener(){},removeEventListener(){}};
function withWindow(run){
  const old=globalThis.window;globalThis.window={speechSynthesis:synthesis,SpeechSynthesisUtterance:class{constructor(value){this.text=value;}},Audio:FakeAudio};
  return Promise.resolve().then(run).finally(()=>{if(old===undefined)delete globalThis.window;else globalThis.window=old;});
}
const US={lang:'en-US',localService:true};
const mwText='韦氏 \\in-ˈten(t)-sə-tē\\ '+MW+'\n\nnoun\n1. extreme degree of strength';

test('dictionary attribution follows the result provider, including results without pronunciation',()=>withWindow(()=>{
  const initial=audios.length,h=lifecycle(DictionaryResult,{text:'noun\n1. a definition',word:'example',provider:'merriam_webster'});
  try{
    let tree=h.render(),logos=nodes(tree,node=>node.type==='img');
    assert.equal(logos.length,1);assert.equal(logos[0].props.src,'/third-party/merriam-webster-logo.png');
    assert.equal(logos[0].props.width,'50');assert.equal(logos[0].props.height,'50');
    assert.equal(logos[0].props.alt,'Merriam-Webster Inc.');
    tree=h.render({text:mwText,word:'example',provider:'youdao_dict'});
    assert.equal(nodes(tree,node=>node.type==='img').length,0,'words in a definition do not choose the brand');
    tree=h.render({text:'',word:'example',provider:'merriam_webster'});
    assert.equal(nodes(tree,node=>node.type==='img').length,0,'no logo for an empty result');
    assert.equal(audios.length,initial,'attribution does not fetch dictionary audio');
  }finally{h.destroy();}
}));

test('Merriam-Webster audio is fetched only on click; a second click, another dictionary, leaving or closing stops it',()=>withWindow(()=>{
  audios.length=0;voices.splice(0,voices.length,US);
  const props={text:mwText,word:'intensity',active:true},h=lifecycle(DictionaryResult,props);
  try{
    h.render();let tree=h.render();
    assert.ok(text(tree).includes('韦氏音标'));assert.ok(text(tree).includes('\\in-ˈten(t)-sə-tē\\'));assert.ok(!text(tree).includes('https:'),'the address is not shown');
    let [speak]=speakers(tree);assert.equal(speakers(tree).length,1,'one dictionary-audio button, no parallel local one');
    assert.match(speak.props['aria-label'],/播放词典原声/);assert.equal(audios.length,0,'nothing is prefetched');
    speak.props.onClick();assert.equal(audios.length,1);assert.equal(audios[0].src,MW);assert.equal(spoken.length,0,'never replaced by local speech');
    tree=h.render();[speak]=speakers(tree);assert.equal(speak.props['aria-pressed'],true);assert.match(speak.props['aria-label'],/停止播放/);
    speak.props.onClick();assert.equal(audios[0].paused,true,'a second click stops');tree=h.render();assert.equal(speakers(tree)[0].props['aria-pressed'],false);
    speakers(tree)[0].props.onClick();assert.equal(audios.length,2);
    h.render({...props,text:'美 /ɪnˈtensəti/\n\nn. 强度'});assert.equal(audios[1].paused,true,'switching dictionary stops');
    tree=h.render({...props,active:true});speakers(tree)[0].props.onClick();assert.equal(audios.length,3);
    h.render({...props,active:false});assert.equal(audios[2].paused,true,'leaving the result stops');
    tree=h.render(props);assert.equal(audios.length,3,'returning does not autoplay');speakers(tree)[0].props.onClick();
    h.destroy();assert.equal(audios[3].paused,true,'closing the card stops');
  }finally{h.destroy();}
}));

test('a failed audio says so and offers local speech only as an explicit, labelled choice',()=>withWindow(async()=>{
  audios.length=0;spoken.length=0;voices.splice(0,voices.length,{lang:'en-GB',localService:true},US,{lang:'en-US',localService:false,default:true});
  const h=lifecycle(DictionaryResult,{text:mwText,word:'intensity',active:true});
  try{
    h.render();let tree=h.render();speakers(tree)[0].props.onClick();audios[0].onerror();
    tree=h.render();assert.deepEqual(alerts(tree),['词典原声无法播放改用本机朗读']);assert.equal(spoken.length,0,'no silent fallback');
    const option=choice(tree);assert.ok(option);option.props.onClick();
    assert.equal(spoken.length,1);assert.equal(spoken[0].text,'intensity');assert.equal(spoken[0].voice,US,'the local US voice for American audio');assert.equal(audios.length,1,'no second audio request');
    tree=h.render();assert.equal(text(choice(tree)),'停止朗读');choice(tree).props.onClick();assert.ok(cancelled>0);
    nextPlay=Promise.reject(Object.assign(Error('offline'),{name:'NotSupportedError'}));speakers(h.render())[0].props.onClick();await tick();
    assert.deepEqual(alerts(h.render()),['词典原声无法播放改用本机朗读'],'a rejected play() is the same failure');
  }finally{h.destroy();}
}));

test('without a local voice a failure has no fake option, and a pronunciation without audio has no play button',()=>withWindow(()=>{
  audios.length=0;voices.length=0;
  const h=lifecycle(DictionaryResult,{text:mwText,word:'intensity',active:true});
  try{
    h.render();let tree=h.render();speakers(tree)[0].props.onClick();audios[0].onerror();tree=h.render();
    assert.deepEqual(alerts(tree),['词典原声无法播放']);assert.equal(choice(tree),undefined);
  }finally{h.destroy();}
  const quiet=lifecycle(DictionaryResult,{text:'韦氏 \\in-ˈten-sə-tē\\\n\nnoun',word:'intensity',active:true});
  try{
    quiet.render();const tree=quiet.render();assert.equal(speakers(tree).length,0);assert.ok(text(tree).includes('\\in-ˈten-sə-tē\\'));
    assert.ok(!text(tree).includes('IPA')&&!/^音标/.test(text(tree)));assert.ok(text(tree).includes('暂无可用本机语音'));
  }finally{quiet.destroy();}
}));

test('Youdao-style UK/US lines keep their explicit local-speech buttons and never request audio',()=>withWindow(()=>{
  audios.length=0;spoken.length=0;voices.splice(0,voices.length,{lang:'en-GB',localService:true},US);
  const h=lifecycle(DictionaryResult,{text:'英 /ɪnˈtensəti/\n\n美 /ɪnˈtensəti/\n\nn. 强度',word:'intensity',active:true});
  try{
    h.render();const tree=h.render(),buttons=speakers(tree);assert.equal(buttons.length,2);
    buttons[1].props.onClick();assert.equal(spoken.length,1);assert.equal(spoken[0].voice,US);assert.equal(audios.length,0);
  }finally{h.destroy();}
}));

test('a pajama-style group shows one pair of backslashes and a button per sounded variant, each playing only its own file',()=>withWindow(()=>{
  audios.length=0;voices.splice(0,voices.length,US);
  const h=lifecycle(DictionaryResult,{text:'韦氏 \\pə-ˈjä-mə, -ˈja-\\ '+MWP+'pajama02.mp3 '+MWP+'pajama01.mp3\n\nnoun\n1. a loose suit',word:'pajama',active:true});
  try{
    h.render();let tree=h.render();const rows=nodes(tree,node=>node.props?.className==='dictionary-phonetic');
    assert.equal(rows.length,1,'one line for the group');assert.equal(text(rows[0]).replace('韦氏音标',''),'\\pə-ˈjä-mə, -ˈja-\\');
    let buttons=speakers(tree);assert.equal(buttons.length,2);assert.match(buttons[1].props['aria-label'],/-ˈja-/);
    buttons[1].props.onClick();assert.equal(audios.at(-1).src,MWP+'pajama01.mp3');
    tree=h.render();buttons=speakers(tree);assert.deepEqual(buttons.map(b=>b.props['aria-pressed']),[false,true],'only the played variant is pressed');
    buttons[0].props.onClick();assert.equal(audios.at(-1).src,MWP+'pajama02.mp3');assert.equal(audios.at(-2).paused,true,'one playback at a time');
  }finally{h.destroy();}
  const n=lifecycle(DictionaryResult,{text:'韦氏 \\ˈnü-trə-ˌfil, ˈnyü-\\ '+MW+' -\n\nnoun',word:'neutrophil',active:true});
  try{
    n.render();const tree=n.render(),buttons=speakers(tree);assert.equal(buttons.length,1,'the fragment has no button of its own');
    assert.match(buttons[0].props['aria-label'],/ˈnü-trə-ˌfil/);assert.ok(text(tree).includes('\\ˈnü-trə-ˌfil'));assert.ok(text(tree).includes(', ˈnyü-\\'));
  }finally{n.destroy();}
  const old=lifecycle(DictionaryResult,{text:'韦氏 \\ˈnü-trə-ˌfil\\ '+MW+'\n\n韦氏 \\ˈnyü-\\\n\nnoun',word:'neutrophil',active:true});
  try{old.render();const tree=old.render();assert.equal(nodes(tree,node=>node.props?.className==='dictionary-phonetic').length,1,'an old fragment line joins its group');assert.equal(speakers(tree).length,1);}finally{old.destroy();}
  const entries=lifecycle(DictionaryResult,{text:'韦氏 noun \\ˈre-kərd\\\n\n韦氏 verb \\ri-ˈkȯrd\\\n\nnoun',word:'record',active:true});
  try{entries.render();const tree=entries.render();assert.deepEqual(nodes(tree,node=>node.props?.className==='dictionary-pos').map(text),['noun','verb']);}finally{entries.destroy();}
}));

test('Youdao audio plays its own accent on click, names Youdao as the source, and a failure offers that accent\'s local voice',()=>withWindow(()=>{
  audios.length=0;spoken.length=0;const GB={lang:'en-GB',localService:true};voices.splice(0,voices.length,GB,US);
  const h=lifecycle(DictionaryResult,{text:'英 /ˈevɪdəns/ '+YD+'evidence&type=1\n\n美 /ˈevɪdəns/ '+YD+'evidence&type=2\n\nn. 证据',word:'evidence',active:true});
  try{
    h.render();let tree=h.render();const buttons=speakers(tree);assert.equal(buttons.length,2,'one audio button per accent, no parallel local one');
    assert.ok(!text(tree).includes('dictvoice'));assert.equal(audios.length,0,'nothing is prefetched');
    assert.deepEqual(nodes(tree,node=>node.props?.reason&&node.props.children?.props?.className==='dictionary-speak').map(node=>node.props.reason),['单击后从有道词典获取原声','单击后从有道词典获取原声']);
    buttons[0].props.onClick();assert.equal(audios[0].src,YD+'evidence&type=1');assert.equal(spoken.length,0);
    audios[0].onerror();tree=h.render();assert.deepEqual(alerts(tree),['词典原声无法播放改用本机朗读']);assert.equal(spoken.length,0,'no silent fallback');
    choice(tree).props.onClick();assert.equal(spoken[0].voice,GB,'the UK line falls back to a UK voice only when chosen');
  }finally{h.destroy();}
}));

// HOF-20261122-014 r2/r3: Bing Dictionary's own UK / US mediamp3 links, placed by the backend on the 英 / 美 line.
const BING='https://cn.bing.com/dict/mediamp3?blob=audio%2F',BUK=BING+'george%2F25%2Fe9%2F25E9679F1BC26843707126B399EDF9F8.mp3',BUS=BING+'tom%2F25%2Fe9%2F25E9679F1BC26843707126B399EDF9F8.mp3';
test('Bing UK/US lines accept only the mediamp3 path on a 英 or 美 line, and copies drop it',()=>{
  assert.equal(dictionaryAudioSource(BUK),'bing_dict');assert.equal(dictionaryAudioSource(BUS),'bing_dict');
  for(const url of [BUK.replace('https:','http:'),BUK.replace('cn.bing.com','cn.bing.com.evil'),BUK.replace('cn.bing.com','www.bing.com'),BUK+'&x=1',BUK.replace('%2F25%2F','%2F..%2F'),BING+'george%2F25%2Fe9%2Fx.mp3','https://cn.bing.com/dict/search?q=a'])
    assert.equal(dictionaryAudioSource(url),'',url);
  assert.deepEqual(dictionaryPhonetic("英 /'welkəm/ "+BUK).variants,[{text:"'welkəm",sep:'',audio:BUK}]);
  assert.equal(dictionaryPhonetic('美 /ˈwelkəm/ '+BUS).variants[0].audio,BUS);
  for(const line of ['音标 /a/ '+BUK,'韦氏 \\a\\ '+BUK])assert.equal(dictionaryPhonetic(line),null,line);
  const text="英 /'welkəm/ "+BUK+'\n\n美 /ˈwelkəm/ '+BUS+'\n\nn. 欢迎；迎接\n\n网络释义：欢迎光临\n\n词形变化：\n复数：welcomes';
  assert.equal(dictionaryCopyText(text),"英 /'welkəm/\n\n美 /ˈwelkəm/\n\nn. 欢迎；迎接\n\n网络释义：欢迎光临\n\n词形变化：\n复数：welcomes");
  assert.equal(historyNoteContent({mode:'dictionary',translated:text}),dictionaryCopyText(text),'notes never carry the address');
  assert.deepEqual(dictionarySections(text).wordForms,['复数：welcomes']);
});

test('Bing audio plays its own accent on click and names Bing Dictionary as the source',()=>withWindow(()=>{
  audios.length=0;spoken.length=0;voices.splice(0,voices.length,US);
  const h=lifecycle(DictionaryResult,{text:"英 /'welkəm/ "+BUK+'\n\n美 /ˈwelkəm/ '+BUS+'\n\nn. 欢迎',word:'welcome',active:true});
  try{
    h.render();const tree=h.render();const buttons=speakers(tree);assert.equal(buttons.length,2);
    assert.ok(!text(tree).includes('mediamp3'));assert.equal(audios.length,0,'nothing is prefetched');
    assert.deepEqual(nodes(tree,node=>node.props?.reason&&node.props.children?.props?.className==='dictionary-speak').map(node=>node.props.reason),['单击后从必应词典获取原声','单击后从必应词典获取原声']);
    buttons[1].props.onClick();assert.equal(audios[0].src,BUS,'the 美 button plays the US link');assert.equal(spoken.length,0);
  }finally{h.destroy();}
}));

test('compact lookup sizes (PD-STC-006, HOF-20261122-022) with no fixed heights or colour blocks',()=>{
  const css=readFileSync(new URL('../../web/src/translation/dictionary-result.css',import.meta.url),'utf8');
  const jsx=readFileSync(new URL('../../web/src/translation/DictionaryResult.jsx',import.meta.url),'utf8');
  assert.match(css,/\.dictionary-card \.selection-translation-content\{padding:10px 12px\}/);
  assert.match(css,/\.dictionary-card \.dictionary-query\{margin:0 0 4px;font-size:14px;line-height:20px;font-weight:600\}/);
  assert.match(css,/div\.dictionary-result \.markdown\{font-size:12px;line-height:18px\}/);
  assert.match(css,/div\.dictionary-result \.markdown p,div\.dictionary-result \.markdown ul,div\.dictionary-result \.markdown ol\{margin:0 0 4px\}/);
  assert.match(css,/\.dictionary-accent\{font-size:11px;/);assert.match(css,/\.dictionary-ipa\{font:12px\/18px /);
  assert.match(css,/\.dictionary-speak\{[^}]*width:28px;height:28px;min-width:28px;min-height:28px/);assert.match(css,/\.dictionary-speak svg\{width:16px;height:16px\}/);
  assert.match(css,/\.dictionary-pronunciations\{display:flex;flex-wrap:wrap;/,'UK/US side by side, wrapping when narrow');
  assert.doesNotMatch(css,/\.dictionary-(?:phonetic|pronunciations|ipa)\{[^}]*(?:background|[^-]width:\d|[^-]height:\d)/);
  assert.doesNotMatch(css,/\.dictionary-result\{[^}]*height/,'the result is as tall as its content');
  assert.match(jsx,/<Volume2 size=\{16\}\/>/);assert.doesNotMatch(jsx,/size=\{18\}/);
});

test('note content made from a dictionary result carries the pronunciation but never the audio address (PD-STC-008)',async()=>{
  const translated='韦氏 \\in-ˈten(t)-sə-tē\\ '+MW+'\n\nnoun\n1. extreme degree of strength';
  assert.equal(historyNoteContent({mode:'dictionary',translated}),'韦氏 \\in-ˈten(t)-sə-tē\\\n\nnoun\n1. extreme degree of strength');
  assert.equal(historyNoteContent({mode:'translate_selection',translated:'see '+MW}),'see '+MW,'only dictionary results are rewritten');
  // History keeps the address as the playback source; saving from history sends the stripped content.
  const old=globalThis.window,oldFetch=globalThis.fetch;globalThis.window={addEventListener(){},removeEventListener(){}};
  let revision=0,held=null;
  globalThis.fetch=async(url,options={})=>{assert.match(url,/^\/api\/edit-drafts\//);const method=options.method||'GET';if(method!=='GET'){const body=JSON.parse(options.body);assert.equal(body.expected_revision,revision);revision++;held=method==='DELETE'?null:body.value;}return {ok:true,async json(){return {revision,value:held};}};};
  const sent=[];globalThis[key].api=(path,options)=>{sent.push([path,JSON.parse(options?.body||'null')]);return Promise.resolve(path==='/notes'?{id:'n1'}:[]);};
  const row={id:'r1',batch:'task',mode:'dictionary',source_provider:'merriam_webster',page:2,source_pages:[2],original:'intensity',translated,source_segments:[{page:2,quote:'intensity',rects:[]}],completeness_known:1};
  const h=lifecycle(TranslationHistory,{pid:'synthetic',rows:[row],onLocate(){},notify(){},reload:async()=>{},onViewNote(){},active:true});
  try{
    nodes(h.render(),node=>node.type==='select'&&node.props['aria-label']==='历史类型筛选')[0].props.onChange({target:{value:'dictionary'}});
    let tree=h.render();assert.equal(nodes(tree,node=>node.type===DictionaryResult)[0].props.text,translated);
    assert.equal(nodes(tree,node=>node.type===DictionaryResult)[0].props.provider,'merriam_webster','history retains its actual dictionary for attribution');
    await nodes(tree,node=>node.type==='button'&&text(node)==='存入生词笔记')[0].props.onClick();
    tree=h.render();assert.doesNotMatch(nodes(tree,node=>node.type==='textarea')[0].props.value,/https:/);
    await nodes(tree,node=>node.type==='form')[0].props.onSubmit({preventDefault(){}});
    const [path,body]=sent.find(([path])=>path==='/notes');assert.equal(body.kind,'vocabulary');
    assert.equal(body.content,'韦氏 \\in-ˈten(t)-sə-tē\\\n\nnoun\n1. extreme degree of strength');assert.equal(path,'/notes');
  }finally{h.destroy();globalThis[key].api=()=>assert.fail('playback must not query');globalThis.fetch=oldFetch;if(old===undefined)delete globalThis.window;else globalThis.window=old;}
  // The lookup card saves the same stripped content.
  assert.match(readFileSync(new URL('../../web/src/translation/SelectionTranslation.jsx',import.meta.url),'utf8'),/selectionNote\(snapshot,state,dictionary\?dictionaryCopyText\(text\):text\),kind:dictionary\?'vocabulary':'excerpt'/);
});
