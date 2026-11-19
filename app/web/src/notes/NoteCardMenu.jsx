import React,{useEffect,useRef,useState} from 'react';
import {MoreHorizontal,Trash2,BookOpen} from 'lucide-react';
import {tr} from '../shared/i18n';
import './note-card-menu.css';

// onShowSource (vocabulary entries) adds "查看出处"; delete keeps its own guarded action.
export function NoteCardMenu({note,disabled,onDelete,onShowSource,sourceOpen=false}){
  const [open,setOpen]=useState(false),root=useRef(null),trigger=useRef(null),remove=useRef(null);
  const annotation=['highlight','drawing','text'].includes(note.kind),label=tr(annotation?'删除标注':'删除笔记');
  useEffect(()=>{
    if(!open)return;
    root.current?.querySelector('[role="menuitem"]')?.focus({preventScroll:true});
    const pointer=event=>{if(!root.current?.contains(event.target))setOpen(false);};
    const key=event=>{if(event.key==='Escape'&&!event.isComposing){event.preventDefault();event.stopImmediatePropagation();setOpen(false);trigger.current?.focus({preventScroll:true});}};
    document.addEventListener('pointerdown',pointer,true);document.addEventListener('keydown',key,true);
    return()=>{document.removeEventListener('pointerdown',pointer,true);document.removeEventListener('keydown',key,true);};
  },[open]);
  return <div ref={root} className="note-card-menu"><button type="button" ref={trigger} className="icon-btn" title={tr('笔记操作')} aria-label={tr('笔记操作')} disabled={disabled} aria-haspopup="menu" aria-expanded={open} onClick={()=>setOpen(value=>!value)}><MoreHorizontal size={16}/></button>{open&&<div role="menu" data-note-popover-open="true" aria-label={tr('笔记操作')}>{onShowSource&&<button type="button" role="menuitem" onClick={()=>{setOpen(false);onShowSource(note);}}><BookOpen size={14}/>{tr(sourceOpen?'收起出处':'查看出处')}</button>}<button type="button" role="menuitem" ref={remove} disabled={disabled} onClick={()=>{setOpen(false);onDelete(note);}}><Trash2 size={14}/>{label}</button></div>}</div>;
}
