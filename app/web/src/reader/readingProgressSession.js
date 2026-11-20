import {progressPatch} from '../viewer/ReaderBridge.js';
const interactions=new Set(['scroll','navigate','selection','annotation','resume']);
// pdfSha: SHA-256 of the PDF this reader opened; every save names it, so a save from a reader of a replaced PDF is refused
// by the server instead of writing an old position into the new file (PD-REF-003).
export function createReadingProgressSession({position,write,pdfSha,onSaved=()=>{},onError=()=>{},schedule=setTimeout,cancelSchedule=clearTimeout,delay=500,maxWait=5000}){
  let revision=0,confirmed=0,failedRevision=0,lastType=null,timer=null,deadline=null,pending=null,waiting=null,active=true;
  const snapshot=()=>{if(revision<=confirmed||!lastType)return null;const patch=progressPatch(position());return patch.page?{...patch,interaction:lastType,...(pdfSha!==undefined?{pdf_sha256:pdfSha||''}:{})}:null;};
  function clearTimers(){if(timer!==null)cancelSchedule(timer);if(deadline!==null)cancelSchedule(deadline);timer=deadline=null;}
  function queue(){
    if(!active||waiting||revision<=confirmed||revision<=failedRevision)return;
    if(timer!==null)cancelSchedule(timer);
    const due=()=>{clearTimers();flush().catch(()=>{});};
    timer=schedule(due,delay);
    // The first unsaved activity owns this deadline. Further activity only
    // moves the quiet timer, so continuous scrolling cannot postpone saving.
    if(deadline===null)deadline=schedule(due,maxWait);
  }
  function activity(type){if(!active||!interactions.has(type))return false;lastType=type;revision++;queue();return true;}
  function ensureQueued(){if(timer===null&&deadline===null)queue();}
  function flush(){
    clearTimers();
    if(!active)return Promise.resolve(null);
    if(pending){
      if(!waiting)waiting=pending.then(()=>{waiting=null;return revision>confirmed?flush():null;},error=>{waiting=null;ensureQueued();throw error;});
      return waiting;
    }
    const body=snapshot();if(!body)return Promise.resolve(null);const sent=revision;
    pending=Promise.resolve().then(()=>write(body)).then(result=>{confirmed=Math.max(confirmed,sent);if(active)onSaved(result);return result;}).catch(error=>{failedRevision=Math.max(failedRevision,sent);if(active)onError(error);throw error;}).finally(()=>{pending=null;if(revision>sent&&!waiting)ensureQueued();});
    return pending;
  }
  return {activity,flush,queue,pendingSnapshot:snapshot,destroy(){active=false;clearTimers();},get dirty(){return revision>confirmed;}};
}
