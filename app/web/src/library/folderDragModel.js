// Drag-and-drop feedback for papers and folders (PD-FLD-003/005). No I/O: hover, expansion and
// edge scroll never write; only a confirmed drop does, through the existing move/import paths.
import {draggedPaperIds} from './libraryFolderActions.js';

export const HOVER_EXPAND_MS=600, EDGE_PX=24, EDGE_DELAY_MS=150, MAX_SCROLL_STEP=14;
export const PAPER_TYPE='application/paperdesk-paper', FOLDER_TYPE='application/paperdesk-folder';

export function folderPath(folders,id){
  const byId=new Map(folders.map(folder=>[folder.id,folder])),names=[],seen=new Set();
  for(let current=byId.get(id);current&&!seen.has(current.id);current=byId.get(current.parent_id)){seen.add(current.id);names.unshift(current.name);}
  return names.join(' / ');
}

export function isDescendant(folders,ancestorId,id){
  const byId=new Map(folders.map(folder=>[folder.id,folder])),seen=new Set();
  for(let current=byId.get(id);current&&!seen.has(current.id);current=byId.get(current.parent_id)){if(current.id===ancestorId)return true;seen.add(current.id);}
  return false;
}

// targetId null means the top level. Same parent is reported as "unchanged", never written twice.
export function folderDropState(folders,folderId,targetId){
  const folder=folders.find(item=>item.id===folderId);
  if(!folder)return {valid:false,reason:'missing'};
  if(targetId!==null&&!folders.some(item=>item.id===targetId))return {valid:false,reason:'missing'};
  if(targetId===folderId||targetId!==null&&isDescendant(folders,folderId,targetId))return {valid:false,reason:'descendant'};
  if((folder.parent_id||null)===targetId)return {valid:false,reason:'unchanged'};
  return {valid:true,from:folderPath(folders,folderId),to:(targetId?folderPath(folders,targetId)+' / ':'')+folder.name};
}

// Positive scrolls down, negative up, 0 outside the edge band. Speed grows towards the edge.
export function edgeScrollStep(pointerY,rect,edge=EDGE_PX,max=MAX_SCROLL_STEP){
  if(pointerY<rect.top||pointerY>rect.bottom)return 0;
  if(pointerY-rect.top<edge)return -Math.ceil(max*(1-(pointerY-rect.top)/edge));
  if(rect.bottom-pointerY<edge)return Math.ceil(max*(1-(rect.bottom-pointerY)/edge));
  return 0;
}

export function dragKind(types){
  const list=[...(types||[])];
  if(list.includes(FOLDER_TYPE))return 'folder';
  if(list.includes(PAPER_TYPE))return 'papers';
  if(list.includes('Files'))return 'files';
  return null;
}

// One frozen drag session shared by the table, cards and tree.
let session=null;const listeners=new Set();
const emit=()=>{for(const listener of listeners)listener(session);};
export function subscribeDrag(listener){listeners.add(listener);return()=>listeners.delete(listener);}
export function currentDrag(){return session;}
export function endDrag(){if(session){session=null;emit();}}

function dragBadge(text){
  if(typeof document==='undefined')return null;
  const badge=document.createElement('div');
  badge.className='drag-badge';badge.textContent=text;
  document.body.appendChild(badge);
  setTimeout(()=>badge.remove(),0);
  return badge;
}

// sourceOrder: ids of the list the drag starts from, in shown order; it fixes the dragged papers' relative order (PD-FLD-007).
export function beginPaperDrag(event,paperId,selected,label,sourceOrder=[]){
  const ids=draggedPaperIds(paperId,selected);
  session=Object.freeze({kind:'papers',ids:Object.freeze(ids),count:ids.length,sourceOrder:Object.freeze([...sourceOrder])});
  event.dataTransfer.effectAllowed='move';
  event.dataTransfer.setData(PAPER_TYPE,paperId);
  const badge=dragBadge(label(ids.length));
  if(badge)event.dataTransfer.setDragImage(badge,12,12);
  emit();
  return session;
}

export function beginFolderDrag(event,folder,label){
  session=Object.freeze({kind:'folder',folderId:folder.id,name:folder.name});
  event.dataTransfer.effectAllowed='move';
  event.dataTransfer.setData(FOLDER_TYPE,folder.id);
  const badge=dragBadge(label(folder.name));
  if(badge)event.dataTransfer.setDragImage(badge,12,12);
  emit();
  return session;
}
