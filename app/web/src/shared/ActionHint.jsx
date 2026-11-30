import {readerPortalHost} from './readerPortal';
import React,{Children,cloneElement,useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {tr} from './i18n';
import './action-hint.css';

// Where a hint goes: `placement` 'above' (default) or 'below' the anchor; when that side lacks room it uses the other
// side, and the result is always clamped inside the visible bounds. The hint takes no pointer events, so it never
// blocks the control it describes.
export function actionHintPosition(anchor,bounds,size={},placement='above'){
  const margin=Math.min(8,bounds.width/2,bounds.height/2),width=Math.min(size.width||300,Math.max(0,bounds.width-margin*2));
  const maxHeight=Math.max(0,bounds.height-margin*2),height=Math.min(size.height||36,maxHeight);
  const left=Math.max(bounds.left+margin,Math.min(anchor.left+(anchor.width-width)/2,bounds.left+bounds.width-margin-width));
  const above=anchor.top-height-8,below=anchor.bottom+8;
  const fitsAbove=above>=bounds.top+margin,fitsBelow=below+height<=bounds.top+bounds.height-margin;
  const candidate=placement==='below'?(fitsBelow||!fitsAbove?below:above):(fitsAbove?above:below);
  const top=Math.max(bounds.top+margin,Math.min(candidate,bounds.top+bounds.height-margin-height));
  return {left,top,maxWidth:Math.max(0,Math.min(300,bounds.width-margin*2)),maxHeight};
}

export function ActionHint({label,reason='',disabled=false,placement='above',children}){
  const portalHost=readerPortalHost();
  const child=Children.only(children),anchor=useRef(null),tooltip=useRef(null),timer=useRef(null);
  const [open,setOpen]=useState(false),[position,setPosition]=useState(null),id=useId();
  const name=tr(label),explanation=reason?tr(reason):'',description=[name,explanation].filter(Boolean).join(' · ');
  function cancelTimer(){if(timer.current!==null){clearTimeout(timer.current);timer.current=null;}}
  function hide(){cancelTimer();setOpen(false);setPosition(null);}
  // Only pointer movement starts a hover. Mounting or moving a panel beneath a stationary pointer must not open help.
  function hover(event){if(event.buttons){hide();return;}if(event.pointerType==='touch'||open||timer.current!==null)return;timer.current=setTimeout(()=>{timer.current=null;setOpen(true);},400);}
  useEffect(()=>()=>cancelTimer(),[]);
  useEffect(()=>{
    if(!open)return;
    const escape=event=>{if(event.key!=='Escape'||event.isComposing)return;event.preventDefault();event.stopPropagation();hide();};
    document.addEventListener('keydown',escape,true);
    return()=>document.removeEventListener('keydown',escape,true);
  },[open]);
  useLayoutEffect(()=>{
    if(!open)return;
    const update=()=>{
      if(!anchor.current||!tooltip.current)return;
      if(anchor.current.closest('[aria-hidden="true"]')){hide();return;}
      const viewport=window.visualViewport;
      setPosition(actionHintPosition(anchor.current.getBoundingClientRect(),{left:viewport?.offsetLeft||0,top:viewport?.offsetTop||0,width:viewport?.width||window.innerWidth,height:viewport?.height||window.innerHeight},tooltip.current.getBoundingClientRect(),placement));
    };
    update();window.addEventListener('resize',update);window.addEventListener('scroll',update,true);
    window.visualViewport?.addEventListener('resize',update);window.visualViewport?.addEventListener('scroll',update);
    return()=>{window.removeEventListener('resize',update);window.removeEventListener('scroll',update,true);window.visualViewport?.removeEventListener('resize',update);window.visualViewport?.removeEventListener('scroll',update);};
  },[open,description]);
  const descriptionId=explanation&&!disabled?id+'-description':undefined;
  const describedBy=[child.props['aria-describedby'],descriptionId].filter(Boolean).join(' ')||undefined;
  const button=cloneElement(child,{'aria-label':child.props['aria-label']||name,title:undefined,...(disabled?{disabled:true,tabIndex:-1,'aria-hidden':true}:{'aria-describedby':describedBy})});
  return <span ref={anchor} className={'action-hint-anchor'+(disabled?' is-disabled':'')} tabIndex={disabled?0:undefined} role={disabled?'button':undefined} aria-disabled={disabled?true:undefined} aria-label={disabled?description:undefined} onPointerMove={hover} onPointerLeave={hide} onPointerDownCapture={hide} onBlur={hide} onClickCapture={hide}>
    {button}
    {descriptionId&&<span id={descriptionId} className="action-hint-description">{explanation}</span>}
    {open&&createPortal(<span ref={tooltip} role="tooltip" id={id} className="action-hint-tooltip" data-action-hint-open="true" style={position?{...position,visibility:'visible'}:{left:0,top:0,visibility:'hidden'}}>{name}{explanation&&<span className="action-hint-reason">{explanation}</span>}</span>,portalHost)}
  </span>;
}
