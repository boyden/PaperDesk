import {NoteContent} from './NoteReading.jsx';
import {noteEditSubmission,noteRecordAfterWrite} from './noteEditSubmission';
import {VocabularyEntry} from './VocabularyEntry.jsx';
import {paperPath} from '../shared/paperRoutes';
import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {ArrowUpRight,NotebookPen,Pencil,Search,Trash2} from 'lucide-react';
import {api,json,Markdown,Empty,kindNames,cropURL} from '../shared/ui';
import {NoteControls} from './NoteControls';
import {NoteEditor} from './NoteEditor';
import {createNoteDeleteRunner,deletionReceipt,removeDeletedNote,restoreDeletedNote,undoNoteDeletion} from './noteDeletion';
import {tr,getLanguage} from '../shared/i18n';
import {isOldFileAnchor,OLD_FILE_REASON} from './noteAnchorModel.js';
import {loadReviewPreferences,saveReviewPreferences,noteTags,hasPersonalThought,hasNoteSource,hasUnlocatableNoteSource,noteCategory,noteCategoryValue,
  filterReviewNotes,reviewPage,groupReviewNotes,createVocabularyReview,vocabularyReviewAction,
  vocabularyReviewCard,vocabularyKeyAction,noteIsLong,REVIEW_PAGE_SIZES} from './noteReviewModel';
import {paginationParts} from '../shared/pagination.js';
import './notes-review.css';

const colors={yellow:'黄色',blue:'蓝色',pink:'粉色',purple:'紫色',orange:'橙色'};
function sourcePage(note){
  if(isOldFileAnchor(note))return null; // its page belongs to a replaced PDF (PD-REF-003)
  if(Number.isSafeInteger(note.page)&&note.page>0)return note.page;
  return (note.segments||[]).find(s=>Number.isSafeInteger(s.page)&&s.page>0)?.page||null;
}
// A card's quote, screenshot and text: a long note opens as at most three lines with 展开全文 / 收起 (PD-NTE-004,
// HOF-20261120-015, QA A03). The text rules give the first guess; a collapsed part that is still cut off (narrow window)
// also gets the toggle, so nothing is ever hidden without a way to show it.
function NoteSummary({note,children}){
  const [open,setOpen]=useState(false),[clipped,setClipped]=useState(false),id=React.useId(),box=useRef(null),long=noteIsLong(note)||clipped;
  useLayoutEffect(()=>{
    const node=box.current;if(!node||open||typeof ResizeObserver==='undefined')return;
    const measure=()=>setClipped([...node.querySelectorAll('blockquote,.markdown,img')].some(part=>part.tagName==='IMG'?part.naturalWidth>0&&part.naturalHeight*part.clientWidth/part.naturalWidth>part.clientHeight+1:part.scrollHeight>part.clientHeight+1));
    measure();const observer=new ResizeObserver(measure);observer.observe(node);return()=>observer.disconnect();
  },[open,note.quote,note.content]);
  return <>
    <div ref={box} id={id} className={'note-summary'+(open?'':' collapsed')}>{children}</div>
    {long&&<button type="button" className="note-summary-toggle" aria-expanded={open} aria-controls={id} onClick={()=>setOpen(value=>!value)}>{open?tr('收起'):tr('展开全文')}</button>}
  </>;
}
function SourceButton({note,paperHref}){
  const page=sourcePage(note);
  return note.paper_id&&page?<a href={paperHref(note.paper_id,page)} target="_blank" rel="noopener noreferrer">{tr('第 ')}{page}{tr(' 页 ')}<ArrowUpRight size={13}/></a>:<span title={isOldFileAnchor(note)?tr(OLD_FILE_REASON):undefined}>{tr(isOldFileAnchor(note)?'旧文件':'来源页码未知')}</span>;
}
function NotePagination({paged,onPage,onSize}){
  if(!paged.total)return null;
  const parts=paginationParts(paged.total,paged.pages,REVIEW_PAGE_SIZES); // QA A06: one page shows only the total
  return <nav className="pagination" aria-label={tr('笔记分页')}>
    <span className="page-range">{parts.pager?tr`第 ${paged.from}–${paged.to} 条，共 ${paged.total} 条笔记`:tr`共 ${paged.total} 条笔记`}</span>
    {parts.pager&&<div className="page-buttons"><button className="btn small" disabled={paged.page<=1} onClick={()=>onPage(paged.page-1)}>{tr('上一页')}</button><span>{paged.page} / {paged.pages}</span><button className="btn small" disabled={paged.page>=paged.pages} onClick={()=>onPage(paged.page+1)}>{tr('下一页')}</button></div>}
    {parts.size&&<select aria-label={tr('每页笔记数')} value={paged.size} onChange={e=>onSize(Number(e.target.value))}>{REVIEW_PAGE_SIZES.map(n=><option key={n} value={n}>{tr`${n} 条/页`}</option>)}</select>}
    {parts.pager&&<form className="page-jump" onSubmit={e=>{e.preventDefault();const page=Number(e.currentTarget.elements.page.value);if(Number.isFinite(page)&&page>0)onPage(Math.trunc(page));e.currentTarget.reset();}}><label>{tr('跳至')}<input name="page" type="number" min={1} max={paged.pages} aria-label={tr('跳转笔记页码')} placeholder={String(paged.page)}/></label></form>}
  </nav>;
}
function scrollContainer(node){
  for(let parent=node?.parentElement;parent;parent=parent.parentElement){
    if(parent.scrollHeight>parent.clientHeight&&/(auto|scroll)/.test(getComputedStyle(parent).overflowY))return parent;
  }
  return document.scrollingElement;
}

