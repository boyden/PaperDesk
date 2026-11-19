// Sidebar context menus: one paper (PD-FLD-008) and one folder (PD-FLD-003). They only report the chosen
// action; every write, confirmation and refresh belongs to the caller. Opening, searching and expanding never write.
import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {ChevronDown,ChevronRight,CornerLeftUp,Folder,Inbox,Search} from 'lucide-react';
import {tr} from '../shared/i18n';
import {folderMenuItems,folderMoveCandidates,menuPosition,menuStep,moveTargetUnchanged,moveTreeRows,paperMenuItems,submenuPosition} from './paperMenuModel.js';
import './paper-menu.css';

const viewport=()=>{const v=window.visualViewport;return {width:v?.width||window.innerWidth,height:v?.height||window.innerHeight};};
// A pointer crossing other items on its way to the open submenu gets this long before the submenu closes.
const SUBMENU_GRACE_MS=250;

// Searchable folder tree for "移动到…". root: the first, folder-less target (未分类 for a paper, 顶层 for a folder).
// isCurrent(id) marks the target that would change nothing; it is shown but cannot be picked.
function MoveTargets({box,folders,root,isCurrent,focusSearch,style,onPick,onCreateFolder,onLeave,onPointerEnter}){
  const [query,setQuery]=useState(''),[expanded,setExpanded]=useState(()=>new Set()),search=useRef(null);
  const rows=moveTreeRows(folders,query,expanded);
  useEffect(()=>{if(focusSearch)search.current?.focus({preventScroll:true});},[focusSearch]);
  const focusables=()=>[...box.current.querySelectorAll('input,[data-move-row]:not(:disabled)')];
  function toggle(id,open){setExpanded(prev=>{const next=new Set(prev);open?next.add(id):next.delete(id);return next;});}
  function keys(event){
    if(event.nativeEvent.isComposing)return;
    const list=focusables(),index=list.indexOf(document.activeElement);
    if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){
      event.preventDefault();event.stopPropagation();
      list[menuStep(list.length,index,event.key)]?.focus();
    }else if(document.activeElement?.dataset.folder!==undefined&&(event.key==='ArrowRight'||event.key==='ArrowLeft')){
      const id=document.activeElement.dataset.folder,row=rows.find(item=>item.folder.id===id);
      event.preventDefault();event.stopPropagation();
      if(event.key==='ArrowRight'&&row?.hasChildren&&!row.open&&!query)toggle(id,true);
      else if(event.key==='ArrowLeft'&&row?.open&&!query)toggle(id,false);
      else if(event.key==='ArrowLeft')onLeave();
    }else if(event.key==='ArrowLeft'&&document.activeElement?.tagName!=='INPUT'){event.preventDefault();event.stopPropagation();onLeave();}
  }
  const rootCurrent=isCurrent('');
  return <div ref={box} className="paper-menu paper-menu-sub" role="dialog" aria-label={tr('移动到…')} style={style} onKeyDown={keys} onMouseEnter={onPointerEnter}>
    <label className="paper-menu-search"><Search size={13}/><input ref={search} type="search" value={query} placeholder={tr('搜索文件夹')} aria-label={tr('搜索文件夹')} onChange={event=>setQuery(event.target.value)}/></label>
    <div className="paper-menu-tree" role="tree" aria-label={tr('文献文件夹')}>
      <div role="treeitem" aria-selected="false" className="paper-menu-row"><button type="button" data-move-row="" className="paper-menu-name" disabled={rootCurrent} title={rootCurrent?root.currentTitle:undefined} onClick={()=>onPick('')}>{root.icon}<span>{root.label}</span>{rootCurrent&&<small>{tr('当前位置')}</small>}</button></div>
      {rows.map(({folder,depth,hasChildren,open,path})=>{
        const same=isCurrent(folder.id);
        return <div key={folder.id} role="treeitem" aria-expanded={hasChildren?open:undefined} aria-selected="false" className="paper-menu-row" style={{paddingLeft:4+depth*14}}>
          {hasChildren?<button type="button" tabIndex={-1} className="paper-menu-arrow" aria-label={tr(open?'收起文件夹':'展开文件夹')+' '+folder.name} onClick={()=>toggle(folder.id,!open)}>{open?<ChevronDown size={13}/>:<ChevronRight size={13}/>}</button>:<span className="paper-menu-arrow"/>}
          <button type="button" data-move-row="" data-folder={folder.id} className="paper-menu-name" disabled={same} title={path} onClick={()=>onPick(folder.id)}><Folder size={14}/><span>{query.trim()?path:folder.name}</span>{same&&<small>{tr('当前位置')}</small>}</button>
        </div>;
      })}
      {!folders.length&&<p className="paper-menu-empty">{tr('还没有文件夹。')}{onCreateFolder&&<button type="button" className="paper-menu-create" onClick={onCreateFolder}>{tr('＋ 创建文件夹')}</button>}</p>}
      {folders.length>0&&query.trim()&&!rows.length&&<p className="paper-menu-empty">{tr('没有匹配的文件夹')}</p>}
    </div>
  </div>;
}

