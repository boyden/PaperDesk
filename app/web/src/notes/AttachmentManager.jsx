import React,{useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Download,File,FileArchive,FileImage,FileSpreadsheet,FileText,MoreHorizontal,Pencil,Plus,RotateCcw,Trash2,X} from 'lucide-react';
import {api,json,Modal} from '../shared/ui';
import {tr,useLanguage} from '../shared/i18n';
import {DownloadStatus,useControlledDownload} from '../shared/DownloadLink';
import {exportFiles} from '../shared/controlledDownload.js';
import {attachmentName,attachmentFileError,attachmentDraftDirty,attachmentKind,attachmentSize,createAttachmentRenameSaver,droppedFiles,splitAttachmentName,sortAttachments,upsertAttachment} from './attachmentModel';

const KIND_ICONS={image:FileImage,text:FileText,table:FileSpreadsheet,archive:FileArchive,file:File};
import './attachment-manager.css';

export function AttachmentManager({paperId,notify=()=>{},leaveGuardRef}){
  const download=useControlledDownload(paperId);
  function downloadAttachment(event,item,fromMenu=false){
    if(event.type==='auxclick'&&event.button!==1)return;
    event.preventDefault();if(fromMenu)closeMenu(true);
    download.run('/api/attachments/'+item.id,{...exportFiles.attachment,filename:item.name});
  }
  const language=useLanguage(),id=useId();
  const [items,setItems]=useState([]),[loading,setLoading]=useState(false),[readError,setReadError]=useState(null),[uploadError,setUploadError]=useState('');
  const [edit,setEdit]=useState(null),[deleting,setDeleting]=useState(null),[operation,setOperation]=useState(''),[leaving,setLeaving]=useState(false);
  const [menu,setMenu]=useState(null),[menuPosition,setMenuPosition]=useState(null);
  // Per-file add queue (PD-REF-004): waiting/uploading/failed rows; a file leaves the queue only once saved.
  const [queue,setQueue]=useState([]),[dropping,setDropping]=useState(false);
  const queueRef=useRef([]),running=useRef(false),nextKey=useRef(0),dragDepth=useRef(0);
  const editRef=useRef(edit),operationRef=useRef(''),pendingLeave=useRef(null),scope=useRef(paperId),alive=useRef(true),readVersion=useRef(0),saver=useRef(null);
  const triggers=useRef(new Map()),popup=useRef(null),pendingFocus=useRef(false);if(!saver.current)saver.current=createAttachmentRenameSaver();
  scope.current=paperId;editRef.current=edit;
  const dirty=attachmentDraftDirty(edit),busy=Boolean(operation),uploading=queue.some(item=>item.status!=='failed');
  function changeEdit(value){editRef.current=value;setEdit(value);}
  function setBusy(value){operationRef.current=value;setOperation(value);}
  function current(pid=paperId){return alive.current&&scope.current===pid;}
  async function refresh(label='附件列表读取失败。'){
    const version=++readVersion.current,pid=paperId;setLoading(true);
    try{const rows=sortAttachments(await api(`/papers/${pid}/attachments`));if(current(pid)&&version===readVersion.current){setItems(rows);setReadError(null);}return rows;}
    catch(error){if(current(pid)&&version===readVersion.current)setReadError({label,error:error.message});throw error;}
    finally{if(current(pid)&&version===readVersion.current)setLoading(false);}
  }
  useEffect(()=>{alive.current=true;saver.current=createAttachmentRenameSaver();setBusy('');setItems([]);changeEdit(null);pendingLeave.current=null;setLeaving(false);setDeleting(null);setMenu(null);setReadError(null);setUploadError('');queueRef.current=[];setQueue([]);running.current=false;dragDepth.current=0;setDropping(false);refresh().catch(()=>{});return()=>{alive.current=false;readVersion.current++;};},[paperId]);
  // Files released outside the attachment area add nothing and must not make the browser open them (leaving the page).
  useEffect(()=>{const guard=event=>{if(event.defaultPrevented||![...(event.dataTransfer?.types||[])].includes('Files'))return;event.preventDefault();if(event.dataTransfer)event.dataTransfer.dropEffect='none';};
    window.addEventListener('dragover',guard);window.addEventListener('drop',guard);return()=>{window.removeEventListener('dragover',guard);window.removeEventListener('drop',guard);};},[]);
  useEffect(()=>{if(!dirty)return;const warn=event=>{event.preventDefault();event.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[dirty]);
  function finishEdit(){changeEdit(null);pendingLeave.current=null;setLeaving(false);}
  function requestLeave(action){
    if(operationRef.current||queueRef.current.some(item=>item.status!=='failed')){notify(tr('附件操作进行中，请稍候。'));return false;}
    if(!attachmentDraftDirty(editRef.current)){finishEdit();setDeleting(null);closeMenu(false);action?.();return true;}
    pendingLeave.current=action;setLeaving(true);closeMenu(false);return false;
  }
  if(leaveGuardRef)leaveGuardRef.current={dirty,busy:busy||uploading,requestLeave};
  useEffect(()=>()=>{if(leaveGuardRef)leaveGuardRef.current=null;},[leaveGuardRef]);
  function closeEdit(){if(operationRef.current)return;if(leaving){pendingLeave.current=null;setLeaving(false);}else finishEdit();}
  function discard(){const action=pendingLeave.current;finishEdit();action?.();}
  function keepEditing(){pendingLeave.current=null;setLeaving(false);}
  function mutateLocal(change){readVersion.current++;setLoading(false);setItems(change);setReadError(null);}
  async function saveRename(){
    const draft=editRef.current;if(operationRef.current||!draft||draft.missing||draft.conflict)return false;
    const validation=attachmentName(draft.draft);if(validation.error){changeEdit({...draft,error:validation.error});return false;}
    const action=pendingLeave.current;let saved;
    setBusy('rename');changeEdit({...draft,error:''});
    try{saved=await saver.current.save({edit:draft,paperId,patch:(aid,body)=>api('/attachments/'+aid,json(body,'PATCH'))});}
    catch(error){
      if(current())changeEdit({...draft,error:error.message});
      // A stale baseline is never silently replaced. The user reviews it first.
      try{const latest=(await refresh()).find(item=>item.id===draft.item.id);if(current())changeEdit({...draft,error:error.message,missing:!latest,conflict:latest&&latest.name!==draft.item.name?latest:null});}catch{}
      return false;
    }finally{if(current())setBusy('');}
    if(!current())return false;
    mutateLocal(rows=>upsertAttachment(rows,saved));finishEdit();
    if(saved.name!==draft.item.name)notify(tr(saved.duplicate_name?'附件已重命名；同名附件均保留，未覆盖。':'附件已重命名。'));
    action?.();
    refresh('改名已保存，列表刷新失败。').catch(()=>{});
    return true;
  }
  function setQueued(change){queueRef.current=change(queueRef.current);setQueue(queueRef.current);}
  // Selected or dropped files: each is checked, then sent one by one. Invalid files fail in place without a request.
  function addFiles(files){
    const list=[...(files||[])];if(!list.length)return Promise.resolve();setUploadError('');
    setQueued(items=>[...items,...list.map(file=>{const error=attachmentFileError(file);return {key:'q'+(nextKey.current++),file,name:file.name||tr('未命名文件'),size:file.size,status:error?'failed':'waiting',error,final:Boolean(error)};})]);
    return drain();
  }
  async function drain(){
    if(running.current)return;running.current=true;const pid=paperId;
    try{
      for(let item=queueRef.current.find(entry=>entry.status==='waiting');item&&current(pid);item=queueRef.current.find(entry=>entry.status==='waiting')){
        const key=item.key;setQueued(items=>items.map(entry=>entry.key===key?{...entry,status:'uploading',error:''}:entry));
        let saved;
        try{const data=new FormData();data.append('file',item.file);saved=await api(`/papers/${pid}/attachments`,{method:'POST',body:data});}
        catch(error){if(current(pid))setQueued(items=>items.map(entry=>entry.key===key?{...entry,status:'failed',error:error.message}:entry));continue;}
        if(!current(pid))return;
        setQueued(items=>items.filter(entry=>entry.key!==key));
        try{const rows=await refresh('附件已添加，列表刷新失败。'),added=rows.find(row=>row.id===saved.id);if(current(pid))notify(tr(added&&rows.some(row=>row.id!==added.id&&row.name===added.name)?'附件已添加；同名附件均保留，未覆盖。':'附件已添加。'));}
        catch{if(current(pid))notify(tr('附件已添加，请重试刷新列表。'));}
      }
    }finally{if(scope.current===pid)running.current=false;}
  }
  function retry(key){setQueued(items=>items.map(entry=>entry.key===key&&!entry.final?{...entry,status:'waiting',error:''}:entry));return drain();}
  function dismiss(key){setQueued(items=>items.filter(entry=>entry.key!==key));}
  const hasFiles=event=>[...(event.dataTransfer?.types||[])].includes('Files');
  function dragEnter(event){if(!hasFiles(event))return;event.preventDefault();dragDepth.current++;setDropping(true);}
  function dragOver(event){if(!hasFiles(event))return;event.preventDefault();if(event.dataTransfer)event.dataTransfer.dropEffect='copy';}
  function dragLeave(event){if(!hasFiles(event))return;dragDepth.current=Math.max(0,dragDepth.current-1);if(!dragDepth.current)setDropping(false);}
  function drop(event){
    if(!hasFiles(event))return;event.preventDefault();event.stopPropagation();dragDepth.current=0;setDropping(false);
    const {files,folders}=droppedFiles(event.dataTransfer);
    if(folders.length)notify(tr('文件夹不能作为附件，请选择其中的文件。'));
    return addFiles(files);
  }
  async function remove(){
    if(operationRef.current||!deleting)return;const item=deleting;setBusy('delete');
    try{await api('/attachments/'+item.id,{method:'DELETE'});}
    catch(error){if(current())setDeleting({...item,error:error.message});return;}
    finally{if(current())setBusy('');}
    if(!current())return;mutateLocal(rows=>rows.filter(row=>row.id!==item.id));setDeleting(null);notify(tr('附件已删除。'));refresh('附件已删除，列表刷新失败。').catch(()=>{});
  }
  function closeMenu(restore=true){const button=triggers.current.get(menu?.id);setMenu(null);setMenuPosition(null);pendingFocus.current=false;if(restore)button?.focus({preventScroll:true});}
  function openMenu(item,focus='first'){if(busy)return;if(menu?.id===item.id){closeMenu();return;}pendingFocus.current=focus;setMenuPosition(null);setMenu(item);}
  useLayoutEffect(()=>{
    if(!menu)return;
    const place=()=>{const button=triggers.current.get(menu.id);if(!button||!popup.current)return;const anchor=button.getBoundingClientRect(),v=window.visualViewport,left=v?.offsetLeft||0,top=v?.offsetTop||0,width=v?.width||window.innerWidth,height=v?.height||window.innerHeight,w=Math.min(180,Math.max(0,width-16)),h=Math.min(popup.current.getBoundingClientRect().height,Math.max(0,height-16));setMenuPosition({left:Math.max(left+8,Math.min(anchor.right-w,left+width-w-8)),top:Math.max(top+8,Math.min(anchor.bottom+4+h<=top+height-8?anchor.bottom+4:anchor.top-h-4,top+height-h-8)),width:w,maxHeight:Math.max(0,height-16)});};
    place();window.addEventListener('resize',place);window.addEventListener('scroll',place,true);return()=>{window.removeEventListener('resize',place);window.removeEventListener('scroll',place,true);};
  },[menu]);
  useLayoutEffect(()=>{if(menu&&menuPosition&&pendingFocus.current){const nodes=[...popup.current.querySelectorAll('[role="menuitem"]')],target=pendingFocus.current==='last'?nodes.at(-1):nodes[0];pendingFocus.current=false;target?.focus({preventScroll:true});}},[menu,menuPosition]);
  useEffect(()=>{
    if(!menu)return;const outside=event=>{if(!popup.current?.contains(event.target)&&!triggers.current.get(menu.id)?.contains(event.target))closeMenu(false);};
    const escape=event=>{if(event.key==='Escape'&&!event.isComposing&&!event.defaultPrevented){event.preventDefault();event.stopImmediatePropagation();closeMenu();}};
    document.addEventListener('pointerdown',outside,true);window.addEventListener('keydown',escape,true);return()=>{document.removeEventListener('pointerdown',outside,true);window.removeEventListener('keydown',escape,true);};
  },[menu]);
  function menuKeys(event){
    if(event.isComposing)return;if(event.key==='Tab'){closeMenu();return;}if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;
    event.preventDefault();event.stopPropagation();const nodes=[...popup.current.querySelectorAll('[role="menuitem"]')],at=nodes.indexOf(document.activeElement),next=event.key==='Home'?0:event.key==='End'?nodes.length-1:at<0?0:(at+(event.key==='ArrowDown'?1:-1)+nodes.length)%nodes.length;nodes[next]?.focus({preventScroll:true});
  }
  function beginRename(item){closeMenu(false);changeEdit({item,draft:item.name,error:''});setLeaving(false);pendingLeave.current=null;}
  function handleEscape(event){
    if(event.key!=='Escape'||event.isComposing||event.defaultPrevented||(!edit&&!deleting))return;event.preventDefault();event.stopPropagation();
    if(busy)return;if(edit)closeEdit();else setDeleting(null);
  }
  const when=item=>Number.isFinite(item.created)?new Date(item.created*1000).toLocaleString(language==='en'?'en-US':'zh-CN'):tr('添加时间未知');
  return <section className={'attachment-manager'+(dropping?' is-dropping':'')} aria-label={tr('附件')} onKeyDown={handleEscape} onDragEnter={dragEnter} onDragOver={dragOver} onDragLeave={dragLeave} onDrop={drop}>
    <div className="attachment-manager-heading"><h3>{tr('附件')}{items.length>0&&<small>{items.length}</small>}</h3><label className="btn small attachment-upload"><Plus size={13}/>{tr('添加')}<input type="file" multiple aria-label={tr('添加附件')} onChange={async event=>{const element=event.currentTarget,files=[...(element.files||[])];element.value='';await addFiles(files);}}/></label></div>
    {dropping&&<div className="attachment-drop-hint" aria-hidden="true">{tr('松开即可添加到这篇论文')}</div>}
    {uploadError&&<p className="attachment-error" role="alert">{tr(uploadError)}</p>}
    {readError&&<div className="attachment-read-error" role="alert"><p>{tr(readError.label)} {tr(readError.error)}</p><button type="button" className="btn small" disabled={loading||busy} onClick={()=>refresh(readError.label).catch(()=>{})}>{tr('重试刷新列表')}</button></div>}
    {loading&&!items.length&&<p role="status" className="fineprint">{tr('正在读取附件…')}</p>}
    {!loading&&!readError&&!items.length&&!queue.length&&<p className="attachment-empty">{tr('可拖入文件')}</p>}
    {queue.length>0&&<ul className="attachment-queue" aria-label={tr('添加进度')}>{queue.map(entry=><li key={entry.key} className={'attachment-queue-item is-'+entry.status}>
      <span className="attachment-queue-name" title={entry.name}>{entry.name}</span>
      <span className="attachment-queue-state" role={entry.status==='failed'?'alert':'status'}>{entry.status==='failed'?tr(entry.error||'添加失败'):tr(entry.status==='uploading'?'正在添加…':'等待添加')}</span>
      {entry.status==='failed'&&<span className="attachment-queue-actions">{!entry.final&&<button type="button" className="btn small" onClick={()=>retry(entry.key)}><RotateCcw size={12}/>{tr('重试')}</button>}<button type="button" className="icon-btn" aria-label={tr('移除这条记录')+' · '+entry.name} onClick={()=>dismiss(entry.key)}><X size={13}/></button></span>}
    </li>)}</ul>}
    <div className="attachment-items">{items.map(item=>{const Icon=KIND_ICONS[attachmentKind(item.name)],{base,ext}=splitAttachmentName(item.name);return <div className="attachment-item" key={item.id}>
      <a className="attachment-download" href={'/api/attachments/'+item.id} download={item.name} title={item.name} onClick={event=>downloadAttachment(event,item)} onAuxClick={event=>downloadAttachment(event,item)}><Icon size={14} aria-hidden="true"/><span className="attachment-display-name"><span className="attachment-name-base">{base}</span>{ext&&<span className="attachment-name-ext">{ext}</span>}</span></a>
      <span className="attachment-size">{attachmentSize(item.size)}</span>
      <button ref={node=>{if(node)triggers.current.set(item.id,node);else triggers.current.delete(item.id);}} type="button" className="icon-btn attachment-more" disabled={busy} aria-label={tr('附件操作')+' · '+item.name} aria-haspopup="menu" aria-expanded={menu?.id===item.id} aria-controls={menu?.id===item.id?id+'-menu':undefined} onClick={()=>openMenu(item)} onKeyDown={event=>{if(!event.isComposing&&['ArrowDown','ArrowUp'].includes(event.key)){event.preventDefault();event.stopPropagation();openMenu(item,event.key==='ArrowUp'?'last':'first');}}}><MoreHorizontal size={16}/></button>
    </div>;})}</div>
    {menu&&createPortal(<div ref={popup} id={id+'-menu'} role="menu" aria-label={tr('附件操作')} className="attachment-actions-menu" data-attachment-menu-open="true" onKeyDown={menuKeys} style={menuPosition?{...menuPosition,visibility:'visible'}:{left:0,top:0,visibility:'hidden'}}><p className="attachment-menu-detail">{attachmentSize(menu.size)} · {tr('添加于')} <time dateTime={Number.isFinite(menu.created)?new Date(menu.created*1000).toISOString():undefined}>{when(menu)}</time></p><button type="button" role="menuitem" onClick={()=>beginRename(menu)}><Pencil size={14}/>{tr('重命名')}</button><a role="menuitem" href={'/api/attachments/'+menu.id} download={menu.name} onClick={event=>downloadAttachment(event,menu,true)} onAuxClick={event=>downloadAttachment(event,menu,true)}><Download size={14}/>{tr('下载')}</a><button type="button" role="menuitem" onClick={()=>{const item=menu;closeMenu(false);setDeleting(item);}}><Trash2 size={14}/>{tr('删除附件')}</button></div>,document.body)}
    <DownloadStatus {...download}/>
    {edit&&<Modal title={tr('重命名附件')} onClose={closeEdit}><form onSubmit={event=>{event.preventDefault();return saveRename();}}><label className="field" htmlFor={id+'-name'}>{tr('附件名称')}<input id={id+'-name'} value={edit.draft} disabled={busy} aria-invalid={Boolean(edit.error)} aria-describedby={edit.error?id+'-name-error':undefined} onChange={event=>changeEdit({...editRef.current,draft:event.target.value,error:''})}/></label>
      {edit.error&&<p id={id+'-name-error'} role="alert" className="attachment-error">{tr(edit.error)}</p>}
      {edit.missing&&<p className="attachment-error" role="alert">{tr('附件已不存在；草稿已保留，可复制名称后取消。')}</p>}
      {edit.conflict&&<div className="attachment-conflict" role="alert"><p>{tr('附件当前名称：')}<span>{edit.conflict.name}</span></p><button type="button" className="btn small" disabled={busy} onClick={()=>changeEdit({...editRef.current,item:editRef.current.conflict,conflict:null,error:''})}>{tr('以最新名称继续编辑')}</button><p className="fineprint">{tr('核对后再保存，不会自动覆盖当前名称。')}</p></div>}
      <footer><button type="button" className="btn" disabled={busy} onClick={closeEdit}>{tr('取消')}</button><button className="btn primary" disabled={busy||Boolean(edit.conflict)||edit.missing} type="submit">{tr(operation==='rename'?'保存中…':'保存')}</button></footer>
      {leaving&&<section className="attachment-leave-confirm" role="alertdialog" aria-label={tr('附件名称有未保存的修改')}><p>{tr('有未保存的修改，离开前如何处理？')}</p><div><button type="button" className="btn primary" disabled={busy||Boolean(edit.conflict)||edit.missing} onClick={saveRename}>{tr('保存并离开')}</button><button type="button" className="btn" disabled={busy} onClick={discard}>{tr('放弃修改')}</button><button type="button" className="btn" disabled={busy} onClick={keepEditing}>{tr('继续编辑')}</button></div></section>}
    </form></Modal>}
    {deleting&&<Modal title={tr('删除附件？')} onClose={()=>{if(!operationRef.current)setDeleting(null);}}><p className="attachment-confirm-name">{deleting.name}</p><p>{tr('只删除这份附件，其他附件不受影响。')}</p>{deleting.error&&<p className="attachment-error" role="alert">{tr(deleting.error)}</p>}<footer><button type="button" className="btn" disabled={busy} onClick={()=>setDeleting(null)}>{tr('取消')}</button><button type="button" className="btn danger" disabled={busy} onClick={remove}>{tr(operation==='delete'?'删除中…':'确认删除')}</button></footer></Modal>}
  </section>;
}
