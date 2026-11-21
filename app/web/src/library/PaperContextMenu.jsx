// Sidebar context menus: one paper (PD-FLD-008) and one folder (PD-FLD-003). They only report the chosen
// action; every write, confirmation and refresh belongs to the caller. Opening, searching and expanding never write;
// the only write here is 新建文件夹 from a paper's target tree, made through the caller's onCreateFolder.
import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {ChevronDown,ChevronRight,CornerLeftUp,Folder,FolderPlus,Inbox,Search} from 'lucide-react';
import {tr} from '../shared/i18n';
import {emptyTreeText,folderMenuItems,folderMoveCandidates,menuPosition,menuStep,moveTargetUnchanged,moveTreeRows,paperMenuItems,revealFolder,sameNameFolder,submenuPosition} from './paperMenuModel.js';
import {folderIds} from './libraryFolderActions.js';
import {folderPath} from './folderDragModel.js';
import {tabbables,trapTabIndex} from '../shared/focusModel.js';
import './paper-menu.css';

const viewport=()=>{const v=window.visualViewport;return {width:v?.width||window.innerWidth,height:v?.height||window.innerHeight};};
// A pointer crossing other items on its way to the open submenu gets this long before the submenu closes.
const SUBMENU_GRACE_MS=250;

// Searchable folder tree for "移动到…" and "添加到文件夹…". root: the first, folder-less target (未分类 for a paper move,
// 顶层 for a folder) or null when there is none (add to folder). isCurrent(id) marks a target that would change nothing; it is
// shown, marked by `mark` ('location': 当前位置, 'check': a single ✓) and cannot be picked. onCreate(name,parentId)
// creates a folder (parent defaults to the folder last expanded in the tree, else the top level; changeable) and
// resolves to it; the tree then shows and focuses it without picking it (PD-FLD-008).
function MoveTargets({box,label,folders,root,isCurrent,mark='location',emptyText,focusSearch,style,onPick,onCreate,onLeave,onPointerEnter,onPin}){
  const [query,setQuery]=useState(''),[expanded,setExpanded]=useState(()=>new Set()),search=useRef(null);
  const [draft,setDraft]=useState(null),[parent,setParent]=useState(''),[lastOpened,setLastOpened]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[fresh,setFresh]=useState(null);
  const nameInput=useRef(null),createButton=useRef(null),pendingFocus=useRef(null);
  const rows=moveTreeRows(folders,query,expanded),naming=draft!==null;
  // focusSearch turns true once the picker is placed and visible: a still-hidden box cannot take focus.
  useEffect(()=>{if(focusSearch)search.current?.focus({preventScroll:true});},[focusSearch]);
  // While a name is being typed the submenu stays open when the pointer crosses other menu items.
  useEffect(()=>{onPin?.(naming);if(naming)nameInput.current?.focus({preventScroll:true});},[naming]);
  useEffect(()=>()=>onPin?.(false),[]);
  // The created folder arrives with the next folder list; focus it then.
  useEffect(()=>{
    const id=pendingFocus.current;if(!id||!box.current)return;
    const node=[...box.current.querySelectorAll('[data-folder]')].find(item=>item.dataset.folder===id);
    if(node){pendingFocus.current=null;node.focus({preventScroll:true});node.scrollIntoView?.({block:'nearest'});}
  });
  const focusables=()=>[...box.current.querySelectorAll('input,select,[data-move-row]:not(:disabled)')];
  function toggle(id,open){setExpanded(prev=>{const next=new Set(prev);open?next.add(id):next.delete(id);return next;});setLastOpened(current=>open?id:current===id?'':current);}
  function keys(event){
    if(event.nativeEvent.isComposing)return;
    const list=focusables(),index=list.indexOf(document.activeElement);
    if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){
      if(document.activeElement?.tagName==='SELECT'||document.activeElement===nameInput.current&&(event.key==='Home'||event.key==='End'))return;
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
  // Cancelling keeps the menu and the paper as they were; nothing is created or moved.
  function cancelCreate(){if(busy)return;setDraft(null);setError('');requestAnimationFrame(()=>createButton.current?.focus({preventScroll:true}));}
  async function create(){
    if(busy||!naming)return;
    const name=draft.trim();
    if(!name){setError(tr('请输入文件夹名称'));nameInput.current?.focus();return;}
    // Same name under the chosen parent: show the existing folder instead of creating a second one.
    const existing=sameNameFolder(folders,name,parent||null);
    if(existing){setError(tr`同一位置已有同名文件夹“${existing.name}”`);setQuery('');setExpanded(prev=>revealFolder(folders,existing.id,prev));setFresh(existing.id);return;}
    setBusy(true);setError('');
    try{
      const folder=await onCreate(name,parent||null);
      setDraft(null);setQuery('');setFresh(folder.id);pendingFocus.current=folder.id;
      // The new folder is not in this render's list yet: open its parent and the parent's ancestors.
      if(parent)setExpanded(prev=>revealFolder(folders,parent,prev).add(parent));
    }catch(failure){setError(tr(failure?.message||'创建失败，请重试'));requestAnimationFrame(()=>nameInput.current?.focus({preventScroll:true}));}
    finally{setBusy(false);}
  }
  const rootCurrent=root&&isCurrent('');
  const currentMark=mark==='check'?<small className="paper-menu-check" title={tr('已在此文件夹')}>✓<span className="paper-menu-sr">{tr('已在此文件夹')}</span></small>:<small>{tr('当前位置')}</small>;
  return <div ref={box} className="paper-menu paper-menu-sub" role="dialog" aria-label={label} style={style} onKeyDown={keys} onMouseEnter={onPointerEnter}>
    <label className="paper-menu-search"><Search size={13}/><input ref={search} type="search" value={query} placeholder={tr('搜索文件夹')} aria-label={tr('搜索文件夹')} onChange={event=>setQuery(event.target.value)}/></label>
    <div className="paper-menu-tree" role="tree" aria-label={tr('文献文件夹')}>
      {root&&<div role="treeitem" aria-selected="false" className="paper-menu-row"><button type="button" data-move-row="" className="paper-menu-name" disabled={rootCurrent} title={rootCurrent?root.currentTitle:undefined} onClick={()=>onPick('')}>{root.icon}<span>{root.label}</span>{rootCurrent&&<small>{tr('当前位置')}</small>}</button></div>}
      {rows.map(({folder,depth,hasChildren,open,path})=>{
        const same=isCurrent(folder.id);
        return <div key={folder.id} role="treeitem" aria-expanded={hasChildren?open:undefined} aria-selected="false" className={'paper-menu-row'+(fresh===folder.id?' fresh':'')} style={{paddingLeft:4+depth*14}}>
          {hasChildren?<button type="button" tabIndex={-1} className="paper-menu-arrow" aria-label={tr(open?'收起文件夹':'展开文件夹')+' '+folder.name} onClick={()=>toggle(folder.id,!open)}>{open?<ChevronDown size={13}/>:<ChevronRight size={13}/>}</button>:<span className="paper-menu-arrow"/>}
          <button type="button" data-move-row="" data-folder={folder.id} className="paper-menu-name" disabled={same} title={path} onClick={()=>onPick(folder.id)}><Folder size={14}/><span>{query.trim()?path:folder.name}</span>{same&&currentMark}</button>
        </div>;
      })}
      {!folders.length&&emptyText&&<p className="paper-menu-empty">{tr(emptyText)}</p>}
      {folders.length>0&&query.trim()&&!rows.length&&<p className="paper-menu-empty">{tr('没有匹配的文件夹')}</p>}
    </div>
    {onCreate&&(!naming
      ?<button ref={createButton} type="button" data-move-row="" className="paper-menu-name paper-menu-create" onClick={()=>{setError('');setParent(lastOpened&&expanded.has(lastOpened)&&folders.some(item=>item.id===lastOpened)?lastOpened:'');setDraft('');}}><FolderPlus size={14}/><span>{tr('新建文件夹')}</span></button>
      :<div className="paper-menu-new" role="group" aria-label={tr('新建文件夹')}>
        <input ref={nameInput} value={draft} maxLength={80} disabled={busy} placeholder={tr('文件夹名称')} aria-label={tr('文件夹名称')} aria-invalid={error?true:undefined}
          onChange={event=>{setDraft(event.target.value);setError('');}}
          onKeyDown={event=>{if(event.nativeEvent.isComposing||event.keyCode===229)return;if(event.key==='Enter'){event.preventDefault();event.stopPropagation();create();}else if(event.key==='Escape'){event.preventDefault();event.stopPropagation();cancelCreate();}}}/>
        <select value={parent} disabled={busy} aria-label={tr('上级文件夹')} onChange={event=>{setParent(event.target.value);setError('');}}><option value="">{tr('顶层')}</option>{folders.map(item=><option key={item.id} value={item.id}>{folderPath(folders,item.id)}</option>)}</select>
        <div className="paper-menu-new-actions"><button type="button" className="btn" disabled={busy} onClick={cancelCreate}>{tr('取消')}</button><button type="button" className="btn primary" disabled={busy} onClick={create}>{busy?tr('创建中…'):tr('创建')}</button></div>
      </div>)}
    {error&&<p className="paper-menu-error" role="alert">{error}</p>}
  </div>;
}

// The menu shell shared by both menus. An item with `submenu` opens renderSubmenu(item.id, props) beside it on hover
// (without taking focus), on click, or with →/Enter (focus moves into it). Disabled items are skipped by the arrows.
function ContextMenu({label,items,anchor,className='',onClose,onAction,renderSubmenu}){
  const menu=useRef(null),sub=useRef(null),subItems=useRef({}),grace=useRef(null),pinned=useRef(false);
  // subOpen: null when closed, else {id,mode}: mode 'hover' opened by the pointer, 'focus' by click/keyboard (focus goes into it).
  const [pos,setPos]=useState(null),[subOpen,setSubOpen]=useState(null),[subPos,setSubPos]=useState(null);
  const stopGrace=()=>{clearTimeout(grace.current);grace.current=null;};
  useLayoutEffect(()=>{
    const node=menu.current;if(!node)return;
    const box=node.getBoundingClientRect();
    setPos(menuPosition(anchor,{width:box.width,height:box.height},viewport()));
  },[anchor,label]);
  useEffect(()=>{if(pos)menu.current.querySelector('[role=menuitem]:not(:disabled)')?.focus({preventScroll:true});},[!!pos]);
  useLayoutEffect(()=>{
    const item=subOpen&&subItems.current[subOpen.id];
    if(!item||!sub.current||!menu.current){setSubPos(null);return;}
    const box=sub.current.getBoundingClientRect();
    setSubPos(submenuPosition(menu.current.getBoundingClientRect(),item.getBoundingClientRect().top,{width:box.width,height:box.height},viewport()));
  },[subOpen?.id,pos]);
  useEffect(()=>{
    const outside=event=>{if(!menu.current?.contains(event.target)&&!sub.current?.contains(event.target))onClose(false);};
    const away=()=>onClose(false);
    document.addEventListener('pointerdown',outside,true);window.addEventListener('resize',away);window.addEventListener('blur',away);
    return()=>{stopGrace();document.removeEventListener('pointerdown',outside,true);window.removeEventListener('resize',away);window.removeEventListener('blur',away);};
  },[]);
  function openSub(id,mode){stopGrace();setSubOpen(current=>current?.id===id&&current.mode==='focus'?current:{id,mode});}
  function closeSub(){stopGrace();pinned.current=false;setSubOpen(null);}
  function keys(event){
    if(event.nativeEvent.isComposing)return;
    // Inside the target picker: Esc closes only the picker and returns to the item that opened it; Tab and
    // Shift+Tab cycle within the picker instead of closing anything.
    if(sub.current?.contains(document.activeElement)){
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();leaveSub();return;}
      if(event.key==='Tab'){
        const items=tabbables(sub.current),next=trapTabIndex(items.length,items.indexOf(document.activeElement),event.shiftKey);
        if(next>=0){event.preventDefault();items[next].focus();}
        return;
      }
    }
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();onClose(true);return;}
    if(event.key==='Tab'){event.preventDefault();onClose(true);return;}
    if(!menu.current.contains(document.activeElement))return;
    const nodes=[...menu.current.querySelectorAll('[role=menuitem]:not(:disabled)')],index=nodes.indexOf(document.activeElement);
    const focusedSub=Object.keys(subItems.current).find(id=>subItems.current[id]===document.activeElement);
    if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){event.preventDefault();closeSub();nodes[menuStep(nodes.length,index,event.key)]?.focus();}
    else if(event.key==='ArrowRight'&&focusedSub){event.preventDefault();openSub(focusedSub,'focus');}
    else if(event.key==='ArrowLeft'){event.preventDefault();closeSub();}
  }
  function leaveSub(){const id=subOpen?.id;closeSub();subItems.current[id]?.focus({preventScroll:true});}
  // A submenu holding a half-typed folder name is pinned: crossing other items neither closes nor switches it.
  function enter(event,item){
    if(pinned.current)return;
    if(!item.disabled)event.currentTarget.focus({preventScroll:true});
    if(item.submenu){if(!item.disabled)openSub(item.id,'hover');}
    else if(subOpen&&!grace.current)grace.current=setTimeout(()=>{grace.current=null;setSubOpen(null);},SUBMENU_GRACE_MS);
  }
  function click(item){
    if(!item.submenu){onAction(item.id);return;}
    if(pinned.current&&subOpen?.id!==item.id)return;
    openSub(item.id,'focus');
  }
  const subStyle=subPos?{left:subPos.left,top:subPos.top,maxHeight:subPos.maxHeight,visibility:'visible'}:{left:0,top:0,visibility:'hidden'};
  return createPortal(<div className="paper-menu-layer" onKeyDown={keys} onContextMenu={event=>event.preventDefault()}>
    <div ref={menu} className={'paper-menu '+className} role="menu" aria-label={label} style={pos?{left:pos.left,top:pos.top,maxHeight:pos.maxHeight,visibility:'visible'}:{left:0,top:0,visibility:'hidden'}}>
      {items.map(item=>item.separator?<div key={item.id} role="separator" className="paper-menu-separator"/>:<button key={item.id} ref={item.submenu?node=>{subItems.current[item.id]=node;}:undefined} type="button" role="menuitem" tabIndex={-1} disabled={item.disabled} className={'paper-menu-item'+(item.danger?' danger':'')} aria-haspopup={item.submenu?'dialog':undefined} aria-expanded={item.submenu?subOpen?.id===item.id:undefined}
        onMouseEnter={event=>enter(event,item)}
        onClick={()=>click(item)}>{tr(item.label)}{item.submenu&&<ChevronRight size={13}/>}</button>)}
    </div>
    {subOpen&&<React.Fragment key={subOpen.id}>{renderSubmenu(subOpen.id,{box:sub,focusSearch:subOpen.mode==='focus'&&!!subPos,onLeave:leaveSub,onPointerEnter:stopGrace,onPin:value=>{pinned.current=value;if(value)stopGrace();},style:subStyle})}</React.Fragment>}
  </div>,document.body);
}

