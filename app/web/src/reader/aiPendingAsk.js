// PD-AI-001 发送反馈 (HOF-20261121-013 r2, HOF-20261122-001): a valid send puts the question into the conversation at
// once, before the plan (/ai/preview) and the model, and clears only the sent text from the input. The temporary
// message then shows the real state: preparing (planning), compacting k/n (HOF-20261122-003), waiting for the model;
// the saved chat replaces it, so a refresh never shows it twice. A failed plan or a send failure keeps the question
// and its selection for edit/retry; a timeout or a lost connection is uncertain: the service may have received it,
// so it is said honestly and never resent by itself. A cancel says what was already sent.
// HOF-20261122-024 (PD-AI-001 回答流式显示): while the model answers, the run's text arrives by short polls
// (GET /api/ai/runs/{id}?from=<server length>, mergeStream) and shows under the question as it grows; thinking shows
// only as 思考中…; Stop (停止) ends the run. A stopped or broken-off answer keeps its text, marked unfinished, and the
// saved copy (chats kind 'ai_unfinished') replaces it like any saved answer. HOF-20261123-001: a web search the stream
// reports shows as 正在联网搜索…, and an answer that is not streamed (其他服务, Ollama through /v1) says it
// will arrive whole.
import {tr} from '../shared/i18n.js';

let counter=0;

/** A question that was just submitted. `knownIds` are the chat ids saved before it, so only a later saved copy matches. */
export function pendingAsk({question,selection='',body,knownIds=[]}){
  counter+=1;
  return {key:'pending-'+Date.now().toString(36)+'-'+counter,question:String(question).trim(),selection:selection||'',body:body?structuredClone(body):null,
    knownIds:[...knownIds],status:'preparing',error:'',done:0,total:0};
}

/** A run id the backend reports progress and cancel by (letters, digits, - and _; 8–64 characters). */
export function newRunId(){
  counter+=1;
  return 'run-'+Date.now().toString(36)+'-'+counter+'-'+Math.random().toString(36).slice(2,8);
}

export const ACTIVE=new Set(['preparing','compacting','waiting','streaming']);

/** The state after the plan passed: compacting when the backend planned compaction, else waiting for the model. */
export function plannedState(preview){
  const plan=preview?.compaction;
  return plan?{status:'compacting',done:0,total:Math.max(0,(plan.requests||1)-1)}:{status:'waiting',done:0,total:0};
}

/** The state a backend progress view ({phase, done, total, thinking, searching, streamed, length}) shows: compacting
 *  k/n, then waiting (or thinking) until the first answer text, then streaming. HOF-20261123-001: `searching` while a
 *  web search the stream reported runs (also between parts of the text); `streamed` false when this answer arrives
 *  whole (its service's answers are not streamed), null before the final request is sent. */
export function progressState(view){
  if(!view)return null;
  if(view.phase==='compact')return {status:'compacting',done:view.done||0,total:view.total||0};
  const known={searching:!!view.searching,streamed:typeof view.streamed==='boolean'?view.streamed:null};
  return view.length>0?{status:'streaming',thinking:false,...known}:{status:'waiting',thinking:!!view.thinking,...known};
}

/** The streamed text after one progress view: its `text` continues ours only when it starts at the server length we
 *  asked from (`length` counts the server's characters, so it is never mixed with JavaScript string lengths). A late or
 *  repeated view changes nothing, so text is never doubled. */
export function mergeStream(stream,view){
  if(!view||typeof view.text!=='string'||!Number.isInteger(view.start)||!Number.isInteger(view.length))return stream;
  return view.start===stream.length&&view.length>=stream.length?{text:stream.text+view.text,length:view.length}:stream;
}

/** How long to wait before the next progress poll: a second while compacting, a quarter second while the answer
 *  is awaited or arriving (each poll is one short request; the long-held one stays the question's own /ai/run). */
export function pollDelay(state){
  return state?.status==='compacting'?1000:250;
}

/** Streamed text as shown: a web address still arriving at its very end is held back until it is complete, so a
 *  half address never becomes a link; everything else (unclosed emphasis, code or formulas) stays readable as text. */
export function streamingBody(text=''){
  return String(text).replace(/(?:https?:\/\/|www\.)\S*$/i,'');
}

/** One short status line of an active question (no technical numbers beyond k/n). */
export function statusText(item){
  if(item.status==='preparing')return tr('准备中…');
  if(item.status==='compacting')return item.total>1?tr`整理上下文…（${Math.min(item.done+1,item.total)}/${item.total}）`:tr('整理上下文…');
  if(item.searching&&(item.status==='waiting'||item.status==='streaming'))return tr('正在联网搜索…');
  if(item.status==='waiting')return item.thinking?tr('思考中…'):item.streamed===false?tr('完成后整段显示…'):tr('等待模型回答…');
  if(item.status==='streaming')return tr('正在生成…');
  return '';
}

/** The failed state of a plan (/ai/preview): nothing reached the model, so it is a plain failure with its reason. */
export function planFailure(error){
  return {status:'failed',error:error?.message||tr('准备失败')};
}

/** The failed state of a send: 'cancelled' (409 after a cancel), 'uncertain' when the service may have got it
 *  (timeout, no response), else 'failed'. */
export function askFailure(error){
  const status=error?.status;
  if(status===409)return {status:'cancelled',error:error?.message||tr('已取消')};
  if(status===504)return {status:'uncertain',error:(error?.message||tr('模型响应超时'))+' '+tr('服务可能已收到这个问题；未自动重发。')};
  if(status===undefined||status===0)return {status:'uncertain',error:tr('连接中断，无法确认模型是否已收到这个问题；未自动重发。')};
  return {status:'failed',error:error?.message||tr('发送失败')};
}

/** Pending questions still missing from the saved chat. Each saved question replaces at most one temporary message,
 *  the newest first, and only one saved after that message was sent. */
export function reconcilePending(pending,chats=[]){
  if(!pending.length)return pending;
  const used=new Set(),kept=[];
  for(const item of [...pending].reverse()){
    const known=new Set(item.knownIds);
    const saved=chats.find(m=>m.role==='user'&&!known.has(m.id)&&!used.has(m.id)&&String(m.content).trim()===item.question);
    if(saved)used.add(saved.id);else kept.unshift(item);
  }
  return kept.length===pending.length?pending:kept;
}

/** The input after a send: cleared only while it still holds the sent text, so a newer draft is never overwritten. */
export function clearSentDraft(current,sent){
  return current===sent?'':current;
}

/** Whether a scroll container is at (or within `slack` px of) its bottom: the reader is following the conversation. */
export function nearBottom(el,slack=48){
  return !el||el.scrollHeight-el.scrollTop-el.clientHeight<=slack;
}
