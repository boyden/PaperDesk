// PD-AI-001 模型选择 (HOF-20261121-011 r1-r3): lower-left of the AI input box, the short model name and an arrow
// (e.g. "DeepSeek", shown in full, no "current model" label). The menu lists the configured, usable models with
// their full identity and links to the AI model settings. Choosing applies to this reader's next questions only
// and sends no request.
import React,{useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {AlertCircle,Check,ChevronDown} from 'lucide-react';
import {ActionHint} from '../shared/ActionHint';
import {tr} from '../shared/i18n';
import {MODEL_SETTINGS_PATH,currentModel,modelIdentity,modelShortName} from './aiModelChoice.js';
import './ai-chat.css';

/** Where the menu goes: above the trigger (the input box sits at the bottom of the panel), else below; kept on screen. */
export function modelMenuPosition(anchor,size,viewport){
  const margin=8,width=Math.min(size.width,viewport.width-margin*2);
  const left=Math.max(margin,Math.min(anchor.left,viewport.width-margin-width));
  const above=anchor.top-size.height-4,below=anchor.bottom+4;
  const top=above>=margin?above:Math.min(below,Math.max(margin,viewport.height-margin-size.height));
  return {left,top,maxWidth:viewport.width-margin*2};
}

export function AiModelPicker({entries=[],choice=null,onChoose,loading=false,loadError='',onReload,disabled=false}){
  const [open,setOpen]=useState(false),[position,setPosition]=useState(null);
  const button=useRef(null),menu=useRef(null),id=useId();
  const current=currentModel(entries,choice),short=current?modelShortName(current):'',identity=modelIdentity(current);
  const hint=current?[identity,current.available?'':tr(current.reason)].filter(Boolean).join(' · '):(loadError||tr('正在读取模型…'));
  function close(restore=true){setOpen(false);setPosition(null);if(restore)requestAnimationFrame(()=>button.current?.focus({preventScroll:true}));}
  function choose(entry){if(!entry.available)return;onChoose?.(entry.default?null:{provider:entry.provider,model:entry.model});close();}
  useLayoutEffect(()=>{
    if(!open)return;
    const place=()=>{if(!button.current||!menu.current)return;const r=button.current.getBoundingClientRect(),s=menu.current.getBoundingClientRect();
      setPosition(modelMenuPosition(r,{width:s.width,height:s.height},{width:window.innerWidth,height:window.innerHeight}));};
    place();window.addEventListener('resize',place);return()=>window.removeEventListener('resize',place);
  },[open,entries.length,loadError]);
  useEffect(()=>{if(open&&position){const items=[...menu.current.querySelectorAll('[role^="menuitem"]:not([disabled])')];(items.find(item=>item.getAttribute('aria-checked')==='true')||items[0])?.focus({preventScroll:true});}},[open,!!position]);
  useEffect(()=>{
    if(!open)return;
    const outside=event=>{if(!button.current?.contains(event.target)&&!menu.current?.contains(event.target))close(false);};
    document.addEventListener('pointerdown',outside,true);return()=>document.removeEventListener('pointerdown',outside,true);
  },[open]);
  function keys(event){
    if(event.key==='Escape'&&!event.isComposing){event.preventDefault();event.stopPropagation();close();return;}
    if(event.key==='Tab'){close(false);return;}
    if(!['ArrowUp','ArrowDown','Home','End'].includes(event.key))return;
    event.preventDefault();event.stopPropagation();
    const items=[...menu.current.querySelectorAll('[role^="menuitem"]:not([disabled])')],at=items.indexOf(document.activeElement);
    const next=event.key==='Home'?0:event.key==='End'?items.length-1:(at+(event.key==='ArrowDown'?1:-1)+items.length)%items.length;items[next]?.focus();
  }
  return <>
    <ActionHint label={hint}><button ref={button} type="button" className={'ai-model-trigger'+(current&&!current.available?' unavailable':'')} disabled={disabled}
      aria-label={current?tr`选择模型：${short}（${hint}）`:tr('选择模型')} aria-haspopup="menu" aria-expanded={open} aria-controls={open?id:undefined}
      onClick={()=>open?close():setOpen(true)} onKeyDown={event=>{if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();setOpen(true);}}}>
      {current&&!current.available&&<AlertCircle size={12} aria-hidden="true"/>}<span className="ai-model-name">{short||'…'}</span><ChevronDown size={12} aria-hidden="true"/></button></ActionHint>
    {open&&createPortal(<div ref={menu} id={id} role="menu" aria-label={tr('选择模型')} className="ai-model-menu" onKeyDown={keys}
      style={position?{left:position.left,top:position.top,maxWidth:position.maxWidth,visibility:'visible'}:{left:0,top:0,visibility:'hidden'}}>
      {!entries.length&&<p className="ai-model-status" role={loadError?'alert':'status'}>{loadError||tr(loading?'正在读取模型…':'还没有可用的模型')}{loadError&&onReload&&<button type="button" className="btn small" onClick={onReload}>{tr('重试')}</button>}</p>}
      {entries.map(entry=>{const checked=!!current&&entry.provider===current.provider&&entry.model===current.model;
        return <button key={entry.provider+'\u0000'+entry.model} type="button" role="menuitemradio" aria-checked={checked} disabled={!entry.available} title={modelIdentity(entry)} onClick={()=>choose(entry)}>
          {checked?<Check size={14} aria-hidden="true"/>:<span className="ai-model-check-spacer"/>}
          <span className="ai-model-item"><strong>{modelShortName(entry)}</strong><small>{modelIdentity(entry)}</small>{!entry.available&&<small className="ai-model-reason">{tr(entry.reason)}</small>}</span></button>;})}
      <a role="menuitem" className="ai-model-settings" href={MODEL_SETTINGS_PATH} target="_blank" rel="noopener noreferrer" onClick={()=>close(false)}>{tr('管理模型…')}</a>
    </div>,document.body)}
  </>;
}
