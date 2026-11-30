// "从备份合并恢复" (PD-DAT-002/004/005/006): choose a ZIP → the server checks it and previews the merge without
// changing anything → apply (restore point first, then one transaction) or cancel. The latest saved restore report
// stays visible below. State and wording: restoreModel.js.
import React,{useEffect,useReducer,useRef,useState} from 'react';
import {FileUp,LoaderCircle} from 'lucide-react';
import {tr} from '../shared/i18n';
import {api} from '../shared/ui';
import {apiErrorMessage} from '../shared/apiErrorMessage';
import {RESTORE_IDLE,restoreBusy,restoreItems,restoreReducer,restoreSummaryLines,restoreWarnings,reportHeadline,restoreSettingValue,restoreSettingsDiffer} from './restoreModel';
import './restore-backup.css';

const SETTING_LABELS={provider:'模型服务',base_url:'模型地址',model:'模型',context_window:'上下文窗口',reasoning_effort:'推理强度',
  translation_provider:'翻译引擎',translation_url:'翻译地址',translation_target:'目标语言',dictionary_provider:'查词引擎',
  selection_action:'选词动作',ai_instructions:'AI 自定义指令',model_profiles:'其他模型配置'};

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
  const [updating,setUpdating]=useState(false),[sourceChoice,setSourceChoice]=useState('new');
  const [reportStatus,setReportStatus]=useState('loading'),[reportError,setReportError]=useState('');
  const reportRequest=useRef(0),reportsAlive=useRef(true),choiceRequest=useRef(0),choicePending=useRef(false);
  async function loadReports(){const request=++reportRequest.current;setReportStatus('loading');setReportError('');try{const value=await api('/restore/reports');if(reportsAlive.current&&request===reportRequest.current){setReports(value);setReportStatus('ready');}}catch(error){if(reportsAlive.current&&request===reportRequest.current){setReportError(error);setReportStatus('error');}}}
  useEffect(()=>{reportsAlive.current=true;loadReports();return()=>{reportsAlive.current=false;++reportRequest.current;};},[]);
  // A choices response replaces the preview object without entering a new task.
  // Keep the checkbox/selection and scroll where the user left them.
  useEffect(()=>{if(state.phase==='preview')heading.current?.focus();},[state.phase,state.preview?.id]);
  async function choose(event){
    const chosen=event.target.files[0];event.target.value='';
    if(!chosen)return;
    dispatch({type:'choose',name:chosen.name});
    const form=new FormData();form.append('file',chosen);
    try{dispatch({type:'previewed',preview:await api('/restore/previews',{method:'POST',body:form})});}
    catch(error){dispatch({type:'failed',message:error});}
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
        try{dispatch({type:'changed',preview:await api(`/restore/previews/${id}`),message:error});return;}catch{}
      }
      dispatch({type:'failed',message:error});
      api(`/restore/previews/${id}`,{method:'DELETE'}).catch(()=>{});
    }finally{loadReports();}
  }
  async function choices(body){
    if(choicePending.current)return;
    const request=++choiceRequest.current;choicePending.current=true;
    setUpdating(true);
    try{const preview=await api(`/restore/previews/${state.preview.id}/choices`,{method:'POST',body:JSON.stringify(body)});if(request===choiceRequest.current)dispatch({type:'previewed',preview});}
    catch(error){if(request===choiceRequest.current)dispatch({type:'changed',preview:state.preview,message:error});}
    finally{if(request===choiceRequest.current){choicePending.current=false;setUpdating(false);}}
  }
  function cancel(){
    ++choiceRequest.current;choicePending.current=false;setUpdating(false);
    const id=state.preview?.id;dispatch({type:'cancel'});
    if(id)api(`/restore/previews/${id}`,{method:'DELETE'}).catch(()=>{});
    requestAnimationFrame(()=>chooser.current?.focus());
  }
  const busy=restoreBusy(state),preview=state.phase==='preview'||state.phase==='applying'?state.preview:null;
  const items=restoreItems(preview),warnings=restoreWarnings(preview);
  const settingFields=preview?.settings?.fields||[],settingChanges=settingFields.filter(restoreSettingsDiffer);
  return <div className="restore-backup">
    <button type="button" ref={chooser} className="btn" disabled={busy||!!preview} onClick={()=>file.current.click()}>{state.phase==='checking'?<LoaderCircle className="spin" size={16}/>:<FileUp size={16}/>}{tr(" 从备份合并恢复")}</button>
    <input type="file" accept=".zip,application/zip" ref={file} className="hidden" tabIndex={-1} aria-hidden="true" onChange={choose}/>
    <p className="restore-status" role="status" aria-live="polite">
      {state.phase==='checking'?tr`正在校验 ${state.name}…`:state.phase==='applying'?tr("正在生成恢复点并应用恢复，请勿关闭 PaperDesk…"):''}
    </p>
    {state.error&&<p className="restore-error" role="alert">{apiErrorMessage(state.error)}</p>}
    {preview&&<section className="restore-preview" aria-labelledby="restore-preview-title">
      <h4 id="restore-preview-title" tabIndex={-1} ref={heading}>{tr`恢复预览：${preview.name}`}</h4>
      <ul className="restore-summary">{restoreSummaryLines(preview.summary).map(line=><li key={line}>{line}</li>)}</ul>
      {warnings.map(text=><p key={text} className="restore-warning">{text}</p>)}
      {preview.source?.legacy&&<fieldset disabled={busy} aria-busy={updating}>
        <legend>{tr("旧备份来源确认")}</legend>
        <p>{tr("旧备份没有来源库身份。来自同一文献库的不同备份请选择同一个来源，不能根据文件摘要推断来源。")}</p>
        <select aria-label={tr("备份来源库")} value={sourceChoice} onChange={event=>setSourceChoice(event.target.value)}>
          <option value="new">{tr("明确登记为新来源")}</option>
          {(preview.source.known_sources||[]).map(source=><option key={source.id} value={source.id}>{tr(source.label)}</option>)}
        </select>
        <button type="button" className="btn" onClick={()=>choices({source_library_id:sourceChoice})}>{tr("确认来源并更新预览")}</button>
        <p className="fineprint">{preview.source.confirmed?tr("来源已确认"):tr("来源待确认，暂不能应用恢复")}</p>
      </fieldset>}
      {preview.settings?.missing&&<p className="fineprint">{tr("此备份不含设置")}</p>}
      {settingFields.length>0&&<details className="restore-settings">
        <summary>{settingChanges.length?tr`设置差异（${settingChanges.length}）`:tr("设置相同")}</summary>
        <fieldset disabled={busy} aria-busy={updating}>
          <legend className="sr-only">{tr("便携设置")}</legend>
          {settingChanges.map(row=><div key={row.field} className="restore-setting">
            <label><input type="checkbox" aria-disabled={updating||undefined} disabled={row.blocked&&!preview.choices.settings_fields.includes(row.field)} checked={preview.choices.settings_fields.includes(row.field)} onChange={event=>choices({settings_fields:event.target.checked?[...preview.choices.settings_fields,row.field]:preview.choices.settings_fields.filter(k=>k!==row.field)})}/>{' '}{tr(SETTING_LABELS[row.field]||row.field)}</label>
            <dl><div><dt>{tr("本机")}</dt><dd>{restoreSettingValue(row.field,row.current)}</dd></div><div><dt>{tr("备份")}</dt><dd>{restoreSettingValue(row.field,row.incoming)}</dd></div></dl>
            {row.blocked&&<p className="restore-warning">{tr("其他模型配置含不同地址的本机凭据，已保留本机绑定；请取消该字段后恢复")}</p>}
            {!row.blocked&&['base_url','translation_url','provider'].includes(row.field)&&preview.choices.settings_fields.includes(row.field)&&<p className="fineprint">{tr("更换服务后可能需要重新配置凭据")}</p>}
          </div>)}
        </fieldset>
        <details className="restore-settings-full"><summary>{tr("完整设置对比")}</summary>
          {settingFields.map(row=><div key={row.field} className="restore-setting"><strong>{tr(SETTING_LABELS[row.field]||row.field)}</strong><dl><div><dt>{tr("本机")}</dt><dd>{restoreSettingValue(row.field,row.current)}</dd></div><div><dt>{tr("备份")}</dt><dd>{restoreSettingValue(row.field,row.incoming)}</dd></div></dl></div>)}
        </details>
      </details>}
      {items.length>0&&<details><summary>{tr`逐篇查看（${items.length}）`}</summary>
        <ul className="restore-items">{items.map(item=><li key={item.id} className={'is-'+item.status}><strong>{item.title||item.id}</strong><span>{item.detail}</span></li>)}</ul>
      </details>}
      <div className="restore-actions">
        <button type="button" className="btn primary" disabled={busy||updating||preview.source?.confirmed===false||preview.space?.enough===false} onClick={apply}>{state.phase==='applying'&&<LoaderCircle className="spin" size={16}/>}{tr("应用恢复")}</button>
        <button type="button" className="btn" disabled={busy} onClick={cancel}>{tr("取消")}</button>
      </div>
    </section>}
    {reportStatus==='error'&&<p role="alert" className="restore-error">{tr('恢复报告读取失败：')}{apiErrorMessage(reportError)} <button type="button" className="btn small" onClick={loadReports}>{tr('重试')}</button></p>}
    <Report report={state.report||reports?.reports?.[0]} folder={reports?.folder}/>
  </div>;
}
