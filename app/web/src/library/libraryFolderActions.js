export const folderIds=paper=>Array.isArray(paper.folder_ids)?paper.folder_ids:[];

export function folderDeleteSummary(folder,folders,papers){
  const children=folders.filter(item=>item.parent_id===folder.id);
  if(!Array.isArray(papers))return {directCount:null,childCount:children.length,unfiledCount:null};
  const direct=[...new Map(papers.filter(paper=>folderIds(paper).includes(folder.id)).map(paper=>[paper.id,paper])).values()];
  return {directCount:direct.length,childCount:children.length,unfiledCount:direct.filter(paper=>folderIds(paper).every(id=>id===folder.id)).length};
}

export function folderMovePlan({folders,papers,ids,targetId}){
  const unique=[...new Set(ids)],target=targetId?folders.find(folder=>folder.id===targetId):null;
  if(targetId&&!target)throw new Error('目标文件夹已不存在，请刷新后重试');
  if(!unique.length)throw new Error('请选择要移动的文献');
  const byPaper=new Map(papers.map(paper=>[paper.id,paper])),groups=new Map();
  for(const id of unique){
    const paper=byPaper.get(id);if(!paper)throw new Error('部分文献已不在列表中，请刷新后重试');
    const sources=[...new Set(folderIds(paper))].sort(),key=JSON.stringify(sources);
    if(!groups.has(key))groups.set(key,{sources:sources.map(source=>folders.find(folder=>folder.id===source)?.name??null),count:0});
    groups.get(key).count++;
  }
  return Object.freeze({ids:Object.freeze(unique),targetId:targetId||'',targetName:target?.name||'',count:unique.length,groups:Object.freeze([...groups.values()].map(group=>Object.freeze({...group,sources:Object.freeze(group.sources)})))});
}

export function draggedPaperIds(dragged,selected){return selected.includes(dragged)?[...new Set(selected)]:[dragged];}

// One confirmed write, with refresh-only retries after an acknowledged commit.
export function createFolderMutation({write,onWritten=()=>{},refresh}){
  let pending=null,written=false,cancelled=false,result;
  return {get written(){return written;},get busy(){return Boolean(pending);},cancel(){if(pending||written)return false;cancelled=true;return true;},run(payload){
    if(cancelled)return Promise.reject(new Error('操作已取消'));
    if(pending)return pending;
    pending=Promise.resolve().then(async()=>{if(!written){result=await write(payload);written=true;await onWritten(result);}await refresh();return result;}).finally(()=>{pending=null;});
    return pending;
  }};
}

// PD-FLD-004: the folder was already gone (HTTP 404 from DELETE /folders/{id}). Not a network error: say so, refresh
// the tree, let the caller drop a view of that folder, and keep every other selection. Returns true when handled.
export const MISSING_FOLDER='文件夹不存在或已删除';
export function folderMissing(error){return error?.status===404;}
export async function settleMissingFolder({folderId,reload,onDeleted=()=>{},onClose=()=>{},notify=()=>{},label=text=>text}){
  onDeleted(folderId);
  onClose();
  notify(label(MISSING_FOLDER));
  try{await reload();}catch{/* the notice stays; the next refresh shows the current tree */}
}
