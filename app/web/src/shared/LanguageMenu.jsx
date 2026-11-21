// Left-bar interface-language entry (PD-GEN-002 r2): an icon under "All notes" opens a two-item menu.
// It uses the same browser preference and switch as Settings > General; nothing else is saved or reloaded.
import React,{useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Languages,Check} from 'lucide-react';
import {ActionHint} from './ActionHint';
import {tr,setLanguage,useLanguage} from './i18n';

export const LANGUAGES=[['en','English'],['zh','简体中文']];

export function LanguageMenu(){
  const language=useLanguage(),[open,setOpen]=useState(false),[position,setPosition]=useState(null),[notice,setNotice]=useState('');
  const button=useRef(null),menu=useRef(null),id=useId();
  function close(restore=true){setOpen(false);setPosition(null);setNotice('');if(restore)requestAnimationFrame(()=>button.current?.focus({preventScroll:true}));}
  function choose(value){
    if(value===language){close();return;}
    const result=setLanguage(value);
    if(result.stored)close();else setNotice('本次已切换；浏览器未允许保存，下次打开可能恢复默认语言。');
  }
  useLayoutEffect(()=>{
    if(!open)return;
    const place=()=>{if(!button.current||!menu.current)return;const r=button.current.getBoundingClientRect(),size=menu.current.getBoundingClientRect();
      setPosition({left:Math.max(8,Math.min(r.right+6,window.innerWidth-size.width-8)),top:Math.max(8,Math.min(r.top,window.innerHeight-size.height-8))});};
    place();window.addEventListener('resize',place);return()=>window.removeEventListener('resize',place);
  },[open,notice]);
  useEffect(()=>{if(open&&position){const items=[...menu.current.querySelectorAll('[role="menuitemradio"]')];(items.find(item=>item.getAttribute('aria-checked')==='true')||items[0])?.focus({preventScroll:true});}},[open,!!position]);
  useEffect(()=>{
    if(!open)return;
    const outside=event=>{if(!button.current?.contains(event.target)&&!menu.current?.contains(event.target))close(false);};
    document.addEventListener('pointerdown',outside,true);return()=>document.removeEventListener('pointerdown',outside,true);
  },[open]);
  function keys(event){
    if(event.key==='Escape'&&!event.isComposing){event.preventDefault();event.stopPropagation();close();return;}
    if(event.key==='Tab'){close();return;}
    if(!['ArrowUp','ArrowDown','Home','End'].includes(event.key))return;
    event.preventDefault();event.stopPropagation();
    const items=[...menu.current.querySelectorAll('[role="menuitemradio"]')],at=items.indexOf(document.activeElement);
    const next=event.key==='Home'?0:event.key==='End'?items.length-1:(at+(event.key==='ArrowDown'?1:-1)+items.length)%items.length;items[next]?.focus();
  }
  return <>
    <ActionHint label={tr('界面语言')} placement="below"><button ref={button} type="button" className={'library-navigation-button library-language-button'+(open?' open':'')} aria-label={tr('界面语言')} aria-haspopup="menu" aria-expanded={open} aria-controls={open?id:undefined}
      onClick={()=>open?close():setOpen(true)} onKeyDown={event=>{if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();setOpen(true);}}}><Languages size={18}/></button></ActionHint>
    {open&&createPortal(<div ref={menu} id={id} role="menu" aria-label={tr('界面语言')} className="library-aux-menu library-language-menu" onKeyDown={keys} style={position?{left:position.left,top:position.top,visibility:'visible'}:{left:0,top:0,visibility:'hidden'}}>
      {LANGUAGES.map(([value,label])=><button key={value} type="button" role="menuitemradio" aria-checked={language===value} lang={value==='zh'?'zh-CN':'en'} onClick={()=>choose(value)}>{language===value?<Check size={16} aria-hidden="true"/>:<span className="library-language-spacer"/>}{label}</button>)}
      {notice&&<p className="library-language-notice" role="status">{tr(notice)}</p>}
    </div>,document.body)}
  </>;
}
