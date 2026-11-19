import React,{useEffect,useRef,useState} from 'react';
import {Folder,FileText,ChevronRight,ChevronDown,MoreHorizontal,Ban,CornerLeftUp,Inbox} from 'lucide-react';
import {tr} from '../shared/i18n';
import {paperPath} from '../shared/paperRoutes';
import {folderIds} from './libraryFolderActions';
import {useFolderMove,useFolderReparent} from './FolderMoveConfirm';
import {HOVER_EXPAND_MS,EDGE_DELAY_MS,beginFolderDrag,beginPaperDrag,currentDrag,dragKind,edgeScrollStep,endDrag,folderDropState,folderPath,subscribeDrag} from './folderDragModel.js';
export {folderIds} from './libraryFolderActions';

export const paperDragLabel=count=>tr`移动 ${count} 篇`;
const folderDragLabel=name=>tr('移动文件夹 ')+name;

export function FolderTree({folders,papers,view,selected,onNavigate,onPaperOpen,onEdit,reload,notify,emptyAction,onImportFiles}){
  const [expanded,setExpanded]=useState(new Set());
  const [drag,setDrag]=useState(null),[hover,setHover]=useState(null);
  const moving=useFolderMove({folders,papers,reload,notify});
  const reparent=useFolderReparent({folders,reload,notify,onMoved:plan=>{if(plan.targetId)keepOpen(plan.targetId);}});
  const tree=useRef(null),autoOpened=useRef(new Set()),hoverTimer=useRef(null),hoverTarget=useRef(null),edge=useRef({step:0,timer:null,frame:null});
  const byFolder=new Map(),unfiled=[];
  for(const paper of papers){
    const ids=folderIds(paper);
    if(!ids.length)unfiled.push(paper);
    for(const id of ids){if(!byFolder.has(id))byFolder.set(id,[]);byFolder.get(id).push(paper);}
  }

  function keepOpen(id){autoOpened.current.delete(id);setExpanded(prev=>new Set(prev).add(id));}
  function stopEdge(){clearTimeout(edge.current.timer);cancelAnimationFrame(edge.current.frame);edge.current={step:0,timer:null,frame:null};}
  // Folders opened only by hovering close again when the drag ends; a drop target and its
  // ancestors were already removed from this set, so they stay open and visible.
  function finishDrag(){
    clearTimeout(hoverTimer.current);hoverTarget.current=null;stopEdge();
    if(autoOpened.current.size){const opened=new Set(autoOpened.current);setExpanded(prev=>new Set([...prev].filter(id=>!opened.has(id))));}
    autoOpened.current=new Set();setHover(null);setDrag(null);
  }
  useEffect(()=>subscribeDrag(value=>{if(value)setDrag(value);else finishDrag();}),[]);
  useEffect(()=>{const end=()=>endDrag();document.addEventListener('dragend',end);document.addEventListener('drop',end);return()=>{document.removeEventListener('dragend',end);document.removeEventListener('drop',end);};},[]);
  useEffect(()=>()=>{clearTimeout(hoverTimer.current);stopEdge();},[]);

  function sessionFor(event){
    const kind=dragKind(event.dataTransfer.types),active=currentDrag();
    if(kind==='files')return {kind:'files',count:event.dataTransfer.items?.length||0};
    if(active&&active.kind===kind)return active;
    return kind?{kind}:null;
  }
  function stateFor(target,active){
    if(!active)return {valid:false};
    if(active.kind==='folder')return target==='unfiled'?{valid:false,reason:'not-folder-target'}:folderDropState(folders,active.folderId,target==='root'?null:target.id);
    if(target==='root')return {valid:false};
    if(active.kind==='files'){if(target==='unfiled')return {valid:false};return {valid:true,to:folderPath(folders,target.id),label:tr`导入到 ${target.name}，${active.count||''} 个文件`};}
    return {valid:true,to:target==='unfiled'?tr('未分类'):folderPath(folders,target.id),label:target==='unfiled'?tr`移动 ${active.count} 篇到未分类`:tr`移动 ${active.count} 篇到 ${folderPath(folders,target.id)}`};
  }
  function over(event,target){
    const active=sessionFor(event);
    if(!active)return;
    const state=stateFor(target,active),key=target==='root'||target==='unfiled'?target:target.id;
    // Valid targets accept the drop; invalid ones keep the browser's no-drop cursor.
    if(state.valid){event.preventDefault();event.dataTransfer.dropEffect=active.kind==='files'?'copy':'move';}
    else event.dataTransfer.dropEffect='none';
    event.stopPropagation();
    setHover(current=>current?.key===key&&current.valid===state.valid?current:{key,valid:state.valid,label:state.valid?(state.label||tr('移至 ')+state.to):state.reason==='unchanged'?tr('已在该位置'):tr('不能放到这里')});
    if(hoverTarget.current!==key){
      hoverTarget.current=key;clearTimeout(hoverTimer.current);
      if(typeof target==='object'&&!expanded.has(target.id)&&(folders.some(f=>f.parent_id===target.id)||byFolder.has(target.id)))
        hoverTimer.current=setTimeout(()=>{autoOpened.current.add(target.id);setExpanded(prev=>new Set(prev).add(target.id));},HOVER_EXPAND_MS);
    }
  }
  function leave(event){if(!event.currentTarget.contains(event.relatedTarget)){clearTimeout(hoverTimer.current);hoverTarget.current=null;setHover(null);}}
  function treeOver(event){
    if(!dragKind(event.dataTransfer.types)||!tree.current)return;
    const step=edgeScrollStep(event.clientY,tree.current.getBoundingClientRect());
    if(!step){stopEdge();return;}
    edge.current.step=step;
    if(edge.current.timer||edge.current.frame)return;
    edge.current.timer=setTimeout(()=>{edge.current.timer=null;const tick=()=>{if(!edge.current.step||!tree.current)return;tree.current.scrollTop+=edge.current.step;edge.current.frame=requestAnimationFrame(tick);};tick();},EDGE_DELAY_MS);
  }
  function drop(event,target){
    const active=sessionFor(event);
    if(!active||!stateFor(target,active).valid)return;
    event.preventDefault();event.stopPropagation();
    const targetId=target==='root'||target==='unfiled'?null:target.id;
    if(targetId){keepOpen(targetId);for(let parent=folders.find(f=>f.id===targetId)?.parent_id;parent;parent=folders.find(f=>f.id===parent)?.parent_id)keepOpen(parent);}
    if(active.kind==='files'){onImportFiles?.(event.dataTransfer.files,targetId);}
    else if(active.kind==='folder'){reparent.request(active.folderId,targetId);}
    else if(active.ids?.length){moving.requestMove([...active.ids],targetId||'');}
    else{const pid=event.dataTransfer.getData('application/paperdesk-paper');if(pid)moving.requestMove([pid],targetId||'');}
    endDrag();
  }
  const dropProps=target=>({onDragOver:event=>over(event,target),onDragEnter:event=>over(event,target),onDragLeave:leave,onDrop:event=>drop(event,target)});
  const hoverClass=key=>hover?.key===key?(hover.valid?' drop-target':' drop-invalid'):'';
  const hint=key=>hover?.key===key&&<span className={'drop-hint'+(hover.valid?'':' invalid')} role="status">{!hover.valid&&<Ban size={12}/>}{hover.label}</span>;

  function paperRows(items,depth){
    return items.map(paper=><a key={paper.id} className="folder-paper-link" style={{paddingLeft:25+depth*12}} href={paperPath(paper)} target="_blank" rel="noopener noreferrer" title={paper.title} draggable onDragStart={event=>beginPaperDrag(event,paper.id,selected,paperDragLabel)} onClick={e=>{if(!e.defaultPrevented)onPaperOpen?.(paper);}} onAuxClick={e=>{if(e.button===1&&!e.defaultPrevented)onPaperOpen?.(paper);}}><FileText size={15}/><span>{paper.title}</span></a>);
  }
  function children(parent=null,ancestors=[]){
    return folders.filter(f=>(f.parent_id||null)===parent&&!ancestors.includes(f.id)).map(folder=>{
      const members=byFolder.get(folder.id)||[];
      const hasChildren=folders.some(f=>f.parent_id===folder.id)||members.length>0,open=expanded.has(folder.id);
      return <React.Fragment key={folder.id}><div className={'folder-tree-row '+(view==='folder:'+folder.id?'active':'')+hoverClass(folder.id)} style={{paddingLeft:8+ancestors.length*12}} {...dropProps(folder)}>
        {hasChildren?<button className="folder-toggle" aria-label={tr(open?'收起文件夹':'展开文件夹')+' '+folder.name} aria-expanded={open} onClick={()=>setExpanded(prev=>{const next=new Set(prev);open?next.delete(folder.id):next.add(folder.id);autoOpened.current.delete(folder.id);return next;})}>{open?<ChevronDown size={13}/>:<ChevronRight size={13}/>}</button>:<span className="folder-toggle"/>}
        <button className="folder-link" draggable onDragStart={event=>beginFolderDrag(event,folder,folderDragLabel)} onContextMenu={e=>{e.preventDefault();onEdit(folder);}} onClick={()=>onNavigate('folder:'+folder.id)} title={folder.name}><Folder size={16}/><span>{folder.name}</span><small>{members.length}</small></button>
        <button className="folder-edit icon-btn" aria-label={tr('整理文件夹')+' '+folder.name} onClick={()=>onEdit(folder)}><MoreHorizontal size={14}/></button>
        {hint(folder.id)}
      </div>{open&&<>{children(folder.id,[...ancestors,folder.id])}{paperRows(members,ancestors.length+1)}</>}</React.Fragment>;
    });
  }
  // Root and unfiled targets exist only while a matching drag is in progress; they add no permanent rows.
  return <><nav ref={tree} className={'folder-tree'+(drag?' dragging':'')} aria-label={tr('文献文件夹')} onDragOver={treeOver} onDragLeave={event=>{if(!event.currentTarget.contains(event.relatedTarget))stopEdge();}}>
    {drag?.kind==='folder'&&<div className={'folder-drop-zone root'+hoverClass('root')} {...dropProps('root')}><CornerLeftUp size={14}/>{tr('移到顶层')}{hint('root')}</div>}
    {children()}{emptyAction}
    {unfiled.length>0&&<><div className="unfiled-caption">{tr('未分类文献')}<small>{unfiled.length}</small></div>{paperRows(unfiled,0)}</>}
    {drag?.kind==='papers'&&<div className={'folder-drop-zone unfiled'+hoverClass('unfiled')} {...dropProps('unfiled')}><Inbox size={14}/>{tr('未分类（清除全部文件夹归属）')}{hint('unfiled')}</div>}
  </nav>{moving.dialog}{reparent.dialog}</>;
}

export function FolderMemberships({folders,value,onChange}){
  const ids=folderIds(value);
  function name(folder,visited=new Set()){
    if(!folder||visited.has(folder.id))return '';
    visited.add(folder.id);const parent=folders.find(f=>f.id===folder.parent_id);
    return (parent?name(parent,visited)+' / ':'')+folder.name;
  }
  return <fieldset className="folder-memberships"><legend>{tr('文件夹')}</legend><small>{tr('可选择多个文件夹')}</small><div>{folders.map(folder=><label key={folder.id}><input type="checkbox" checked={ids.includes(folder.id)} onChange={e=>onChange(e.target.checked?[...ids,folder.id]:ids.filter(id=>id!==folder.id))}/><span>{name(folder)}</span></label>)}</div>{!folders.length&&<p>{tr('未分类')}</p>}</fieldset>;
}
