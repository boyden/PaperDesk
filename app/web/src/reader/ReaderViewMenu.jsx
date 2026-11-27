import {readerPortalHost} from '../shared/readerPortal';
import React,{useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Check,SlidersHorizontal} from 'lucide-react';
import {tr} from '../shared/i18n';
import {readerExportMenuPosition} from './ReaderExportMenu';
import './reader-export-menu.css';

export const APPEARANCE_LABELS=[['gray','灰白背景'],['sepia','米色背景'],['dark','深色']];

/**
 * Top-bar View menu (QA A13/A19, PD-RDR-012): one appearance choice (gray / sepia / dark), full screen and the
 * keyboard-shortcut help. Opening it keeps the text selection; Esc/Tab/outside click close it and restore focus.
 */
export function ReaderViewMenu({appearance,onAppearance,fullscreen=false,onFullscreen,onShortcuts}){
  const portalHost=readerPortalHost();
  const [open,setOpen]=useState(false),[position,setPosition]=useState(null);
  const root=useRef(null),trigger=useRef(null),popup=useRef(null),pendingFocus=useRef(null),menuId=useId();
  const items=()=>[...(popup.current?.querySelectorAll('[role^="menuitem"]')||[])];
  function close(restore=true){setOpen(false);setPosition(null);pendingFocus.current=null;if(restore)trigger.current?.focus({preventScroll:true});}
  function show(focus=null){pendingFocus.current=focus;setPosition(null);setOpen(true);}
  function preserveSelection(event){if(event.button===0)event.preventDefault();}
  useLayoutEffect(()=>{
    if(!open)return;
    const place=()=>{
      if(!trigger.current||!popup.current)return;const viewport=window.visualViewport;
      setPosition(readerExportMenuPosition(trigger.current.getBoundingClientRect(),{left:viewport?.offsetLeft||0,top:viewport?.offsetTop||0,width:viewport?.width||window.innerWidth,height:viewport?.height||window.innerHeight},popup.current.getBoundingClientRect()));
    };
    place();window.addEventListener('resize',place);window.addEventListener('scroll',place,true);
    return()=>{window.removeEventListener('resize',place);window.removeEventListener('scroll',place,true);};
  },[open]);
  useLayoutEffect(()=>{
    if(!open||!position||!pendingFocus.current)return;
    const list=items(),item=pendingFocus.current==='last'?list.at(-1):list.find(node=>node.getAttribute('aria-checked')==='true')||list[0];pendingFocus.current=null;item?.focus({preventScroll:true});
  },[open,position]);
  useEffect(()=>{
    if(!open)return;
    const outside=event=>{if(!root.current?.contains(event.target)&&!popup.current?.contains(event.target))close(false);};
    const escape=event=>{if(event.key!=='Escape'||event.isComposing||event.defaultPrevented)return;event.preventDefault();event.stopImmediatePropagation();close();};
    document.addEventListener('pointerdown',outside,true);window.addEventListener('keydown',escape,true);
    return()=>{document.removeEventListener('pointerdown',outside,true);window.removeEventListener('keydown',escape,true);};
  },[open]);
  function menuKeys(event){
    if(event.isComposing||event.defaultPrevented)return;
    if(event.key==='Escape'||event.key==='Tab'){event.preventDefault();event.stopPropagation();close();return;}
    if(!['ArrowUp','ArrowDown','Home','End'].includes(event.key))return;
    event.preventDefault();event.stopPropagation();const list=items(),at=list.indexOf(document.activeElement);
    const next=event.key==='Home'?0:event.key==='End'?list.length-1:at<0?(event.key==='ArrowDown'?0:list.length-1):(at+(event.key==='ArrowDown'?1:-1)+list.length)%list.length;list[next]?.focus({preventScroll:true});
  }
  const run=action=>{close();action?.();};
  return <div ref={root} className="reader-view-menu" data-reader-view-menu-open={open?'true':undefined}>
    <button ref={trigger} type="button" className="icon-btn reader-view-trigger" title={tr('视图')} aria-label={tr('视图')} aria-haspopup="menu" aria-expanded={open} aria-controls={open?menuId:undefined}
      onPointerDown={preserveSelection} onClick={event=>open?close():show(event.detail===0?'first':null)} onKeyDown={event=>{if(event.isComposing)return;if(event.key==='ArrowUp'||event.key==='ArrowDown'){event.preventDefault();event.stopPropagation();show(event.key==='ArrowUp'?'last':'first');}}}>
      <SlidersHorizontal size={17} aria-hidden="true"/>
    </button>
    {open&&createPortal(<div ref={popup} id={menuId} role="menu" aria-label={tr('视图')} className="reader-export-popup reader-view-popup" data-reader-view-menu-open="true" onPointerDown={preserveSelection} onKeyDown={menuKeys} style={position?{...position,visibility:'visible'}:{left:0,top:0,width:210,visibility:'hidden'}}>
      <div role="group" aria-label={tr('外观')}>
        <p className="reader-view-heading" aria-hidden="true">{tr('外观')}</p>
        {APPEARANCE_LABELS.map(([key,label])=><button key={key} type="button" role="menuitemradio" tabIndex={-1} aria-checked={appearance===key} onClick={()=>run(()=>onAppearance(key))}><span className="reader-view-check" aria-hidden="true">{appearance===key&&<Check size={13}/>}</span>{tr(label)}</button>)}
      </div>
      <div role="separator" className="reader-view-separator"/>
      <button type="button" role="menuitem" tabIndex={-1} onClick={()=>run(onFullscreen)}><span className="reader-view-check" aria-hidden="true"/>{fullscreen?tr('退出全屏'):tr('全屏')}</button>
      <button type="button" role="menuitem" tabIndex={-1} onClick={()=>run(onShortcuts)}><span className="reader-view-check" aria-hidden="true"/>{tr('快捷键帮助')}</button>
    </div>,portalHost)}
  </div>;
}
