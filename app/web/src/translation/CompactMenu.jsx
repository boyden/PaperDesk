import {readerPortalHost} from '../shared/readerPortal';
import React,{useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Check,ChevronDown} from 'lucide-react';
import {compactMenuChoice,compactMenuFocusAfterOutside,compactMenuKey,compactMenuPosition} from './compactMenuModel.js';
import './dictionary-menu.css';

// PD-AI-007: the translation panel's scope and engine menus. Same popup, rows and tick as the dictionary source menu
// (dictionary-menu.css); the menu floats beside its trigger (never pushes the sidebar), is as wide as its names, and
// choosing only reports the id. Items: {id, name, available, reason, type?: 'command'} with name/reason already translated.
export function CompactMenuItems({items,selected,focused,onChoose,onFocusItem,register}){
  return items.map(item=><button ref={register?node=>register(item.id,node):undefined} type="button" role={item.type==='command'?"menuitem":"menuitemradio"} key={item.id} aria-checked={item.type==='command'?undefined:selected===item.id} aria-disabled={item.available===false} tabIndex={focused===item.id?0:-1} onFocus={()=>onFocusItem?.(item.id)} onClick={()=>onChoose?.(item.id)} className={'dictionary-menu-option'+(item.type==='command'?' compact-menu-command':'')} title={item.available===false&&item.reason?item.reason:item.name}>
    <span className="dictionary-menu-check" aria-hidden="true">{item.type!=='command'&&selected===item.id&&<Check size={14}/>}</span><span className="dictionary-menu-copy"><span className="dictionary-menu-name">{item.name}</span>{item.available===false&&item.reason&&<small>{item.reason}</small>}</span>
  </button>);
}

export function CompactMenu({items,selected,onSelect,menuLabel,className,label,title,disabled=false,children}){
  const portalHost=readerPortalHost();
  const [open,setOpen]=useState(false),[position,setPosition]=useState(null),[focused,setFocused]=useState(null);
  const trigger=useRef(null),popup=useRef(null),nodes=useRef(new Map()),initial=useRef('current'),menuId=useId();
  const latest=useRef({items,selected});latest.current={items,selected};
  function focusItem(id){if(id==null)return;setFocused(id);nodes.current.get(id)?.focus({preventScroll:true});}
  function close(restore=false){setOpen(false);setPosition(null);if(restore)trigger.current?.focus({preventScroll:true});}
  function show(where='current'){if(disabled||!items.length)return;initial.current=where;setOpen(true);}

  useLayoutEffect(()=>{
    if(!open)return;
    const update=()=>{
      const anchor=trigger.current,menu=popup.current;if(!anchor||!menu)return;
      if(!anchor.isConnected||!anchor.getClientRects().length||anchor.closest('[aria-hidden="true"]')){close();return;}
      const v=window.visualViewport,bounds={left:v?.offsetLeft||0,top:v?.offsetTop||0,width:v?.width||window.innerWidth,height:v?.height||window.innerHeight};
      setPosition(compactMenuPosition(anchor.getBoundingClientRect(),bounds,menu.getBoundingClientRect()));
    };
    update();
    window.addEventListener('resize',update);window.addEventListener('scroll',update,true);
    window.visualViewport?.addEventListener('resize',update);window.visualViewport?.addEventListener('scroll',update);
    return()=>{window.removeEventListener('resize',update);window.removeEventListener('scroll',update,true);window.visualViewport?.removeEventListener('resize',update);window.visualViewport?.removeEventListener('scroll',update);};
  },[open]);
  // Focus moves in once the menu is placed: a row is not focusable while the unplaced menu is still hidden.
  const placed=Boolean(position);
  useLayoutEffect(()=>{
    if(!open||!placed)return;
    const {items:list,selected:current}=latest.current;
    focusItem(initial.current==='last'?list[list.length-1]?.id:(list.find(item=>item.id===current)||list[0])?.id);
  },[open,placed]);
  // Rows can change while open (a selection appears or ends, the page number moves): keep focus on a row that exists.
  useEffect(()=>{if(open&&!items.some(item=>item.id===focused))focusItem((items.find(item=>item.id===selected)||items[0])?.id);},[open,items.map(item=>item.id).join('\n')]);
  useEffect(()=>{if(disabled&&open)close();},[disabled,open]);
  useEffect(()=>{
    if(!open)return;
    const outside=event=>{
      if(trigger.current?.contains(event.target)||popup.current?.contains(event.target))return;
      close();setTimeout(()=>{if(compactMenuFocusAfterOutside(document.activeElement,document.body))trigger.current?.focus({preventScroll:true});},0);
    };
    // Window capture, like the reader's other menus: Esc closes this menu first and is not also taken by the selection
    // card, toolbar hints or the reader's own Esc handling (clear selection, close drawer).
    const escape=event=>{if(event.key!=='Escape'||event.isComposing||event.defaultPrevented)return;event.preventDefault();event.stopImmediatePropagation();close(true);};
    document.addEventListener('pointerdown',outside,true);window.addEventListener('keydown',escape,true);
    return()=>{document.removeEventListener('pointerdown',outside,true);window.removeEventListener('keydown',escape,true);};
  },[open]);

  function triggerKey(event){
    if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();event.stopPropagation();show(event.key==='ArrowUp'?'last':'current');}
    else if(event.key==='Escape'&&open){event.preventDefault();event.stopPropagation();close(true);}
  }
  function menuKey(event){
    const action=compactMenuKey(items,focused,event.key);if(!action)return;
    if(event.key!=='Tab')event.preventDefault();event.stopPropagation();
    if(action.close)close(action.restore);else focusItem(action.focus);
  }
  function choose(id){
    const action=compactMenuChoice(items,selected,id);if(!action.close)return;
    close(action.restore);if(action.select!==null)onSelect?.(action.select);
  }
  const menu=open&&createPortal(<div ref={popup} id={menuId} role="menu" aria-label={menuLabel} className="dictionary-menu-popup compact-menu-popup" onPointerDown={event=>event.stopPropagation()} onMouseDown={event=>event.preventDefault()} onKeyDown={menuKey} style={position?{...position,visibility:'visible'}:{left:0,top:0,visibility:'hidden'}}>
    <CompactMenuItems items={items} selected={selected} focused={focused} onChoose={choose} onFocusItem={setFocused} register={(id,node)=>{if(node)nodes.current.set(id,node);else nodes.current.delete(id);}}/>
  </div>,portalHost);
  return <>
    <button ref={trigger} type="button" className={className} aria-label={label} title={title} aria-haspopup="menu" aria-expanded={open} aria-controls={open?menuId:undefined} disabled={disabled} onClick={()=>open?close(true):show()} onKeyDown={triggerKey}>{children}<ChevronDown size={12} aria-hidden="true"/></button>
    {menu}
  </>;
}
