import React,{useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {ChevronDown,LoaderCircle} from 'lucide-react';
import {tr} from '../shared/i18n';
import {readingProgressSummary} from './readingProgress.js';
import './reading-status-menu.css';

const statuses=[['unread','未读'],['reading','阅读中'],['done','已读']];

export function createReadingStatusSaver(){
  let pending=null;
  return {get busy(){return Boolean(pending);},save(status,write){
    if(pending)return pending;
    pending=Promise.resolve().then(()=>write(status)).finally(()=>{pending=null;});
    return pending;
  }};
}

export function progressText(paper){
  const summary=readingProgressSummary(paper);
  if(summary.kind==='none')return tr('尚无阅读记录');
  if(summary.kind==='unknown')return tr('阅读位置未知');
  return [summary.progress!=null?tr`进度 ${summary.progress}%`:'',summary.page!=null?(summary.pages?tr`第 ${summary.page}/${summary.pages} 页`:tr`第 ${summary.page} 页`):''].filter(Boolean).join(' · ');
}

// Hover (300 ms) or keyboard focus shows the saved progress without taking row height (PD-LIB-011).
function useProgressHint(anchor){
  const [open,setOpen]=useState(false),[position,setPosition]=useState(null),timer=useRef(0);
  const hide=()=>{clearTimeout(timer.current);setOpen(false);};
  useEffect(()=>()=>clearTimeout(timer.current),[]);
  useLayoutEffect(()=>{
    if(!open){setPosition(null);return;}
    const rect=anchor.current?.getBoundingClientRect();
    if(rect)setPosition({left:Math.max(8,Math.min(rect.left,window.innerWidth-248)),top:rect.bottom+4});
  },[open]);
  useEffect(()=>{if(!open)return;const close=()=>hide();window.addEventListener('scroll',close,true);return()=>window.removeEventListener('scroll',close,true);},[open]);
  return {open,position,hide,
    enter(){clearTimeout(timer.current);timer.current=setTimeout(()=>setOpen(true),300);},
    focus(event){if(event.target.matches?.(':focus-visible'))setOpen(true);}};
}

export function ReadingStatusMenu({paper,onChange,notify,disabled=false,compact=false,showProgress=false}){
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const saver=useRef(createReadingStatusSaver()),anchor=useRef(null),hintId=useId();
  const hint=useProgressHint(anchor),progress=showProgress?progressText(paper):'';
  async function change(event){
    event.stopPropagation();const status=event.target.value;
    if(disabled||!onChange||saver.current.busy||status===paper.status)return;
    setBusy(true);setError('');
    try{await saver.current.save(status,value=>onChange(value));}
    catch(e){const message=e?.message||tr('保存失败，请重试');setError(message);notify?.(message);}
    finally{setBusy(false);}
  }
  // The parent supplies the last confirmed paper. Keeping this select controlled
  // avoids displaying an optimistic status that the backend has not saved.
  // The progress summary is the first, disabled entry of the status menu itself, so devices without hover
  // can read it in the same single click that opens the menu; choosing a status is unchanged.
  return <span ref={anchor} className={'reading-status-control'+(compact?' reading-status-compact':'')+' '+paper.status} onPointerDown={e=>{hint.hide();e.stopPropagation();}} onMouseDown={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()} onDragStart={e=>{e.preventDefault();e.stopPropagation();}} onKeyDown={e=>{if(e.key==='Escape'&&hint.open){hint.hide();}e.stopPropagation();}}
    onPointerEnter={progress?hint.enter:undefined} onPointerLeave={progress?hint.hide:undefined}>
    <select value={paper.status} disabled={disabled||busy||!onChange} aria-label={tr('阅读状态')+' · '+paper.title} aria-describedby={progress?hintId:undefined} aria-busy={busy} title={progress?undefined:tr('阅读状态')} onChange={change} onFocus={progress?hint.focus:undefined} onBlur={progress?hint.hide:undefined}>
      {progress&&<option value="" disabled>{progress}</option>}
      {statuses.map(([id,label])=><option key={id} value={id}>{tr(label)}</option>)}
    </select>{progress&&<span id={hintId} className="sr-only">{progress}</span>}
    {progress&&hint.open&&hint.position&&createPortal(<span className="reading-progress-hint" role="tooltip" style={{left:hint.position.left,top:hint.position.top}}>{progress}</span>,document.body)}{busy?<LoaderCircle className="spin" size={11} aria-hidden="true"/>:<ChevronDown size={11} aria-hidden="true"/>}
    {error&&<span className="reading-status-error" role="alert">{error}</span>}
  </span>;
}
