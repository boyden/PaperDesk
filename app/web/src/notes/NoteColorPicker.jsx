// Compact annotation colour on a reader card (PD-NTE-004): the current colour shows as dot + name; the other colours
// open on demand and close after a choice. Escape or an outside click only closes; selection never relies on colour alone.
import React,{useEffect,useRef,useState} from 'react';
import {Check,ChevronDown} from 'lucide-react';
import {tr} from '../shared/i18n';
import {markColors} from '../shared/annotationColors.js';

const COLOR_NAMES={yellow:'黄色',blue:'蓝色',pink:'粉色',purple:'紫色',orange:'橙色'};
const swatch=key=><i className="note-swatch" style={{background:markColors[key]||'transparent'}} aria-hidden="true"/>;

export function NoteColorPicker({value,onChange,disabled=false}){
  const [open,setOpen]=useState(false),root=useRef(null),trigger=useRef(null);
  const name=tr(COLOR_NAMES[value]||'无颜色'),label=tr`标注颜色：${name}`;
  function close(restore){setOpen(false);if(restore)trigger.current?.focus({preventScroll:true});}
  useEffect(()=>{
    if(!open)return;
    (root.current?.querySelector('[role="option"][aria-selected="true"]')||root.current?.querySelector('[role="option"]'))?.focus({preventScroll:true});
    const pointer=event=>{if(!root.current?.contains(event.target))setOpen(false);};
    const key=event=>{if(event.key==='Escape'&&!event.isComposing){event.preventDefault();event.stopImmediatePropagation();close(true);}};
    document.addEventListener('pointerdown',pointer,true);document.addEventListener('keydown',key,true);
    return()=>{document.removeEventListener('pointerdown',pointer,true);document.removeEventListener('keydown',key,true);};
  },[open]);
  function move(event){
    const options=[...root.current.querySelectorAll('[role="option"]')],index=options.indexOf(document.activeElement),last=options.length-1;
    const next={ArrowDown:index+1,ArrowRight:index+1,ArrowUp:index-1,ArrowLeft:index-1,Home:0,End:last}[event.key];
    if(next===undefined)return;
    event.preventDefault();options[next>last?0:next<0?last:next]?.focus({preventScroll:true});
  }
  return <div ref={root} className="note-color-picker" data-note-popover-open={open?'true':undefined}>
    <button ref={trigger} type="button" className="note-color-trigger" disabled={disabled} aria-haspopup="listbox" aria-expanded={open} aria-label={label} title={label} onClick={()=>setOpen(current=>!current)}>{swatch(value)}<span>{name}</span><ChevronDown size={12} aria-hidden="true"/></button>
    {open&&<div className="note-color-list" role="listbox" aria-label={tr('标注颜色')} onKeyDown={move}>{Object.keys(markColors).map(key=><button key={key} type="button" role="option" aria-selected={key===value} className={key===value?'selected':''} onClick={()=>{close(true);if(key!==value)onChange(key);}}>{swatch(key)}<span>{tr(COLOR_NAMES[key])}</span>{key===value&&<Check size={12} aria-hidden="true"/>}</button>)}</div>}
  </div>;
}