export function NotesReview({lib,onNotesChanged,onRegisterLeaveGuard}){
  const paperHref=(id,page)=>paperPath(lib?.papers?.find(p=>p.id===id)||id,page);
  const [notes,setNotes]=useState([]),[q,setQ]=useState(''),[preferences,setPreferences]=useState(loadReviewPreferences);
  const [error,setError]=useState(''),[loading,setLoading]=useState(true),[notesReload,setNotesReload]=useState(0),[page,setPage]=useState(1),[practice,setPractice]=useState(null);
  const [preferencesSaved,setPreferencesSaved]=useState(true),[editing,setEditing]=useState(null),[hint,setHint]=useState('');
  const [metricsOpen,setMetricsOpen]=useState(false),[metrics,setMetrics]=useState(null),[metricsError,setMetricsError]=useState(''),[metricsBusy,setMetricsBusy]=useState(false);
  const [deletion,setDeletion]=useState(null),[deleteBusy,setDeleteBusy]=useState(false),[deleteError,setDeleteError]=useState('');
  const deleteRunner=useRef(createNoteDeleteRunner()),mutationPosition=useRef(null);
  const editorGuard=useRef(null),editorPosition=useRef(null),notesRef=useRef(notes),notesRevision=useRef(0),metricsLoading=useRef(false);notesRef.current=notes;
  const root=useRef(null),practiceCard=useRef(null),practiceButton=useRef(null),listPosition=useRef(null),restorePosition=useRef(false);
  const {section,kind,tag,paper,color,source,order,group,size}=preferences;
  useLayoutEffect(()=>{if(!onRegisterLeaveGuard)return;onRegisterLeaveGuard(action=>editorGuard.current?editorGuard.current(action):action());return()=>onRegisterLeaveGuard(null);},[onRegisterLeaveGuard]);
  function guardContext(action){if(editing&&editorGuard.current)editorGuard.current(()=>{setEditing(null);action();});else action();}
  const change=(key,value)=>guardContext(()=>setPreferences(p=>({...p,[key]:value})));
  function editNote(note,event){const trigger=event?.currentTarget;const start=()=>{const node=scrollContainer(root.current);editorPosition.current={node,top:node?.scrollTop||0,trigger};setHint('');setEditing(note);};if(editing&&editorGuard.current)editorGuard.current(start);else start();}
  function closeEditor(){setEditing(null);const saved=editorPosition.current;requestAnimationFrame(()=>{if(saved?.node)saved.node.scrollTop=saved.top;if(saved?.trigger?.isConnected)saved.trigger.focus({preventScroll:true});});}
  function rememberListPosition(){const node=scrollContainer(root.current);mutationPosition.current={node,top:node?.scrollTop||0};}
  useLayoutEffect(()=>{const saved=mutationPosition.current;if(saved){mutationPosition.current=null;if(saved.node)saved.node.scrollTop=saved.top;}},[notes]);
  function notifyNotesChanged(note){try{if(onNotesChanged)Promise.resolve(onNotesChanged(note)).catch(()=>{});}catch{}}
  function deleteNote(note){guardContext(()=>deleteRunner.current.run(async()=>{
    setDeleteBusy(true);setDeleteError('');rememberListPosition();
    try{
      const result=await api('/notes/'+encodeURIComponent(note.id),{method:'DELETE'});
      notesRevision.current++;notesRef.current=removeDeletedNote(notesRef.current,note.id);setNotes(notesRef.current);
      setDeletion(deletionReceipt(note,result));notifyNotesChanged(note);
    }catch(reason){mutationPosition.current=null;setDeleteError(reason.message||tr('删除失败，笔记仍保留。'));}
    finally{setDeleteBusy(false);}
  }));}
  function undoDeletion(){deleteRunner.current.run(async()=>{
    if(!deletion)return;
    setDeleteBusy(true);setDeleteError('');rememberListPosition();
    try{
      await undoNoteDeletion(deletion,api);
      notesRevision.current++;notesRef.current=restoreDeletedNote(notesRef.current,deletion.note);setNotes(notesRef.current);
      setHint(tr('已撤销此次删除'));notifyNotesChanged(deletion.note);setDeletion(null);
    }catch(reason){mutationPosition.current=null;setDeleteError(reason.message||tr('撤销失败，未修改其他操作。'));}
    finally{setDeleteBusy(false);}
  });}
  async function saveExisting(values,record){
    if(!record.id)throw new Error(tr('这条笔记尚未保存。'));
    const saved=await api('/notes/'+encodeURIComponent(record.id),json(noteEditSubmission(record,values),'PATCH'));
    notesRevision.current++;let updated=noteRecordAfterWrite(record,values,saved),refreshed=true;
    try{const rows=await api('/notes?paper_id='+encodeURIComponent(record.paper_id));updated=rows.find(n=>n.id===record.id)||updated;}catch{refreshed=false;}
    notesRef.current=notesRef.current.map(n=>n.id===record.id?updated:n);setNotes(notesRef.current);
    setHint(!refreshed?tr('笔记已保存，列表暂未刷新；可稍后重新打开。'):filterReviewNotes([updated],{...preferences,q}).length?'':tr('已保存，已移出当前结果'));
    try{if(onNotesChanged)Promise.resolve(onNotesChanged(updated)).catch(()=>{});}catch{}return updated;
  }
  async function loadMetrics(){if(metricsLoading.current)return;metricsLoading.current=true;setMetricsBusy(true);setMetricsError('');try{const tz=Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';setMetrics(await api('/value-metrics?tz='+encodeURIComponent(tz)));}catch(e){setMetricsError(e.message);}finally{metricsLoading.current=false;setMetricsBusy(false);}}
  useEffect(()=>{let active=true;const revision=notesRevision.current;setLoading(true);setError('');api('/notes').then(r=>{if(active&&revision===notesRevision.current){notesRef.current=r;setNotes(r);}}).catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[lib,notesReload]);
  useEffect(()=>{setPreferencesSaved(saveReviewPreferences(preferences));},[preferences]);
  useEffect(()=>setPage(1),[q,section,kind,tag,paper,color,source,order,group,size]);
  useEffect(()=>{
    if(practice){practiceCard.current?.focus({preventScroll:true});return;}
    if(restorePosition.current){restorePosition.current=false;const frame=requestAnimationFrame(()=>{const saved=listPosition.current;if(saved?.node)saved.node.scrollTop=saved.top;practiceButton.current?.focus({preventScroll:true});});return()=>cancelAnimationFrame(frame);}
  },[!!practice]);
  const locale=getLanguage()==='en'?'en-US':'zh-CN';
  const tags=[...new Set(notes.flatMap(noteTags))].sort((a,b)=>a.localeCompare(b,locale,{sensitivity:'base',numeric:true}));
  const papers=[...new Map(notes.filter(n=>n.paper_id).map(n=>[n.paper_id,n.paper_title||n.paper_id])).entries()].sort((a,b)=>a[1].localeCompare(b[1],locale));
  const filtered=filterReviewNotes(notes,{...preferences,q}),paged=reviewPage(filtered,{page,size});
  const groups=groupReviewNotes(paged.items,{group,order,tag,locale});
  function beginPractice(){const node=scrollContainer(root.current);listPosition.current={node,top:node?.scrollTop||0};setPractice(createVocabularyReview(filterReviewNotes(notesRef.current,{...preferences,q})));}
  function leavePractice(){restorePosition.current=true;setPractice(null);}
  const act=type=>setPractice(state=>vocabularyReviewAction(state,{type}));
  const card=vocabularyReviewCard(practice);
  if(practice)return <div ref={root}>
    <div className="search-row"><button className="btn" onClick={leavePractice}>{tr('返回列表')}</button><strong>{tr('生词复习')}</strong><span>{tr('只使用已保存内容，不联网查询')}</span></div>
    {card?<section ref={practiceCard} tabIndex={0} className="note-card" aria-label={tr('生词复习卡片')} onKeyDown={event=>{const action=vocabularyKeyAction(event);if(action){event.preventDefault();event.stopPropagation();act(action);}}}>
      <div className="note-heading"><span>{tr`第 ${practice.index+1} / ${practice.entries.length} 条生词`}</span><SourceButton note={card.note} paperHref={paperHref}/></div>
      <h2>{card.term||tr('未保存词语')}</h2>
      <label className="checkbox"><input type="checkbox" checked={practice.showContext} onChange={e=>setPractice(state=>vocabularyReviewAction(state,{type:'context',value:e.target.checked}))}/>{tr('显示来源句')}</label>
      {practice.showContext&&(card.context.length?card.context.map((text,i)=><blockquote key={i}>{text}</blockquote>):<p className="fineprint">{tr('未保存来源句；可返回原文查看语境。')}</p>)}
      {!card.hasDefinition?<p role="status">{tr('尚未保存释义')}</p>:card.visible?<div aria-label={tr('已保存释义')} style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',margin:'16px 0'}}>{card.definition}</div>:<button className="btn primary" onClick={()=>act('reveal')}>{tr('显示释义')}</button>}
      {(card.note.segments||[]).length>1&&<details><summary>{tr('查看已保存来源片段')}</summary>{card.note.segments.map((segment,i)=><div key={i}>{segment.quote&&<blockquote>{segment.quote}</blockquote>}<SourceButton note={{...card.note,page:segment.page}} paperHref={paperHref}/></div>)}</details>}
      <p className="fineprint">{card.note.paper_title||tr('来源论文未知')}</p>
      <footer style={{display:'flex',gap:8,flexWrap:'wrap'}}><button className="btn small" disabled={practice.index===0} onClick={()=>act('previous')}>{tr('上一词')}</button><button className="btn small primary" disabled={practice.index>=practice.entries.length-1} onClick={()=>act('next')}>{tr('下一词')}</button><button className="btn small" onClick={()=>act('show-all')}>{tr('全部显示')}</button><button className="btn small" onClick={()=>act('hide-all')}>{tr('重新隐藏')}</button></footer>
      <p className="fineprint">{tr('卡片空白处按空格显示释义，左右方向键切词；输入框按键不受影响。')}</p>
    </section>:<Empty icon={NotebookPen} title={tr('当前范围没有生词')} text={tr('返回列表调整论文或标签范围。')}/>}
  </div>;
  const paperLabel=papers.find(([id])=>id===paper)?.[1]||paper;
  const conditions=[q&&{key:'q',label:tr`搜索：${q}`,onRemove:()=>guardContext(()=>setQ(''))},tag&&{key:'tag',label:'#'+tag,onRemove:()=>change('tag','')},paper&&{key:'paper',label:paperLabel,onRemove:()=>change('paper','')},color!=='any'&&{key:'color',label:tr(color==='none'?'无颜色':colors[color]),onRemove:()=>change('color','any')},source!=='any'&&{key:'source',label:tr(source==='with'?'有来源片段':'无来源片段'),onRemove:()=>change('source','any')}].filter(Boolean);
  const clearFilters=()=>guardContext(()=>{setQ('');setPreferences(p=>({...p,tag:'',paper:'',color:'any',source:'any'}));});
  return <div ref={root}>
    <div className="notes-review-toolbar">
      <label className="search-box"><Search size={17}/><input value={q} onChange={e=>{const value=e.target.value;guardContext(()=>setQ(value));}} placeholder={tr('搜索笔记、摘录或文献标题…')}/></label>
      <NoteControls category={noteCategoryValue(section,kind)} count={loading||error?null:filtered.length} onCategory={value=>guardContext(()=>{const category=noteCategory(value);setPreferences(p=>({...p,section:category.section,kind:category.kind}));})} conditions={conditions} onClear={clearFilters} heading="筛选与排序">
        <label>{tr('笔记标签')}<select aria-label={tr('笔记标签')} value={tag} onChange={e=>change('tag',e.target.value)}><option value="">{tr('全部标签')}</option>{tag&&!tags.includes(tag)&&<option value={tag}>{tag}</option>}{tags.map(t=><option key={t}>{t}</option>)}</select></label>
        <label>{tr('笔记来源论文')}<select aria-label={tr('笔记来源论文')} value={paper} onChange={e=>change('paper',e.target.value)}><option value="">{tr('全部论文')}</option>{paper&&!papers.some(([id])=>id===paper)&&<option value={paper}>{tr('来源论文未知')}</option>}{papers.map(([id,title])=><option key={id} value={id}>{title}</option>)}</select></label>
        <label>{tr('笔记颜色')}<select aria-label={tr('笔记颜色')} value={color} onChange={e=>change('color',e.target.value)}><option value="any">{tr('任意颜色')}</option><option value="none">{tr('无颜色')}</option>{Object.entries(colors).map(([id,name])=><option key={id} value={id}>{tr(name)}</option>)}</select></label>
        <label>{tr('笔记来源筛选')}<select aria-label={tr('笔记来源筛选')} value={source} onChange={e=>change('source',e.target.value)}><option value="any">{tr('全部来源')}</option><option value="with">{tr('有来源片段')}</option><option value="without">{tr('无来源片段')}</option></select></label>
        <label>{tr('回看分组')}<select aria-label={tr('回看分组')} value={group} onChange={e=>change('group',e.target.value)}><option value="time">{tr('按时间回看')}</option><option value="tags">{tr('按标签回看')}</option></select></label>
        <label>{tr('笔记时间顺序')}<select aria-label={tr('笔记时间顺序')} value={order} onChange={e=>change('order',e.target.value)}><option value="desc">{tr('最新在前')}</option><option value="asc">{tr('最早在前')}</option></select></label>
      </NoteControls>
    </div>
    <div className="notes-review-actions">{section==='notes'&&kind==='vocabulary'&&<button ref={practiceButton} className="btn primary" disabled={loading||!filtered.length} onClick={()=>guardContext(beginPractice)}>{tr('复习生词')}</button>}<button className="btn small" aria-expanded={metricsOpen} onClick={()=>{setMetricsOpen(value=>!value);if(!metricsOpen)loadMetrics();}}>{tr('最近7天概况')}</button></div>
    {metricsOpen&&<section className="settings-card" aria-label={tr('最近7天概况')}>{metricsBusy?<p role="status">{tr('正在读取概况…')}</p>:metricsError?<><p role="alert">{metricsError}</p><button className="btn small" onClick={loadMetrics}>{tr('重试')}</button></>:metrics&&<><h3>{tr('最近7天新增人工笔记')} · {metrics.new_notes_7d}</h3><p className="fineprint">{tr('按本机日历日统计；不包含迁入旧笔记和纯标注。')}</p></>}</section>}
    {!preferencesSaved&&<p className="fineprint" role="status">{tr('本次筛选可用，浏览器未允许保存偏好。')}</p>}
    {hint&&<p className="info-box" role="status">{hint}</p>}
    {(deletion||deleteError)&&<div className="note-delete-notice" role="status">{deletion&&<><span>{tr('已删除所选笔记')}</span><button type="button" className="btn small" disabled={deleteBusy||!deletion.seq} onClick={undoDeletion}>{tr('撤销此次删除')}</button>{!deletion.seq&&<span>{tr('无法核对此次删除，未提供撤销。')}</span>}</>}{deleteError&&<span role="alert" className="note-delete-error">{deleteError}</span>}</div>}
    {loading&&<p role="status">{tr('正在加载笔记…')}</p>}{error&&<p role="alert">{error}<button type="button" className="btn small" onClick={()=>setNotesReload(v=>v+1)}>{tr("重试")}</button></p>}
    {groups.map(({key,value,rows,date})=><section key={key} className="notes-review-group"><h3>{value===null?tr(group==='tags'?'无标签':'时间未知'):date?date.toLocaleDateString(locale):value}</h3><div className="notes-grid">{rows.map(n=>n.kind==='vocabulary'?<article className="note-card vocab-card" key={n.id}><VocabularyEntry note={n} tags={noteTags(n)} onTag={t=>change('tag',t)} onEdit={editNote} onDelete={deleteNote} deleteDisabled={deleteBusy} sourceHref={n.paper_id?paperHref(n.paper_id,sourcePage(n)||undefined):null}/></article>:<article className="note-card review-note-card" key={n.id}>
      <div className="review-note-head"><span className="review-note-kind">{kindNames[section==='notes'&&n.kind==='highlight'&&hasPersonalThought(n)?'excerpt':n.kind]}</span><span aria-hidden="true">·</span>
        {n.paper_id?<a className="review-note-paper" href={paperHref(n.paper_id,sourcePage(n)||undefined)} target="_blank" rel="noopener noreferrer" title={n.paper_title||tr('来源论文未知')}>{n.paper_title||tr('来源论文未知')}</a>:<span className="review-note-paper" title={n.paper_title||tr('来源论文未知')}>{n.paper_title||tr('来源论文未知')}</span>}<span aria-hidden="true">·</span>
        <SourceButton note={n} paperHref={paperHref}/>
        <span className="review-note-actions"><button type="button" className="icon-btn" aria-label={tr`编辑笔记 ${n.content?.slice(0,24)||n.quote?.slice(0,24)||n.id}`} title={tr('编辑')} onClick={event=>editNote(n,event)}><Pencil size={14}/></button><button type="button" className="icon-btn" aria-label={tr(['highlight','drawing','text'].includes(n.kind)?'删除标注':'删除笔记')} title={tr(['highlight','drawing','text'].includes(n.kind)?'删除标注':'删除笔记')} disabled={deleteBusy} onClick={()=>deleteNote(n)}><Trash2 size={14}/></button></span></div>
      <NoteSummary note={n}>{!n.ai_source&&n.quote&&<blockquote>{n.quote}</blockquote>}{n.kind==='screenshot'&&n.rects?.[0]&&!isOldFileAnchor(n)&&<img className="note-crop" src={cropURL(n.paper_id,n.page,n.rects[0])} alt={tr('截图笔记')}/>}<NoteContent note={n} currentPdfSha={lib?.papers?.find(p=>p.id===n.paper_id)?.sha256}/></NoteSummary>
      {noteTags(n).length>0&&<div className="tag-list">{noteTags(n).map(t=><button className="tag" key={t} onClick={()=>change('tag',t)}>{t}</button>)}</div>}
      {hasUnlocatableNoteSource(n)&&<p className="fineprint">{tr('无可定位来源片段')}</p>}
    </article>)}</div></section>)}
    {!loading&&!error&&<NotePagination paged={paged} onPage={value=>guardContext(()=>setPage(value))} onSize={value=>change('size',value)}/> }
    {!loading&&!error&&!notes.length&&<p className="notes-review-empty" role="status">{tr('在论文里选中文字即可保存笔记')}</p>}
    {!loading&&!error&&notes.length>0&&!filtered.length&&<Empty icon={NotebookPen} title={tr('暂无匹配笔记')} text={tr('可调整标签与时间筛选，或从论文选词保存新的要点。')}><button className="btn" onClick={clearFilters}>{tr('清除筛选')}</button></Empty>}
    {editing&&<NoteEditor key={editing.id} note={editing} pages={lib?.papers?.find(p=>p.id===editing.paper_id)?.pages||0} onSave={saveExisting} onClose={closeEditor} guardRef={editorGuard}/>}
  </div>;
}
