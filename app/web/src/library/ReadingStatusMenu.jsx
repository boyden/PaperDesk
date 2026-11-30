import React,{useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {ChevronDown,LoaderCircle} from 'lucide-react';
import {tr} from '../shared/i18n';
import {readingProgressSummary} from './readingProgress.js';
import './reading-status-menu.css';

const statuses=[['unread','未读'],['reading','阅读中'],['done','已读']];

export function statusPopupPosition(rect,width,height,viewport,workspace=null){
  const bounds={left:Math.max(0,workspace?.left??0),right:Math.min(viewport.width,workspace?.right??viewport.width),
    top:Math.max(0,workspace?.top??0),bottom:Math.min(viewport.height,workspace?.bottom??viewport.height)};
  const maxWidth=Math.min(width,Math.max(0,bounds.right-bounds.left-16)),maxHeight=Math.max(0,bounds.bottom-bounds.top-16);
  const fittedHeight=Math.min(height,maxHeight);
  const left=Math.max(bounds.left+8,Math.min(rect.left,bounds.right-maxWidth-8));
  const below=rect.bottom+4,above=rect.top-fittedHeight-4;
  const top=below+fittedHeight<=bounds.bottom-8?below:Math.max(bounds.top+8,above);
  return {left,top:Math.min(top,Math.max(bounds.top+8,bounds.bottom-fittedHeight-8)),maxWidth,maxHeight};
}

function useStatusPopupPosition(anchor,popup,active,width,fallbackHeight){
  const [position,setPosition]=useState(null);
  useLayoutEffect(()=>{
    if(!active){setPosition(null);return;}
    const position=()=>{const rect=anchor.current?.getBoundingClientRect();if(!rect)return;
      const measured=popup.current?.getBoundingClientRect();
      // The fixed navigation is outside the workspace. Fit the complete
      // feedback in the workspace's visible intersection, not under that rail.
      const workspace=anchor.current?.closest?.('.main-workspace')?.getBoundingClientRect();
      const next=statusPopupPosition(rect,width,measured?.height||fallbackHeight,{width:window.innerWidth,height:window.innerHeight},workspace);
      setPosition(current=>current&&Object.keys(next).every(key=>current[key]===next[key])?current:next);};
    position();window.addEventListener('scroll',position,true);window.addEventListener('resize',position);
    // A changed width/language can wrap the text; remeasure its real height.
    const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(position);
    for(const node of [anchor.current,popup.current,anchor.current?.closest?.('.main-workspace')])if(node)observer?.observe(node);
    return()=>{window.removeEventListener('scroll',position,true);window.removeEventListener('resize',position);observer?.disconnect();};
  },[active,anchor,popup,width,fallbackHeight]);
  return position;
}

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

// Mouse hover shows saved progress without taking row height. Keyboard access uses the existing menu/description.
function useProgressHint(anchor){
  const [open,setOpen]=useState(false),timer=useRef(0),popup=useRef(null);
  const position=useStatusPopupPosition(anchor,popup,open,240,28);
  const hide=()=>{clearTimeout(timer.current);timer.current=0;setOpen(false);};
  useEffect(()=>()=>clearTimeout(timer.current),[]);
  useEffect(()=>{if(!open)return;const close=()=>hide();window.addEventListener('scroll',close,true);return()=>window.removeEventListener('scroll',close,true);},[open]);
  return {open,position,hide,popup,
    enter(event){if(event.buttons){hide();return;}if(event.pointerType==='touch'||open||timer.current)return;timer.current=setTimeout(()=>{timer.current=0;setOpen(true);},300);}};
}

export function ReadingStatusMenu({paper,onChange,notify,disabled=false,compact=false,showProgress=false}){
  const [busy,setBusy]=useState(false),[failed,setFailed]=useState(null);
  const saver=useRef(createReadingStatusSaver()),anchor=useRef(null),errorRef=useRef(null),hintId=useId();
  const errorPosition=useStatusPopupPosition(anchor,errorRef,failed,280,64);
  const hint=useProgressHint(anchor),progress=showProgress?progressText(paper):'';
  useEffect(()=>{if(failed&&failed.status===paper.status)setFailed(null);},[failed,paper.status]);
  async function save(status){
    if(disabled||!onChange||saver.current.busy||status===paper.status)return;
    setBusy(true);
    try{await saver.current.save(status,value=>onChange(value));const restore=errorRef.current?.contains(document.activeElement);setFailed(null);if(restore)anchor.current?.querySelector('select')?.focus();}
    catch(error){setFailed({status,error});}
    finally{setBusy(false);}
  }
  function change(event){event.stopPropagation();return save(event.target.value);}
  const failure=failed&&<span ref={errorRef} className="reading-status-error" role="alert" style={{position:'fixed',...(errorPosition||{left:8,top:8})}}><span>{tr("阅读状态未能保存")}</span><button type="button" disabled={disabled||busy||!onChange} onClick={()=>save(failed.status)}>{tr("重试")}</button></span>;
  // The parent supplies the last confirmed paper. Keeping this select controlled
  // avoids displaying an optimistic status that the backend has not saved.
  // The progress summary is the first, disabled entry of the status menu itself, so devices without hover
  // can read it in the same single click that opens the menu; choosing a status is unchanged.
  return <span ref={anchor} className={'reading-status-control'+(compact?' reading-status-compact':'')+' '+paper.status} onPointerDown={e=>{hint.hide();e.stopPropagation();}} onMouseDown={e=>e.stopPropagation()} onClick={e=>{hint.hide();e.stopPropagation();}} onDragStart={e=>{e.preventDefault();e.stopPropagation();}} onKeyDown={e=>{if(e.key==='Escape'){hint.hide();}e.stopPropagation();}}
    onPointerMove={progress?hint.enter:undefined} onPointerLeave={progress?hint.hide:undefined}>
    <select value={paper.status} disabled={disabled||busy||!onChange} aria-label={tr('阅读状态')+' · '+paper.title} aria-describedby={progress?hintId:undefined} aria-busy={busy} title={progress?undefined:tr('阅读状态')} onChange={change} onBlur={progress?hint.hide:undefined}>
      {progress&&<option value="" disabled>{progress}</option>}
      {statuses.map(([id,label])=><option key={id} value={id}>{tr(label)}</option>)}
    </select>{progress&&<span id={hintId} className="sr-only">{progress}</span>}
    {progress&&hint.open&&createPortal(<span ref={hint.popup} className="reading-progress-hint" role="tooltip" style={hint.position||{left:8,top:8}}>{progress}</span>,document.body)}{busy?<LoaderCircle className="spin" size={11} aria-hidden="true"/>:<ChevronDown size={11} aria-hidden="true"/>}
    {failure&&(typeof document==='undefined'?failure:createPortal(failure,document.body))}
  </span>;
}