// "移动到…" replaces every membership after confirmation; "添加到文件夹…" only adds one (PD-FLD-005/008). Both trees offer
// 新建文件夹; a created folder is shown and focused, and the user still picks the target.
export function PaperContextMenu({paper,folders,anchor,canEdit=false,onClose,onAction,onCreateFolder}){
  const held=folderIds(paper),empty=emptyTreeText({kind:'paper',folderCount:folders.length});
  return <ContextMenu label={paper.title} items={paperMenuItems({hasPdf:!!paper.filename,canEdit})} anchor={anchor} onClose={onClose} onAction={onAction}
    renderSubmenu={(id,props)=>id==='addTo'
      ?<MoveTargets {...props} label={tr('添加到文件夹…')} folders={folders} root={null} mark="check" emptyText={empty} isCurrent={target=>held.includes(target)} onPick={targetId=>onAction('addTo',{targetId})} onCreate={onCreateFolder}/>
      :<MoveTargets {...props} label={tr('移动到…')} folders={folders} root={{label:tr('未分类'),icon:<Inbox size={14}/>,currentTitle:tr('已在未分类')}} emptyText={empty} isCurrent={target=>moveTargetUnchanged(paper,target)} onPick={targetId=>onAction('move',{targetId})} onCreate={onCreateFolder}/>}/>;
}

// Compact folder menu: no title, sized to its content. "移动到…" targets exclude the folder and its descendants;
// when none is left the tree says so (not "no folders") and 顶层 stays available unless it is the current place.
export function FolderContextMenu({folder,folders,anchor,onClose,onAction}){
  const candidates=folderMoveCandidates(folders,folder.id);
  return <ContextMenu label={folder.name} className="compact" items={folderMenuItems({folders,folder})} anchor={anchor} onClose={onClose} onAction={onAction}
    renderSubmenu={(id,props)=><MoveTargets {...props} label={tr('移动到…')} folders={candidates} root={{label:tr('顶层'),icon:<CornerLeftUp size={14}/>,currentTitle:tr('已在顶层')}} emptyText={emptyTreeText({kind:'folder',folderCount:candidates.length})} isCurrent={target=>(folder.parent_id||'')===target} onPick={targetId=>onAction('move',{targetId})}/>}/>;
}
