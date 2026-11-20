// Moves commit at once (PD-LIB-012, PD-FLD-003/005/007/008 r26): picking a target in 移动到… or a valid drop writes
// one atomic request, with no confirmation step. Paper moves replace every membership; folder moves keep their
// descendants and papers. A failure keeps the current state and says why; a stale view (409) is reloaded, never
// overwritten. Esc or closing a menu before a target is picked never reaches these functions.
import {useRef} from 'react';
import {tr} from '../shared/i18n';
import {api,json} from '../shared/ui';
import {folderIds,folderMovePlan} from './libraryFolderActions';
import {folderMoveSummary} from './sidebarOrderModel.js';
import {folderPath} from './folderDragModel.js';
import {foldersAfterCopy,foldersAfterRemoval} from './paperMenuModel.js';

// Result wording: where the papers went and that it replaced their folders.
export function paperMoveMessage(plan){
  return plan.targetId?tr`已移动 ${plan.count} 篇到“${plan.targetName}”，原文件夹归属已替换`:tr`已移动 ${plan.count} 篇到未分类，已清除文件夹归属`;
}

// After a write the list refresh can still fail; the write is not repeated.
async function refreshAfterWrite(reload,notify,message){
  try{await reload();}catch{notify(tr('已保存，但列表暂未刷新。请刷新页面。'));return;}
  if(message)notify(message);
}

async function conflictOrError(error,reload,notify,conflict){
  if(error?.status===409){notify(conflict);try{await reload();}catch{}}
  else notify(tr(error?.message||'操作失败，请重试'));
}

// One paper move: a single request, no confirmation. placement {beforeId,expected}: the insertion position travels
// with the move in the same request (PD-FLD-007). Resolves to whether it was written.
export async function movePapers({folders,papers,ids,targetId,placement=null,reload,notify,request=api}){
  let plan;
  try{plan=folderMovePlan({folders,papers,ids,targetId});}
  catch(error){notify(tr(error.message));return false;}
  try{
    if(placement)await request('/sidebar-order',json({scope:plan.targetId,paper_ids:[...plan.ids],before_id:placement.beforeId,expected_order:placement.expected,move:true}));
    else await request('/papers/bulk-update',json({ids:[...plan.ids],values:{folder_ids:plan.targetId?[plan.targetId]:[]}}));
  }catch(error){await conflictOrError(error,reload,notify,tr('文献或文件夹已变化，已重新加载，请重试'));return false;}
  await refreshAfterWrite(reload,notify,paperMoveMessage(plan));
  return true;
}

// One folder move or sibling reorder: the new parent and position in a single request; descendants and papers go along.
// `plan` comes from folderInsertionPlan / folderSiblingPlan.
export async function moveFolder({folders,plan,reload,notify,onMoved,request=api}){
  if(!plan?.valid||plan.noop)return false;
  const summary=plan.reparent?folderMoveSummary(folders,plan):null;
  try{await request('/folders/'+plan.dragId+'/order',json({parent_id:plan.parentId,before_id:plan.beforeId,expected_parent:plan.fromParentId,expected_order:plan.expected}));}
  catch(error){await conflictOrError(error,reload,notify,tr('文件夹已变化，已重新加载，请重试'));return false;}
  onMoved?.(plan);
  await refreshAfterWrite(reload,notify,summary&&tr`已移动到“${summary.to}”`);
  return true;
}

// 复制到…: only adds one membership. The write carries the memberships it was based on, so a change made elsewhere
// meanwhile is refused (409) and reloaded instead of being overwritten; a failure leaves everything as it was.
export async function copyPaperToFolder({paper,targetId,folders,reload,notify,request=api}){
  const target=folders.find(folder=>folder.id===targetId);
  if(!target){notify(tr('目标文件夹已不存在，请刷新后重试'));return false;}
  const held=folderIds(paper),next=foldersAfterCopy(paper,target.id);
  if(!next){notify(tr`已在“${target.name}”中`);return false;}
  try{await request('/papers/'+paper.id,json({folder_ids:next,expected_fields:{folder_ids:held}},'PATCH'));}
  catch(error){await conflictOrError(error,reload,notify,tr('文献归属已变化，已刷新，请重试'));return false;}
  await refreshAfterWrite(reload,notify,tr`已复制到“${folderPath(folders,target.id)}”，原有文件夹保留`);
  return true;
}

// 从此文件夹移出: drops only this folder's membership (the last one leaves the paper unfiled). Like a copy, the write
// carries the memberships it read, so a concurrent change is refused (409) and reloaded rather than overwritten.
export async function removePaperFromFolder({paper,folderId,folders,reload,notify,request=api}){
  const held=folderIds(paper);
  if(!folderId||!held.includes(folderId)){notify(tr('文献归属已变化，已刷新'));reload().catch(()=>{});return false;}
  try{await request('/papers/'+paper.id,json({folder_ids:foldersAfterRemoval(paper,folderId),expected_fields:{folder_ids:held}},'PATCH'));}
  catch(error){await conflictOrError(error,reload,notify,tr('文献归属已变化，已刷新，请重试'));return false;}
  const name=folders.find(folder=>folder.id===folderId)?.name||'';
  await refreshAfterWrite(reload,notify,held.length>1?tr`已从“${name}”移出，其他文件夹保留`:tr('已移出，文献现在在未分类'));
  return true;
}

// The hooks only add a guard against a second write while one is in flight.
function useSingleFlight(){
  const writing=useRef(false);
  return async run=>{
    if(writing.current)return false;
    writing.current=true;
    try{return await run();}finally{writing.current=false;}
  };
}

export function useFolderMove({folders,papers,reload,notify}){
  const once=useSingleFlight();
  return {requestMove:(ids,targetId,placement=null)=>once(()=>movePapers({folders,papers,ids,targetId,placement,reload,notify}))};
}

export function useFolderReparent({folders,reload,notify,onMoved}){
  const once=useSingleFlight();
  return {request:plan=>once(()=>moveFolder({folders,plan,reload,notify,onMoved}))};
}

export function usePaperCopy({folders,reload,notify}){
  const once=useSingleFlight();
  return {copy:(paper,targetId)=>once(()=>copyPaperToFolder({paper,targetId,folders,reload,notify}))};
}
