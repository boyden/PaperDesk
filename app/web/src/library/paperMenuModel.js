// Sidebar paper menu (PD-FLD-008): which items exist, move-target tree and placement. Pure: no I/O.
import {folderIds} from './libraryFolderActions.js';
import {folderPath,isDescendant} from './folderDragModel.js';
import {siblingIds} from './sidebarOrderModel.js';

// The paper menu is the same everywhere (PD-FLD-008, HOF-20261120-011). 删除文献 opens one confirmation that, inside a
// real folder, also offers 从此文件夹移除 (paperDeleteModel.js); the menu itself never lists a removal.
// 替换 PDF (PD-REF-003) only for a paper that has a PDF; one without keeps the add-PDF import.
// 编辑信息… (QA A02) opens the full details form; it leads the menu wherever the caller can open that form.
export function paperMenuItems({hasPdf=false,canEdit=false}={}){
  // 移动 replaces every membership; 添加到文件夹 only adds one. Both open the same folder tree.
  return [...(canEdit?[{id:'edit',label:'编辑信息…'}]:[]),{id:'open',label:'在新标签页打开'},{id:'copy',label:'复制论文链接'},{id:'rename',label:'重命名'},{id:'attachments',label:'附件…'},...(hasPdf?[{id:'replacePdf',label:'替换 PDF'}]:[]),{id:'move',label:'移动到…',submenu:true},{id:'addTo',label:'添加到文件夹…',submenu:true},
    {id:'separator',separator:true},{id:'delete',label:'删除文献',danger:true}];
}

// Compact folder menu (PD-FLD-003): the four sibling moves are disabled where they would not change the order.
export function folderMenuItems({folders,folder}){
  const siblings=siblingIds(folders,folder.parent_id),at=siblings.indexOf(folder.id),first=at<=0,last=at<0||at===siblings.length-1;
  return [{id:'rename',label:'重命名'},{id:'move',label:'移动到…',submenu:true},
    {id:'top',label:'移到顶部',disabled:first},{id:'up',label:'上移',disabled:first},{id:'down',label:'下移',disabled:last},{id:'bottom',label:'移到底部',disabled:last},
    {id:'separator',separator:true},{id:'delete',label:'删除文件夹',danger:true}];
}

// Folders a folder may move into: never itself or one of its descendants.
export const folderMoveCandidates=(folders,folderId)=>folders.filter(item=>item.id!==folderId&&!isDescendant(folders,folderId,item.id));

export const actionItems=items=>items.filter(item=>!item.separator);

// Removing this list's membership keeps every other one; the last one leaves the paper unfiled.
export const foldersAfterRemoval=(paper,scopeId)=>folderIds(paper).filter(id=>id!==scopeId);

// Adding to a folder adds the target and keeps every existing membership; a folder the paper is already in is not offered.
export function foldersAfterAdd(paper,targetId){
  const ids=folderIds(paper);
  return !targetId||ids.includes(targetId)?null:[...ids,targetId];
}

// What the folder tree shows when it has no folder rows. A folder's tree holds only valid targets (itself and its
// descendants are filtered out), so "nothing here" there means nothing to move into, not that no folder exists.
export function emptyTreeText({kind,folderCount}){
  if(folderCount>0)return '';
  return kind==='folder'?'没有其他文件夹':'还没有文件夹。';
}

// After creating a folder from the tree, return to the selection: show it (expand its ancestors), focus it, pick nothing.
export function revealFolder(folders,id,expanded){
  const next=new Set(expanded),seen=new Set();
  for(let parent=folders.find(item=>item.id===id)?.parent_id;parent&&!seen.has(parent);parent=folders.find(item=>item.id===parent)?.parent_id){seen.add(parent);next.add(parent);}
  return next;
}

// A same-named folder at the creation level (case-insensitive, trimmed) is refused locally and focused instead.
export function sameNameFolder(folders,name,parentId=null){
  const key=String(name||'').trim().toLocaleLowerCase();
  return key?folders.find(item=>(item.parent_id||null)===(parentId||null)&&item.name.trim().toLocaleLowerCase()===key)||null:null;
}

// A target equal to where the paper already is (its only folder, or unfiled for '') cannot be confirmed.
export function moveTargetUnchanged(paper,targetId){
  const ids=folderIds(paper);
  return targetId?ids.length===1&&ids[0]===targetId:ids.length===0;
}

// Rows of the searchable folder tree. A query shows every match with its ancestors, expanded;
// without one only expanded folders show their children. Duplicate names carry their full path.
export function moveTreeRows(folders,query,expanded){
  const text=String(query||'').trim().toLocaleLowerCase(),byParent=new Map();
  for(const folder of folders){const key=folder.parent_id||null;if(!byParent.has(key))byParent.set(key,[]);byParent.get(key).push(folder);}
  const matches=new Set();
  if(text){
    for(const folder of folders)if(folder.name.toLocaleLowerCase().includes(text)){
      const seen=new Set();
      for(let current=folder;current&&!seen.has(current.id);current=folders.find(item=>item.id===current.parent_id)){seen.add(current.id);matches.add(current.id);}
    }
  }
  const rows=[],walk=(parent,depth,trail)=>{
    for(const folder of byParent.get(parent)||[]){
      if(trail.includes(folder.id)||text&&!matches.has(folder.id))continue;
      const kids=(byParent.get(folder.id)||[]).filter(kid=>!text||matches.has(kid.id)),open=text?kids.length>0:expanded.has(folder.id);
      rows.push({folder,depth,hasChildren:(byParent.get(folder.id)||[]).length>0,open,path:folderPath(folders,folder.id)});
      if(open)walk(folder.id,depth+1,[...trail,folder.id]);
    }
  };
  walk(null,0,[]);
  return rows;
}

// Menu at the pointer or focus point: flips to the other side of the anchor near an edge, then is kept inside the viewport.
export function menuPosition(anchor,size,viewport,margin=8){
  const room=(total,start,length)=>start+length+margin>total;
  let left=room(viewport.width,anchor.x,size.width)?anchor.x-size.width:anchor.x,top=room(viewport.height,anchor.y,size.height)?anchor.y-size.height:anchor.y;
  left=Math.max(margin,Math.min(left,viewport.width-size.width-margin));
  top=Math.max(margin,Math.min(top,viewport.height-size.height-margin));
  return {left,top,maxHeight:Math.max(120,viewport.height-2*margin)};
}

// Submenu opens to the right of the menu, or to its left when the right is too narrow; vertically aligned with its item.
export function submenuPosition(menuRect,itemTop,size,viewport,margin=8){
  const right=menuRect.right+size.width+margin<=viewport.width;
  const left=right?menuRect.right-2:Math.max(margin,menuRect.left-size.width+2);
  const top=Math.max(margin,Math.min(itemTop,viewport.height-size.height-margin));
  return {left,top,side:right?'right':'left',maxHeight:Math.max(120,viewport.height-2*margin)};
}

// Arrow/Home/End movement across `count` enabled rows, wrapping at the ends; -1 means nothing focused yet.
export function menuStep(count,current,key){
  if(!count)return -1;
  if(key==='Home')return 0;
  if(key==='End')return count-1;
  if(key==='ArrowDown')return current<0?0:(current+1)%count;
  if(key==='ArrowUp')return current<0?count-1:(current-1+count)%count;
  return current;
}
