import React,{useLayoutEffect,useRef,useState} from 'react';
import {tr} from './i18n';

const storageKey='paperdesk.library.sidebar.width';
const minimum=200;
const maximum=(viewportWidth=window.innerWidth)=>Math.max(minimum,Math.min(520,viewportWidth-480));
const defaultWidth=()=>window.innerWidth>1200?236:window.innerWidth>900?210:200;
const clamp=value=>Math.max(minimum,Math.min(maximum(),value));
function savedWidth(){
  try{const value=Number(localStorage.getItem(storageKey));return Number.isFinite(value)&&value>=minimum&&value<=520?value:null;}catch{return null;}
}

/** Owns only the divider state, so dragging does not rerender the paper list. */
export function LibrarySidebarResizer(){
  const [initialPreference]=useState(savedWidth),[viewportWidth,setViewportWidth]=useState(()=>window.innerWidth);
  const preferred=useRef(initialPreference),handle=useRef(null),gesture=useRef(null);
  const [width,setWidth]=useState(()=>clamp(preferred.current??defaultWidth()));
  const [dragging,setDragging]=useState(false);
  useLayoutEffect(()=>{
    const shell=handle.current.closest('.app-shell');
    shell.style.setProperty('--library-sidebar-width',`${width}px`);
    shell.classList.toggle('is-resizing-sidebar',dragging);
    return()=>shell.classList.remove('is-resizing-sidebar');
  },[width,dragging]);
  useLayoutEffect(()=>{
    const resize=()=>{gesture.current=null;setDragging(false);setViewportWidth(window.innerWidth);setWidth(clamp(preferred.current??defaultWidth()));};
    const cancel=()=>{gesture.current=null;setDragging(false);};
    window.addEventListener('resize',resize);window.addEventListener('blur',cancel);
    return()=>{window.removeEventListener('resize',resize);window.removeEventListener('blur',cancel);};
  },[]);
  function remember(value){
    preferred.current=value;
    try{value===null?localStorage.removeItem(storageKey):localStorage.setItem(storageKey,String(value));}catch{}
  }
  function finish(){
    if(gesture.current)remember(gesture.current.width);
    gesture.current=null;setDragging(false);
  }
  function reset(){remember(null);gesture.current=null;setDragging(false);setWidth(clamp(defaultWidth()));}
  return <div ref={handle} className="library-sidebar-resize" role="separator" tabIndex={0}
    aria-label={tr('调整文件夹侧栏宽度')} aria-controls="library-folders-sidebar" aria-orientation="vertical"
    aria-valuemin={minimum} aria-valuemax={maximum(viewportWidth)} aria-valuenow={Math.round(width)}
    title={tr('左右拖动调整侧栏宽度；双击恢复；方向键微调')}
    onPointerDown={event=>{
      if(event.button!==0||gesture.current)return;event.preventDefault();event.stopPropagation();
      event.currentTarget.focus({preventScroll:true});event.currentTarget.setPointerCapture(event.pointerId);
      gesture.current={id:event.pointerId,x:event.clientX,start:width,width};setDragging(true);
    }}
    onPointerMove={event=>{
      const g=gesture.current;if(!g||g.id!==event.pointerId)return;
      g.width=clamp(g.start+event.clientX-g.x);setWidth(g.width);
    }}
    onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish} onDoubleClick={reset}
    onKeyDown={event=>{
      const step=event.shiftKey?32:8;
      const next={ArrowLeft:width-step,ArrowRight:width+step,Home:minimum,End:maximum()}[event.key];
      if(event.key==='Enter'){event.preventDefault();reset();}
      else if(next!==undefined){event.preventDefault();const value=clamp(next);remember(value);setWidth(value);}
    }}/>;
}
