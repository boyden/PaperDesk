import React,{useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Library,Clock3,NotebookPen,Settings,Compass} from 'lucide-react';
import {ActionHint} from '../shared/ActionHint';
import {tr} from '../shared/i18n';
import {libraryWorkspace} from './librarySidebarModel';
import {LanguageMenu} from '../shared/LanguageMenu.jsx';

export function LibraryNavigation({view,onNavigate,active=true}){
  const [menu,setMenu]=useState(false),[position,setPosition]=useState(null),[brandFailed,setBrandFailed]=useState(false);
  const root=useRef(null),gear=useRef(null),popup=useRef(null),firstFocus=useRef(false),menuId=useId();
  const workspace=libraryWorkspace(view);
  function close(restore=false){setMenu(false);setPosition(null);if(restore)gear.current?.focus({preventScroll:true});}
  function open(){firstFocus.current=true;setPosition(null);setMenu(true);}
  function navigate(target){close();onNavigate(target);}
  useEffect(()=>{close();},[view,active]);
  useLayoutEffect(()=>{
    if(!menu||!active)return;
    const place=()=>{
      if(!gear.current||!popup.current)return;const r=gear.current.getBoundingClientRect(),v=window.visualViewport,left=v?.offsetLeft||0,top=v?.offsetTop||0,width=v?.width||window.innerWidth,height=v?.height||window.innerHeight;
      const size=popup.current.getBoundingClientRect(),w=Math.min(220,Math.max(0,width-16)),h=Math.min(size.height,Math.max(0,height-16));
      setPosition({left:Math.max(left+8,Math.min(r.right+6,left+width-w-8)),top:Math.max(top+8,Math.min(r.bottom-h,top+height-h-8)),width:w,maxHeight:Math.max(0,height-16)});
    };
    place();window.addEventListener('resize',place);window.addEventListener('scroll',place,true);window.visualViewport?.addEventListener('resize',place);window.visualViewport?.addEventListener('scroll',place);
    return()=>{window.removeEventListener('resize',place);window.removeEventListener('scroll',place,true);window.visualViewport?.removeEventListener('resize',place);window.visualViewport?.removeEventListener('scroll',place);};
  },[menu,active]);
  useLayoutEffect(()=>{if(menu&&position&&firstFocus.current){firstFocus.current=false;popup.current?.querySelector('[role="menuitem"]')?.focus({preventScroll:true});}},[menu,position]);
  useEffect(()=>{
    if(!menu)return;
    const outside=e=>{if(!root.current?.contains(e.target)&&!popup.current?.contains(e.target))close();};
    // Handle the overlay before lower document-level editor/drawer shortcuts.
    const escape=e=>{if(e.key!=='Escape'||e.isComposing||e.defaultPrevented)return;e.preventDefault();e.stopImmediatePropagation();close(true);};
    document.addEventListener('pointerdown',outside,true);window.addEventListener('keydown',escape,true);
    return()=>{document.removeEventListener('pointerdown',outside,true);window.removeEventListener('keydown',escape,true);};
  },[menu]);
  function keys(e){
    if(e.key==='Tab'){close(true);return;}
    if(!['ArrowUp','ArrowDown','Home','End'].includes(e.key))return;e.preventDefault();e.stopPropagation();
    const items=[...popup.current.querySelectorAll('[role="menuitem"]')],at=items.indexOf(document.activeElement),next=e.key==='Home'?0:e.key==='End'?items.length-1:(at+(e.key==='ArrowDown'?1:-1)+items.length)%items.length;items[next]?.focus();
  }
  return <div ref={root} className="library-navigation" aria-label={tr('工作空间')} data-library-aux-menu-open={menu?'true':undefined}>
    <ActionHint label="PaperDesk"><button type="button" className="library-brand-button" aria-label="PaperDesk" onClick={()=>navigate('recent')}>{brandFailed?<span className="library-brand-fallback">PaperDesk</span>:<img src="/brand/paperdesk-mark.svg?v=20261117-1" width="28" height="28" alt="" onError={()=>setBrandFailed(true)}/>}</button></ActionHint>
    <nav className="library-navigation-items" aria-label={tr('工作空间')}>
      {[["library",Library,'全部文献'],['recent',Clock3,'继续阅读'],['notes',NotebookPen,'全部笔记']].map(([key,Icon,label])=><ActionHint key={key} label={tr(label)}><button type="button" className={'library-navigation-button'+(workspace===key?' active':'')} aria-current={workspace===key?'page':undefined} aria-label={tr(label)} onClick={()=>navigate(key)}><Icon size={18}/></button></ActionHint>)}
      <LanguageMenu/>
    </nav>
    <div className="library-navigation-bottom"><ActionHint label={tr('设置与发现')}><button ref={gear} type="button" className={'library-navigation-button'+(['settings','discover'].includes(view)?' active':'')} aria-label={tr('设置与发现')} aria-haspopup="menu" aria-expanded={menu} aria-controls={menu?menuId:undefined} onClick={()=>menu?close(true):open()} onKeyDown={e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();open();}}}><Settings size={18}/></button></ActionHint></div>
    {menu&&active&&createPortal(<div ref={popup} id={menuId} role="menu" aria-label={tr('设置与发现')} data-library-aux-menu-open="true" className="library-aux-menu" onKeyDown={keys} style={position?{...position,visibility:'visible'}:{left:0,top:0,visibility:'hidden'}}><button type="button" role="menuitem" onClick={()=>navigate('settings')}><Settings size={16}/>{tr('设置')}</button><button type="button" role="menuitem" onClick={()=>navigate('discover')}><Compass size={16}/>{tr('发现文献')}</button></div>,document.body)}
  </div>;
}
