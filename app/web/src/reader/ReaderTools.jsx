import {AuthorFormField} from '../library/AuthorList.jsx';
import {TermListFields} from '../shared/TermListFields';
import {apiErrorMessage} from '../shared/apiErrorMessage';
import {doiHref,presentReaderDetails,readerSource,readerImportance,saveReaderImportance} from './readerDetailsModel.js';
import {ReaderFolderRow} from './ReaderFolderRow';
import {ReaderVenueRow} from './ReaderVenueRow';
import {ImportanceStars} from '../library/PaperTable.jsx';
import './reader-info.css';
import {PAPER_EDIT_LABELS} from '../shared/paperEditModel';
import {usePaperAutosave} from '../shared/paperAutosave';
import {PaperConflictChoices} from '../shared/PaperConflictChoices';
import {TakeawayField} from '../shared/TakeawayField';
import {AttachmentManager} from '../notes/AttachmentManager';
import {FolderMemberships} from '../library/FolderTree';
import {tr} from '../shared/i18n';
import {CitationPanel} from './CitationPanel';
import React,{useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import {Pencil,FileUp,ListChecks,X} from 'lucide-react';
import {canReplacePdf} from '../library/replacePdf.js';
import {api,statusNames} from '../shared/ui';
// PD-RDR-002: the publication venue is "发表载体"; "来源" is where the current PDF came from. Reading status stays in the library.
const SUMMARY_LABELS={...PAPER_EDIT_LABELS,source:'来源'};
const external={target:'_blank',rel:'noopener noreferrer'};
export function DoiValue({value}){const href=doiHref(value);return href?<a className="reader-info-link" href={href} {...external}>{value}</a>:value;}
// One source per paper: a web page address opens in a new tab; only a local upload reads 已上传; unknown reads 来源未知.
export function SourceValue({source}){
  return source.kind==='web'?<a className="reader-info-link" href={source.url} {...external}>{source.url}</a>:tr(source.kind==='uploaded'?'已上传':'来源未知');
}
// PD-RDR-002: five operable stars, also when unrated; the current value is announced politely.
export function ReaderImportance({value,saving,onSet}){
  return <span className="reader-importance" aria-busy={saving||undefined}><ImportanceStars value={value} onChange={onSet}/><span className="reader-importance-state" aria-live="polite">{value?tr`重要度 ${value} 星`:tr('未评级')}</span></span>;
}
export function ReaderInfo({paper:p,folders,onUpdate,notify,onRegisterLeaveGuard,onReplacePdf,replacingPdf=false}){
  const [viewPaper,setViewPaper]=useState(p),[editing,setEditing]=useState(false);
  const [loadedFolders,setLoadedFolders]=useState([]),[importanceShown,setImportanceShown]=useState(null),[importanceBusy,setImportanceBusy]=useState(false);
  const importanceSaving=useRef(false),attachmentGuard=useRef(null),editingRef=useRef(editing),guard=useRef(null);
  editingRef.current=editing;
  const edit=usePaperAutosave({paper:viewPaper,enabled:editing,load:()=>api(`/papers/${p.id}`),save:onUpdate,onSaved:saved=>setViewPaper(current=>({...current,...saved}))});
  const {form,error,conflict:conflictState,choices}=edit;
  const updateForm=edit.update,keywordsSaved=edit.keywordsSaved;
  const busy=!edit.ready;
  useEffect(()=>{api('/library').then(r=>setLoadedFolders(r.folders||[])).catch(e=>notify(e.message));},[p.id]);
  useEffect(()=>{setViewPaper(p);},[p]);
  function beginEdit(){setEditing(true);}
  async function requestMetadataLeave(action){
    if(editingRef.current&&!await edit.leave())return false;
    setEditing(false);action?.();return true;
  }
  function requestLeave(action){return attachmentGuard.current?attachmentGuard.current.requestLeave(()=>requestMetadataLeave(action)):requestMetadataLeave(action);}
  guard.current={dirty:editing&&edit.pending,busy:editing&&busy,requestLeave};
  useEffect(()=>{onRegisterLeaveGuard?.(guard.current);return()=>onRegisterLeaveGuard?.(null);},[onRegisterLeaveGuard,editing,edit.pending,busy]);
  // Saves importance alone; repeated clicks wait for the pending save, and a failure restores the confirmed value.
  async function setImportance(next){
    if(importanceSaving.current||editingRef.current)return;
    importanceSaving.current=true;setImportanceBusy(true);
    const result=await saveReaderImportance({confirmed:viewPaper.importance,next,save:onUpdate,show:setImportanceShown});
    importanceSaving.current=false;setImportanceBusy(false);setImportanceShown(null);
    if(result.ok)return;
    notify(result.error?.message||tr('保存失败，请重试'));
    api(`/papers/${p.id}`).then(latest=>setViewPaper(current=>({...current,...latest}))).catch(()=>{});
  }
  const field=(key,label,props={})=><label className="field">{label}<input value={form[key]??''} onChange={e=>updateForm({...form,[key]:e.target.value})} {...props}/></label>;
  const availableFolders=folders?.length?folders:loadedFolders;
  const readable={title:viewPaper.title,authors:(viewPaper.authors||[]).join('; '),year:viewPaper.year,journal:viewPaper.journal,doi:viewPaper.doi,source:readerSource(viewPaper.source),keywords:(viewPaper.keywords||[]).join('; '),affiliations:(viewPaper.affiliations||[]).join('\n'),takeaway:viewPaper.takeaway,remarks:viewPaper.remarks,tags:(viewPaper.tags||[]).join('、'),folder_ids:viewPaper.folder_ids||[],importance:importanceShown??readerImportance(viewPaper.importance),impact_factor:viewPaper.impact_factor,quartile:viewPaper.quartile,metric_year:viewPaper.metric_year};
  return <div className="reader-info" onKeyDown={e=>{if(editing&&e.key==='Escape'&&!e.isComposing){e.preventDefault();e.stopPropagation();requestLeave(()=>setEditing(false));}}}>
    {!editing?<div className="reader-info-summary"><button type="button" className="icon-btn reader-info-edit" aria-label={tr('编辑信息')} title={tr('编辑信息')} onClick={beginEdit}><Pencil size={16}/></button><dl className="reader-paper-details">{presentReaderDetails(readable).map(([key,value])=><div key={key} className={key==='importance'?'reader-importance-row':key==='folder_ids'?'reader-folder-row':key==='journal'?'reader-venue-row':undefined}><dt>{tr(SUMMARY_LABELS[key]||key)}</dt><dd>{key==='doi'?<DoiValue value={value}/>:key==='source'?<SourceValue source={value}/>:key==='journal'?<ReaderVenueRow paper={viewPaper} onUpdate={onUpdate} notify={notify} onLatest={latest=>setViewPaper(current=>({...current,...latest}))}/>:key==='folder_ids'?<ReaderFolderRow paper={viewPaper} folders={availableFolders} onUpdate={onUpdate} notify={notify} onLatest={latest=>setViewPaper(current=>({...current,folder_ids:latest.folder_ids||[]}))}/>:key==='importance'?<ReaderImportance value={value} saving={importanceBusy} onSet={setImportance}/>:value}</dd></div>)}</dl>
      {onReplacePdf&&canReplacePdf(viewPaper)&&<div className="reader-info-file"><button type="button" className="btn small" disabled={replacingPdf} aria-busy={replacingPdf||undefined} title={tr('选择新的 PDF 替换当前文件；题录、笔记和附件保留，旧文件不再保留')} onClick={onReplacePdf}><FileUp size={13}/>{tr(replacingPdf?'正在替换 PDF…':'替换 PDF')}</button></div>}</div>:<>
      <button type="button" className="icon-btn reader-info-edit" aria-label={tr('关闭资料编辑')} title={tr('关闭资料编辑')} onClick={()=>requestLeave()}><X size={16}/></button>
      <form onSubmit={e=>{e.preventDefault();edit.retry();}} onCompositionStart={()=>edit.composition(true)} onCompositionEnd={()=>edit.composition(false)}><fieldset disabled={busy||!!conflictState} style={{border:0,padding:0,margin:0}}>
        {field('title',tr('标题'),{required:true})}<AuthorFormField value={form.authors} onChange={authors=>updateForm({...form,authors})}/><div className="form-row">{field('year',tr('年份'))}{field('journal',tr('发表载体'))}</div>{field('doi','DOI')}<TermListFields value={form} onChange={values=>updateForm({...form,...values})} paper={viewPaper} onKeywordsSaved={keywordsSaved}/><TakeawayField value={form.takeaway||''} onChange={takeaway=>updateForm({...form,takeaway})}/>{field('tags',tr('标签（逗号分隔）'))}
        <label className="field">{tr('备注')}<textarea value={form.remarks||''} onChange={e=>updateForm({...form,remarks:e.target.value})} rows={3}/></label><div className="form-row"><label className="field">{tr('阅读状态')}<select value={form.status} onChange={e=>updateForm({...form,status:e.target.value})}>{Object.entries(statusNames).map(([key,v])=><option key={key} value={key}>{v}</option>)}</select></label><label className="field">{tr('重要度')}<select value={form.importance||0} onChange={e=>updateForm({...form,importance:Number(e.target.value)})}>{[0,1,2,3,4,5].map(n=><option key={n} value={n}>{n?'★'.repeat(n):tr('未评级')}</option>)}</select></label></div>
        <FolderMemberships folders={availableFolders} value={form} onChange={folder_ids=>updateForm({...form,folder_ids})}/><details><summary>{tr('期刊指标（手工记录）')}</summary>{field('impact_factor',tr('影响因子'))}{field('quartile',tr('分区'))}{field('metric_year',tr('指标年份'))}<p className="fineprint">{tr('按你核实的资料填写，不自动更新。')}</p></details>
      </fieldset>{error&&<p role="alert">{apiErrorMessage(error)} <button type="button" className="btn small" onClick={edit.retry}>{tr("重试")}</button></p>}
        <PaperConflictChoices conflicts={conflictState?.conflicts} choices={choices} onChoose={edit.choose} onResolve={edit.resolve} onCancel={edit.clearConflict} busy={edit.saving}/>
      </form>
    </>}
  <CitationPanel key={`${viewPaper.id}:${viewPaper.doi||''}:${viewPaper.sha256||''}:${viewPaper.updated||''}`} paperId={viewPaper.id} notify={notify}/>
  <AttachmentManager paperId={p.id} notify={notify} leaveGuardRef={attachmentGuard}/>

  </div>;
}
export function ReadingStats(){const [stats,setStats]=useState(null);useEffect(()=>{api('/statistics').then(setStats).catch(()=>{});},[]);return stats?<div className="reading-stats"><strong>{Math.floor(stats.seconds/60)}{tr(" 分钟")}</strong><span>{tr("本机累计活跃阅读 · 最近 30 天 ")}{stats.days.length}{tr(" 天有记录")}</span></div>:null;}
// PD-AI-008 精读十问 panel, opened from the 建议问题 row's 精读十问 chip.
export function DeepReading({id,notes,page,compose,ask,busy}){
  const questions=[tr("这篇论文要解决什么问题？"),tr("为什么这个问题值得研究？"),tr("已有方法的不足是什么？"),tr("作者提出的核心假设是什么？"),tr("方法的关键步骤和输入输出是什么？"),tr("实验设计与对照是否充分？"),tr("哪些结果直接支持主要结论？"),tr("图表与统计结果该如何理解？"),tr("局限性和适用范围是什么？"),tr("这篇论文如何影响我的研究，下一步可做什么？")];
  const [active,setActive]=useState(0),[cut,setCut]=useState(false),picker=useRef(null);
  const saved=notes.filter(n=>n.tags.includes('精读十问'));
  // PD-AI-008: the chosen question is read once, in the select. Only when a narrow panel cuts it there does the full
  // text show below (measured against the select's own font and inner width).
  useLayoutEffect(()=>{
    const select=picker.current;if(!select||typeof ResizeObserver==='undefined')return;
    const measure=()=>{const style=getComputedStyle(select),context=document.createElement('canvas').getContext('2d');if(!context)return;
      context.font=style.font||`${style.fontSize} ${style.fontFamily}`;
      const room=select.clientWidth-parseFloat(style.paddingLeft||0)-parseFloat(style.paddingRight||0)-20;
      setCut(context.measureText(select.options[select.selectedIndex]?.text||'').width>room);};
    measure();const observer=new ResizeObserver(measure);observer.observe(select);return()=>observer.disconnect();
  },[active]);
  return <section className="deep-reading" id={id} aria-label={tr("精读十问")}><select ref={picker} aria-label={tr("精读问题")} value={active} onChange={e=>setActive(Number(e.target.value))}>{questions.map((q,i)=><option key={q} value={i}>{i+1}. {q}</option>)}</select>{cut&&<p>{questions[active]}</p>}<div className="translation-actions"><button className="btn small" disabled={busy} onClick={()=>ask('chat',questions[active],'')}>{tr("向 AI 提问")}</button><button className="btn small" onClick={()=>compose({page,kind:'summary',tags:['精读十问'],content:`### ${active+1}. ${questions[active]}\n\n`},'summary')}>{tr("写下我的回答")}</button></div><small>{tr("已保存 ")}{saved.length}{tr(" 条回答，可在“总结”中按 #精读十问 筛选。")}</small></section>;
}
// Short chip labels; a click asks the full question (HOF-20261122-005).
export const AI_SUGGESTED_QUESTIONS=[{label:"核心问题",question:"这篇论文的核心问题是什么？"},{label:"方法与结论",question:"梳理研究方法与主要结论"},{label:"局限",question:"有哪些局限性和未解决的问题？"}];
/**
 * QA A12: one 建议问题 row replaces the intro block and the two question sets. The three preset questions show only
 * before the conversation has messages; the 精读十问 chip stays so PD-AI-008 is always reachable.
 */
export function AiSuggestions({chatting=false,notes,page,compose,ask,busy}){
  const [deep,setDeep]=useState(false),id=useId();
  return <div className="ai-suggestions">
    <div className="ai-suggestion-row" role="group" aria-label={tr("建议问题")}>
      {!chatting&&AI_SUGGESTED_QUESTIONS.map(q=><button key={q.label} type="button" className="ai-suggestion" disabled={busy} aria-label={tr(q.question)} onClick={()=>ask('chat',tr(q.question),'')}>{tr(q.label)}</button>)}
      <button type="button" className={'ai-suggestion ai-deep-toggle'+(deep?' active':'')} aria-expanded={deep} aria-controls={deep?id:undefined} onClick={()=>setDeep(v=>!v)}><ListChecks size={13} aria-hidden="true"/>{tr("精读十问")}</button>
    </div>
    {deep&&<DeepReading id={id} notes={notes} page={page} compose={compose} ask={ask} busy={busy}/>}
  </div>;
}
