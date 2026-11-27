// Reading takeaway edited from the list (PD-LIB-015): a pencil beside the preview, or "+ One-line takeaway"
// when empty, opens a multi-line popover. Changes autosave; Enter adds a line and closing retains the latest input.
import React,{useEffect,useId,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Pencil,Plus} from 'lucide-react';
import {tr} from '../shared/i18n';
import {apiErrorMessage} from '../shared/apiErrorMessage';
import {ConflictPanel,useAnchoredPopover,popoverStyle} from './InlineEdit.jsx';
import {createEditDraftStore} from '../shared/editDrafts';
import {createEditAutosave} from '../shared/editAutosave';
import {TAKEAWAY_LIMIT,takeawayLength} from '../shared/takeaway';

export function takeawayDraftState(draft,original){
  const length=takeawayLength(draft);
  return {length,over:length>TAKEAWAY_LIMIT,changed:draft!==String(original??'')};
}

export function TakeawayEditor({paper,onSave,onLatest}){
  const value=String(paper.takeaway??''),empty=!value.trim();
  const [open,setOpen]=useState(false),[draft,setDraft]=useState(''),[ready,setReady]=useState(false),[retryLoad,setRetryLoad]=useState(0),[error,setError]=useState(''),[conflict,setConflict]=useState(null);
  const saving=!ready,auto=useRef(null),store=useRef(null),override=useRef(null),callbacks=useRef({onSave,onLatest});callbacks.current={onSave,onLatest};
  const trigger=useRef(null),popup=useRef(null),input=useRef(null),id=useId(),counter=useId();
  const position=useAnchoredPopover(open,trigger,popup,[!!conflict,!!error]);
  const state=takeawayDraftState(draft,value);
  function start(event){event.stopPropagation();setDraft(value);setError('');setConflict(null);setReady(false);setOpen(true);}
  function finishClose(){setOpen(false);setConflict(null);setError('');requestAnimationFrame(()=>trigger.current?.focus({preventScroll:true}));}
  async function close(){if(!auto.current||await auto.current.leave())finishClose();}
  useEffect(()=>{
    if(!open)return;let active=true,controller,unsubscribe;
    store.current=createEditDraftStore('takeaway:'+paper.id);
    controller=createEditAutosave({sessionKey:'takeaway:'+paper.id,record:{id:paper.id,content:value},draft:{content:value},store:store.current,
      dirty:(record,next)=>record.content!==next.content,
      values:(_,next)=>{if(takeawayLength(next.content)>TAKEAWAY_LIMIT)throw Error('阅读要点最多 1000 个字符，请缩短后保存；原内容未修改');return {content:next.content};},
      write:async body=>{const result=await callbacks.current.onSave({takeaway:body.content},{keepMine:override.current});override.current=null;if(result?.status==='conflict'){if(active)setConflict(result);throw Error('资料已在其他窗口修改，请核对后继续。');}return {id:paper.id,content:body.content};}});
    unsubscribe=controller.subscribe(next=>{if(active){setDraft(next.draft.content);setError(next.error);}});
    controller.restore().then(()=>{if(active){auto.current=controller;setReady(true);}}).catch(reason=>{if(active)setError(reason.message);});
    return()=>{active=false;unsubscribe();controller.dispose();auto.current=null;};
  },[open,retryLoad]);
  const placed=!!position;
  useEffect(()=>{if(open&&placed){const node=input.current;node?.focus({preventScroll:true});node?.setSelectionRange?.(node.value.length,node.value.length);}},[open,placed]);
  // Closing retains the current input locally before leaving, including invalid/incomplete values.
  useEffect(()=>{
    if(!open)return;
    const outside=event=>{if(!trigger.current?.contains(event.target)&&!popup.current?.contains(event.target))close();};
    document.addEventListener('pointerdown',outside,true);return()=>document.removeEventListener('pointerdown',outside,true);
  },[open,state.changed]);
  function keys(event){
    if(event.nativeEvent.isComposing||event.keyCode===229)return;
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();}
    else if(event.key==='Enter'&&(event.ctrlKey||event.metaKey)){event.preventDefault();auto.current?.sync();}
  }
  const label=empty?tr('添加阅读要点'):tr('修改阅读要点');
  return <>
    <button ref={trigger} type="button" data-inline-edit-trigger="" className={empty?'inline-edit-add takeaway-add':'inline-edit-pencil takeaway-pencil'} aria-haspopup="dialog" aria-expanded={open} aria-controls={open?id:undefined} aria-label={label} title={label} onClick={start}>{empty?<><Plus size={12}/>{tr('一句话要点')}</>:<Pencil size={12}/>}</button>
    {open&&createPortal(<section id={id} ref={popup} className="inline-edit-popover takeaway-popover" role="dialog" aria-label={tr('阅读要点')} style={popoverStyle(position)} onKeyDown={keys} onClick={event=>event.stopPropagation()} onPointerDown={event=>event.stopPropagation()} onDragStart={event=>{event.preventDefault();event.stopPropagation();}}>
      <label className="takeaway-popover-label">{tr('一句话结论 / 我为什么读它')}
        <textarea ref={input} rows={5} value={draft} readOnly={saving} aria-invalid={state.over} aria-describedby={counter} onCompositionStart={()=>auto.current?.composition(true)} onCompositionEnd={event=>{auto.current?.update({content:event.currentTarget.value});auto.current?.composition(false);}} onChange={event=>{setError('');setDraft(event.target.value);auto.current?.update({content:event.target.value});}}/>
      </label>
      <small id={counter} className={state.over?'text-danger':'fineprint'}>{state.length} / {TAKEAWAY_LIMIT}</small>
      {error&&<span className="inline-edit-error" role="alert">{apiErrorMessage(error)} <button type="button" onClick={()=>ready?auto.current?.sync():setRetryLoad(value=>value+1)}>{tr('重试')}</button></span>}
      {conflict&&<ConflictPanel conflicts={conflict.conflicts} busy={saving} onLatest={async()=>{await store.current.clear();callbacks.current.onLatest?.(conflict.latest);finishClose();}} onMine={()=>{override.current=conflict.latest;auto.current?.sync();}}/>}
    </section>,document.body)}
  </>;
}
