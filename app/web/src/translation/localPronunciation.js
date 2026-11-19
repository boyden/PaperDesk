export function localEnglishVoice(voices,accent=''){
  const language=accent==='英'?'en-gb':accent==='美'?'en-us':null;
  const matches=voices.filter(voice=>voice.localService===true&&(language?voice.lang?.toLowerCase().replaceAll('_','-')===language:/^en(?:[-_]|$)/i.test(voice.lang||'')));
  return matches.find(voice=>voice.default)||matches[0]||null;
}

export function pronounceableWord(value){
  const text=String(value||'').trim();
  return text.length<=200&&text.split(/\s+/).length<=8&&/^[a-z][a-z\s’'\-]*$/i.test(text)?text:null;
}

// Share one local player between the floating card and history. Each handle can
// stop only its own utterance, so an old card cannot cancel a newer playback.
export function createLocalPronunciation(synthesis,Utterance){
  let current=null;
  return {play(word,accent,onState=()=>{}){
    const text=pronounceableWord(word),voice=localEnglishVoice(synthesis?.getVoices?.()||[],accent);
    if(!text||!voice||!Utterance)throw Error('没有可用的本机英语语音');
    current?.stop();
    const utterance=new Utterance(text);
    utterance.voice=voice;utterance.lang=voice.lang;utterance.rate=1;
    const handle={stop(){if(current!==handle)return;current=null;synthesis.cancel();onState('idle');}};
    current=handle;
    const finish=status=>{if(current!==handle)return;current=null;onState(status);};
    utterance.onend=()=>finish('idle');
    utterance.onerror=event=>finish(['canceled','interrupted'].includes(event.error)?'idle':'error');
    onState('playing');
    try{synthesis.speak(utterance);}catch(error){finish('error');throw error;}
    return handle;
  }};
}
