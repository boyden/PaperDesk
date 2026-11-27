// Deleting a paper (PD-LIB-013, HOF-20261120-011): one confirmation with a short title, the paper's name on its own
// (two lines at most; hover, focus and screen readers get the full title), one impact line built from what this paper
// actually has, and a backup link. Inside a real folder it offers 从此文件夹移除 (only that membership; the last one
// leaves the paper in 未分类) next to 从文献库删除; elsewhere only 从文献库删除. Cancel and Esc write nothing; a failure
// keeps the dialog, the paper and its data, and says why. Old-PDF backups from earlier replacements are listed only when
// the paper has some; if the paper is deleted but they cannot be removed, the dialog says so and offers a retry.
import React,{useEffect,useState} from 'react';
import {Download} from 'lucide-react';
import {getLanguage,tr} from '../shared/i18n';
import {api,Modal} from '../shared/ui';
import {DownloadLink} from '../shared/DownloadLink';
import {exportFiles} from '../shared/controlledDownload.js';
import {apiErrorMessage} from '../shared/apiErrorMessage.js';
import {removePaperFromFolder} from './folderMoves.js';
import {deleteChoices,deleteFolderScope,deleteImpactText,removalLeavesUnfiled} from './paperDeleteModel.js';
import './paper-delete.css';

// The paper's own lists that deleting it also removes; a list that cannot be read stays null (impact unknown).
export async function loadDeleteImpact(paperId,request=api){
  const id=encodeURIComponent(paperId);
  const [notes,translations,attachments,chats,replaced]=await Promise.allSettled([request('/notes?paper_id='+id),request('/papers/'+id+'/translations'),request('/papers/'+id+'/attachments'),request('/papers/'+id+'/chats'),request('/papers/'+id+'/replaced-pdfs')]);
  const value=result=>result.status==='fulfilled'&&Array.isArray(result.value)?result.value:null;
  const backups=replaced.status==='fulfilled'&&Number.isInteger(replaced.value?.count)?replaced.value.count:null;
  return {notes:value(notes),translations:value(translations),attachments:value(attachments),chats:value(chats),replaced:backups};
}

export function impactSentence(paper,lists){
  if(!lists)return tr('正在核对相关资料…');
  const impact=deleteImpactText(paper,lists,{label:tr,language:getLanguage()});
  if(impact.kind==='unknown')return tr('PDF、笔记、译文、附件等相关资料（如有）也将删除，无法撤销。');
  if(impact.kind==='none')return tr('将删除这条文献记录，无法撤销。');
  return tr`${impact.list}也将删除，无法撤销。`;
}

// The confirmation body; `lists` null while the paper's lists are being read. Exported for tests.
export function PaperDeleteConfirm({paper,folder,lists,busy,error,cleanup=false,onCancel,onRemove,onDelete,onRetryCleanup}){
  const choices=deleteChoices(folder);
  // Deleted, but its old-PDF backups are still on disk: only a retry of that cleanup or closing remain.
  if(cleanup)return <div className="paper-delete">
    <p className="paper-delete-name" tabIndex={0} title={paper.title}>{paper.title}</p>
    {error&&<p role="alert" className="paper-delete-error">{error}</p>}
    <footer>
      <button type="button" className="btn" disabled={!!busy} onClick={onCancel}>{tr('关闭')}</button>
      <button type="button" className="btn danger" disabled={!!busy} onClick={onRetryCleanup}>{busy==='cleanup'?tr('删除中…'):tr('重试删除旧 PDF 备份')}</button>
    </footer>
  </div>;
  return <div className="paper-delete">
    <p className="paper-delete-name" tabIndex={0} title={paper.title}>{paper.title}</p>
    {folder&&<p className="paper-delete-line"><strong>{tr('从此文件夹移除')}</strong>{tr('：')}{removalLeavesUnfiled(paper,folder.id)?tr`仅移出“${folder.name}”，文献将进入未分类。`:tr`仅移出“${folder.name}”，其他文件夹和资料保留。`}</p>}
    <p className="paper-delete-line" aria-live="polite">{folder&&<><strong>{tr('从文献库删除')}</strong>{tr('：')}</>}{impactSentence(paper,lists)}</p>
    <p className="paper-delete-backup"><DownloadLink href="/api/backup" download file={exportFiles.backup}><Download size={13}/>{tr('先导出完整备份')}</DownloadLink></p>
    {error&&<p role="alert" className="paper-delete-error">{error}</p>}
    <footer>
      <button type="button" className="btn" disabled={busy} onClick={onCancel}>{tr('取消')}</button>
      {choices.includes('remove')&&<button type="button" className="btn" disabled={busy} onClick={onRemove}>{busy==='remove'?tr('处理中…'):tr('从此文件夹移除')}</button>}
      <button type="button" className="btn danger" disabled={busy||!lists} onClick={onDelete}>{busy==='delete'?tr('删除中…'):tr('从文献库删除')}</button>
    </footer>
  </div>;
}

