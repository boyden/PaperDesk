import {folderPath,isDescendant} from './folderDragModel.js';

// Insertion-position math for papers dragged inside the sidebar lists (PD-FLD-007). Pure: no I/O.
// `order` is the target list as shown (ids); `moved` the frozen dragged ids.

// Pointer in the upper half of a row means before it, lower half after it.
export function dropHalf(rect,clientY){return clientY<rect.top+rect.height/2?'before':'after';}

// The frozen selection keeps the source list's relative order; ids the source does not show
// (other pages) follow in stable id order.
export function orderedMovedIds(ids,sourceOrder=[]){
  const rank=new Map(sourceOrder.map((id,index)=>[id,index])),unique=[...new Set(ids)];
  return [...unique.filter(id=>rank.has(id)).sort((a,b)=>rank.get(a)-rank.get(b)),...unique.filter(id=>!rank.has(id)).sort()];
}

// True when every dragged paper is already in the target list: only the order changes, memberships do not.
export const isReorder=(moved,order)=>moved.length>0&&moved.every(id=>order.includes(id));

// where: {rowId,half} over a paper row; {edge:'start'|'end'} for the explicit first/last zones; {edge:'empty'} for an empty list.
export function insertionPlan({order,moved,where}){
  if(!moved.length)return {valid:false,reason:'nothing'};
  const set=new Set(moved),rest=order.filter(id=>!set.has(id));
  let index;
  if(where.edge==='start'||where.edge==='empty')index=0;
  else if(where.edge==='end')index=rest.length;
  else{
    const position=order.indexOf(where.rowId);
    if(position<0)return {valid:false,reason:'missing'};
    index=order.slice(0,position).filter(id=>!set.has(id)).length+(where.half==='after'&&!set.has(where.rowId)?1:0);
  }
  const reorder=isReorder(moved,order),placed=reorder?order.filter(id=>set.has(id)):[...moved];
  const result=[...rest.slice(0,index),...placed,...rest.slice(index)];
  return {valid:true,reorder,beforeId:rest[index]??null,index,result,noop:reorder&&result.every((id,i)=>id===order[i])};
}

// The single green line: before the row that will follow the dropped papers, else after the last row.
export function insertionLine(order,plan){
  if(!plan.valid||plan.noop)return null;
  if(plan.beforeId!==null)return {rowId:plan.beforeId,side:'before'};
  return order.length?{rowId:order[order.length-1],side:'after'}:{rowId:null,side:'empty'};
}

// ---- PD-FLD-003: dragging a folder onto another folder row or the 顶层 target ----
// Top 25% of a row = before it, bottom 25% = after it, middle 50% = inside it as the last child.
export const FOLDER_EDGE=0.25;
export function dropZone(rect,clientY){
  if(!rect.height)return 'inside';
  const at=(clientY-rect.top)/rect.height;
  return at<FOLDER_EDGE?'before':at>1-FOLDER_EDGE?'after':'inside';
}

const parentOf=folder=>folder.parent_id||null;
export const siblingIds=(folders,parentId)=>folders.filter(folder=>parentOf(folder)===(parentId||null)).map(folder=>folder.id);

// where: {rowId,zone} over a folder row; {root:true} for the 顶层 target (last top-level position).
// Siblings are the shown order of `folders`. "After A" is the sibling slot right behind A, i.e. behind
// A's whole subtree however far it is expanded, so tree order and the drawn line agree.
export function folderInsertionPlan({folders,dragId,where}){
  const dragged=folders.find(folder=>folder.id===dragId);
  if(!dragged)return {valid:false,reason:'missing'};
  let parentId,beforeId=null;
  if(where.root){parentId=null;}
  else{
    const target=folders.find(folder=>folder.id===where.rowId);
    if(!target)return {valid:false,reason:'missing'};
    if(target.id===dragId||isDescendant(folders,dragId,target.id))return {valid:false,reason:'descendant'};
    if(where.zone==='inside')parentId=target.id;
    else{
      parentId=parentOf(target);
      const rest=siblingIds(folders,parentId).filter(id=>id!==dragId),at=rest.indexOf(target.id);
      beforeId=where.zone==='before'?target.id:(rest[at+1]??null);
    }
  }
  const current=siblingIds(folders,parentId),rest=current.filter(id=>id!==dragId),index=beforeId===null?rest.length:rest.indexOf(beforeId);
  const result=[...rest.slice(0,index),dragId,...rest.slice(index)],reparent=parentOf(dragged)!==parentId;
  return {valid:true,dragId,parentId,beforeId,reparent,fromParentId:parentOf(dragged),expected:current,result,noop:!reparent&&result.every((id,i)=>id===current[i]),zone:where.root?'root':where.zone,targetId:where.root?null:where.rowId};
}

// Menu sibling moves (PD-FLD-003): top/up/down/bottom inside the current parent, as the same plan a drop makes.
// Returns null where the move would not change the order (first item up, last item down, only item).
export function folderSiblingPlan({folders,folderId,action}){
  const folder=folders.find(item=>item.id===folderId);
  if(!folder)return null;
  const siblings=siblingIds(folders,folder.parent_id),at=siblings.indexOf(folderId);
  const where={top:{rowId:siblings[0],zone:'before'},up:{rowId:siblings[at-1],zone:'before'},down:{rowId:siblings[at+1],zone:'after'},bottom:{rowId:siblings[siblings.length-1],zone:'after'}}[action];
  if(!where?.rowId||where.rowId===folderId)return null;
  const plan=folderInsertionPlan({folders,dragId:folderId,where});
  return plan.valid&&!plan.noop?plan:null;
}

// The one green line: before the target row, or after the target's whole visible subtree; none for "inside" or no change.
export function folderInsertionLine(plan){
  if(!plan.valid||plan.noop||plan.zone==='inside'||plan.zone==='root')return null;
  return {rowId:plan.targetId,side:plan.zone};
}

// Old/new full path and target position, for the cross-parent confirmation.
export function folderMoveSummary(folders,plan){
  const folder=folders.find(item=>item.id===plan.dragId),before=plan.beforeId&&folders.find(item=>item.id===plan.beforeId);
  return {from:folderPath(folders,plan.dragId),to:(plan.parentId?folderPath(folders,plan.parentId)+' / ':'')+folder.name,beforeName:before?before.name:null};
}
