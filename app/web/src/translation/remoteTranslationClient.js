// A capability is held only by the current reader call stack. Never put it in
// localStorage, history, polling state or a resumed page. GET never dispatches.
export async function runForegroundTranslation(initial,send,{signal,isCurrent=()=>true,onProgress=()=>{}}={}){
  if(!initial?.task_id)return initial;
  let result=initial;
  try{
    while(result.dispatch_token){
      if(signal?.aborted||!isCurrent())throw new DOMException('Reader stopped','AbortError');
      const capability=result.dispatch_token;
      result=await send(`/remote-translations/${encodeURIComponent(result.task_id)}/next`,{dispatch_token:capability},signal);
      if(signal?.aborted||!isCurrent())throw new DOMException('Reader stopped','AbortError');
      onProgress(result);
    }
    return result;
  }catch(error){
    // A pause improves immediate feedback. Safety does not depend on unloading:
    // no next capability can be consumed after this reader stopped, and an aborted
    // in-flight request is fenced by the backend's disconnect/generation checks.
    try{await send(`/remote-translations/${encodeURIComponent(initial.task_id)}/pause`,{generation:initial.generation});}catch{}
    throw error;
  }
}
