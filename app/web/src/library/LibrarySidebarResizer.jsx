import React,{useLayoutEffect,useRef,useState} from 'react';
import {tr} from '../shared/i18n';
import {librarySidebarLayout,readLibraryWidth,writeLibraryWidth} from './librarySidebarModel';
const viewport=()=>typeof window==='undefined'?1024:window.innerWidth;

/** Owns divider geometry locally: dragging never rerenders the paper list. */
export function LibrarySidebarResizer({onDrawerMode}){
  const [initialPreference]=useState(()=>readLibraryWidth()),[viewportWidth,setViewportWidth]=useState(viewport);
  const preferred=useRef(initialPreference),handle=useRef(null),gesture=useRef(null);
  const [width,setWidth]=useState(()=>librarySidebarLayout(viewport(),initialPreference).total),[dragging,setDragging]=useState(false);
  const bounds=librarySidebarLayout(viewportWidth,preferred.current);
  useLayoutEffect(()=>{
    const shell=handle.current.closest('.app-shell');shell.style.setProperty('--library-sidebar-width',`${width}px`);shell.classList.toggle('is-resizing-sidebar',dragging);
    return()=>shell.classList.remove('is-resizing-sidebar');
  },[width,dragging]);
  useLayoutEffect(()=>{onDrawerMode?.(bounds.drawer);},[bounds.drawer,onDrawerMode]);
  useLayoutEffect(()=>{
    const resize=()=>{gesture.current=null;setDragging(false);setViewportWidth(viewport());setWidth(librarySidebarLayout(viewport(),preferred.current).total);};
    window.addEventListener('resize',resize);window.addEventListener('blur',cancel);
    return()=>{window.removeEventListener('resize',resize);window.removeEventListener('blur',cancel);};
  },[]);
  function remember(value){preferred.current=value;writeLibraryWidth(value);}
  function finish(event){if(gesture.current&&event.pointerId!==gesture.current.id)return;if(gesture.current)remember(gesture.current.width);gesture.current=null;setDragging(false);}
  function cancel(event){const g=gesture.current;if(g&&event?.pointerId!==undefined&&event.pointerId!==g.id)return;gesture.current=null;setDragging(false);if(g)setWidth(librarySidebarLayout(viewport(),preferred.current).total);}
  function reset(){remember(null);gesture.current=null;setDragging(false);setWidth(librarySidebarLayout(viewport()).total);}
  function constrain(value){const area=librarySidebarLayout(viewport(),preferred.current);return Math.max(area.minimum,Math.min(area.maximum,value));}
  return <div ref={handle} className="library-sidebar-resize" role="separator" tabIndex={bounds.drawer?-1:0} aria-hidden={bounds.drawer?true:undefined}
    aria-label={tr('调整左区总宽度')} aria-controls="library-left-sidebar" aria-orientation="vertical" aria-valuemin={bounds.minimum} aria-valuemax={bounds.maximum} aria-valuenow={Math.round(width)}
    title={tr('左右拖动调整侧栏宽度；双击恢复；方向键微调')}
    onPointerDown={event=>{if(bounds.drawer||event.button!==0||gesture.current)return;event.preventDefault();event.stopPropagation();event.currentTarget.focus({preventScroll:true});event.currentTarget.setPointerCapture(event.pointerId);gesture.current={id:event.pointerId,x:event.clientX,start:width,width};setDragging(true);}}
    onPointerMove={event=>{const g=gesture.current;if(!g||g.id!==event.pointerId)return;g.width=constrain(g.start+event.clientX-g.x);setWidth(g.width);}}
    onPointerUp={finish} onPointerCancel={cancel} onLostPointerCapture={cancel} onDoubleClick={reset}
    onKeyDown={event=>{const step=event.shiftKey?32:8,next={ArrowLeft:width-step,ArrowRight:width+step,Home:bounds.minimum,End:bounds.maximum}[event.key];if(event.key==='Escape'&&gesture.current){event.preventDefault();cancel();}else if(event.key==='Enter'){event.preventDefault();reset();}else if(next!==undefined){event.preventDefault();const value=constrain(next);remember(value);setWidth(value);}}}/>;
}
