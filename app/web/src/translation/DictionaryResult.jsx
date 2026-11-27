import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {Volume2,Square} from 'lucide-react';
import {tr} from '../shared/i18n';
import {Markdown} from '../shared/ui';
import {ActionHint} from '../shared/ActionHint';
import {dictionaryAudioSource,dictionaryPronunciations,dictionarySections} from '../shared/requestPreviewActions';
import {createLocalPronunciation,localEnglishVoice,pronounceableWord} from './localPronunciation';
import {createDictionaryAudio} from './dictionaryAudio';
import './dictionary-result.css';

const LABELS={'英':'英式','美':'美式','音标':'音标','韦氏':'韦氏音标'},LANGS={'英':'en-GB','美':'en-US','韦氏':'en-US'};
const AUDIO_SOURCE={merriam_webster:'单击后从韦氏词典获取原声',youdao:'单击后从有道词典获取原声',bing_dict:'单击后从必应词典获取原声'};
// Merriam-Webster's audio is American English, so its local-speech alternative uses a US voice.
const voiceAccent=label=>label==='韦氏'?'美':label;
// One playback at a time across cards and history, whether dictionary audio or local speech.
let speech,audio,lastPlayback;
export function DictionaryResult({text='',word='',provider='',active=true}){
  const sections=dictionarySections(text),[voices,setVoices]=useState([]),[playing,setPlaying]=useState(''),[failed,setFailed]=useState(''),[error,setError]=useState('');
  const playback=useRef(null);
  useEffect(()=>{
    const synthesis=window.speechSynthesis;
    if(!synthesis||!window.SpeechSynthesisUtterance)return;
    speech??=createLocalPronunciation(synthesis,window.SpeechSynthesisUtterance);
    const refresh=()=>setVoices(synthesis.getVoices());refresh();
    synthesis.addEventListener('voiceschanged',refresh);
    return()=>synthesis.removeEventListener('voiceschanged',refresh);
  },[]);
  // A new result, another dictionary, closing the card or leaving the result stops this result's playback.
  useLayoutEffect(()=>{setError('');setFailed('');return()=>{playback.current?.stop();playback.current=null;};},[word,text,active]);
  function start(key,run,failure){
    if(!active)return;
    if(playing===key){playback.current?.stop();return;}
    setError('');lastPlayback?.stop();
    try{playback.current=lastPlayback=run(status=>{setPlaying(status==='playing'?key:'');if(status==='error')failure();});}
    catch{failure();}
  }
  // A failed dictionary audio is only reported; local speech plays only if the reader explicitly chooses it.
  const playAudio=(key,url)=>{setFailed('');start(key,state=>(audio??=createDictionaryAudio(window.Audio)).play(url,state),()=>setFailed(key));};
  const playLocal=(key,accent)=>start(key,state=>speech.play(word,accent,state),()=>setError('本机朗读失败，请重试'));
  const canRead=active&&Boolean(pronounceableWord(word));
  // Each audio button (key "line.variant") plays only its own variant's address; local speech reads the whole word.
  const lines=dictionaryPronunciations(sections.pronunciation).map((line,index)=>({...line,key:String(index)}));
  const hasAudio=line=>line.variants.some(variant=>variant.audio);
  const voiceFor=line=>canRead?localEnglishVoice(voices,voiceAccent(line.label)):null;
  const failedLine=lines.find(line=>failed.split('.')[0]===line.key);
  const fallback=failedLine&&voiceFor(failedLine)?failedLine:null,fallbackKey=fallback&&'local:'+fallback.key;
  const speakButton=(label,{stop,play,reason,onClick,pressed})=><ActionHint label={pressed?stop:label+' · '+play} reason={reason}><button type="button" className="dictionary-speak" aria-label={pressed?stop:label+' · '+play} aria-pressed={pressed} onClick={onClick}>{pressed?<Square size={16}/>:<Volume2 size={16}/>}</button></ActionHint>;
  const audioButton=(label,key,url)=>speakButton(label,{pressed:playing===key,stop:tr('停止播放'),play:tr('播放词典原声'),reason:tr(AUDIO_SOURCE[dictionaryAudioSource(url)]),onClick:()=>playAudio(key,url)});
  const localButton=(label,line)=>speakButton(label,{pressed:playing===line.key,stop:tr('停止朗读'),play:tr('朗读单词'),reason:tr('本机语音合成，非词典原声'),onClick:()=>playLocal(line.key,voiceAccent(line.label))});
  const notation=(text,lang)=><span className="dictionary-ipa" lang={lang} translate="no">{text}</span>;
  return <div className="dictionary-result">
    {lines.length>0&&<div className="dictionary-pronunciations">{lines.map(line=>{
      const label=tr(LABELS[line.label]),lang=LANGS[line.label]||'en',audible=active&&hasAudio(line),last=line.variants.length-1;
      // A Merriam-Webster group keeps one pair of backslashes, with each variant's own button after that variant.
      const group=line.label==='韦氏'&&audible&&line.variants.length>1;
      return <div key={line.key} className="dictionary-phonetic"><span className="dictionary-accent">{label}</span>{line.pos&&<span className="dictionary-pos">{line.pos}</span>}
        {group?<>{line.variants.map((variant,i)=><React.Fragment key={i}>{notation((i?variant.sep+' ':'\\')+variant.text+(i===last&&!variant.audio?'\\':''),lang)}{variant.audio&&audioButton(label+' '+variant.text,line.key+'.'+i,variant.audio)}</React.Fragment>)}{line.variants[last].audio&&notation('\\',lang)}</>
          :<>{notation(line.notation,lang)}{audible?audioButton(label,line.key+'.0',line.variants[0].audio):voiceFor(line)&&localButton(label,line)}</>}</div>;
    })}</div>}
    {lines.length>0&&canRead&&!lines.some(line=>hasAudio(line)||voiceFor(line))&&<p className="dictionary-speech-notice">{tr('暂无可用本机语音，音标仍可阅读')}</p>}
    {failed&&<p className="dictionary-speech-notice" role="alert">{tr('词典原声无法播放')}{fallback&&<ActionHint label={tr('改用本机朗读')} reason={tr('本机语音合成，非词典原声')}><button type="button" className="dictionary-speech-choice" aria-pressed={playing===fallbackKey} onClick={()=>playLocal(fallbackKey,voiceAccent(fallback.label))}>{playing===fallbackKey?tr('停止朗读'):tr('改用本机朗读')}</button></ActionHint>}</p>}
    {error&&<p className="dictionary-speech-notice" role="alert">{tr(error)}</p>}
    <Markdown text={[...sections.meanings,...(sections.wordForms.length?['词形变化：\n'+sections.wordForms.join('\n')]:[])].join('\n\n')}/>
    {provider==='merriam_webster'&&text.trim()&&<a className="dictionary-attribution" href="https://www.merriam-webster.com/" target="_blank" rel="noopener noreferrer">
      <span className="dictionary-attribution-mark"><img src="/third-party/merriam-webster-logo.png" width="50" height="50" alt="Merriam-Webster Inc."/><span aria-hidden="true">®</span></span>
      <span>Merriam-Webster's Collegiate<sup>®</sup> Dictionary</span>
    </a>}
  </div>;
}
