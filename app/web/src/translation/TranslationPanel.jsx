import {TranslationHistory} from './TranslationHistory';
import {tr,getLanguage} from '../shared/i18n';
import React,{useEffect,useRef,useState} from 'react';
import {api,json} from '../shared/ui';
import {apiErrorMessage} from '../shared/apiErrorMessage';
import {CompactMenu} from './CompactMenu';
import {translationEngineItems,translationEngineName,translationServiceName,translationTargetName} from './translationServiceModel';
export {translationEngineItems} from './translationServiceModel';
import './translation-jobs.css';
import './translation-sidebar.css';
// PD-AI-007 menus. 选区 is listed only while a selection exists (no greyed placeholder); a scope that was 选区 stays so when the
// selection ends (the button is blocked with a re-select hint, never silently switched to another scope).
export function translationScopeItems(selection,page){
  return [...(selection?.quote?[{id:'selection',name:tr('选区')}]:[]),{id:'page',name:`${tr('本页')} · ${page}`},{id:'full',name:tr('全文')}];
}
export function translationScopeName(scope,page){return scope==='selection'?tr('选区'):scope==='full'?tr('全文'):`${tr('本页')} · ${page}`;}
export function translationJobNeedsAttention(job){
  return Boolean(job&&(!['completed','cancelled'].includes(job.status)||job.error||job.unknown_units?.length));
}
export function TranslationPanel({pid,rows,page,onPage,compose,ask,busy,notify,reload,selection,slotRef,onTaskChange,onViewNote,historyError,onHistoryOverlay,onHistoryLocate,settingsOverride,active=true,currentResultActive=false,onHistorySelect,onRemotePreview}){
  const [scope,setScope]=useState(selection?.quote?'selection':'page'),[settings,setSettings]=useState(settingsOverride||null),[engine,setEngine]=useState('');
  const [settingsError,setSettingsError]=useState(''),[startError,setStartError]=useState('');
  const alive=useRef(false),paperRef=useRef(pid),starting=useRef(false),settingsRead=useRef(0),jobsMutation=useRef(0);paperRef.current=pid;
  async function loadSettings(){const request=++settingsRead.current;setSettingsError('');try{const value=await api('/settings');if(alive.current&&request===settingsRead.current)setSettings(value);}catch(error){if(alive.current&&request===settingsRead.current)setSettingsError(error.message);}}
  useEffect(()=>{alive.current=true;void loadSettings();return()=>{alive.current=false;settingsRead.current++;};},[]);
  useEffect(()=>{if(selection?.quote)setScope('selection');},[selection?.key]);
  useEffect(()=>{if(settingsOverride){settingsRead.current++;setSettings(settingsOverride);setSettingsError('');}},[settingsOverride]);
  const provider=engine||settings?.translation_provider;
  const engines=translationEngineItems(settings,scope),configured=engines.some(item=>item.id===provider);
  function manageServices(){const go=()=>window.location.assign('/?view=settings&section=translation');if(onTaskChange)onTaskChange(go);else go();}
  const [cancelRequested,setCancelRequested]=useState(false);
  function changeTask(setter,value){const commit=()=>{setStartError('');setter(value);};if(onTaskChange)onTaskChange(commit);else commit();}
  async function translateScope(){
    if(provider==='model'&&settings?.provider==='ollama'&&scope!=='selection'){await startLocal(scope);return;}
    await ask(scope==='selection'?'translate_selection':scope==='full'?'translate_full':'translate_page',tr('请翻译所选范围。'),scope==='selection'?selection?.quote||'':'',null,provider);
  }
  const [selectedBatch,setSelectedBatch]=useState(''),[viewedBatch,setViewedBatch]=useState(''),[jobs,setJobs]=useState([]),[selectedJob,setSelectedJob]=useState(''),[jobBusy,setJobBusy]=useState(false),[jobError,setJobError]=useState('');
  const callbacks=useRef({notify,reload}),signature=useRef('');callbacks.current={notify,reload};
  useEffect(()=>{let active=true;
    jobsMutation.current++;setJobs([]);setSelectedJob('');setSelectedBatch('');setViewedBatch('');setStartError('');signature.current='';
    async function poll(){const revision=jobsMutation.current;try{const [local,remote]=await Promise.all([api(`/papers/${pid}/translation-jobs`),api(`/papers/${pid}/remote-translations`)]);const data=[...local,...remote].sort((a,b)=>b.created-a.created);if(!active||revision!==jobsMutation.current)return;setJobs(data);setJobError('');const key=data.map(j=>j.id+':'+j.completed).join(',');if(key!==signature.current){signature.current=key;await callbacks.current.reload?.();}}catch(e){if(active&&revision===jobsMutation.current)setJobError(e.message);}}
    poll();const timer=setInterval(poll,2500);return()=>{active=false;clearInterval(timer);};
  },[pid]);
  const job=jobs.find(j=>j.id===selectedJob)||jobs.find(j=>translationJobNeedsAttention(j))||jobs.find(j=>(j.batch||j.id)===(viewedBatch||selectedBatch))||jobs[0],remoteJob=job?.execution==='remote',stateLabels={ready:tr("等待开始"),running:tr("正在翻译"),pausing:tr("本段完成后暂停"),paused:tr("已暂停"),error:tr("需要重试"),completed:tr("已完成"),cancelled:tr("已取消")};
  const statusLabel=value=>value.status==='completed'&&value.source_pages?.some(source=>source.has_text===false)?tr('已完成（含跳过页）'):stateLabels[value.status]||value.status;
  async function startLocal(scope){
    if(starting.current)return;
    starting.current=true;setJobBusy(true);setStartError('');jobsMutation.current++;
    const paper=pid;
    try{const value=await api(`/papers/${pid}/translation-jobs`,json({scope,page,expected_revision:settings.settings_revision||''}));if(!alive.current||paperRef.current!==paper)return;jobsMutation.current++;setJobs(v=>[value,...v.filter(item=>item.id!==value.id)]);setSelectedJob(value.id);setSelectedBatch(value.batch||value.id);setJobError('');await callbacks.current.reload?.();}
    catch(error){if(alive.current&&paperRef.current===paper){setStartError(error.message);if(error.status===409)void loadSettings();}}
    finally{starting.current=false;if(alive.current)setJobBusy(false);}
  }
  async function control(action){if(!job)return;const paper=pid;jobsMutation.current++;setJobBusy(true);try{if(remoteJob&&action==='resume'){const preview=await api(`/remote-translations/${job.id}/retry-preview`,json({}));if(alive.current&&paperRef.current===paper)onRemotePreview?.(preview);return;}const response=await api(remoteJob?`/remote-translations/${job.id}/${action}`:`/translation-jobs/${job.id}/${action}`,json({}));const value=remoteJob?await api(`/remote-translations/${job.id}`):response;if(!alive.current||paperRef.current!==paper)return;jobsMutation.current++;setJobs(v=>v.map(j=>j.id===value.id?value:j));if(action==='resume')setSelectedBatch(value.id);await reload?.();}catch(e){if(alive.current&&paperRef.current===paper)notify(e.message);}finally{if(alive.current)setJobBusy(false);}}
  // Preparation controls affect only the next task. Stored history owns its actual source label, with these controls
  // available on demand inside the same result toolbar rather than impersonating the source of existing text.
  const engineName=settings?translationEngineName(settings,provider):tr('读取设置…'),scopeName=translationScopeName(scope,page);
  const selectionLost=scope==='selection'&&!selection?.quote;
  const controlsVisible=!rows.length||currentResultActive;
  const actionLabel=tr(starting.current?'正在开始…':startError&&controlsVisible?'重试翻译':'翻译');
  const serviceControl=settings&&!engines.length?<button type="button" className="translate-engine" onClick={manageServices}>{tr('配置翻译服务')}</button>:<CompactMenu className="translate-engine" label={tr`翻译引擎：${engineName}`} title={engineName} menuLabel={tr('本次翻译引擎')} disabled={!settings} items={[...engines,{id:'manage',name:tr('管理翻译服务…'),type:'command'}]} selected={provider} onSelect={value=>value==='manage'?manageServices():changeTask(setEngine,value)}><span data-model={provider==='model'||undefined}>{settings?(provider==='model'?engineName:translationServiceName(settings,provider)):engineName}</span></CompactMenu>;
  const taskControls=<div className="translate-next" role="group" aria-label={tr('下一次翻译')}>
    <CompactMenu className="translate-scope" label={tr`翻译范围：${scopeName}`} menuLabel={tr('翻译范围')} items={translationScopeItems(selection,page)} selected={scope} onSelect={value=>changeTask(setScope,value)}><span>{scopeName}</span></CompactMenu>
    <span className="translate-target" title={tr('目标语言')}>{translationTargetName(settings,provider)}</span>
    <button className="btn primary" disabled={busy||jobBusy||!settings||!configured||selectionLost} title={scope==='selection'||provider==='model'&&settings?.provider==='ollama'?undefined:tr('远程本页和全文先预览，再点 Send。')} onClick={translateScope}>{actionLabel}</button>
    {engine&&<CompactMenu className="translate-options" label={tr('翻译选项')} menuLabel={tr('翻译选项')} selected={null} items={[{id:'reset',name:tr('恢复设置中的服务'),type:'command'}]} onSelect={()=>changeTask(setEngine,'')}>{tr('更多')}</CompactMenu>}
    {selectionLost&&<p className="translate-hint" role="status">{tr('重新选择文字后显示译文。')}</p>}
    {settings&&!configured&&<p className="translate-hint" role="status">{settings.translation_engines?.[provider]?.disabled_reason?tr(settings.translation_engines[provider].disabled_reason):tr('当前服务不可用于此范围，请选择服务或前往设置。')}</p>}
  </div>;
  const jobPanel=(jobs.length>0||jobError)&&<section className="local-translation-jobs" aria-label={tr("翻译任务")}><div className="side-heading"><h4>{tr("翻译任务")}</h4><span>{remoteJob?tr("前台逐段发送"):tr("文献留在本机")}</span></div>
      {jobError&&<p className="job-error" role="status">{jobError}</p>}
      {jobs.length>1&&<label className="field">{tr("翻译任务")}<select value={job?.id||''} onChange={e=>{setSelectedJob(e.target.value);setSelectedBatch(e.target.value);}}>{jobs.map(j=><option key={j.id} value={j.id}>{new Date(j.created*1000).toLocaleString(getLanguage()==='en'?'en-US':'zh-CN')} · {statusLabel(j)} · {j.completed}/{j.total}{tr(" 段")}</option>)}</select></label>}
      {job&&<div className="translation-job" data-job-status={job.status}><div className="job-status"><strong>{statusLabel(job)}</strong><span>{job.completed} / {job.total}{tr(" 段")}</span></div><progress aria-label={tr("翻译进度")} max={job.total||1} value={job.completed}/><p className="job-scope">{job.source_pages.length}{tr(" 页 · ")}{job.total}{tr(" 段 · ")}{job.characters.toLocaleString()}{tr(" 字符")}<br/>{remoteJob?tr("服务："):tr("模型：")}{job.model} · {job.target}</p><details className="job-pages-detail"><summary>{tr("核对页码与模型地址")}</summary><p>{tr("第 ")}{job.source_pages.map(p=>p.page).join('、')}{tr(" 页")}</p><code>{job.endpoint}</code>{job.source_pages.some(p=>p.has_text===false)&&<p>{tr("第 ")}{job.source_pages.filter(p=>p.has_text===false).map(p=>p.page).join('、')}{tr(" 页没有可提取文字，不计为已翻译。")}</p>}</details>
        {job.status==='running'&&<p className="fineprint" role="status">{tr("正在处理第 ")}{job.current_page||'…'}{tr(" 页；完成的段落会自动出现在下方。")}</p>}
        {job.status==='pausing'&&<p className="fineprint" role="status">{tr("等待当前段完成后暂停，已完成内容不会丢失。")}</p>}
        {remoteJob&&job.unknown_units?.length>0&&<p className="job-error" role="status">{tr("存在结果未知的在途段落，不会自动重发；仅补发尚未发送或明确失败的段落。")}</p>}{!!job.error&&<p className="job-error" role="status">{apiErrorMessage(job.error)}</p>}
        <div className="translation-actions">{(['ready','paused','error'].includes(job.status)||remoteJob&&job.status==='cancelled')&&(!remoteJob||job.retryable)&&<button className="btn small primary" disabled={jobBusy||remoteJob&&busy} onClick={()=>control('resume')}>{remoteJob?tr("预览缺译段"):job.status==='ready'?tr("开始本机翻译"):job.status==='error'?tr("重试未完成段"):tr("继续翻译")}</button>}{job.status==='running'&&<button className="btn small" disabled={jobBusy} onClick={()=>control('pause')}>{tr("暂停任务")}</button>}{!['completed','cancelled'].includes(job.status)&&<button className="btn small" disabled={jobBusy} onClick={()=>setCancelRequested(true)}>{tr("取消任务")}</button>}{job.completed>0&&<button className="btn small" onClick={()=>{setSelectedBatch(job.batch||job.id);}}>{tr("查看已完成译文")}</button>}</div>
      </div>}
    </section>;
  return <>{(!rows.length||currentResultActive)&&<div className="translate-toolbar">{taskControls}{serviceControl}</div>}
    {settingsError&&<p className="translate-hint text-danger" role="alert">{settingsError} <button type="button" className="btn small" onClick={loadSettings}>{tr('重试')}</button></p>}
    {startError&&<p className="translate-hint text-danger" role="alert">{startError}{!controlsVisible&&<> · {scopeName} · {translationTargetName(settings,provider)} · {engineName} <button className="btn small" disabled={busy||jobBusy||!settings||!configured||selectionLost} onClick={translateScope}>{tr('重试翻译')}</button></>}</p>}
    {starting.current&&!controlsVisible&&<p role="status">{tr('正在开始…')}</p>}
    <div ref={slotRef}/>{busy&&<div className="ai-working" role="status">{tr("正在翻译，请稍候…完成的结果会保存在本机。")}</div>}
    {cancelRequested&&<div role="alertdialog" aria-label={tr("取消翻译任务")}><p>{tr("取消会停止后续段落，保留已完成译文；当前已发送段落可能继续执行。")}</p><button className="btn small danger" disabled={jobBusy} onClick={async()=>{await control('cancel');setCancelRequested(false);}}>{tr("确认取消")}</button><button className="btn small" onClick={()=>setCancelRequested(false)}>{tr("继续任务")}</button></div>}
    {(jobError||translationJobNeedsAttention(job))&&jobPanel}
    <TranslationHistory onBatchChange={setViewedBatch} serviceControl={rows.length&&!currentResultActive?serviceControl:null} taskControls={rows.length&&!currentResultActive?taskControls:null} active={active} pid={pid} rows={rows} onLocate={onHistoryLocate||onPage} notify={notify} reload={reload} error={historyError} onOverlayChange={onHistoryOverlay} preferredBatch={selectedBatch} currentResultActive={currentResultActive} onSelectHistory={onHistorySelect} onViewNote={onViewNote}/>
    {!jobError&&!translationJobNeedsAttention(job)&&jobPanel&&<details className="translation-task-details"><summary>{tr("翻译任务")}{job?' · '+statusLabel(job):''}</summary>{jobPanel}</details>}
  </>;
}
