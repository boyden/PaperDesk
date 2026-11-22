import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {Volume2,Square} from 'lucide-react';
import {tr} from '../shared/i18n';
import {Markdown} from '../shared/ui';
import {ActionHint} from '../shared/ActionHint';
import {dictionaryPhonetic,dictionarySections} from '../shared/requestPreviewActions';
import {createLocalPronunciation,localEnglishVoice,pronounceableWord} from './localPronunciation';
import {createDictionaryAudio} from './dictionaryAudio';
import './dictionary-result.css';

const LABELS={'英':'英式','美':'美式','音标':'音标','韦氏':'韦氏音标'},LANGS={'英':'en-GB','美':'en-US','韦氏':'en-US'};
// Merriam-Webster's audio is American English, so its local-speech alternative uses a US voice.
const voiceAccent=label=>label==='韦氏'?'美':label;
// One playback at a time across cards and history, whether dictionary audio or local speech.
let speech,audio,lastPlayback;
export function DictionaryResult({text='',word='',active=true}){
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
  const lines=sections.pronunciation.map((line,index)=>({key:String(index),...dictionaryPhonetic(line)}));
  const voiceFor=line=>canRead?localEnglishVoice(voices,voiceAccent(line.label)):null;
  const fallback=lines.find(line=>line.key===failed&&line.audio&&voiceFor(line)),fallbackKey=fallback&&'local:'+fallback.key;
  const speakButton=(label,{stop,play,reason,onClick,pressed})=><ActionHint label={pressed?stop:label+' · '+play} reason={reason}><button type="button" className="dictionary-speak" aria-label={pressed?stop:label+' · '+play} aria-pressed={pressed} onClick={onClick}>{pressed?<Square size={16}/>:<Volume2 size={16}/>}</button></ActionHint>;
  return <div className="dictionary-result">
    {lines.length>0&&<div className="dictionary-pronunciations">{lines.map(line=>{
      const label=tr(LABELS[line.label]),voice=voiceFor(line),pressed=playing===line.key;
      return <div key={line.key} className="dictionary-phonetic"><span className="dictionary-accent">{label}</span><span className="dictionary-ipa" lang={LANGS[line.label]||'en'} translate="no">{line.notation}</span>
        {line.audio&&active?speakButton(label,{pressed,stop:tr('停止播放'),play:tr('播放词典原声'),reason:tr('单击后从韦氏词典获取原声'),onClick:()=>playAudio(line.key,line.audio)})
          :voice&&speakButton(label,{pressed,stop:tr('停止朗读'),play:tr('朗读单词'),reason:tr('本机语音合成，非词典原声'),onClick:()=>playLocal(line.key,voiceAccent(line.label))})}</div>;
    })}</div>}
    {lines.length>0&&canRead&&!lines.some(line=>line.audio||voiceFor(line))&&<p className="dictionary-speech-notice">{tr('暂无可用本机语音，音标仍可阅读')}</p>}
    {failed&&<p className="dictionary-speech-notice" role="alert">{tr('词典原声无法播放')}{fallback&&<ActionHint label={tr('改用本机朗读')} reason={tr('本机语音合成，非词典原声')}><button type="button" className="dictionary-speech-choice" aria-pressed={playing===fallbackKey} onClick={()=>playLocal(fallbackKey,voiceAccent(fallback.label))}>{playing===fallbackKey?tr('停止朗读'):tr('改用本机朗读')}</button></ActionHint>}</p>}
    {error&&<p className="dictionary-speech-notice" role="alert">{tr(error)}</p>}
    <Markdown text={[...sections.meanings,...(sections.wordForms.length?['词形变化：\n'+sections.wordForms.join('\n')]:[])].join('\n\n')}/>
  </div>;
}
