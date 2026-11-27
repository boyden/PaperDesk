import {readerPortalHost} from '../shared/readerPortal';
import React,{useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Download} from 'lucide-react';
import {tr} from '../shared/i18n';
import {ActionHint} from '../shared/ActionHint';
import {AnnotatedPdfExport} from './AnnotatedPdfExport';
import {DownloadStatus,useControlledDownload} from '../shared/DownloadLink';
import {exportFiles} from '../shared/controlledDownload.js';
import './reader-export-menu.css';

const formats=[['original','原始 PDF'],['md','Markdown 笔记'],['html','分享笔记 HTML'],['pdf','带标注的 PDF'],['bib','BibTeX 引用']];
export function readerExportMenuPosition(anchor,bounds,size){
  const margin=Math.min(8,bounds.width/2,bounds.height/2),width=Math.min(210,Math.max(0,bounds.width-margin*2)),maxHeight=Math.max(0,bounds.height-margin*2),height=Math.min(size.height,maxHeight);
  const left=Math.max(bounds.left+margin,Math.min(anchor.right-width,bounds.left+bounds.width-margin-width));
  const candidate=anchor.bottom+6+height<=bounds.top+bounds.height-margin?anchor.bottom+6:anchor.top-height-6;
  return {left,top:Math.max(bounds.top+margin,Math.min(candidate,bounds.top+bounds.height-margin-height)),width,maxHeight};
}

export function ReaderExportMenu({paperId}){
  const portalHost=readerPortalHost();
  const download=useControlledDownload(paperId);
  const [open,setOpen]=useState(false),[position,setPosition]=useState(null),[annotatedReview,setAnnotatedReview]=useState(false);
  const root=useRef(null),trigger=useRef(null),popup=useRef(null),pendingFocus=useRef(null),menuId=useId();
  function close(restore=true){setOpen(false);setPosition(null);pendingFocus.current=null;if(restore)trigger.current?.focus({preventScroll:true});}
  function show(focus=null){pendingFocus.current=focus;setPosition(null);setOpen(true);}
  function focusItem(item){item?.focus({preventScroll:true});item?.scrollIntoView?.({block:'nearest',inline:'nearest'});}
  function preserveSelection(event){if(event.button===0)event.preventDefault();}
  useEffect(()=>{close(false);setAnnotatedReview(false);},[paperId]);
  useLayoutEffect(()=>{
    if(!open)return;
    const place=()=>{
      if(!trigger.current||!popup.current)return;const viewport=window.visualViewport;
      setPosition(readerExportMenuPosition(trigger.current.getBoundingClientRect(),{left:viewport?.offsetLeft||0,top:viewport?.offsetTop||0,width:viewport?.width||window.innerWidth,height:viewport?.height||window.innerHeight},popup.current.getBoundingClientRect()));
    };
    place();window.addEventListener('resize',place);window.addEventListener('scroll',place,true);window.visualViewport?.addEventListener('resize',place);window.visualViewport?.addEventListener('scroll',place);
    return()=>{window.removeEventListener('resize',place);window.removeEventListener('scroll',place,true);window.visualViewport?.removeEventListener('resize',place);window.visualViewport?.removeEventListener('scroll',place);};
  },[open]);
  useLayoutEffect(()=>{
    if(!open||!position||!pendingFocus.current)return;
    const items=[...popup.current.querySelectorAll('[role="menuitem"]')],item=pendingFocus.current==='last'?items.at(-1):items[0];pendingFocus.current=null;focusItem(item);
  },[open,position]);
  useEffect(()=>{
    if(!open)return;
    const outside=event=>{if(!root.current?.contains(event.target)&&!popup.current?.contains(event.target))close();};
    const escape=event=>{if(event.key!=='Escape'||event.isComposing||event.defaultPrevented)return;event.preventDefault();event.stopImmediatePropagation();close();};
    document.addEventListener('pointerdown',outside,true);window.addEventListener('keydown',escape,true);
    return()=>{document.removeEventListener('pointerdown',outside,true);window.removeEventListener('keydown',escape,true);};
  },[open]);
  function menuKeys(event){
    if(event.isComposing||event.defaultPrevented)return;
    if(event.key==='Escape'||event.key==='Tab'){event.preventDefault();event.stopPropagation();close();return;}
    if(!['ArrowUp','ArrowDown','Home','End'].includes(event.key))return;
    event.preventDefault();event.stopPropagation();const items=[...popup.current.querySelectorAll('[role="menuitem"]')],at=items.indexOf(document.activeElement);
    const next=event.key==='Home'?0:event.key==='End'?items.length-1:at<0?(event.key==='ArrowDown'?0:items.length-1):(at+(event.key==='ArrowDown'?1:-1)+items.length)%items.length;focusItem(items[next]);
  }
  return <div ref={root} className="reader-export-menu" data-reader-export-menu-open={open?'true':undefined}>
    {/* Icon only (PD-RDR-002): the hint shows 导出 / Export on hover and focus; a click only opens the menu below. */}
    <ActionHint label="导出" placement="below"><button ref={trigger} type="button" className="icon-btn reader-export-trigger" aria-label={tr('导出')} aria-haspopup="menu" aria-expanded={open} aria-controls={open?menuId:undefined}
      onPointerDown={preserveSelection} onClick={event=>open?close():show(event.detail===0?'first':null)} onKeyDown={event=>{if(event.isComposing)return;if(event.key==='ArrowUp'||event.key==='ArrowDown'){event.preventDefault();event.stopPropagation();show(event.key==='ArrowUp'?'last':'first');}}}>
      <Download size={17} aria-hidden="true"/>
    </button></ActionHint>
    {open&&createPortal(<div ref={popup} id={menuId} role="menu" aria-label={tr('导出')} className="reader-export-popup" data-reader-export-menu-open="true" onPointerDown={preserveSelection} onKeyDown={menuKeys} style={position?{...position,visibility:'visible'}:{left:0,top:0,width:210,visibility:'hidden'}}>
      {formats.map(([key,label])=>key==='pdf'
        // The annotated copy first lists simplified/unwritten notes (PD-EXP-001), then offers the download.
        ?<button key={key} type="button" role="menuitem" tabIndex={-1} onClick={()=>{close();setAnnotatedReview(true);}}>{tr(label)}…</button>
        :<a key={key} role="menuitem" tabIndex={-1} href={`/api/papers/${paperId}/export/${key}`} onClick={event=>{event.preventDefault();close();download.run(`/api/papers/${paperId}/export/${key}`,exportFiles[key]);}} onAuxClick={event=>{if(event.button===1){event.preventDefault();close();download.run(`/api/papers/${paperId}/export/${key}`,exportFiles[key]);}}}>{tr(label)}</a>)}
    </div>,portalHost)}
    {annotatedReview&&<AnnotatedPdfExport paperId={paperId} onClose={()=>setAnnotatedReview(false)}/>}
    <DownloadStatus {...download}/>
  </div>;
}
