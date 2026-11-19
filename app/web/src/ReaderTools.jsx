import {AuthorFormField} from './AuthorList.jsx';
import {apiErrorMessage} from './shared/apiErrorMessage';
import {VocabularyEntry} from './VocabularyEntry.jsx';
import {noteEditSubmission} from './noteEditSubmission';
import {TranslationHistory} from './TranslationHistory';
import {paperPath} from './shared/paperRoutes';
import {noteBelongsToSection,noteMatchesKind,hasNoteSource,noteColor,noteTags,uniqueNotes,noteCategory} from './noteReviewModel';
import {paperEditSnapshot,paperEditForm,paperEditPatch,planPaperEdit,resolvePaperEdit,paperEditSubmission,PAPER_EDIT_LABELS} from './shared/paperEditModel';
import {PaperConflictChoices} from './shared/PaperConflictChoices';
import {TakeawayField} from './shared/TakeawayField';
import {AttachmentManager} from './AttachmentManager';
import {NoteControls} from './NoteControls';
import {NoteCardMenu} from './NoteCardMenu';
import {canMoveNotePage} from './noteEditorModel';
import {FolderMemberships} from './FolderTree';
import {tr} from './shared/i18n';
import React,{useEffect,useRef,useState} from 'react';
import {Plus,Pencil,Trash2,ArrowUpRight,Maximize2,NotebookPen,Move,Download,Upload,Copy} from 'lucide-react';
import {api,json,Markdown,Empty,Modal,kindNames,statusNames,cropURL} from './shared/ui';
import {copyPaperLink} from './shared/paperRoutes';
import {markColors} from './shared/annotationColors.js';
import './translation-jobs.css';
export function ColorChoices({value,onChange}){return <div className="mark-colors" role="group" aria-label={tr("标注颜色")}>{Object.entries(markColors).map(([key,color])=><button key={key} type="button" className={value===key?'active':''} style={{background:color}} aria-label={{yellow:tr("黄色"),blue:tr("蓝色"),pink:tr("粉色"),purple:tr("紫色"),orange:tr("橙色")}[key]} aria-pressed={value===key} onClick={()=>onChange(key)}/>)}</div>;}
export function NotesPanel({pid,notes,page,pages=1,compose,onLocate,onFigure,notify,reload,activeId,filter,setFilter}){
  const [tag,setTag]=useState(''),[color,setColor]=useState('any'),[source,setSource]=useState('any'),[dropTarget,setDropTarget]=useState(null),[draggingNote,setDraggingNote]=useState(null),drag=useRef(null),nodes=useRef(new Map());
  const {section:group,kind}=noteCategory(filter);
  const colorNames={yellow:'黄色',blue:'蓝色',pink:'粉色',purple:'紫色',orange:'橙色',none:'无颜色'};
  const conditions=[tag&&{key:'tag',label:'#'+tag,onRemove:()=>setTag('')},color!=='any'&&{key:'color',label:tr(colorNames[color]),onRemove:()=>setColor('any')},source!=='any'&&{key:'source',label:tr(source==='with'?'有来源':'无来源'),onRemove:()=>setSource('any')}].filter(Boolean);
  const shown=uniqueNotes(notes).filter(n=>noteBelongsToSection(n,group)&&noteMatchesKind(n,kind)&&(!tag||noteTags(n).includes(tag))&&(color==='any'||noteColor(n)===color)&&(source==='any'||hasNoteSource(n)===(source==='with'))).sort((a,b)=>a.page-b.page||a.sort_order-b.sort_order||a.created-b.created);
  function clearFilters(){setTag('');setColor('any');setSource('any');}
  useEffect(()=>{if(activeId)nodes.current.get(activeId)?.scrollIntoView({block:'nearest',behavior:'smooth'});},[activeId,filter]);
  async function patch(n,values){try{await api('/notes/'+n.id,json(noteEditSubmission(n,values),'PATCH'));await reload();}catch(e){notify(e.message);}}
  function cancelDrag(){drag.current=null;setDraggingNote(null);setDropTarget(null);}
  useEffect(()=>{if(!draggingNote)return;const key=e=>{if(e.key==='Escape'&&!e.isComposing){e.preventDefault();e.stopImmediatePropagation();cancelDrag();}};window.addEventListener('keydown',key,true);window.addEventListener('blur',cancelDrag);return()=>{window.removeEventListener('keydown',key,true);window.removeEventListener('blur',cancelDrag);};},[draggingNote]);
  async function drop(e,target){e.preventDefault();const id=drag.current;cancelDrag();if(!id||!target||id===target.id)return;const moving=notes.find(n=>n.id===id);if(!moving)return;if(moving.page!==target.page&&!canMoveNotePage(moving)){notify(tr("锚定笔记不能跨页移动，请保留原文来源"));return;}const ids=notes.filter(n=>n.page===target.page).sort((a,b)=>a.sort_order-b.sort_order||a.created-b.created).map(n=>n.id).filter(n=>n!==id);const index=target.id?ids.indexOf(target.id):ids.length;ids.splice(index<0?ids.length:index,0,id);try{await api(`/papers/${pid}/reorder`,json({ids,target_page:target.page,moving_id:id}));await reload();}catch(e){notify(e.message);}}
  function pointerTarget(e){const node=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-note-id],[data-note-drop-page]');return node?.dataset.noteId?notes.find(n=>n.id===node.dataset.noteId):node?.dataset.noteDropPage?{page:Number(node.dataset.noteDropPage)}:null;}
  return <div className="notes-panel" onDoubleClick={e=>{if(e.target===e.currentTarget)compose({page},'summary');}}>
    <NoteControls category={filter} count={shown.length} onCategory={setFilter} conditions={conditions} onClear={clearFilters} onCreate={()=>compose({page},'summary')}>
      <label>{tr('笔记标签')}<select aria-label={tr('笔记标签筛选')} value={tag} onChange={e=>setTag(e.target.value)}><option value="">{tr('全部标签')}</option>{[...new Set([...notes.flatMap(noteTags),...(tag?[tag]:[])])].sort().map(t=><option key={t}>{t}</option>)}</select></label>
      <label>{tr('颜色')}<select aria-label={tr('本篇笔记颜色')} value={color} onChange={e=>setColor(e.target.value)}><option value="any">{tr('任意颜色')}</option><option value="none">{tr('无颜色')}</option>{Object.keys(markColors).map(key=><option key={key} value={key}>{tr(colorNames[key])}</option>)}</select></label>
      <label>{tr('来源')}<select aria-label={tr('本篇笔记来源')} value={source} onChange={e=>setSource(e.target.value)}><option value="any">{tr('任意来源')}</option><option value="with">{tr('有来源')}</option><option value="without">{tr('无来源')}</option></select></label>
    </NoteControls>
    {draggingNote&&canMoveNotePage(notes.find(n=>n.id===draggingNote))&&<div className="note-page-drop-targets" role="group" aria-label={tr("选择笔记移动页")}><p>{tr("拖到目标页末尾，或卡片上方插入")}</p>{Array.from({length:pages},(_,i)=><div key={i} data-note-drop-page={i+1} className={dropTarget==='page:'+(i+1)?'active':''}>{tr("第 ")}{i+1}{tr(" 页末尾")}</div>)}</div>}
    {shown.map((n,i)=><React.Fragment key={n.id}>{(i===0||n.page!==shown[i-1].page)&&<h4 className="note-page-label">{n.page>0?<>{tr("第 ")}{n.page}{tr(" 页")}</>:tr("来源页码未知")}</h4>}<article data-note-id={n.id} ref={el=>{if(el)nodes.current.set(n.id,el);else nodes.current.delete(n.id);}} onDragEnd={cancelDrag} onDragOver={e=>{if(drag.current)e.preventDefault();}} onDrop={e=>drop(e,n)} className={'reader-note '+(activeId===n.id?'note-focused':'')+(dropTarget===n.id?' note-drop-target':'')+(n.kind==='vocabulary'?' vocab-card':'')}>
      {n.kind==='vocabulary'?<VocabularyEntry note={n} tags={noteTags(n)} onTag={setTag} onEdit={()=>compose(n)} onLocate={onLocate} onDelete={async()=>{try{await api('/notes/'+n.id,{method:'DELETE'});await reload();notify(tr("已删除，可撤销恢复"));}catch(e){notify(e.message);}}} leading={<button className="note-drag-handle" title={tr("拖动排序")} aria-label={tr`拖动笔记 ${n.quote?.slice(0,24)||kindNames[n.kind]}`} onPointerDown={e=>{if(e.button!==0)return;e.preventDefault();drag.current=n.id;setDraggingNote(n.id);e.currentTarget.setPointerCapture(e.pointerId);}} onPointerMove={e=>{if(!drag.current)return;const target=pointerTarget(e);setDropTarget(target?.id||(target?'page:'+target.page:null));}} onPointerUp={e=>{if(!drag.current)return;drop(e,pointerTarget(e));}} onPointerCancel={cancelDrag} onLostPointerCapture={cancelDrag}><Move size={12}/></button>}/>:<>
      <div className="note-heading"><span><button className="note-drag-handle" title={tr("拖动排序")} aria-label={tr`拖动笔记 ${n.content.slice(0,24)||kindNames[n.kind]}`} onPointerDown={e=>{if(e.button!==0)return;e.preventDefault();drag.current=n.id;setDraggingNote(n.id);e.currentTarget.setPointerCapture(e.pointerId);}} onPointerMove={e=>{if(!drag.current)return;const target=pointerTarget(e);setDropTarget(target?.id||(target?'page:'+target.page:null));}} onPointerUp={e=>{if(!drag.current)return;drop(e,pointerTarget(e));}} onPointerCancel={cancelDrag} onLostPointerCapture={cancelDrag}><Move size={12}/></button>{kindNames[n.kind]}</span><button disabled={!n.page||n.page<1} onClick={()=>onLocate(n)}>{n.page>0?<>{tr("第 ")}{n.page}{tr(" 页 ")}<ArrowUpRight size={12}/></>:tr("来源页码未知")}</button></div>
      {(n.segments?.length?n.segments:[{page:n.page,quote:n.quote,rects:n.rects}]).filter(s=>s.quote).map((s,j)=><blockquote key={j} onClick={()=>{if(s.page>0)onLocate({...n,page:s.page,rects:s.rects});}}>{n.segments?.length>1&&<small>{tr("第 ")}{s.page}{tr(" 页 · ")}</small>}{s.quote}</blockquote>)}
      {n.kind==='screenshot'&&n.rects[0]&&<button className="figure-preview-button" aria-label={tr`放大第 ${n.page} 页截图笔记`} onClick={()=>onFigure({page:n.page,rect:n.rects[0]})}><img className="note-crop" src={cropURL(pid,n.page,n.rects[0])} alt={tr("截图笔记")}/><span><Maximize2 size={14}/>{tr("点击放大")}</span></button>}
      <Markdown text={n.content}/><div className="tag-list">{noteTags(n).map(t=><button className="tag" key={t} onClick={()=>setTag(t)}>#{t}</button>)}</div>
      {group==='marks'&&<ColorChoices value={n.color} onChange={color=>patch(n,{color})}/>}
      <div className="note-actions"><button onClick={()=>compose(n)}><Pencil size={12}/>{tr("编辑")}</button><NoteCardMenu note={n} onDelete={async()=>{try{await api('/notes/'+n.id,{method:'DELETE'});await reload();notify(tr("已删除，可撤销恢复"));}catch(e){notify(e.message);}}}/></div>
    </>}</article></React.Fragment>)}
    {!shown.length&&<Empty icon={NotebookPen} title={group==='marks'?tr("暂无标注"):tr("暂无此类笔记")} text={conditions.length?tr('可清除筛选查看本篇完整范围。'):tr("选中原文保存摘录，或双击空白处记录自己的想法。")}><button className="btn small" onClick={clearFilters}>{tr('清除筛选')}</button></Empty>}<div className="note-blank" title={tr('双击此处新建笔记')} onDoubleClick={()=>compose({page},'summary')}>{!shown.length&&tr('双击此处新建笔记')}</div>
  </div>;
}
export function TranslationPanel({pid,rows,page,onPage,compose,ask,busy,notify,reload,selection,slotRef,onTaskChange,onEditNote,historyError,onHistoryOverlay,onHistoryLocate,settingsOverride,active=true}){
  const [scope,setScope]=useState(selection?.quote?'selection':'page'),[settings,setSettings]=useState(null),[engine,setEngine]=useState(''),[advanced,setAdvanced]=useState(false);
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
  return <><div className="side-heading"><h3>{tr("翻译与对照")}</h3></div><p className="fineprint">{tr("下一次翻译")}</p><label className="field">{tr('翻译范围')}<select aria-label={tr('翻译范围')} value={scope} onChange={e=>changeTask(setScope,e)}><option value="selection" disabled={!selection?.quote}>{tr('选区')}</option><option value="page">{tr('本页')} · {page}</option><option value="full">{tr('全文')}</option></select></label><details><summary>{tr('切换本次翻译引擎')} · {tr(settings?.translation_engines?.[provider]?.name||'读取设置…')}</summary><select aria-label={tr('本次翻译引擎')} value={engine} disabled={!settings} onChange={e=>changeTask(setEngine,e)}><option value="">{tr('使用设置中的默认引擎')}</option>{Object.entries(settings?.translation_engines||{}).filter(([id,value])=>!value.dictionary&&(advanced||['microsoft','model','deepl',provider].includes(id))).map(([id,value])=><option key={id} value={id}>{tr(value.name)}</option>)}</select><label className="checkbox"><input type="checkbox" checked={advanced} onChange={e=>setAdvanced(e.target.checked)}/>{tr('显示高级翻译引擎')}</label></details><button className="btn primary" disabled={busy||jobBusy||!settings||(scope==='selection'&&!selection?.quote)} onClick={translateScope}>{tr(scope==='selection'?'翻译':'准备翻译')}</button><p className="side-description">{tr('默认使用设置中的引擎；本次切换不改设置。选区单击翻译；远程本页和全文先预览，再点 Send。')}</p>
    <div ref={slotRef}/>{busy&&<div className="ai-working" role="status">{tr("正在翻译，请稍候…完成的结果会保存在本机。")}</div>}
    {(jobs.length>0||jobError)&&<section className="local-translation-jobs" aria-label={tr("本机逐页翻译任务")}><div className="side-heading"><h4>{tr("Ollama 逐页翻译")}</h4><span>{tr("文献留在本机")}</span></div><p className="fineprint">{tr("长文按页分段处理，暂停、关闭阅读器后仍保留进度。创建后先核对范围，再开始。")}</p>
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
export function ReaderInfo({paper:p,folders,onUpdate,notify,onRegisterLeaveGuard}){
  const [viewPaper,setViewPaper]=useState(p),[form,setForm]=useState(()=>paperEditForm(p)),[editing,setEditing]=useState(false),[error,setError]=useState(''),[leaving,setLeaving]=useState(false),[conflictState,setConflictState]=useState(null),[choices,setChoices]=useState({});
  const [versions,setVersions]=useState([]),[library,setLibrary]=useState([]),[other,setOther]=useState(''),[citation,setCitation]=useState(''),[busy,setBusy]=useState(false),[unlink,setUnlink]=useState(null);
  const attachmentGuard=useRef(null),baseline=useRef(paperEditSnapshot(p)),formRef=useRef(form),editingRef=useRef(editing),saving=useRef(false),pendingLeave=useRef(null),formElement=useRef(null),guard=useRef(null);
  formRef.current=form;editingRef.current=editing;
  const dirty=editing&&Object.keys(paperEditPatch(baseline.current,form)).length>0;
  useEffect(()=>{api(`/papers/${p.id}/versions`).then(setVersions).catch(e=>notify(e.message));api('/library').then(r=>setLibrary(r.papers)).catch(e=>notify(e.message));},[p.id]);
  useEffect(()=>{setViewPaper(p);if(!editingRef.current){baseline.current=paperEditSnapshot(p);const next=paperEditForm(p);formRef.current=next;setForm(next);}},[p]);
  useEffect(()=>{if(!dirty)return;const beforeUnload=e=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',beforeUnload);return()=>window.removeEventListener('beforeunload',beforeUnload);},[dirty]);
  function updateForm(next){formRef.current=next;setForm(next);setError('');}
  function beginEdit(){baseline.current=paperEditSnapshot(viewPaper);updateForm(paperEditForm(viewPaper));setConflictState(null);setChoices({});setLeaving(false);pendingLeave.current=null;setEditing(true);}
  function finishEdit(saved){baseline.current=paperEditSnapshot(saved);updateForm(paperEditForm(saved));setViewPaper(saved);setConflictState(null);setChoices({});setEditing(false);setLeaving(false);}
  function requestLeave(action){return attachmentGuard.current?attachmentGuard.current.requestLeave(()=>requestMetadataLeave(action)):requestMetadataLeave(action);}
  function requestMetadataLeave(action){
    if(saving.current||busy)return false;
    if(!dirty){action?.();return true;}
    pendingLeave.current=action||(()=>setEditing(false));setLeaving(true);return false;
  }
  guard.current={dirty,busy,requestLeave};
  useEffect(()=>{onRegisterLeaveGuard?.(guard.current);return()=>onRegisterLeaveGuard?.(null);},[onRegisterLeaveGuard,dirty,busy]);
  async function save({base=baseline.current,draft=formRef.current,afterSave=pendingLeave.current}={}){
    if(saving.current||!formElement.current?.reportValidity())return false;
    saving.current=true;setBusy(true);setError('');
    try{
      const latest=await api(`/papers/${p.id}`);setViewPaper(latest);
      const plan=planPaperEdit(base,draft,latest);
      if(plan.conflicts.length){setConflictState({base:paperEditSnapshot(base),draft:paperEditForm(draft),latest,conflicts:plan.conflicts});setChoices({});return false;}
      const saved=Object.keys(plan.patch).length?await onUpdate(paperEditSubmission(plan.patch,latest)):latest;
      if(!saved?.id)throw new Error(tr('保存结果暂未确认，请保留草稿后重试。'));
      pendingLeave.current=null;finishEdit(saved);notify(tr('文献资料已保存'));afterSave?.();return true;
    }catch(e){setError(apiErrorMessage(e.message)||tr('保存失败，请重试'));return false;}
    finally{saving.current=false;setBusy(false);}
  }
  async function resolveConflicts(){
    if(!conflictState)return;
    try{
      const next=resolvePaperEdit(conflictState.base,conflictState.draft,conflictState.latest,choices);
      baseline.current=next.baseline;updateForm(next.form);setConflictState(null);setChoices({});
      await save({base:next.baseline,draft:next.form});
    }catch(e){setError(apiErrorMessage(e.message));}
  }
  function discard(){const action=pendingLeave.current;pendingLeave.current=null;finishEdit(viewPaper);action?.();}
  const field=(key,label,props={})=><label className="field">{label}<input value={form[key]??''} onChange={e=>updateForm({...form,[key]:e.target.value})} {...props}/></label>;
  const folderNames=(viewPaper.folder_ids||[]).map(id=>folders.find(f=>f.id===id)?.name||id).join('、');
  const readable={title:viewPaper.title,authors:(viewPaper.authors||[]).join('; '),year:viewPaper.year,journal:viewPaper.journal,doi:viewPaper.doi,takeaway:viewPaper.takeaway,remarks:viewPaper.remarks,tags:(viewPaper.tags||[]).join('、'),folder_ids:folderNames,status:statusNames[viewPaper.status],importance:viewPaper.importance?'★'.repeat(viewPaper.importance):tr('未评级'),impact_factor:viewPaper.impact_factor,quartile:viewPaper.quartile,metric_year:viewPaper.metric_year};
  return <div className="reader-info" onKeyDown={e=>{if(editing&&e.key==='Escape'&&!e.isComposing){e.preventDefault();e.stopPropagation();requestLeave(()=>setEditing(false));}}}><h3>{tr('文献资料')}</h3><div className="paper-identity"><span>{tr('文献编号')}</span><code>{p.short_id||p.id}</code><button className="btn small" onClick={()=>copyPaperLink(p).then(()=>notify(tr('文献链接已复制'))).catch(()=>notify(tr('复制失败，可复制地址栏中的链接')))}><Copy size={13}/>{tr('复制文献链接')}</button></div>
    {!editing?<><dl className="reader-paper-details">{Object.entries(readable).map(([key,value])=><div key={key}><dt>{tr(PAPER_EDIT_LABELS[key]||key)}</dt><dd style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{value||tr('未提供')}</dd></div>)}</dl><button className="btn primary" onClick={beginEdit}><Pencil size={14}/>{tr('编辑资料')}</button></>:<>
      <form ref={formElement} onSubmit={e=>{e.preventDefault();save();}}><fieldset disabled={busy||!!conflictState} style={{border:0,padding:0,margin:0}}>
        {field('title',tr('标题'),{required:true})}<AuthorFormField value={form.authors} onChange={authors=>updateForm({...formRef.current,authors})}/><div className="form-row">{field('year',tr('年份'))}{field('journal',tr('来源'))}</div>{field('doi','DOI')}<TakeawayField value={form.takeaway||''} onChange={takeaway=>updateForm({...form,takeaway})}/>{field('tags',tr('标签（逗号分隔）'))}
        <label className="field">{tr('备注')}<textarea value={form.remarks||''} onChange={e=>updateForm({...form,remarks:e.target.value})} rows={3}/></label><div className="form-row"><label className="field">{tr('阅读状态')}<select value={form.status} onChange={e=>updateForm({...form,status:e.target.value})}>{Object.entries(statusNames).map(([key,v])=><option key={key} value={key}>{v}</option>)}</select></label><label className="field">{tr('重要度')}<select value={form.importance||0} onChange={e=>updateForm({...form,importance:Number(e.target.value)})}>{[0,1,2,3,4,5].map(n=><option key={n} value={n}>{n?'★'.repeat(n):tr('未评级')}</option>)}</select></label></div>
        <FolderMemberships folders={folders} value={form} onChange={folder_ids=>updateForm({...form,folder_ids})}/><details><summary>{tr('期刊指标（手工记录）')}</summary>{field('impact_factor',tr('影响因子'))}{field('quartile',tr('分区'))}{field('metric_year',tr('指标年份'))}<p className="fineprint">{tr('按你核实的资料填写，不自动更新。')}</p></details>
      </fieldset>{error&&<p role="alert">{error}</p>}
        <PaperConflictChoices conflicts={conflictState?.conflicts} choices={choices} onChoose={(key,value)=>setChoices(old=>({...old,[key]:value}))} onResolve={resolveConflicts} onCancel={()=>{setConflictState(null);setChoices({});}} busy={busy}/>
        <div className="translation-actions"><button className="btn primary" disabled={busy||!!conflictState} type="submit">{tr(busy?'保存中…':'保存资料')}</button><button className="btn" disabled={busy} type="button" onClick={()=>requestLeave(()=>setEditing(false))}>{tr('取消编辑')}</button></div>
      </form>
      {leaving&&<section role="alertdialog" aria-label={tr('资料有未保存的修改')}><p>{tr('有未保存的修改，离开前如何处理？')}</p><div className="translation-actions"><button className="btn primary" disabled={busy||!!conflictState} onClick={()=>save()}>{tr(busy?'保存中…':'保存并离开')}</button><button className="btn" disabled={busy} onClick={discard}>{tr('放弃修改')}</button><button className="btn" disabled={busy} onClick={()=>{pendingLeave.current=null;setLeaving(false);}}>{tr('继续编辑')}</button></div></section>}
    </>}
<section><h3>{tr("引用")}</h3><div className="translation-actions"><button className="btn small" onClick={async()=>{try{const r=await api(`/papers/${p.id}/citation`);setCitation(r.text);}catch(e){notify(e.message);}}}>{tr("生成简式引用")}</button><a className="btn small" href={`/api/papers/${p.id}/export/bib`}>BibTeX</a><a className="btn small" href={`/api/papers/${p.id}/citation?style=ris`}>RIS</a></div>{citation&&<><p className="citation-text">{citation}</p><button className="btn small" onClick={()=>navigator.clipboard.writeText(citation).then(()=>notify(tr("引用已复制"))).catch(()=>notify(tr("复制失败，可手动选中引用")))}><Copy size={13}/>{tr("复制")}</button></>}</section>
  <AttachmentManager paperId={p.id} notify={notify} leaveGuardRef={attachmentGuard}/>
  <section><h3>{tr("PDF 版本")}</h3><p className="fineprint">{tr("先把另一版本导入文献库，再关联。每个 PDF 的标注与进度独立保留。")}</p>{versions.map(v=>v.id===p.id?<span className="version-row" key={v.id}>{v.title}<small>{v.pages}{tr(" 页 · 当前版本")}</small></span>:<div className="version-row" key={v.id}><a href={paperPath(v)} target="_blank" rel="noopener noreferrer">{v.title}<small>{v.pages}{tr(" 页 · 打开")}</small></a><button className="btn small" disabled={busy} aria-label={tr("解除版本关联")+' '+v.title} onClick={()=>setUnlink(v)}>{tr("解除关联")}</button></div>)}<select aria-label={tr("关联已有 PDF 版本")} value={other} onChange={e=>setOther(e.target.value)}><option value="">{tr("选择另一个 PDF…")}</option>{library.filter(v=>v.filename&&!versions.some(x=>x.id===v.id)).map(v=><option key={v.id} value={v.id}>{v.title}（{v.pages}{tr(" 页）")}</option>)}</select><button className="btn small" disabled={!other} onClick={async()=>{try{setVersions(await api(`/papers/${p.id}/versions`,json({other_id:other})));setOther('');notify(tr("已关联版本，原文件和标注均已保留"));}catch(e){notify(e.message);}}}>{tr("关联为同一论文的版本")}</button></section>
  {unlink&&<Modal title={tr("解除版本关联")} onClose={()=>{if(!busy)setUnlink(null);}}><p>{unlink.title}</p><p>{tr("只解除版本关系，两篇论文及其笔记、原文件都会保留。")}</p><footer><button className="btn" disabled={busy} onClick={()=>setUnlink(null)}>{tr("取消")}</button><button className="btn primary" disabled={busy} onClick={async()=>{setBusy(true);try{setVersions(await api(`/papers/${p.id}/versions/${unlink.id}`,json({expected_group:unlink.version_group},'DELETE')));setUnlink(null);notify(tr("已解除版本关联"));}catch(e){notify(e.message);}finally{setBusy(false);}}}>{tr("确认解除")}</button></footer></Modal>}

  </div>;
}
export function ReadingStats(){const [stats,setStats]=useState(null);useEffect(()=>{api('/statistics').then(setStats).catch(()=>{});},[]);return stats?<div className="reading-stats"><strong>{Math.floor(stats.seconds/60)}{tr(" 分钟")}</strong><span>{tr("本机累计活跃阅读 · 最近 30 天 ")}{stats.days.length}{tr(" 天有记录")}</span></div>:null;}
export function DeepReading({notes,page,compose,ask,busy}){
  const questions=[tr("这篇论文要解决什么问题？"),tr("为什么这个问题值得研究？"),tr("已有方法的不足是什么？"),tr("作者提出的核心假设是什么？"),tr("方法的关键步骤和输入输出是什么？"),tr("实验设计与对照是否充分？"),tr("哪些结果直接支持主要结论？"),tr("图表与统计结果该如何理解？"),tr("局限性和适用范围是什么？"),tr("这篇论文如何影响我的研究，下一步可做什么？")];
  const [active,setActive]=useState(0);
  const saved=notes.filter(n=>n.tags.includes('精读十问'));
  return <details className="deep-reading"><summary>{tr("精读十问")}</summary><select aria-label={tr("精读问题")} value={active} onChange={e=>setActive(Number(e.target.value))}>{questions.map((q,i)=><option key={q} value={i}>{i+1}. {q}</option>)}</select><p>{questions[active]}</p><div className="translation-actions"><button className="btn small" disabled={busy} onClick={()=>ask('chat',questions[active],'')}>{tr("向 AI 提问")}</button><button className="btn small" onClick={()=>compose({page,kind:'summary',tags:['精读十问'],content:`### ${active+1}. ${questions[active]}\n\n`},'summary')}>{tr("写下我的回答")}</button></div><small>{tr("已保存 ")}{saved.length}{tr(" 条回答，可在“总结”中按 #精读十问 筛选。")}</small></details>;
}
