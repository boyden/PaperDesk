import {readerPortalHost} from '../shared/readerPortal';
import React,{useEffect,useId,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Check,ChevronDown} from 'lucide-react';
import {tr} from '../shared/i18n';
import {ActionHint} from '../shared/ActionHint.jsx';
import {dictionaryChoices,dictionaryChoice,dictionaryFocus,dictionaryMenuPosition} from './dictionaryMenuModel.js';
import './dictionary-menu.css';

// Compact source menu (PD-STC-002/006): readable names, the current tick and unavailable reasons; whether a dictionary
// is local or online is shown in the service settings, not on each row.
export function DictionaryMenu({engines,selected,onSelect,disabled=false,disabledReason='',label='选择词典'}){
  const portalHost=readerPortalHost();
  const choices=useMemo(()=>dictionaryChoices(engines),[engines]),current=choices.find(item=>item.id===selected);
  const [open,setOpen]=useState(false),[position,setPosition]=useState(null),[focused,setFocused]=useState(null);
  const root=useRef(null),trigger=useRef(null),popup=useRef(null),items=useRef(new Map()),initialFocus=useRef('current');
  const menuId=useId(),blocked=disabled;
  const menuBlocked=blocked||!choices.length;
  const blockReason=disabled?(disabledReason||tr('当前操作暂不可用')):!choices.length?tr('暂无可用词典'):'';
  const sourceName=current?tr(current.name):tr(label),sourceLabel=tr(label)+' · '+sourceName;

  function focusItem(id){if(!id)return;setFocused(id);items.current.get(id)?.focus({preventScroll:true});}
  function close(restore=false){setOpen(false);setPosition(null);if(restore)trigger.current?.focus({preventScroll:true});}
  function show(where='current'){if(blocked)return;initialFocus.current=where;setOpen(true);}
  function toggle(){if(open)close(true);else show();}
  function stopPointer(event){event.stopPropagation();}
  function keepSelection(event){event.preventDefault();event.stopPropagation();}

  useLayoutEffect(()=>{
    if(!open)return;
    const update=()=>{
      if(!trigger.current||!popup.current)return;
      if(trigger.current.closest('[aria-hidden="true"]')){close();return;}
      const v=window.visualViewport,anchor=trigger.current.getBoundingClientRect(),size=popup.current.getBoundingClientRect();
      const bounds={left:v?.offsetLeft||0,top:v?.offsetTop||0,width:v?.width||window.innerWidth,height:v?.height||window.innerHeight};
      setPosition(dictionaryMenuPosition(anchor,bounds,size));
    };
    update();
    const wanted=initialFocus.current==='last'?choices[choices.length-1]?.id:choices.find(item=>item.id===selected)?.id||choices[0]?.id;
    focusItem(wanted);
    const surface=root.current?.closest('[aria-hidden]'),observer=surface?new MutationObserver(update):null;
    if(surface)observer.observe(surface,{attributes:true,attributeFilter:['aria-hidden','style']});
    window.addEventListener('resize',update);window.addEventListener('scroll',update,true);
    window.visualViewport?.addEventListener('resize',update);window.visualViewport?.addEventListener('scroll',update);
    return()=>{observer?.disconnect();window.removeEventListener('resize',update);window.removeEventListener('scroll',update,true);window.visualViewport?.removeEventListener('resize',update);window.visualViewport?.removeEventListener('scroll',update);};
  },[open,choices,selected]);

  useEffect(()=>{if(blocked&&open)close();},[blocked,open]);
  useEffect(()=>{
    if(!open)return;
    const outside=event=>{if(!root.current?.contains(event.target)&&!popup.current?.contains(event.target))close();};
    const escape=event=>{if(event.key==='Escape'&&!event.isComposing){event.preventDefault();event.stopPropagation();close(true);}};
    document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',escape);
    return()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',escape);};
  },[open]);

  function triggerKey(event){
    if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();event.stopPropagation();show(event.key==='ArrowUp'?'last':'current');}
    else if(event.key==='Escape'&&open){event.preventDefault();event.stopPropagation();close(true);}
  }
  function menuKey(event){
    if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){event.preventDefault();event.stopPropagation();focusItem(dictionaryFocus(choices,focused,event.key));}
    else if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close(true);}
    else if(event.key==='Tab'){close(true);event.stopPropagation();}
  }
  function choose(id){
    if(blocked)return;
    const choice=dictionaryChoice(choices,selected,id);
    if(!choices.find(item=>item.id===id)?.available)return;
    close(true);
    if(choice)onSelect?.(choice);
  }
  const menu=open&&createPortal(<div ref={popup} id={menuId} role="menu" aria-label={tr(label)} className="dictionary-menu-popup" data-dictionary-menu-open="true" onPointerDown={stopPointer} onMouseDown={keepSelection} onClick={stopPointer} onKeyDown={menuKey} style={position?{...position,visibility:'visible'}:{left:0,top:0,visibility:'hidden'}}>
    {choices.length?choices.map(item=><button ref={node=>{if(node)items.current.set(item.id,node);else items.current.delete(item.id);}} type="button" role="menuitemradio" key={item.id} aria-checked={selected===item.id} aria-disabled={!item.available} tabIndex={focused===item.id?0:-1} onFocus={()=>setFocused(item.id)} onClick={()=>choose(item.id)} className="dictionary-menu-option" title={item.disabled_reason?tr(item.disabled_reason):undefined}>
      <span className="dictionary-menu-check" aria-hidden="true">{selected===item.id&&<Check size={14}/>}</span><span className="dictionary-menu-copy"><span className="dictionary-menu-name">{tr(item.name)}</span>{!item.available&&<small>{tr(item.disabled_reason)}</small>}</span>
    </button>):<p className="dictionary-menu-empty">{tr('暂无可用词典')}</p>}
  </div>,portalHost);
  return <span ref={root} className="dictionary-menu dictionary-menu-source" data-dictionary-menu-open={open?'true':undefined} onPointerDown={stopPointer} onMouseDown={keepSelection} onClick={stopPointer}>
    <ActionHint label={sourceName} disabled={menuBlocked} reason={blockReason}><button ref={trigger} type="button" className="dictionary-menu-source-button" disabled={menuBlocked} aria-label={sourceLabel} aria-haspopup="menu" aria-expanded={open} aria-controls={open?menuId:undefined} onClick={toggle} onKeyDown={triggerKey}><span>{sourceName}</span><ChevronDown size={13} aria-hidden="true"/></button></ActionHint>
    {menu}
  </span>;
}
