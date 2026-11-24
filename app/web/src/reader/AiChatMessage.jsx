// One message of the AI reading assistant. An assistant answer has a delete control at its top (PD-AI-001 删除单条
// 回答, HOF-20261121-010): shown on hover or keyboard focus, always visible on touch screens; a short confirmation
// says only this answer is deleted; a failure keeps the answer and offers a retry. Saving as a note is unchanged.
// Below the answer, `meta` is its one model · scope line (PD-AI-001 回答信息, HOF-20261121-014, aiAnswerFooter.js);
// a compacted answer's `details` (process, segments, request counts, retries) open on demand under 详情 (HOF-20261122-006).
// An `unfinished` answer (stopped or broken off mid-stream, HOF-20261122-024) is marked 未完成 next to its label; its
// text says why, and it can be deleted like any answer.
import React,{useEffect,useRef,useState} from 'react';
import {LoaderCircle,NotebookPen,Pencil,RotateCcw,Trash2,X} from 'lucide-react';
import {tr} from '../shared/i18n';
import {ACTIVE,statusText,streamingBody} from './aiPendingAsk.js';
import './ai-chat.css';

/** A web link inside an answer (a 来源 entry or a URL the model cited) opens in a new tab, so the reader stays open. */
export function openAnswerLink(event,open=(url)=>window.open(url,'_blank','noopener,noreferrer')){
  const link=event.target?.closest?.('.markdown a[href]');
  const href=link?.getAttribute('href')||'';
  if(!/^https?:\/\//i.test(href)||event.button>0||event.metaKey||event.ctrlKey||event.shiftKey)return false;
  event.preventDefault();open(href);return true;
}

export function AiChatMessage({message,meta='',details='',onSave,onDelete,disabled=false,unfinished=false,children}){
  const assistant=message.role==='assistant';
  const [confirming,setConfirming]=useState(false),[deleting,setDeleting]=useState(false),[error,setError]=useState('');
  const trigger=useRef(null),cancelButton=useRef(null);
  useEffect(()=>{if(confirming)cancelButton.current?.focus({preventScroll:true});},[confirming]);
  function cancel(){setConfirming(false);setError('');requestAnimationFrame(()=>trigger.current?.focus({preventScroll:true}));}
  async function remove(){
    if(deleting)return;
    setDeleting(true);setError('');
    try{await onDelete(message.id);}
    catch(e){setError(e?.message||tr('删除失败'));setDeleting(false);}
  }
  // HOF-20261122-001: a question is a compact, content-sized bubble without a heading row; an answer keeps its row for
  // the 阅读助手 label and the delete control.
  return <div className={'chat-message '+message.role+(assistant&&unfinished?' is-unfinished':'')} aria-label={assistant?undefined:tr('你的问题')} onClick={assistant?event=>openAnswerLink(event):undefined} onKeyDown={event=>{if(confirming&&event.key==='Escape'&&!deleting){event.preventDefault();event.stopPropagation();cancel();}}}>
    {assistant&&<div className="chat-message-head"><span>{tr('阅读助手')}{unfinished&&<em className="chat-unfinished">{tr('未完成')}</em>}</span>
      {onDelete&&<button ref={trigger} type="button" className={'chat-delete'+(confirming?' active':'')} aria-label={tr('删除这条回答')} title={tr('删除这条回答')} aria-expanded={confirming} disabled={disabled||deleting} onClick={()=>confirming?cancel():setConfirming(true)}><Trash2 size={13} aria-hidden="true"/></button>}</div>}
    {assistant&&confirming&&<div className="chat-delete-confirm" role="group" aria-label={tr('删除这条回答')}>
      <span>{tr('只删除这条回答？问题、其他回答和已存笔记保留。')}</span>
      {error&&<span className="chat-delete-error" role="alert">{tr('删除失败，回答仍保留：')}{error}</span>}
      <div className="chat-delete-actions"><button ref={cancelButton} type="button" className="btn small" disabled={deleting} onClick={cancel}>{tr('取消')}</button>
        <button type="button" className="btn small danger" disabled={deleting} onClick={remove}>{deleting?<LoaderCircle size={12} className="spin" aria-hidden="true"/>:null}{error?tr('重试'):tr('删除')}</button></div>
    </div>}
    {children}
    {assistant&&meta&&<p className="chat-answer-meta">{meta}</p>}
    {assistant&&details&&<details className="chat-answer-details"><summary>{tr('详情')}</summary><p>{details}</p></details>}
    {assistant&&<button type="button" className="chat-save" onClick={onSave}><NotebookPen size={13}/>{tr('存为笔记')}</button>}
  </div>;
}

/**
 * A question submitted but not yet in the saved chat (PD-AI-001 发送反馈, HOF-20261121-013 r2 / HOF-20261122-001,
 * aiPendingAsk.js): the same compact bubble as a saved question, shown at once; after it one short status line
 * (准备中 / 整理上下文 k/n / 思考中 / 等待模型回答 / 正在生成) with Stop. A failure keeps the question with its reason, a retry,
 * an edit (back into an empty input) and a remove; an uncertain outcome says the service may have received it and
 * resends only on click. HOF-20261122-024: the answer text received so far shows under the question as it streams
 * (`renderText` renders it, held back by streamingBody); after a stop or failure it stays, marked 未完成, until the
 * saved copy replaces the whole item. A question found running after the reader reopened has no body to resend.
 * HOF-20261123-001: the question text goes through `renderText` (Markdown in the reader), exactly like its saved copy,
 * so its font size, line height and wrapping do not change when the saved copy replaces it.
 */
export function AiPendingQuestion({item,busy=false,onRetry,onEdit,onDismiss,onCancel,onViewFigure,cancelling=false,renderText=text=>text}){
  const failed=item.status==='failed'||item.status==='uncertain'||item.status==='cancelled',active=ACTIVE.has(item.status);
  // An 'answered' item (its saved copy could not be read back) shows that answer instead (ReaderPage).
  const text=active||failed?item.text||'':'';
  return <>
    <div className={'chat-message user chat-pending'+(failed?' is-failed':'')} data-status={item.status} aria-label={tr('你的问题')}>
      {item.body?.figure&&<button type="button" className="chat-pending-selection" onClick={()=>onViewFigure?.(item.body.figure)} aria-label={tr('查看附图')}>{tr`第 ${item.body.figure.page} 页图表 · 附该页文字`}</button>}
      {item.selection&&<p className="chat-pending-selection">{tr('所选内容：')}{item.selection.slice(0,75)}</p>}
      {renderText(item.question)}
      {failed&&<div className="chat-pending-error" role="alert"><span>{item.error}</span>
        <div className="chat-delete-actions">
          {item.body&&<button type="button" className="btn small" disabled={busy} onClick={()=>onRetry?.(item)}><RotateCcw size={12} aria-hidden="true"/>{item.status==='uncertain'?tr('再次发送'):tr('重试')}</button>}
          <button type="button" className="btn small" onClick={()=>onEdit?.(item)}><Pencil size={12} aria-hidden="true"/>{tr('编辑')}</button>
          <button type="button" className="btn small" aria-label={tr('移除这个未发送成功的问题')} onClick={()=>onDismiss?.(item)}><X size={12} aria-hidden="true"/>{tr('移除')}</button>
        </div></div>}
    </div>
    {text.trim()&&<div className={'chat-message assistant chat-streaming'+(active?'':' is-unfinished')} aria-busy={active}>
      <div className="chat-message-head"><span>{tr('阅读助手')}{!active&&<em className="chat-unfinished">{tr('未完成')}</em>}</span></div>
      {renderText(active?streamingBody(text):text)}</div>}
    {active&&<div className="ai-working ai-ask-status" role="status"><LoaderCircle size={14} className="spin" aria-hidden="true"/><span>{statusText(item)}</span>
      {onCancel&&item.status!=='preparing'&&<button type="button" className="ai-ask-cancel" disabled={cancelling} onClick={()=>onCancel(item)}>{cancelling?tr('正在停止…'):tr('停止')}</button>}</div>}
  </>;
}
