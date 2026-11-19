import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {Volume2,Square} from 'lucide-react';
import {tr} from '../shared/i18n';
import {Markdown} from '../shared/ui';
import {ActionHint} from '../shared/ActionHint';
import {dictionarySections} from '../shared/requestPreviewActions';
import {createLocalPronunciation,localEnglishVoice,pronounceableWord} from './localPronunciation';
import './dictionary-result.css';

let player;
export function DictionaryResult({text='',word='',active=true}){
  const sections=dictionarySections(text),[voices,setVoices]=useState([]),[playing,setPlaying]=useState(''),[error,setError]=useState('');
  const playback=useRef(null);
  useEffect(()=>{
    const synthesis=window.speechSynthesis;
    if(!synthesis||!window.SpeechSynthesisUtterance)return;
    player??=createLocalPronunciation(synthesis,window.SpeechSynthesisUtterance);
    const refresh=()=>setVoices(synthesis.getVoices());refresh();
    synthesis.addEventListener('voiceschanged',refresh);
    return()=>synthesis.removeEventListener('voiceschanged',refresh);
  },[]);
  useLayoutEffect(()=>{setError('');return()=>{playback.current?.stop();playback.current=null;};},[word,text,active]);
  function play(accent){
    if(!active)return;
    if(playing===accent){playback.current?.stop();return;}
    setError('');
    try{playback.current=player.play(word,accent,status=>{setPlaying(status==='playing'?accent:'');if(status==='error')setError('本机朗读失败，请重试');});}
    catch{setError('本机朗读失败，请重试');}
  }
  const canRead=active&&pronounceableWord(word),anyVoice=sections.pronunciation.some(line=>localEnglishVoice(voices,line.match(/^(英|美|音标)/)?.[1]));
  return <div className="dictionary-result">
    {sections.pronunciation.length>0&&<div className="dictionary-pronunciations">{sections.pronunciation.map(line=>{
      const [,accent,ipa]=line.match(/^(英|美|音标)\s*\/([^\n]+)\/$/);
      const label=tr(accent==='英'?'英式':accent==='美'?'美式':'音标'),voice=localEnglishVoice(voices,accent);
      return <div key={line} className="dictionary-phonetic"><span className="dictionary-accent">{label}</span><span className="dictionary-ipa" lang={accent==='英'?'en-GB':accent==='美'?'en-US':'en'} translate="no">/{ipa}/</span>{canRead&&voice&&<ActionHint label={playing===accent?tr('停止朗读'):label+' · '+tr('朗读单词')} reason={tr('本机语音合成，非词典原声')}><button type="button" className="dictionary-speak" aria-label={playing===accent?tr('停止朗读'):label+' · '+tr('朗读单词')} aria-pressed={playing===accent} onClick={()=>play(accent)}>{playing===accent?<Square size={16}/>:<Volume2 size={18}/>}</button></ActionHint>}</div>;
    })}</div>}
    {sections.pronunciation.length>0&&canRead&&!anyVoice&&<p className="dictionary-speech-notice">{tr('暂无可用本机语音，音标仍可阅读')}</p>}
    {error&&<p className="dictionary-speech-notice" role="alert">{tr(error)}</p>}
    <Markdown text={[...sections.meanings,...(sections.wordForms.length?['词形变化：\n'+sections.wordForms.join('\n')]:[])].join('\n\n')}/>
  </div>;
}
