import {dictionaryAudioSource} from '../shared/requestPreviewActions.js';

// Dictionary audio (PD-STC-006): the browser fetches the file only inside play(), after a click; nothing is
// preloaded, cached by PaperDesk or replaced by another voice. Shared by the card and history like the local
// player; each handle can stop only its own playback, so an old card cannot stop a newer one.
export function createDictionaryAudio(Audio){
  let current=null;
  return {play(url,onState=()=>{}){
    if(!dictionaryAudioSource(url)||!Audio)throw Error('没有可用的词典原声');
    current?.stop();
    const audio=new Audio();
    const handle={stop(){if(current!==handle)return;current=null;audio.pause();audio.removeAttribute?.('src');onState('idle');}};
    current=handle;
    const finish=status=>{if(current!==handle)return;current=null;onState(status);};
    audio.preload='none';
    audio.onended=()=>finish('idle');
    audio.onerror=()=>finish('error');
    onState('playing');
    audio.src=url;
    try{Promise.resolve(audio.play()).catch(error=>finish(error?.name==='AbortError'?'idle':'error'));}
    catch{finish('error');}
    return handle;
  }};
}
