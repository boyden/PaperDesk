// One saved message of the AI reading assistant. Questions and answers share one ID-based delete confirmation;
// a failure retains the selected message with retry. Deletion never removes another message or a saved note.
// Private editing drafts are restored only on Edit; reading and direct note saving use the available result.
// Below the answer, `meta` is its one model · scope line (PD-AI-001 回答信息, HOF-20261121-014, aiAnswerFooter.js);
// a compacted answer's `details` (process, segments, request counts, retries) live in the source's 技术信息 disclosure.
// An `unfinished` answer (stopped or broken off mid-stream, HOF-20261122-024) is marked 未完成 next to its label; its
// text says why, and it can be deleted like any answer.
import React,{useEffect,useRef,useState} from 'react';
import {LoaderCircle,NotebookPen,Pencil,RotateCcw,Trash2,X} from 'lucide-react';
import {tr} from '../shared/i18n';
import {apiErrorMessage} from '../shared/apiErrorMessage';
import {api,Modal} from '../shared/ui';
import {answerFooter} from '../shared/aiAnswerFooter.js';
import {AiAnswerSource,AiQuestionAttachments,AiQuestionSelection} from '../shared/AiAnswerSource.jsx';
import {createEditDraftStore} from '../shared/editDrafts';
import {ACTIVE,statusText,streamingBody} from './aiPendingAsk.js';
import './ai-chat.css';

