import React,{useLayoutEffect,useRef,useState,useId} from 'react';
import {createPortal} from 'react-dom';
import {ChevronDown,SlidersHorizontal,Plus,X} from 'lucide-react';
import {tr} from '../shared/i18n';
import {NOTE_CATEGORIES,noteCategory} from './noteReviewModel';
import {noteMenuIndex,notePopoverBounds,watchNotePopover,focusNotePopoverItem,watchNotePopoverViewport} from './noteControlsModel';
import './note-controls.css';

export function NoteCategoryMenu({category,onSelect}){
  return <>{['notes','marks'].map(section=><div role="group" aria-label={tr(section==='notes'?'笔记':'标注')} key={section}>
    <div className="note-menu-group">{tr(section==='notes'?'笔记':'标注')}</div>
    {NOTE_CATEGORIES.filter(item=>item.section===section).map(item=><button type="button" role="menuitemradio" tabIndex={-1} aria-checked={item.value===category} data-category={item.value} key={item.value} onClick={()=>onSelect(item.value)}>{tr(item.label)}</button>)}
  </div>)}</>;
}

/** Shared compact header. Popovers never participate in list layout. */
// heading (QA A32): 筛选 unless the popover also orders the list (all-notes passes 筛选与排序).
export function NoteControls({category='all',count=0,onCategory,conditions=[],onClear,onCreate,heading='筛选',children}){
  const [open,setOpen]=useState(''),[bounds,setBounds]=useState(null);
  const root=useRef(null),popover=useRef(null),categoryButton=useRef(null),filterButton=useRef(null),trigger=useRef(null);
  const focusOnOpen=useRef(false);
  const id=useId(),selected=noteCategory(category),summary=conditions.map(item=>item.label).join(' · ');
  function close(restore=false){setOpen('');setBounds(null);if(restore)trigger.current?.focus({preventScroll:true});}
  function toggle(value){trigger.current=value==='category'?categoryButton.current:filterButton.current;if(open===value)close();else{setBounds(null);setOpen(value);}}
  useLayoutEffect(()=>{
    if(!open)return;
    focusOnOpen.current=true;
    const place=()=>{
      const anchor=root.current.getBoundingClientRect(),region=root.current.closest('.side-content')?.getBoundingClientRect(),visual=window.visualViewport;
      const viewport=visual?{width:visual.width,height:visual.height,offsetLeft:visual.offsetLeft,offsetTop:visual.offsetTop}:{width:window.innerWidth,height:window.innerHeight};
      setBounds(notePopoverBounds(anchor,viewport,{width:Math.min(360,Math.max(240,anchor.width)),bottom:region?.bottom??viewport.height+(viewport.offsetTop||0),height:popover.current?.scrollHeight||360}));
    };
    place();
    const unwatch=watchNotePopover(document,target=>root.current?.contains(target)||popover.current?.contains(target),close);
    const unwatchViewport=watchNotePopoverViewport(window,document,place);
    return()=>{unwatch();unwatchViewport();};
  },[open]);
  useLayoutEffect(()=>{
    if(!open||!bounds)return;
    if(focusOnOpen.current){
      focusOnOpen.current=false;
      const node=open==='category'?popover.current?.querySelector('[aria-checked="true"]'):popover.current?.querySelector('select,input,button');
      focusNotePopoverItem(popover.current,node);
    }else focusNotePopoverItem(popover.current,document.activeElement,{focus:false});
  },[open,bounds]);
  const filterLabel=tr('筛选')+(summary?' · '+summary:'');
  return <div className="note-controls" ref={root}>
    <button type="button" ref={categoryButton} className="note-category-trigger" aria-haspopup="menu" aria-expanded={open==='category'} aria-controls={open==='category'?id:undefined} title={tr(selected.label)} onClick={()=>toggle('category')} onKeyDown={event=>{if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();toggle('category');}}}>
      <span>{tr(selected.label)}</span>{count!==null&&<small aria-live="polite">{count}</small>}<ChevronDown size={16}/>
    </button>
    <button type="button" ref={filterButton} className="note-filter-trigger" aria-label={filterLabel} title={filterLabel} aria-describedby={summary?id+'-summary':undefined} aria-haspopup="dialog" aria-expanded={open==='filters'} aria-controls={open==='filters'?id:undefined} onClick={()=>toggle('filters')}><SlidersHorizontal size={16}/>{conditions.length>0&&<><small className="note-filter-badge">{conditions.length}</small><span className="note-filter-summary" role="tooltip" id={id+'-summary'}>{summary}</span></>}</button>
    {onCreate&&<button type="button" className="note-create-trigger" title={tr('新建笔记')} aria-label={tr('新建笔记')} onClick={()=>{close();onCreate();}}><Plus size={16}/></button>}
    {open&&typeof document!=='undefined'&&createPortal(<div ref={popover} id={id} data-note-popover-open="true" className={'note-controls-popover '+(open==='category'?'note-category-menu':'note-filter-popover')} style={{...bounds,visibility:bounds?'visible':'hidden'}} role={open==='category'?'menu':'dialog'} aria-label={tr(open==='category'?'笔记与标注':heading)} onKeyDown={event=>{if(open!=='category')return;const options=[...popover.current.querySelectorAll('[role="menuitemradio"]')],next=noteMenuIndex(event.key,options.indexOf(document.activeElement),options.length);if(next!==null){event.preventDefault();focusNotePopoverItem(popover.current,options[next]);}}}>
      {open==='category'?<NoteCategoryMenu category={category} onSelect={value=>{onCategory(value);close(true);}}/>:<>
        <header><strong>{tr(heading)}</strong><button type="button" aria-label={tr('关闭')} onClick={()=>close(true)}><X size={16}/></button></header>
        {conditions.length>0&&<div className="note-active-conditions">{conditions.map(condition=><button type="button" key={condition.key} title={tr('移除筛选')+' '+condition.label} onClick={condition.onRemove}>{condition.label}<X size={12}/></button>)}<button type="button" className="note-clear-filters" onClick={onClear}>{tr('清除筛选')}</button></div>}
        <div className="note-filter-fields">{children}</div>
      </>}
    </div>,document.body)}
  </div>;
}
