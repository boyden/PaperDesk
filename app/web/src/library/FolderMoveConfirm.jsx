import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {tr} from '../shared/i18n';
import {Modal,api,json} from '../shared/ui';
import {folderMovePlan,createFolderMutation} from './libraryFolderActions';
import {folderDropState,folderPath} from './folderDragModel.js';
import './folder-actions.css';

export function useFolderMove({folders,papers,reload,notify}){
  const [plan,setPlan]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[committed,setCommitted]=useState(false),session=useRef(null);
  // placement {beforeId,expected}: commit the insertion position with the move in one request (PD-FLD-007).
  function requestMove(ids,targetId,placement=null){
    if(plan||session.current?.busy)return;
    try{const next=folderMovePlan({folders,papers,ids,targetId});session.current=createFolderMutation({write:body=>placement?api('/sidebar-order',json({scope:targetId||'',paper_ids:body.ids,before_id:placement.beforeId,expected_order:placement.expected,move:true})):api('/papers/bulk-update',json(body)),onWritten:()=>setCommitted(true),refresh:reload});setError('');setCommitted(false);setPlan(next);}
    catch(error){notify(tr(error.message));}
  }
  function cancel(){if(session.current?.busy)return;session.current?.cancel();setPlan(null);}
  async function confirm(){
    if(!plan||session.current?.busy)return;
    setBusy(true);setError('');
    try{if(!session.current.written)folderMovePlan({folders,papers,ids:plan.ids,targetId:plan.targetId});await session.current.run({ids:[...plan.ids],values:{folder_ids:plan.targetId?[plan.targetId]:[]}});setPlan(null);notify(tr`已移动 ${plan.count} 篇文献`);}
    catch(error){
      if(!session.current.written&&error?.status===409){setPlan(null);notify(tr(error.message));try{await reload();}catch{}return;}
      setError(session.current.written?tr('文献已移动，但列表暂未刷新。请重试刷新。'):tr(error.message));
    }
    finally{setBusy(false);}
  }
  return {requestMove,dialog:plan&&createPortal(<FolderMoveConfirm plan={plan} busy={busy} error={error} committed={committed} onConfirm={confirm} onCancel={cancel}/>,document.body)};
}

export function FolderMoveConfirm({plan,onConfirm,onCancel,busy=false,error='',committed=false}){
  const cancel=useRef(null);
  useEffect(()=>{const previous=document.activeElement;cancel.current?.focus({preventScroll:true});return()=>{if(previous?.isConnected)previous.focus?.({preventScroll:true});};},[]);
  function keys(event){
    if(event.key!=='Tab')return;
    const controls=[...event.currentTarget.closest('[role="dialog"]').querySelectorAll('button:not(:disabled),summary,[tabindex="0"]')];
    const first=controls[0],last=controls[controls.length-1];
    if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}
  }
  return <Modal title={tr('移动文献')} onClose={()=>{if(!busy)onCancel();}}><div className="folder-move-confirm" onKeyDown={keys}>
    <p>{tr`将移动 ${plan.count} 篇文献`}{plan.targetId?<> → <strong>{plan.targetName}</strong></>:<> → {tr('未分类')}</>}</p>
    <p className="fineprint">{tr('移动会替换全部原文件夹归属，不会删除论文或 PDF。')}</p>
    <ul className="folder-move-groups">{plan.groups.map((group,index)=><li key={index}><strong>{tr`${group.count} 篇`}</strong> · {tr('从 ')}{group.sources.length?group.sources.map(name=>name===null?tr('已失效的文件夹'):name).join('、'):tr('未分类')}{plan.targetId?<>{tr(' 移至 ')}{plan.targetName}{tr('，仅保留 ')}{plan.targetName}</>:tr(' 移至未分类，清除全部文件夹归属')}</li>)}</ul>
    {error&&<p className="folder-action-error" role="alert">{error}</p>}
    <footer><button ref={cancel} type="button" className="btn" disabled={busy} onClick={onCancel}>{committed?tr('关闭'):tr('取消')}</button><button type="button" className="btn primary" disabled={busy} onClick={onConfirm}>{busy?tr('处理中…'):committed?tr('重试刷新'):tr('确认移动')}</button></footer>
  </div></Modal>;
}

// Moving a folder to another parent (or the top level) is confirmed first with its old and new path (PD-FLD-003).
export function useFolderReparent({folders,reload,notify,onMoved}){
  const [plan,setPlan]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
  function request(folderId,targetId){
    if(plan||busy)return false;
    const state=folderDropState(folders,folderId,targetId);
    if(!state.valid){if(state.reason==='unchanged')notify(tr('文件夹已在该位置'));return false;}
    setError('');setPlan({folderId,targetId,from:state.from,to:state.to});return true;
  }
  function cancel(){if(!busy)setPlan(null);}
  async function confirm(){
    if(!plan||busy)return;
    const state=folderDropState(folders,plan.folderId,plan.targetId);
    if(!state.valid){setError(tr(state.reason==='missing'?'文件夹已不存在，请刷新后重试':'不能移动到自身或其子文件夹'));return;}
    setBusy(true);setError('');
    try{await api('/folders/'+plan.folderId,json({parent_id:plan.targetId},'PATCH'));setPlan(null);onMoved?.(plan);notify(tr('已移动到 ')+(plan.targetId?folderPath(folders,plan.targetId):tr('顶层')));try{await reload();}catch(e){notify(e.message);}}
    catch(e){setError(e.message);}
    finally{setBusy(false);}
  }
  return {request,dialog:plan&&createPortal(<Modal title={tr('移动文件夹')} onClose={cancel}><div className="folder-move-confirm">
    <p>{tr('原位置：')}<strong>{plan.from}</strong></p><p>{tr('新位置：')}<strong>{plan.to}</strong></p>
    <p className="fineprint">{tr('子文件夹和论文归属随之移动，不会删除任何论文。')}</p>
    {error&&<p className="folder-action-error" role="alert">{error}</p>}
    <footer><button type="button" className="btn" disabled={busy} onClick={cancel} autoFocus>{tr('取消')}</button><button type="button" className="btn primary" disabled={busy} onClick={confirm}>{busy?tr('处理中…'):tr('确认移动')}</button></footer>
  </div></Modal>,document.body)};
}