/** A web link inside an answer (a 来源 entry or a URL the model cited) opens in a new tab, so the reader stays open. */
export function openAnswerLink(event,open=(url)=>window.open(url,'_blank','noopener,noreferrer')){
  const link=event.target?.closest?.('.markdown a[href]');
  const href=link?.getAttribute('href')||'';
  if(!/^https?:\/\//i.test(href)||event.button>0||event.metaKey||event.ctrlKey||event.shiftKey)return false;
  event.preventDefault();open(href);return true;
}

export function AiChatMessage({message,meta='',details='',currentPdfSha,onLocateSource,onSave,onSaved,onViewNote,onDelete,disabled=false,unfinished=false,children}){
  const assistant=message.role==='assistant';
  const [confirming,setConfirming]=useState(false),[deleting,setDeleting]=useState(false),[error,setError]=useState('');
  const [saving,setSaving]=useState(false),[saveError,setSaveError]=useState(''),[saved,setSaved]=useState(message.saved_note||{status:'unsaved'});
  const [draftWriteFailed,setDraftWriteFailed]=useState(false),[draftReady,setDraftReady]=useState(false),[draftAttempt,setDraftAttempt]=useState(0),[editing,setEditing]=useState(false),[editDraft,setEditDraft]=useState(()=>answerFooter(message.content||'').body);
  const answerId=message.answer_id||message.id;
  const saveEpoch=useRef(0),saveLock=useRef(false),draftChanged=useRef(false),draftWrite=useRef(Promise.resolve(true));
  const draftStore=useRef(null);
  useEffect(()=>{if(!assistant||!editing||draftReady)return;let active=true;const epoch=saveEpoch.current;draftStore.current??=createEditDraftStore('ai-note:'+answerId);draftStore.current.load().then(value=>{if(!active||saveEpoch.current!==epoch)return;if(value&&typeof value.content==='string'&&!draftChanged.current){setEditDraft(value.content);draftChanged.current=true;}setDraftReady(true);setSaveError('');}).catch(reason=>{if(active)setSaveError(reason.message);});return()=>{active=false;};},[answerId,assistant,editing,draftReady,draftAttempt]);
  function changeDraft(content){draftChanged.current=true;setEditDraft(content);draftWrite.current=draftStore.current.write({content}).then(()=>{setDraftWriteFailed(false);setSaveError('');return true;},reason=>{setDraftWriteFailed(true);setSaveError(reason.message);return false;});}
  async function closeEdit(){if(await draftWrite.current){if(!draftReady)setSaveError('');setEditing(false);}}

  useEffect(()=>{
    if(!assistant)return;
    let current=true;const epoch=saveEpoch.current;
    api('/ai/answers/'+answerId+'/note').then(result=>{if(current&&saveEpoch.current===epoch)setSaved(result);}).catch(()=>{});
    return ()=>{current=false;};
  },[answerId,assistant]);
  async function save(editedContent){
    if(saveLock.current)return;
    if(saved.status==='saved'){
      try{await onViewNote?.(saved.note_id);}
      catch(e){setSaveError(e?.message||tr('原笔记已删除'));const next=await api('/ai/answers/'+answerId+'/note').catch(()=>null);if(next)setSaved(next);}
      return;
    }
    saveLock.current=true;saveEpoch.current+=1;setSaving(true);setSaveError('');
    const body={...(saved.status==='deleted'?{recreate:true,deleted_note_id:saved.note_id}:{}),...(typeof editedContent==='string'?{edited_content:editedContent}:{})};
    try{
      const result=await (onSave?onSave(body):api('/ai/answers/'+answerId+'/note',{method:'POST',body:JSON.stringify(body)}));
      if(result?.note_id||result?.id){setSaved({...result,status:'saved',note_id:result.note_id||result.id});setEditing(false);if(typeof editedContent==='string'&&draftStore.current){try{await draftStore.current.clear();draftChanged.current=false;}catch(e){setSaveError(tr('笔记已保存，草稿暂未清理')+' · '+e.message);}}await onSaved?.(result);}
    }catch(e){setSaveError(e?.message||tr('保存失败'));const next=await api('/ai/answers/'+answerId+'/note').catch(()=>null);if(next)setSaved(next);}
    finally{saveLock.current=false;setSaving(false);}
  }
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
    {!assistant&&onDelete&&<button ref={trigger} type="button" className={'chat-delete chat-user-delete'+(confirming?' active':'')} aria-label={tr('删除这个问题')} title={tr('删除这个问题')} aria-expanded={confirming} disabled={disabled||deleting} onClick={()=>confirming?cancel():setConfirming(true)}><Trash2 size={13} aria-hidden="true"/></button>}
    {confirming&&<div className="chat-delete-confirm" role="group" aria-label={tr(assistant?'删除这条回答':'删除这个问题')}>
      <span>{tr(assistant?'只删除这条回答？问题、其他回答和已存笔记保留。':'只删除这个问题？回答、其他问题和已存笔记保留。')}</span>
      {error&&<span className="chat-delete-error" role="alert">{tr(assistant?'删除失败，回答仍保留：':'删除失败，问题仍保留：')}{error}</span>}
      <div className="chat-delete-actions"><button ref={cancelButton} type="button" className="btn small" disabled={deleting} onClick={cancel}>{tr('取消')}</button>
        <button type="button" className="btn small danger" disabled={deleting} onClick={remove}>{deleting?<LoaderCircle size={12} className="spin" aria-hidden="true"/>:null}{error?tr('重试'):tr('删除')}</button></div>
    </div>}
    {!assistant&&<AiQuestionAttachments source={message.provenance}/>}
    {children}
    {assistant&&meta&&<p className="chat-answer-meta">{meta}</p>}
    {assistant&&<><AiAnswerSource source={message.provenance} currentPdfSha={currentPdfSha} onLocate={onLocateSource} technicalDetails={details}/>
      {saveError&&!editing&&<p role="alert" className="chat-delete-error">{apiErrorMessage(saveError)}{draftWriteFailed&&<button type="button" onClick={()=>changeDraft(editDraft)}>{tr('重试')}</button>}</p>}
      {saved.status==='deleted'&&<p className="chat-answer-meta">{tr('原笔记已删除；重新保存会创建新笔记')}</p>}
      <div className="chat-result-actions">{saved.status!=='saved'&&<button type="button" className="chat-save" disabled={disabled||saving} onClick={()=>setEditing(true)}><Pencil size={13}/>{tr('编辑')}</button>}
      <button type="button" className="chat-save" disabled={disabled||saving||(editing&&!draftReady)} onClick={()=>save(draftChanged.current?editDraft:undefined)}>{saving?<LoaderCircle size={13} className="spin"/>:<NotebookPen size={13}/>}{saving?tr('正在保存…'):saved.status==='saved'?tr('查看笔记'):saved.status==='deleted'?tr('重新存为笔记'):tr('存为笔记')}</button></div>
      {editing&&<Modal title={tr('编辑笔记')} onClose={closeEdit} wide><label className="chat-ai-note-editor">{tr('笔记内容')}<textarea aria-label={tr('笔记内容')} value={editDraft} onChange={event=>changeDraft(event.target.value)} rows={12} style={{width:'100%'}} disabled={saving||!draftReady}/></label>{saveError&&<p role="alert" className="chat-delete-error">{apiErrorMessage(saveError)}{(!draftReady||draftWriteFailed)&&<button type="button" onClick={()=>draftReady?changeDraft(editDraft):setDraftAttempt(value=>value+1)}>{tr('重试')}</button>}</p>}</Modal>}

    </>}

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
      {item.provenance?.status==='known'?<AiQuestionAttachments source={item.provenance}/>:<>
        {item.body?.figure&&<button type="button" className="chat-pending-selection" onClick={()=>onViewFigure?.(item.body.figure)} aria-label={tr('查看附图')}>{tr('第 ')}{item.body.figure.page}{tr(' 页图表')}{item.body.figure.label?` · ${item.body.figure.label}`:''}</button>}
        <AiQuestionSelection segments={item.body?.selection_segments} text={item.selection}/>
      </>}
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
