// One message of the AI reading assistant. An assistant answer has a delete control at its top (PD-AI-001 删除单条
// 回答, HOF-20261121-010): shown on hover or keyboard focus, always visible on touch screens; a short confirmation
// says only this answer is deleted; a failure keeps the answer and offers a retry. Saving as a note is unchanged.
import React,{useEffect,useRef,useState} from 'react';
import {LoaderCircle,NotebookPen,Trash2} from 'lucide-react';
import {tr} from '../shared/i18n';
import './ai-chat.css';

export function AiChatMessage({message,onSave,onDelete,disabled=false,children}){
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
  return <div className={'chat-message '+message.role} onKeyDown={event=>{if(confirming&&event.key==='Escape'&&!deleting){event.preventDefault();event.stopPropagation();cancel();}}}>
    <div className="chat-message-head"><span>{assistant?tr('阅读助手'):tr('你')}</span>
      {assistant&&onDelete&&<button ref={trigger} type="button" className={'chat-delete'+(confirming?' active':'')} aria-label={tr('删除这条回答')} title={tr('删除这条回答')} aria-expanded={confirming} disabled={disabled||deleting} onClick={()=>confirming?cancel():setConfirming(true)}><Trash2 size={13} aria-hidden="true"/></button>}</div>
    {assistant&&confirming&&<div className="chat-delete-confirm" role="group" aria-label={tr('删除这条回答')}>
      <span>{tr('只删除这条回答？问题、其他回答和已存笔记保留。')}</span>
      {error&&<span className="chat-delete-error" role="alert">{tr('删除失败，回答仍保留：')}{error}</span>}
      <div className="chat-delete-actions"><button ref={cancelButton} type="button" className="btn small" disabled={deleting} onClick={cancel}>{tr('取消')}</button>
        <button type="button" className="btn small danger" disabled={deleting} onClick={remove}>{deleting?<LoaderCircle size={12} className="spin" aria-hidden="true"/>:null}{error?tr('重试'):tr('删除')}</button></div>
    </div>}
    {children}
    {assistant&&<button type="button" className="chat-save" onClick={onSave}><NotebookPen size={13}/>{tr('存为笔记')}</button>}
  </div>;
}
