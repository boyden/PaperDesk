import {tr} from '../shared/i18n';
import {DownloadLink} from '../shared/DownloadLink';
import {exportFiles} from '../shared/controlledDownload.js';
import React,{useEffect,useRef,useState} from 'react';
import {api,json,Modal} from '../shared/ui';
import {pageSelection,togglePageSelection} from './libraryList';
import {folderDeleteSummary,createFolderMutation,folderMissing,settleMissingFolder} from './libraryFolderActions';
import {useFolderMove} from './folderMoves.js';
import {folderPath,isDescendant} from './folderDragModel.js';
import {siblingIds} from './sidebarOrderModel.js';
import './folder-actions.css';
export function BulkToolbar({selected,setSelected,rows,pageRows=rows,folders,reload,notify,layout='list'}){
  const [tag,setTag]=useState(''),[busy,setBusy]=useState(false);
  const pageState=pageSelection(pageRows,selected),allResultsSelected=pageSelection(rows,selected).all;
  const pageCheckbox=useRef(null);
  const moving=useFolderMove({folders,papers:rows,reload,notify});
  useEffect(()=>{if(pageCheckbox.current)pageCheckbox.current.indeterminate=pageState.some;},[pageState.some,layout]);
  async function apply(values){setBusy(true);try{const r=await api('/papers/bulk-update',json({ids:selected,values}));await reload();notify(tr`已更新 ${r.updated} 篇文献`);}catch(e){notify(e.message);}finally{setBusy(false);}}
  if(!selected.length&&(layout==='list'||!pageRows.length))return null;
  return <>
    {layout==='grid'&&<div className="library-page-selection"><label><input ref={pageCheckbox} type="checkbox" aria-label={tr("选择当前页")} checked={pageState.all} disabled={!pageRows.length||busy} onChange={e=>setSelected(current=>togglePageSelection(current,pageRows,e.target.checked))}/>{tr("选择当前页")}</label></div>}
    {selected.length>0&&<div className="bulk-toolbar"><strong>{tr("已选 ")}{selected.length}{tr(" 篇")}</strong>{pageState.all&&rows.length>pageRows.length&&!allResultsSelected&&<button type="button" disabled={busy} onClick={()=>setSelected(rows.map(p=>p.id))}>{tr`选择全部 ${rows.length} 条筛选结果`}</button>}
      <select aria-label={tr("批量移动到文件夹")} value="" disabled={busy} onChange={e=>moving.requestMove(selected,e.target.value==='ungrouped'?'':e.target.value)}><option value="" disabled>{tr("移动到…")}</option><option value="ungrouped">{tr("未分类")}</option>{folders.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select>
      <select aria-label={tr("批量修改阅读状态")} value="" disabled={busy} onChange={e=>apply({status:e.target.value})}><option value="" disabled>{tr("阅读状态…")}</option><option value="unread">{tr("未读")}</option><option value="reading">{tr("阅读中")}</option><option value="done">{tr("已读")}</option></select>
      <input className="bulk-tag" aria-label={tr("批量添加标签")} disabled={busy} value={tag} onChange={e=>setTag(e.target.value)} placeholder={tr("添加标签")}/><button disabled={!tag.trim()||busy} onClick={()=>apply({add_tags:tag.split(/[,，]/).map(t=>t.trim()).filter(Boolean)})}>{tr("添加")}</button>
      <DownloadLink href={'/api/export/bibtex?ids='+selected.join(',')} file={{...exportFiles.bib,filename:'references.bib'}}>{tr("导出所选引用")}</DownloadLink><button disabled={busy} onClick={()=>setSelected([])}>{tr("取消选择")}</button>
    </div>}
  </>;

}
export function FolderDeleteConfirm({folder,summary,busy,onCancel,onConfirm,cancelRef}){
  return <section className="folder-delete-confirm" role="alertdialog" aria-label={tr('删除文件夹')}><p>{tr('确认删除文件夹 ')}<strong>{folder.name}</strong>？</p><dl className="folder-delete-counts"><div><dt>{tr('直接归属')}</dt><dd><strong>{summary.directCount===null?tr('未读取'):summary.directCount}</strong>{tr(' 篇')}</dd></div><div><dt>{tr('直接子文件夹')}</dt><dd><strong>{summary.childCount}</strong>{tr(' 个')}</dd></div></dl><p>{tr('只删除此文件夹及其归属关系，保留全部论文和 PDF。子文件夹升为顶层，各自后代及归属不变。')}</p><p>{tr('其他文件夹归属保持不变；仅失去全部归属的论文进入未分类。')}{summary.unfiledCount!==null&&<> {tr`本次 ${summary.unfiledCount} 篇将进入未分类。`}</>}</p><footer><button ref={cancelRef} type="button" className="btn" disabled={busy} onClick={onCancel}>{tr('取消')}</button><button type="button" className="btn text-danger" disabled={busy||summary.directCount===null} onClick={onConfirm}>{busy?tr('删除中…'):tr('确认删除文件夹')}</button></footer></section>;
}

// In-place rename from the folder menu (PD-FLD-003): name only; the server keeps the parent and rejects same-name siblings.
export const renameFolder=(folder,name)=>api('/folders/'+folder.id,json({name},'PATCH'));
// Creating from a paper's target tree (PD-FLD-008): the server trims and refuses empty and same-name siblings.
export const createFolder=(name,parentId=null)=>api('/folders',json({name,parent_id:parentId||null}));

// Deleting from the folder menu (PD-FLD-004): only the confirmation, no management dialog around it.
export function FolderDeleteDialog({folder,folders,papers,onDeleted,onClose,reload,notify}){
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[committed,setCommitted]=useState(false),operation=useRef(null),cancelRef=useRef(null);
  async function confirm(){
    if(operation.current?.busy)return;
    if(!operation.current)operation.current=createFolderMutation({write:()=>api('/folders/'+folder.id,{method:'DELETE'}),onWritten:()=>{setCommitted(true);onDeleted?.(folder.id);},refresh:reload});
    setBusy(true);setError('');
    try{await operation.current.run();onClose();notify(tr('文件夹已删除，论文与 PDF 均已保留'));}
    catch(error){if(!operation.current.written&&folderMissing(error)){await settleMissingFolder({folderId:folder.id,reload,onDeleted,onClose,notify,label:tr});return;}setError(operation.current.written?tr('文件夹已删除，但列表暂未刷新。请重试刷新。'):tr(error.message));}
    finally{setBusy(false);}
  }
  function cancel(){if(!operation.current?.busy)onClose();}
  return <Modal title={tr('删除文件夹')} onClose={cancel}><div className="folder-editor">
    {committed?<footer><button type="button" className="btn" disabled={busy} onClick={onClose}>{tr('关闭')}</button><button type="button" className="btn primary" disabled={busy} onClick={confirm}>{busy?tr('处理中…'):tr('重试刷新')}</button></footer>
      :<FolderDeleteConfirm folder={folder} summary={folderDeleteSummary(folder,folders,papers)} busy={busy} cancelRef={cancelRef} onCancel={cancel} onConfirm={confirm}/>}
    {error&&<p role="alert" className="folder-action-error">{error}</p>}
  </div></Modal>;
}

export function FolderEditor({folder,folders,papers,onDeleted,onClose,reload,notify}){
  const [name,setName]=useState(folder.name),[parent,setParent]=useState(folder.parent_id||''),[deleting,setDeleting]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[committed,setCommitted]=useState('');
  const operation=useRef(null),deleteButton=useRef(null),cancelDelete=useRef(null),wasDeleting=useRef(false),summary=folderDeleteSummary(folder,folders,papers);
  useEffect(()=>{if(deleting&&!committed)cancelDelete.current?.focus({preventScroll:true});else if(wasDeleting.current&&!committed)deleteButton.current?.focus({preventScroll:true});wasDeleting.current=deleting&&!committed;},[deleting,committed]);
  // Keyboard alternative to dragging: one step among siblings, saved at once (same write as the drop).
  const siblings=siblingIds(folders,folder.parent_id);
  async function shift(step){
    const at=siblings.indexOf(folder.id),to=at+step;
    if(at<0||to<0||to>=siblings.length||busy)return;
    setBusy(true);setError('');
    try{await api('/folders/'+folder.id+'/order',json({parent_id:folder.parent_id||null,before_id:step<0?siblings[to]:(siblings[to+1]??null),expected_parent:folder.parent_id||null,expected_order:siblings}));await reload();notify(tr('已调整同级顺序'));}
    catch(error){setError(error?.status===409?tr('文件夹已变化，请关闭后重新打开'):tr(error.message));if(error?.status===409)reload().catch(()=>{});}
    finally{setBusy(false);}
  }
  function cancel(){if(operation.current?.busy)return;if(deleting&&!committed)setDeleting(false);else onClose();}
  async function execute(kind){
    if(operation.current?.busy)return;
    if(!operation.current||!operation.current.written){operation.current=createFolderMutation({write:()=>api('/folders/'+folder.id,kind==='delete'?{method:'DELETE'}:json({name,parent_id:parent},'PATCH')),onWritten:()=>{setCommitted(kind);if(kind==='delete')onDeleted?.(folder.id);},refresh:reload});}
    setBusy(true);setError('');
    try{await operation.current.run();onClose();if(kind==='delete')notify(tr('文件夹已删除，论文与 PDF 均已保留'));}
    catch(error){if(kind==='delete'&&!operation.current.written&&folderMissing(error)){await settleMissingFolder({folderId:folder.id,reload,onDeleted,onClose,notify,label:tr});return;}setError(operation.current.written?tr(kind==='delete'?'文件夹已删除，但列表暂未刷新。请重试刷新。':'文件夹已保存，但列表暂未刷新。请重试刷新。'):tr(error.message));}
    finally{setBusy(false);}
  }
  return <Modal title={tr("整理文件夹")} onClose={cancel}><form className="folder-editor" onSubmit={event=>{event.preventDefault();if(!deleting)execute('save');}}><fieldset disabled={busy||deleting||!!committed}><label className="field">{tr("名称")}<input required value={name} onChange={e=>setName(e.target.value)}/></label><label className="field">{tr("上级文件夹")}<select value={parent} onChange={e=>setParent(e.target.value)}><option value="">{tr("顶层")}</option>{folders.filter(f=>f.id!==folder.id&&!isDescendant(folders,folder.id,f.id)).map(f=><option key={f.id} value={f.id}>{folderPath(folders,f.id)}</option>)}</select></label>
    <div className="folder-shift" role="group" aria-label={tr('同级顺序')}><button type="button" className="btn" disabled={!siblings.length||siblings[0]===folder.id} onClick={()=>shift(-1)}>{tr('同级上移')}</button><button type="button" className="btn" disabled={!siblings.length||siblings[siblings.length-1]===folder.id} onClick={()=>shift(1)}>{tr('同级下移')}</button></div><p className="fineprint">{tr("也可拖动文献到左侧文件夹，或拖动文件夹调整层级。")}</p></fieldset>
    {deleting&&!committed&&<FolderDeleteConfirm folder={folder} summary={summary} busy={busy} cancelRef={cancelDelete} onCancel={()=>setDeleting(false)} onConfirm={()=>execute('delete')}/>}
    {error&&<p role="alert" className="folder-action-error">{error}</p>}
    {committed?<footer><button type="button" className="btn" disabled={busy} onClick={onClose}>{tr('关闭')}</button><button type="button" className="btn primary" disabled={busy} onClick={()=>execute(committed)}>{busy?tr('处理中…'):tr('重试刷新')}</button></footer>:!deleting&&<footer><button ref={deleteButton} type="button" className="btn text-danger" disabled={busy} onClick={()=>{setError('');setDeleting(true);}}>{tr('删除文件夹')}</button><button type="button" className="btn" disabled={busy} onClick={cancel}>{tr('取消')}</button><button type="submit" className="btn primary" disabled={busy}>{busy?tr('保存中…'):tr('保存')}</button></footer>}
  </form></Modal>;
}