// 从此文件夹移除: only that membership, through the same guarded write as the menu used (PATCH /papers/{id} with
// folder_ids and expected_fields). Resolves to {ok,message}; on failure nothing is written and the message stays here.
export async function removeFromFolderChoice({paper,folder,folders,reload,request=api}){
  let message='';
  const ok=await removePaperFromFolder({paper,folderId:folder.id,folders,reload,request,notify:text=>{message=text;}});
  return {ok,message:ok?message:message||tr('操作失败，请重试')};
}

// 从文献库删除: DELETE /papers/{id}. A failure keeps the paper and says why; after the delete the list refresh can still
// fail, which is reported without repeating the delete.
// When the paper is deleted but its old-PDF backups could not be removed, the answer is {ok:false,cleanup:true} with the
// server's reason, never full success.
export async function deleteFromLibraryChoice({paper,reload,request=api}){
  let result;
  try{result=await request('/papers/'+encodeURIComponent(paper.id),{method:'DELETE'});}
  catch(failure){return {ok:false,message:tr`删除失败，文献已保留：${failure?.message||tr('请重试')}`};}
  const cleanup=result?.deleted===true&&result?.ok===false;
  try{await reload();}catch{if(!cleanup)return {ok:true,message:tr('文献已删除，但列表暂未刷新。请刷新页面。')};}
  if(cleanup)return {ok:false,cleanup:true,message:result.detail?apiErrorMessage(result.detail):tr('文献已删除，但旧 PDF 备份未能删除；可重试清理')};
  return {ok:true,message:tr('文献已删除')};
}

// Retry removing the old-PDF backups of a paper that is already deleted (DELETE /papers/{id}/replaced-pdfs).
export async function retryCleanupChoice({paper,request=api}){
  try{await request('/papers/'+encodeURIComponent(paper.id)+'/replaced-pdfs',{method:'DELETE'});}
  catch(failure){return {ok:false,cleanup:true,message:failure?.message||tr('旧 PDF 备份仍未能删除，请重试')};}
  return {ok:true,message:tr('文献及其旧 PDF 备份已删除')};
}

// paper: the paper to delete (from the current list); scopeId: the folder whose list the delete started from, or ''.
export function PaperDeleteDialog({paper,scopeId='',folders,reload,notify,onClose,request=api}){
  const [lists,setLists]=useState(null),[busy,setBusy]=useState(''),[error,setError]=useState(''),[cleanup,setCleanup]=useState(false);
  const folder=deleteFolderScope(paper,scopeId,folders);
  useEffect(()=>{let live=true;loadDeleteImpact(paper.id,request).then(value=>{if(live)setLists(value);});return()=>{live=false;};},[paper.id]);
  const cancel=()=>{if(!busy)onClose();};
  async function choose(kind){
    if(busy||kind==='remove'&&!folder)return;
    setBusy(kind);setError('');
    const result=kind==='remove'?await removeFromFolderChoice({paper,folder,folders,reload,request}):kind==='cleanup'?await retryCleanupChoice({paper,request}):await deleteFromLibraryChoice({paper,reload,request});
    setBusy('');
    if(result.cleanup)setCleanup(true);
    if(!result.ok){setError(result.message);return;}
    onClose();if(result.message)notify(result.message);
  }
  return <Modal title={tr('删除文献？')} onClose={cancel}>
    <PaperDeleteConfirm paper={paper} folder={folder} lists={lists} busy={busy} error={error} cleanup={cleanup} onCancel={cancel} onRemove={()=>choose('remove')} onDelete={()=>choose('delete')} onRetryCleanup={()=>choose('cleanup')}/>
  </Modal>;
}
