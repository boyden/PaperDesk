import React,{useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {X} from 'lucide-react';
import {tr} from '../shared/i18n';
import './paper-tags.css';

export function paperTagsPosition(anchor,bounds,size={}){
  const width=Math.min(size.width||280,Math.max(0,bounds.width-16)),height=Math.min(size.height||240,Math.max(0,bounds.height-16));
  const left=Math.max(bounds.left+8,Math.min(anchor.left,bounds.left+bounds.width-width-8));
  const below=anchor.bottom+6,above=anchor.top-height-6,top=Math.max(bounds.top+8,Math.min(below+height<=bounds.top+bounds.height-8?below:above,bounds.top+bounds.height-height-8));
  return {left,top,width,maxHeight:Math.max(0,bounds.height-16)};
}

export function PaperTagsPopup({tags,onTag,onClose,popupRef,id,position,onKeyDown}){
  return <section id={id} ref={popupRef} className="paper-tags-popup" role="dialog" aria-modal="false" aria-label={tr('全部标签')} data-paper-tags-open="true" style={position?{...position,visibility:'visible'}:{left:0,top:0,visibility:'hidden'}} onKeyDown={onKeyDown} onPointerDown={event=>event.stopPropagation()} onClick={event=>event.stopPropagation()} onDragStart={event=>{event.preventDefault();event.stopPropagation();}}><header><strong>{tr('全部标签')}</strong><button type="button" className="icon-btn" aria-label={tr('关闭标签列表')} onClick={onClose}><X size={15}/></button></header><div>{tags.map(tag=><button key={tag} type="button" className="tag" title={tr('按此标签筛选')} onClick={()=>onTag(tag)}>{tag}</button>)}</div></section>;
}

export function PaperTags({tags=[],onTag}){
  const [open,setOpen]=useState(false),[position,setPosition]=useState(null),trigger=useRef(null),popup=useRef(null),id=useId();
  function close(restore=false){setOpen(false);setPosition(null);if(restore&&trigger.current?.isConnected)trigger.current.focus({preventScroll:true});}
  function choose(tag){close(true);onTag?.(tag);}
  useLayoutEffect(()=>{
    if(!open)return;
    const update=()=>{if(!trigger.current||!popup.current)return;if(!trigger.current.getClientRects().length){close();return;}const v=window.visualViewport;setPosition(paperTagsPosition(trigger.current.getBoundingClientRect(),{left:v?.offsetLeft||0,top:v?.offsetTop||0,width:v?.width||window.innerWidth,height:v?.height||window.innerHeight},popup.current.getBoundingClientRect()));};
    update();popup.current?.querySelector('.tag')?.focus({preventScroll:true});
    const observer=new ResizeObserver(update);observer.observe(trigger.current);observer.observe(popup.current);const table=trigger.current.closest('.paper-table-wrap');if(table)observer.observe(table);
    window.addEventListener('resize',update);window.addEventListener('scroll',update,true);window.visualViewport?.addEventListener('resize',update);window.visualViewport?.addEventListener('scroll',update);
    return()=>{observer.disconnect();window.removeEventListener('resize',update);window.removeEventListener('scroll',update,true);window.visualViewport?.removeEventListener('resize',update);window.visualViewport?.removeEventListener('scroll',update);};
  },[open,tags]);
  useEffect(()=>{
    if(!open)return;
    const outside=event=>{if(!trigger.current?.contains(event.target)&&!popup.current?.contains(event.target))close();};
    const escape=event=>{if(event.key==='Escape'&&!event.isComposing){event.preventDefault();event.stopPropagation();close(true);}};
    document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',escape,true);
    return()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',escape,true);};
  },[open]);
  useEffect(()=>{if(tags.length<=2&&open)close();},[tags.length,open]);
  function keys(event){
    if(event.isComposing)return;
    const controls=[...popup.current.querySelectorAll('button')],at=controls.indexOf(document.activeElement);
    if(event.key==='Tab'){if(event.shiftKey&&at===0||!event.shiftKey&&at===controls.length-1)close(true);event.stopPropagation();return;}
    if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;event.preventDefault();event.stopPropagation();const next=event.key==='Home'?0:event.key==='End'?controls.length-1:(at+(event.key==='ArrowUp'?-1:1)+controls.length)%controls.length;controls[next]?.focus();
  }
  return <span className="paper-tags-inline">{tags.slice(0,2).map(tag=><button key={tag} type="button" className="tag" title={tr('按此标签筛选')+' · '+tag} onClick={event=>{event.stopPropagation();onTag?.(tag);}}>{tag}</button>)}{tags.length>2&&<button ref={trigger} type="button" className="pt-tags-more" aria-label={tr`查看全部 ${tags.length} 个标签`} aria-haspopup="dialog" aria-expanded={open} aria-controls={open?id:undefined} onClick={event=>{event.stopPropagation();setOpen(value=>!value);}} onKeyDown={event=>{if(event.key==='ArrowDown'){event.preventDefault();event.stopPropagation();setOpen(true);}}}>+{tags.length-2}</button>}{open&&createPortal(<PaperTagsPopup tags={tags} onTag={choose} onClose={()=>close(true)} popupRef={popup} id={id} position={position} onKeyDown={keys}/>,document.body)}</span>;
}
