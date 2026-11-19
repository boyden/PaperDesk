// Menu for one paper in the sidebar lists (PD-FLD-008). It only reports the chosen action; every write,
// confirmation and refresh belongs to the caller. Opening, searching and expanding folders never write.
import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {ChevronDown,ChevronRight,Folder,Inbox,Search} from 'lucide-react';
import {tr} from '../shared/i18n';
import {menuPosition,menuStep,moveTargetUnchanged,moveTreeRows,paperMenuItems,submenuPosition} from './paperMenuModel.js';
import './paper-menu.css';

const viewport=()=>{const v=window.visualViewport;return {width:v?.width||window.innerWidth,height:v?.height||window.innerHeight};};

function MoveTargets({paper,folders,style,onPick,onCreateFolder,onLeave}){
  const [query,setQuery]=useState(''),[expanded,setExpanded]=useState(()=>new Set()),box=useRef(null);
  const rows=moveTreeRows(folders,query,expanded);
  const focusables=()=>[...box.current.querySelectorAll('input,[data-move-row]')];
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
  const none=moveTargetUnchanged(paper,'');
  return <div ref={box} className="paper-menu paper-menu-sub" role="dialog" aria-label={tr('移动到…')} style={style} onKeyDown={keys}>
    <label className="paper-menu-search"><Search size={13}/><input autoFocus type="search" value={query} placeholder={tr('搜索文件夹')} aria-label={tr('搜索文件夹')} onChange={event=>setQuery(event.target.value)}/></label>
    <div className="paper-menu-tree" role="tree" aria-label={tr('文献文件夹')}>
      <div role="treeitem" aria-selected="false" className="paper-menu-row"><button type="button" data-move-row="" className="paper-menu-name" disabled={none} title={none?tr('已在未分类'):undefined} onClick={()=>onPick('')}><Inbox size={14}/><span>{tr('未分类')}</span>{none&&<small>{tr('当前位置')}</small>}</button></div>
      {rows.map(({folder,depth,hasChildren,open,path})=>{
        const same=moveTargetUnchanged(paper,folder.id);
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

export function PaperContextMenu({paper,scopeId,folders,anchor,onClose,onAction,onCreateFolder}){
  const items=paperMenuItems({paper,scopeId}),menu=useRef(null),sub=useRef(null),moveItem=useRef(null);
  const [pos,setPos]=useState(null),[subOpen,setSubOpen]=useState(false),[subPos,setSubPos]=useState(null);
  useLayoutEffect(()=>{
    const node=menu.current;if(!node)return;
    const box=node.getBoundingClientRect();
    setPos(menuPosition(anchor,{width:box.width,height:box.height},viewport()));
  },[anchor,paper.title]);
  useEffect(()=>{if(pos)menu.current.querySelector('[role=menuitem]')?.focus({preventScroll:true});},[!!pos]);
  useLayoutEffect(()=>{
    if(!subOpen||!sub.current||!menu.current||!moveItem.current){setSubPos(null);return;}
    const box=sub.current.getBoundingClientRect();
    setSubPos(submenuPosition(menu.current.getBoundingClientRect(),moveItem.current.getBoundingClientRect().top,{width:box.width,height:box.height},viewport()));
  },[subOpen,pos,folders.length]);
  useEffect(()=>{
    const outside=event=>{if(!menu.current?.contains(event.target)&&!sub.current?.contains(event.target))onClose(false);};
    const away=()=>onClose(false);
    document.addEventListener('pointerdown',outside,true);window.addEventListener('resize',away);window.addEventListener('blur',away);
    return()=>{document.removeEventListener('pointerdown',outside,true);window.removeEventListener('resize',away);window.removeEventListener('blur',away);};
  },[]);
  function keys(event){
    if(event.nativeEvent.isComposing)return;
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();onClose(true);return;}
    if(event.key==='Tab'){event.preventDefault();onClose(true);return;}
    if(!menu.current.contains(document.activeElement))return;
    const nodes=[...menu.current.querySelectorAll('[role=menuitem]')],index=nodes.indexOf(document.activeElement);
    if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){event.preventDefault();setSubOpen(false);nodes[menuStep(nodes.length,index,event.key)]?.focus();}
    else if(event.key==='ArrowRight'&&document.activeElement===moveItem.current){event.preventDefault();setSubOpen(true);}
    else if(event.key==='ArrowLeft'){event.preventDefault();setSubOpen(false);}
  }
  function leaveSub(){setSubOpen(false);moveItem.current?.focus({preventScroll:true});}
  return createPortal(<div className="paper-menu-layer" onKeyDown={keys} onContextMenu={event=>event.preventDefault()}>
    <div ref={menu} className="paper-menu" role="menu" aria-label={paper.title} style={pos?{left:pos.left,top:pos.top,maxHeight:pos.maxHeight,visibility:'visible'}:{left:0,top:0,visibility:'hidden'}}>
      <div className="paper-menu-title" role="presentation">{paper.title}</div>
      {items.map(item=>item.separator?<div key={item.id} role="separator" className="paper-menu-separator"/>:<button key={item.id} ref={item.id==='move'?moveItem:undefined} type="button" role="menuitem" tabIndex={-1} className={'paper-menu-item'+(item.danger?' danger':'')} aria-haspopup={item.submenu?'dialog':undefined} aria-expanded={item.submenu?subOpen:undefined}
        onMouseEnter={event=>{event.currentTarget.focus({preventScroll:true});if(item.id!=='move')setSubOpen(false);}}
        onClick={()=>item.submenu?setSubOpen(true):onAction(item.id)}>{tr(item.label)}{item.submenu&&<ChevronRight size={13}/>}</button>)}
    </div>
    {subOpen&&<MoveTargets paper={paper} folders={folders} style={subPos?{left:subPos.left,top:subPos.top,maxHeight:subPos.maxHeight,visibility:'visible'}:{left:0,top:0,visibility:'hidden'}} onPick={targetId=>onAction('move',{targetId})} onCreateFolder={onCreateFolder} onLeave={leaveSub}/>}
  </div>,document.body);
}
