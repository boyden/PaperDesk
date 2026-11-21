// "从备份合并恢复" (PD-DAT-002/004/005/006): choose a ZIP → the server checks it and previews the merge without
// changing anything → apply (restore point first, then one transaction) or cancel. The latest saved restore report
// stays visible below. State and wording: restoreModel.js.
import React,{useEffect,useReducer,useRef,useState} from 'react';
import {FileUp,LoaderCircle} from 'lucide-react';
import {tr} from '../shared/i18n';
import {api} from '../shared/ui';
import {apiErrorMessage} from '../shared/apiErrorMessage';
import {RESTORE_IDLE,restoreBusy,restoreItems,restoreReducer,restoreSummaryLines,restoreWarnings,reportHeadline} from './restoreModel';
import './restore-backup.css';

function Report({report,folder}){
  if(!report)return null;
  return <details className="restore-report">
    <summary>{reportHeadline(report)}</summary>
    {report.error&&<p className="restore-error">{apiErrorMessage(report.error)}</p>}
    {report.note&&<p className="fineprint">{tr(report.note)}</p>}
    <ul>{restoreSummaryLines(report.summary).map(line=><li key={line}>{line}</li>)}</ul>
    {report.restore_point&&<p className="fineprint">{tr("恢复前的恢复点：")}<code>{report.restore_point}</code></p>}
    {folder&&<p className="fineprint">{tr("恢复报告保存在：")}<code>{folder}</code></p>}
  </details>;
}

export function RestoreBackup({notify,reload}){
  const [state,dispatch]=useReducer(restoreReducer,RESTORE_IDLE),[reports,setReports]=useState(null),file=useRef(),chooser=useRef(),heading=useRef();
  const loadReports=()=>api('/restore/reports').then(setReports).catch(()=>{});
  useEffect(()=>{loadReports();},[]);
  useEffect(()=>{if(state.phase==='preview')heading.current?.focus();},[state.phase,state.preview]);
  async function choose(event){
    const chosen=event.target.files[0];event.target.value='';
    if(!chosen)return;
    dispatch({type:'choose',name:chosen.name});
    const form=new FormData();form.append('file',chosen);
    try{dispatch({type:'previewed',preview:await api('/restore/previews',{method:'POST',body:form})});}
    catch(error){dispatch({type:'failed',message:error.message});}
  }
  async function apply(){
    const id=state.preview.id;
    dispatch({type:'apply'});
    try{
      const report=await api(`/restore/previews/${id}/apply`,{method:'POST'});
      dispatch({type:'applied',report});notify(tr("恢复完成，报告已保存"));
      await reload();
    }catch(error){
      if(error.status===409){
        try{dispatch({type:'changed',preview:await api(`/restore/previews/${id}`),message:error.message});return;}catch{}
      }
      dispatch({type:'failed',message:error.message});
      api(`/restore/previews/${id}`,{method:'DELETE'}).catch(()=>{});
    }finally{loadReports();}
  }
  function cancel(){
    const id=state.preview?.id;dispatch({type:'cancel'});
    if(id)api(`/restore/previews/${id}`,{method:'DELETE'}).catch(()=>{});
    requestAnimationFrame(()=>chooser.current?.focus());
  }
  const busy=restoreBusy(state),preview=state.phase==='preview'||state.phase==='applying'?state.preview:null;
  const items=restoreItems(preview),warnings=restoreWarnings(preview);
  return <div className="restore-backup">
    <button type="button" ref={chooser} className="btn full-width" disabled={busy||!!preview} onClick={()=>file.current.click()}>{state.phase==='checking'?<LoaderCircle className="spin" size={16}/>:<FileUp size={16}/>}{tr(" 从备份合并恢复")}</button>
    <input type="file" accept=".zip,application/zip" ref={file} className="hidden" tabIndex={-1} aria-hidden="true" onChange={choose}/>
    <p className="restore-status" role="status" aria-live="polite">
      {state.phase==='checking'?tr`正在校验 ${state.name}…`:state.phase==='applying'?tr("正在生成恢复点并应用恢复，请勿关闭 PaperDesk…"):''}
    </p>
    {state.error&&<p className="restore-error" role="alert">{state.error}</p>}
    {preview&&<section className="restore-preview" aria-labelledby="restore-preview-title">
      <h4 id="restore-preview-title" tabIndex={-1} ref={heading}>{tr`恢复预览：${preview.name}`}</h4>
      <p className="fineprint">{tr("预览不会修改文献库。应用前会自动生成恢复点；已有内容不会被覆盖，冲突的笔记另存为带 restore-conflict 标签的副本。")}</p>
      <ul>{restoreSummaryLines(preview.summary).map(line=><li key={line}>{line}</li>)}</ul>
      {warnings.map(text=><p key={text} className="restore-warning">{text}</p>)}
      {items.length>0&&<details><summary>{tr`逐篇查看（${items.length}）`}</summary>
        <ul className="restore-items">{items.map(item=><li key={item.id} className={'is-'+item.status}><strong>{item.title||item.id}</strong><span>{item.detail}</span></li>)}</ul>
      </details>}
      <div className="restore-actions">
        <button type="button" className="btn primary" disabled={busy||preview.space?.enough===false} onClick={apply}>{state.phase==='applying'&&<LoaderCircle className="spin" size={16}/>}{tr("应用恢复")}</button>
        <button type="button" className="btn" disabled={busy} onClick={cancel}>{tr("取消")}</button>
      </div>
    </section>}
    <Report report={state.report||reports?.reports?.[0]} folder={reports?.folder}/>
  </div>;
}
