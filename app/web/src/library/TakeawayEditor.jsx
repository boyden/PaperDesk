// Reading takeaway edited from the list (PD-LIB-015): a pencil beside the preview, or "+ One-line takeaway"
// when empty, opens a multi-line popover anchored to the title area. Enter adds a line; Ctrl/Cmd+Enter or
// Save saves; Esc discards this draft. The full 1000-code-point text is edited, never just the first line.
import React,{useEffect,useId,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Pencil,Plus} from 'lucide-react';
import {tr} from '../shared/i18n';
import {ConflictPanel,useAnchoredPopover,popoverStyle} from './InlineEdit.jsx';
import {TAKEAWAY_LIMIT,takeawayLength} from '../shared/takeaway';

export function takeawayDraftState(draft,original){
  const length=takeawayLength(draft);
  return {length,over:length>TAKEAWAY_LIMIT,changed:draft!==String(original??'')};
}

export function TakeawayEditor({paper,onSave,onLatest}){
  const value=String(paper.takeaway??''),empty=!value.trim();
  const [open,setOpen]=useState(false),[draft,setDraft]=useState(''),[saving,setSaving]=useState(false),[error,setError]=useState(''),[conflict,setConflict]=useState(null);
  const trigger=useRef(null),popup=useRef(null),input=useRef(null),id=useId(),counter=useId();
  const position=useAnchoredPopover(open,trigger,popup,[!!conflict,!!error]);
  const state=takeawayDraftState(draft,value);
  function start(event){event.stopPropagation();setDraft(value);setError('');setConflict(null);setOpen(true);}
  function close(){setOpen(false);setConflict(null);setError('');requestAnimationFrame(()=>trigger.current?.focus({preventScroll:true}));}
  async function save(keepMine=null){
    if(saving)return;
    if(!state.changed&&!keepMine){close();return;}
    if(state.over){setError('阅读要点最多 1000 个字符，请缩短后保存；原内容未修改');return;}
    setSaving(true);setError('');
    try{
      const result=await onSave({takeaway:draft},{keepMine});
      if(result?.status==='conflict'){setConflict(result);return;}
      close();
    }catch(e){setError(e.message||'保存失败，请重试');}
    finally{setSaving(false);}
  }
  const placed=!!position;
  useEffect(()=>{if(open&&placed){const node=input.current;node?.focus({preventScroll:true});node?.setSelectionRange?.(node.value.length,node.value.length);}},[open,placed]);
  // An outside click closes only an unchanged draft; a changed one stays until saved or discarded with Esc/Cancel.
  useEffect(()=>{
    if(!open)return;
    const outside=event=>{if(!trigger.current?.contains(event.target)&&!popup.current?.contains(event.target)&&!state.changed)close();};
    document.addEventListener('pointerdown',outside,true);return()=>document.removeEventListener('pointerdown',outside,true);
  },[open,state.changed]);
  function keys(event){
    if(event.nativeEvent.isComposing||event.keyCode===229)return;
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();if(!saving)close();}
    else if(event.key==='Enter'&&(event.ctrlKey||event.metaKey)){event.preventDefault();save();}
  }
  const label=empty?tr('添加阅读要点'):tr('修改阅读要点');
  return <>
    <button ref={trigger} type="button" data-inline-edit-trigger="" className={empty?'inline-edit-add takeaway-add':'inline-edit-pencil takeaway-pencil'} aria-haspopup="dialog" aria-expanded={open} aria-controls={open?id:undefined} aria-label={label} title={label} onClick={start}>{empty?<><Plus size={12}/>{tr('一句话要点')}</>:<Pencil size={12}/>}</button>
    {open&&createPortal(<section id={id} ref={popup} className="inline-edit-popover takeaway-popover" role="dialog" aria-label={tr('阅读要点')} style={popoverStyle(position)} onKeyDown={keys} onClick={event=>event.stopPropagation()} onPointerDown={event=>event.stopPropagation()} onDragStart={event=>{event.preventDefault();event.stopPropagation();}}>
      <label className="takeaway-popover-label">{tr('一句话结论 / 我为什么读它')}
        <textarea ref={input} rows={5} value={draft} readOnly={saving} aria-invalid={state.over} aria-describedby={counter} aria-description={tr('Enter 换行，Ctrl/Cmd+Enter 保存，Esc 放弃')} onChange={event=>{setError('');setDraft(event.target.value);}}/>
      </label>
      <small id={counter} className={state.over?'text-danger':'fineprint'}>{state.length} / {TAKEAWAY_LIMIT}</small>
      {error&&<span className="inline-edit-error" role="alert">{tr(error)}</span>}
      {conflict&&<ConflictPanel conflicts={conflict.conflicts} busy={saving} onLatest={()=>{close();onLatest?.(conflict.latest);}} onMine={()=>save(conflict.latest)}/>}
      <div className="inline-edit-actions"><button type="button" className="btn" disabled={saving} onClick={close}>{tr('取消')}</button><button type="button" className="btn primary" disabled={saving||state.over} onClick={()=>save()}>{saving?tr('保存中…'):tr('保存')}</button></div>
    </section>,document.body)}
  </>;
}