// The menu shell shared by both menus. The item with `submenu` opens `renderSubmenu` beside it on hover
// (without taking focus), on click, or with →/Enter (focus moves into it). Disabled items are skipped by the arrows.
function ContextMenu({label,items,anchor,className='',onClose,onAction,renderSubmenu}){
  const menu=useRef(null),sub=useRef(null),subItem=useRef(null),grace=useRef(null);
  // subOpen: null closed, 'hover' opened by the pointer, 'focus' opened by click/keyboard (focus goes into it).
  const [pos,setPos]=useState(null),[subOpen,setSubOpen]=useState(null),[subPos,setSubPos]=useState(null);
  const stopGrace=()=>{clearTimeout(grace.current);grace.current=null;};
  useLayoutEffect(()=>{
    const node=menu.current;if(!node)return;
    const box=node.getBoundingClientRect();
    setPos(menuPosition(anchor,{width:box.width,height:box.height},viewport()));
  },[anchor,label]);
  useEffect(()=>{if(pos)menu.current.querySelector('[role=menuitem]:not(:disabled)')?.focus({preventScroll:true});},[!!pos]);
  useLayoutEffect(()=>{
    if(!subOpen||!sub.current||!menu.current||!subItem.current){setSubPos(null);return;}
    const box=sub.current.getBoundingClientRect();
    setSubPos(submenuPosition(menu.current.getBoundingClientRect(),subItem.current.getBoundingClientRect().top,{width:box.width,height:box.height},viewport()));
  },[!!subOpen,pos]);
  useEffect(()=>{
    const outside=event=>{if(!menu.current?.contains(event.target)&&!sub.current?.contains(event.target))onClose(false);};
    const away=()=>onClose(false);
    document.addEventListener('pointerdown',outside,true);window.addEventListener('resize',away);window.addEventListener('blur',away);
    return()=>{stopGrace();document.removeEventListener('pointerdown',outside,true);window.removeEventListener('resize',away);window.removeEventListener('blur',away);};
  },[]);
  function openSub(mode){stopGrace();setSubOpen(current=>current==='focus'?current:mode);}
  function closeSub(){stopGrace();setSubOpen(null);}
  function keys(event){
    if(event.nativeEvent.isComposing)return;
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();onClose(true);return;}
    if(event.key==='Tab'){event.preventDefault();onClose(true);return;}
    if(!menu.current.contains(document.activeElement))return;
    const nodes=[...menu.current.querySelectorAll('[role=menuitem]:not(:disabled)')],index=nodes.indexOf(document.activeElement);
    if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){event.preventDefault();closeSub();nodes[menuStep(nodes.length,index,event.key)]?.focus();}
    else if(event.key==='ArrowRight'&&document.activeElement===subItem.current){event.preventDefault();openSub('focus');}
    else if(event.key==='ArrowLeft'){event.preventDefault();closeSub();}
  }
  function leaveSub(){closeSub();subItem.current?.focus({preventScroll:true});}
  function enter(event,item){
    if(!item.disabled)event.currentTarget.focus({preventScroll:true});
    if(item.submenu){if(!item.disabled)openSub('hover');}
    else if(subOpen&&!grace.current)grace.current=setTimeout(()=>{grace.current=null;setSubOpen(null);},SUBMENU_GRACE_MS);
  }
  const submenu=items.find(item=>item.submenu);
  return createPortal(<div className="paper-menu-layer" onKeyDown={keys} onContextMenu={event=>event.preventDefault()}>
    <div ref={menu} className={'paper-menu '+className} role="menu" aria-label={label} style={pos?{left:pos.left,top:pos.top,maxHeight:pos.maxHeight,visibility:'visible'}:{left:0,top:0,visibility:'hidden'}}>
      {items.map(item=>item.separator?<div key={item.id} role="separator" className="paper-menu-separator"/>:<button key={item.id} ref={item.submenu?subItem:undefined} type="button" role="menuitem" tabIndex={-1} disabled={item.disabled} className={'paper-menu-item'+(item.danger?' danger':'')} aria-haspopup={item.submenu?'dialog':undefined} aria-expanded={item.submenu?!!subOpen:undefined}
        onMouseEnter={event=>enter(event,item)}
        onClick={()=>item.submenu?openSub('focus'):onAction(item.id)}>{tr(item.label)}{item.submenu&&<ChevronRight size={13}/>}</button>)}
    </div>
    {subOpen&&submenu&&renderSubmenu({box:sub,focusSearch:subOpen==='focus',onLeave:leaveSub,onPointerEnter:stopGrace,style:subPos?{left:subPos.left,top:subPos.top,maxHeight:subPos.maxHeight,visibility:'visible'}:{left:0,top:0,visibility:'hidden'}})}
  </div>,document.body);
}

export function PaperContextMenu({paper,scopeId,folders,anchor,onClose,onAction,onCreateFolder}){
  return <ContextMenu label={paper.title} items={paperMenuItems({paper,scopeId})} anchor={anchor} onClose={onClose} onAction={onAction}
    renderSubmenu={props=><MoveTargets {...props} folders={folders} root={{label:tr('未分类'),icon:<Inbox size={14}/>,currentTitle:tr('已在未分类')}} isCurrent={id=>moveTargetUnchanged(paper,id)} onPick={targetId=>onAction('move',{targetId})} onCreateFolder={onCreateFolder}/>}/>;
}

// Compact folder menu: no title, sized to its content. "移动到…" targets exclude the folder and its descendants.
export function FolderContextMenu({folder,folders,anchor,onClose,onAction}){
  return <ContextMenu label={folder.name} className="compact" items={folderMenuItems({folders,folder})} anchor={anchor} onClose={onClose} onAction={onAction}
    renderSubmenu={props=><MoveTargets {...props} folders={folderMoveCandidates(folders,folder.id)} root={{label:tr('顶层'),icon:<CornerLeftUp size={14}/>,currentTitle:tr('已在顶层')}} isCurrent={id=>(folder.parent_id||'')===id} onPick={targetId=>onAction('move',{targetId})}/>}/>;
}
