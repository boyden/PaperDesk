// PD-AI-001 模型选择 (HOF-20261121-011 r1-r5): lower-left of the AI input box, the short model name and an arrow
// (e.g. "DeepSeek", shown in full, no "current model" label). The menu opens below the button when there is room and
// lists the configured, usable models one line each (the model's short name, a check on the current one). r5: neither
// the button nor an option shows a hover/focus hint with the service, model id or address; the full identity is read
// in the model settings, which "管理模型…" opens. Only a real problem (missing key or window, a load failure) is
// explained. Choosing applies to this reader's next questions only and sends no request.
// PD-NET-003 推理强度 (HOF-20261122-018/019): the button reads "模型 · 强度" (e.g. "GPT-6.1 Terra · Medium"); the same
// menu lists the models, then one compact row with the levels the shown model documents. Picking a model with levels
// keeps the menu open for the row; picking a level closes it. A model without a level control shows no row. No
// explanatory text.
// HOF-20261123-003: the row has no "默认"/"Default" item, only the model's explicit levels ("不推理"/"No reasoning" is
// one of them where the model documents it). A model asked at the service default (a stored empty or unknown level:
// nothing is sent) shows no level checked and the button shows the model name alone; a level is sent only after the
// reader picks it. The model settings keep their own "服务默认" choice.
import React,{useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {AlertCircle,Check,ChevronDown} from 'lucide-react';
import {ActionHint} from '../shared/ActionHint';
import {readerPortalHost} from '../shared/readerPortal';
import {tr} from '../shared/i18n';
import {MODEL_SETTINGS_PATH,chooseEffort,chooseModelEntry,currentEffort,currentModel,effortLabel,modelMenuLabel,modelShortName} from './aiModelChoice.js';
import './ai-chat.css';

/** Where the menu goes (PD-AI-001 模型菜单, HOF-20261121-011 r4): below the trigger when it fits, else above when that
 *  fits, else on the side with more room with a max height so the menu scrolls and every item, "管理模型…" included,
 *  stays reachable; always inside the viewport. */
export function modelMenuPosition(anchor,size,viewport){
  const margin=8,gap=4,width=Math.min(size.width,viewport.width-margin*2);
  const left=Math.max(margin,Math.min(anchor.left,viewport.width-margin-width));
  const spaceBelow=viewport.height-margin-(anchor.bottom+gap),spaceAbove=anchor.top-gap-margin;
  if(size.height<=spaceBelow)return {left,top:anchor.bottom+gap,maxWidth:viewport.width-margin*2,maxHeight:null};
  if(size.height<=spaceAbove)return {left,top:anchor.top-gap-size.height,maxWidth:viewport.width-margin*2,maxHeight:null};
  const below=spaceBelow>=spaceAbove,maxHeight=Math.max(64,below?spaceBelow:spaceAbove);
  return {left,top:below?anchor.bottom+gap:Math.max(margin,anchor.top-gap-maxHeight),maxWidth:viewport.width-margin*2,maxHeight};
}

export function AiModelPicker({entries=[],choice=null,onChoose,loading=false,loadError='',onReload,disabled=false}){
  const portalHost=readerPortalHost();
  const [open,setOpen]=useState(false),[position,setPosition]=useState(null);
  const button=useRef(null),menu=useRef(null),id=useId();
  const current=currentModel(entries,choice),short=current?modelMenuLabel(current,choice):'';
  const levels=current?.available&&current.efforts?.length?current.efforts:[],level=currentEffort(current,choice);
  // Only a problem is explained; a usable model needs no hint (r5).
  const problem=current?(current.available?'':tr(current.reason)):(loadError||tr('正在读取模型…'));
  function close(restore=true){setOpen(false);setPosition(null);if(restore)requestAnimationFrame(()=>button.current?.focus({preventScroll:true}));}
  function choose(entry){if(!entry.available)return;onChoose?.(chooseModelEntry(choice,entry));if(!entry.efforts?.length)close();}
  function chooseLevel(effort){if(!current)return;onChoose?.(chooseEffort(choice,current,effort));close();}
  useLayoutEffect(()=>{
    if(!open)return;
    const place=()=>{if(!button.current||!menu.current)return;const r=button.current.getBoundingClientRect(),s=menu.current.getBoundingClientRect();
      setPosition(modelMenuPosition(r,{width:s.width,height:s.height},{width:window.innerWidth,height:window.innerHeight}));};
    place();window.addEventListener('resize',place);return()=>window.removeEventListener('resize',place);
  },[open,entries.length,loadError,levels.length]);
  useEffect(()=>{if(open&&position){const items=[...menu.current.querySelectorAll('[role^="menuitem"]:not([disabled])')];(items.find(item=>item.getAttribute('aria-checked')==='true')||items[0])?.focus({preventScroll:true});}},[open,!!position]);
  useEffect(()=>{
    if(!open)return;
    const outside=event=>{if(!button.current?.contains(event.target)&&!menu.current?.contains(event.target))close(false);};
    const escape=event=>{if(event.key!=='Escape'||event.isComposing)return;event.preventDefault();event.stopPropagation();close();};
    document.addEventListener('pointerdown',outside,true);window.addEventListener('keydown',escape,true);
    return()=>{document.removeEventListener('pointerdown',outside,true);window.removeEventListener('keydown',escape,true);};
  },[open]);
  function keys(event){
    if(event.key==='Tab'){close(false);return;}
    if(!['ArrowUp','ArrowDown','Home','End'].includes(event.key))return;
    event.preventDefault();event.stopPropagation();
    const items=[...menu.current.querySelectorAll('[role^="menuitem"]:not([disabled])')],at=items.indexOf(document.activeElement);
    const next=event.key==='Home'?0:event.key==='End'?items.length-1:(at+(event.key==='ArrowDown'?1:-1)+items.length)%items.length;items[next]?.focus();
  }
  return <>
    {(trigger=>problem?<ActionHint label={problem}>{trigger}</ActionHint>:trigger)(<button ref={button} type="button" className={'ai-model-trigger'+(current&&!current.available?' unavailable':'')} disabled={disabled}
      aria-label={current?(problem?tr`选择模型：${short}（${problem}）`:tr`选择模型：${short}`):tr('选择模型')} aria-haspopup="menu" aria-expanded={open} aria-controls={open?id:undefined}
      onClick={()=>open?close():setOpen(true)} onKeyDown={event=>{if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();setOpen(true);}}}>
      {current&&!current.available&&<AlertCircle size={12} aria-hidden="true"/>}<span className="ai-model-name">{short||'…'}</span><ChevronDown size={12} aria-hidden="true"/></button>)}
    {open&&createPortal(<div ref={menu} id={id} role="menu" aria-label={tr('选择模型')} className="ai-model-menu" onKeyDown={keys}
      style={position?{left:position.left,top:position.top,maxWidth:position.maxWidth,...(position.maxHeight?{maxHeight:position.maxHeight}:{}),visibility:'visible'}:{left:0,top:0,visibility:'hidden'}}>
      {current&&!current.available&&<p className="ai-model-status" role="status">{problem}</p>}
      {!entries.length&&<p className="ai-model-status" role={loadError?'alert':'status'}>{loadError||tr(loading?'正在读取模型…':'还没有可用的模型')}{loadError&&onReload&&<button type="button" className="btn small" onClick={onReload}>{tr('重试')}</button>}</p>}
      {entries.map(entry=>{const checked=!!current&&entry.provider===current.provider&&entry.model===current.model,name=modelShortName(entry);
        // The accessible name is the visible one line; an unusable entry adds its reason. No hover/focus hint (r5).
        return <button key={entry.provider+'\u0000'+entry.model} type="button" role="menuitemradio" aria-checked={checked} disabled={!entry.available} aria-label={entry.available?name:name+'（'+tr(entry.reason)+'）'} onClick={()=>choose(entry)}>
          {checked?<Check size={14} aria-hidden="true"/>:<span className="ai-model-check-spacer"/>}
          <span className="ai-model-item">{name}</span>{!entry.available&&<AlertCircle size={12} className="ai-model-reason" aria-hidden="true"/>}</button>;})}
      {levels.length>0&&<div role="group" aria-label={tr('推理强度')} className="ai-effort-row">{levels.map(effort=>
        <button key={effort} type="button" role="menuitemradio" aria-checked={effort===level} className={effort===level?'active':''} onClick={()=>chooseLevel(effort)}>{effortLabel(effort)}</button>)}</div>}
      <a role="menuitem" className="ai-model-settings" href={MODEL_SETTINGS_PATH} target="_blank" rel="noopener noreferrer" onClick={()=>close(false)}>{tr('管理模型…')}</a>
    </div>,portalHost)}
  </>;
}
