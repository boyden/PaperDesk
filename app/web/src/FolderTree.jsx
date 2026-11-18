import React,{useState} from 'react';
import {Folder,FileText,ChevronRight,ChevronDown,MoreHorizontal} from 'lucide-react';
import {tr} from './i18n';
import {api,json} from './ui';
import {paperPath} from './paperRoutes';
import {folderIds,draggedPaperIds} from './libraryFolderActions';
import {useFolderMove} from './FolderMoveConfirm';
export {folderIds} from './libraryFolderActions';

export function FolderTree({folders,papers,view,selected,onNavigate,onPaperOpen,onEdit,reload,notify,emptyAction}){
  const [expanded,setExpanded]=useState(new Set());
  const moving=useFolderMove({folders,papers,reload,notify});
  const byFolder=new Map(),unfiled=[];
  for(const paper of papers){
    const ids=folderIds(paper);
    if(!ids.length)unfiled.push(paper);
    for(const id of ids){if(!byFolder.has(id))byFolder.set(id,[]);byFolder.get(id).push(paper);}
  }
  function paperRows(items,depth){
    return items.map(paper=><a key={paper.id} className="folder-paper-link" style={{paddingLeft:25+depth*12}} href={paperPath(paper)} target="_blank" rel="noopener noreferrer" title={paper.title} draggable onDragStart={e=>e.dataTransfer.setData('application/paperdesk-paper',paper.id)} onClick={e=>{if(!e.defaultPrevented)onPaperOpen?.(paper);}} onAuxClick={e=>{if(e.button===1&&!e.defaultPrevented)onPaperOpen?.(paper);}}><FileText size={15}/><span>{paper.title}</span></a>);
  }
  async function drop(event,target){
    const fid=event.dataTransfer.getData('application/paperdesk-folder'),pid=event.dataTransfer.getData('application/paperdesk-paper');
    if(!fid&&!pid)return;event.preventDefault();event.stopPropagation();
    if(pid&&!fid){moving.requestMove(draggedPaperIds(pid,selected),target.id);return;}
    try{await api('/folders/'+fid,json({parent_id:target.id},'PATCH'));await reload();notify(tr('已移动到 ')+target.name);}catch(error){notify(error.message);}
  }
  function children(parent=null,ancestors=[]){
    return folders.filter(f=>(f.parent_id||null)===parent&&!ancestors.includes(f.id)).map(folder=>{
      const members=byFolder.get(folder.id)||[];
      const hasChildren=folders.some(f=>f.parent_id===folder.id)||members.length>0,open=expanded.has(folder.id);
      return <React.Fragment key={folder.id}><div className={'folder-tree-row '+(view==='folder:'+folder.id?'active':'')} style={{paddingLeft:8+ancestors.length*12}} onDragOver={e=>{if(e.dataTransfer.types.some(t=>t.startsWith('application/paperdesk')))e.preventDefault();}} onDrop={e=>drop(e,folder)}>
        {hasChildren?<button className="folder-toggle" aria-label={tr(open?'收起文件夹':'展开文件夹')+' '+folder.name} aria-expanded={open} onClick={()=>setExpanded(prev=>{const next=new Set(prev);open?next.delete(folder.id):next.add(folder.id);return next;})}>{open?<ChevronDown size={13}/>:<ChevronRight size={13}/>}</button>:<span className="folder-toggle"/>}
        <button className="folder-link" draggable onDragStart={e=>e.dataTransfer.setData('application/paperdesk-folder',folder.id)} onContextMenu={e=>{e.preventDefault();onEdit(folder);}} onClick={()=>onNavigate('folder:'+folder.id)} title={folder.name}><Folder size={16}/><span>{folder.name}</span><small>{members.length}</small></button>
        <button className="folder-edit icon-btn" aria-label={tr('整理文件夹')+' '+folder.name} onClick={()=>onEdit(folder)}><MoreHorizontal size={14}/></button>
      </div>{open&&<>{children(folder.id,[...ancestors,folder.id])}{paperRows(members,ancestors.length+1)}</>}</React.Fragment>;
    });
  }
  return <><nav className="folder-tree" aria-label={tr('文献文件夹')}>{children()}{emptyAction}{unfiled.length>0&&<><div className="unfiled-caption">{tr('未分类文献')}<small>{unfiled.length}</small></div>{paperRows(unfiled,0)}</>}</nav>{moving.dialog}</>;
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
