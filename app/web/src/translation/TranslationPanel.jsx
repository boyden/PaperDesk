import {TranslationHistory} from './TranslationHistory';
import {tr} from '../shared/i18n';
import React,{useEffect,useRef,useState} from 'react';
import {api,json} from '../shared/ui';
import {ChevronDown} from 'lucide-react';
import './translation-jobs.css';
import './translation-sidebar.css';
export function TranslationPanel({pid,rows,page,onPage,compose,ask,busy,notify,reload,selection,slotRef,onTaskChange,onEditNote,historyError,onHistoryOverlay,onHistoryLocate,settingsOverride,active=true}){
  const [scope,setScope]=useState(selection?.quote?'selection':'page'),[settings,setSettings]=useState(settingsOverride||null),[engine,setEngine]=useState(''),[engineOpen,setEngineOpen]=useState(false);
  const engineButton=useRef(null);
  useEffect(()=>{api('/settings').then(setSettings).catch(e=>notify(e.message));},[]);
  useEffect(()=>{if(selection?.quote)setScope('selection');else setScope(v=>v==='selection'?'page':v);},[selection?.key]);
  useEffect(()=>{if(settingsOverride)setSettings(settingsOverride);},[settingsOverride]);
  const provider=engine||settings?.translation_provider;
  const [cancelRequested,setCancelRequested]=useState(false);
  function changeTask(setter,event){const value=event.target.value;if(onTaskChange)onTaskChange(()=>setter(value));else setter(value);}
  async function translateScope(){
    if(provider==='model'&&settings?.provider==='ollama'&&scope!=='selection'){await previewLocal(scope);return;}
    await ask(scope==='selection'?'translate_selection':scope==='full'?'translate_full':'translate_page',tr('请翻译所选范围。'),scope==='selection'?selection?.quote||'':'',null,provider);
  }
  const [selectedBatch,setSelectedBatch]=useState(''),[jobs,setJobs]=useState([]),[selectedJob,setSelectedJob]=useState(''),[jobBusy,setJobBusy]=useState(false),[jobError,setJobError]=useState('');
  const callbacks=useRef({notify,reload}),signature=useRef('');callbacks.current={notify,reload};
  useEffect(()=>{let active=true;
    async function poll(){try{const data=await api(`/papers/${pid}/translation-jobs`);if(!active)return;setJobs(data);setJobError('');const key=data.map(j=>j.id+':'+j.completed).join(',');if(key!==signature.current){signature.current=key;await callbacks.current.reload?.();}}catch(e){if(active)setJobError(e.message);}}
    poll();const timer=setInterval(poll,2500);return()=>{active=false;clearInterval(timer);};
  },[pid]);
  const job=jobs.find(j=>j.id===selectedJob)||jobs[0],stateLabels={ready:tr("等待开始"),running:tr("正在翻译"),pausing:tr("本段完成后暂停"),paused:tr("已暂停"),error:tr("需要重试"),completed:tr("已完成"),cancelled:tr("已取消")};
  async function previewLocal(scope){setJobBusy(true);try{const value=await api(`/papers/${pid}/translation-jobs/preview`,json({scope,page}));setJobs(v=>[value,...v]);setSelectedJob(value.id);setJobError('');}catch(e){notify(e.message);}finally{setJobBusy(false);}}
  async function control(action){if(!job)return;setJobBusy(true);try{const value=await api(`/translation-jobs/${job.id}/${action}`,json({}));setJobs(v=>v.map(j=>j.id===value.id?value:j));if(action==='resume')setSelectedBatch(value.id);await reload?.();}catch(e){notify(e.message);}finally{setJobBusy(false);}}
  // PD-AI-007 layout: scope, the one "翻译" action and the engine name share one wrapping row. The engine name opens
  // the per-request picker on demand (the default setting is unchanged); remote page/full requests still preview before Send.
  const engineName=tr(settings?.translation_engines?.[provider]?.name||'读取设置…');
  function closeEngine(){setEngineOpen(false);engineButton.current?.focus();}
  return <><div className="translate-next" role="group" aria-label={tr('下一次翻译')}>
    <select className="translate-scope" aria-label={tr('翻译范围')} value={scope} onChange={e=>changeTask(setScope,e)}><option value="selection" disabled={!selection?.quote}>{tr('选区')}</option><option value="page">{tr('本页')} · {page}</option><option value="full">{tr('全文')}</option></select>
    <button className="btn primary" disabled={busy||jobBusy||!settings||(scope==='selection'&&!selection?.quote)} title={scope==='selection'?undefined:tr('远程本页和全文先预览，再点 Send。')} onClick={translateScope}>{tr('翻译')}</button>
    <button ref={engineButton} type="button" className="translate-engine" aria-label={tr`翻译引擎：${engineName}`} title={tr('切换本次翻译引擎')} aria-expanded={engineOpen} aria-controls="translate-engine-picker" disabled={!settings} onClick={()=>setEngineOpen(v=>!v)}><span>{engineName}</span><ChevronDown size={12} aria-hidden="true"/></button>
    {engineOpen&&<div id="translate-engine-picker" className="translate-engine-picker" onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();closeEngine();}}}><select autoFocus aria-label={tr('本次翻译引擎')} value={engine} onChange={e=>{changeTask(setEngine,e);closeEngine();}}><option value="">{tr('使用设置中的默认引擎')}</option>{Object.entries(settings?.translation_engines||{}).filter(([,value])=>!value.dictionary).map(([id,value])=><option key={id} value={id}>{tr(value.name)}</option>)}</select><p className="fineprint">{tr('只影响本次翻译，不改设置。')}</p></div>}</div>
    <div ref={slotRef}/>{busy&&<div className="ai-working" role="status">{tr("正在翻译，请稍候…完成的结果会保存在本机。")}</div>}
    {(jobs.length>0||jobError)&&<section className="local-translation-jobs" aria-label={tr("本机逐页翻译任务")}><div className="side-heading"><h4>{tr("本机逐页翻译")}</h4><span>{tr("文献留在本机")}</span></div>
      {jobError&&<p className="job-error" role="status">{jobError}</p>}
      {jobs.length>1&&<label className="field">{tr("本机任务")}<select value={job?.id||''} onChange={e=>{setSelectedJob(e.target.value);setSelectedBatch(e.target.value);}}>{jobs.map(j=><option key={j.id} value={j.id}>{new Date(j.created*1000).toLocaleString('zh-CN')} · {stateLabels[j.status]} · {j.completed}/{j.total}{tr(" 段")}</option>)}</select></label>}
      {job&&<div className="translation-job" data-job-status={job.status}><div className="job-status"><strong>{stateLabels[job.status]||job.status}</strong><span>{job.completed} / {job.total}{tr(" 段")}</span></div><progress aria-label={tr("本机翻译进度")} max={job.total||1} value={job.completed}/><p className="job-scope">{job.source_pages.length}{tr(" 页 · ")}{job.total}{tr(" 段 · ")}{job.characters.toLocaleString()}{tr(" 字符")}<br/>{tr("模型：")}{job.model} · {job.target}</p><details className="job-pages-detail"><summary>{tr("核对页码与模型地址")}</summary><p>{tr("第 ")}{job.source_pages.map(p=>p.page).join('、')}{tr(" 页")}</p><code>{job.endpoint}</code>{job.source_pages.some(p=>!p.has_text)&&<p>{tr("第 ")}{job.source_pages.filter(p=>!p.has_text).map(p=>p.page).join('、')}{tr(" 页没有可提取文字，不计为已翻译。")}</p>}</details>
        {job.status==='running'&&<p className="fineprint" role="status">{tr("正在处理第 ")}{job.current_page||'…'}{tr(" 页；完成的段落会自动出现在下方。")}</p>}
        {job.status==='pausing'&&<p className="fineprint" role="status">{tr("等待当前段完成后暂停，已完成内容不会丢失。")}</p>}
        {!!job.error&&<p className="job-error" role="status">{job.error}</p>}
        <div className="translation-actions">{['ready','paused','error'].includes(job.status)&&<button className="btn small primary" disabled={jobBusy} onClick={()=>control('resume')}>{job.status==='ready'?tr("开始本机翻译"):job.status==='error'?tr("重试未完成段"):tr("继续翻译")}</button>}{job.status==='running'&&<button className="btn small" disabled={jobBusy} onClick={()=>control('pause')}>{tr("暂停任务")}</button>}{!['completed','cancelled'].includes(job.status)&&<button className="btn small" disabled={jobBusy} onClick={()=>setCancelRequested(true)}>{tr("取消任务")}</button>}{job.completed>0&&<button className="btn small" onClick={()=>{setSelectedBatch(job.id);}}>{tr("查看已完成译文")}</button>}</div>
      </div>}
    </section>}
    {cancelRequested&&<div role="alertdialog" aria-label={tr("取消翻译任务")}><p>{tr("取消会停止后续段落，保留已完成译文；当前已发送段落可能继续执行。")}</p><button className="btn small danger" disabled={jobBusy} onClick={async()=>{await control('cancel');setCancelRequested(false);}}>{tr("确认取消")}</button><button className="btn small" onClick={()=>setCancelRequested(false)}>{tr("继续任务")}</button></div>}
    <TranslationHistory active={active} pid={pid} rows={rows} onLocate={onHistoryLocate||onPage} notify={notify} reload={reload} error={historyError} onOverlayChange={onHistoryOverlay} preferredBatch={selectedBatch} onEditNote={onEditNote}/>
  </>;
}
