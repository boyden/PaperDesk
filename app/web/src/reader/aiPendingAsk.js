// PD-AI-001 发送反馈 (HOF-20261121-013 r2): once an ordinary question passes its plan (it fits the model and has a
// token) it is shown at once as its own message, the input clears, and the wait shows after it. The temporary message
// lives here until the saved chat contains it; then the saved one replaces it, so a refresh never shows it twice.
// A failure keeps the question with its reason and retry/edit; a timeout or a lost connection is uncertain: the
// service may have received it, so it is said honestly and never resent by itself.
import {tr} from '../shared/i18n.js';

let counter=0;

/** A question that was just sent. `knownIds` are the chat ids saved before it, so only a later saved copy matches. */
export function pendingAsk({question,selection='',body,knownIds=[]}){
  counter+=1;
  return {key:'pending-'+Date.now().toString(36)+'-'+counter,question:String(question).trim(),selection:selection||'',body,
    knownIds:[...knownIds],status:'sending',error:''};
}

/** The failed state of a send: 'uncertain' when the service may have got it (timeout, no response), else 'failed'. */
export function askFailure(error){
  const status=error?.status;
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
