import {translationTargetName} from './translationServiceModel';
import {TranslationReading,ResultMore} from './TranslationReading';
import {DictionaryResult} from './DictionaryResult';
import {controlledDownload} from '../shared/controlledDownload.js';
import {dictionaryCopyText} from '../shared/requestPreviewActions';
import {createEditDraftStore} from '../shared/editDrafts.js';
import {editDraftKey} from '../shared/editAutosave.js';
import React,{useEffect,useRef,useState} from 'react';
import {tr,getLanguage} from '../shared/i18n';
import {api,json,Markdown,Modal} from '../shared/ui';
import {historyBatches,historyMode,historyPages,historyResultPages,historySelectedPage,historyCompleteness,historyNoteKinds,historyDefaultNoteKind,historyNoteContent} from './translationHistoryModel';

const labels={dictionary:'查词',translate_selection:'选区翻译',translate_page:'本页翻译',translate_full:'全文翻译',unknown:'任务类型未确认'};
const services={microsoft:'微软翻译',youdao_dict:'有道单词查询',youdao:'有道句子翻译',model:'模型翻译',deepl:'DeepL 官方 API',google:'Google Cloud 官方 API',google_web:'Google 网页翻译',libretranslate:'LibreTranslate API',tencent:'腾讯翻译',caiyun:'彩云小译'};
const date=row=>Number(row.created)>0?new Date(row.created*1000).toLocaleString(getLanguage()==='en'?'en-US':'zh-CN'):tr('时间未知');
function provider(row){return row.model||row.provider_label||services[row.source_provider]||services[row.provider]||'服务名称未确认';}
function status(row){const value=historyCompleteness(row);return value==='complete'?tr('完整'):value==='partial'?tr('未完成')+(Number.isFinite(row.completed)&&Number.isFinite(row.total)?` · ${row.completed}/${row.total} `+tr('段'):''):tr('完整性未确认');}

export function historySourceTargets(row){
  const pages=historyResultPages(row),segments=Array.isArray(row.source_segments)?row.source_segments:[];
  return pages.flatMap(page=>{
    const matches=segments.flatMap((segment,index)=>segment.page===page?[{id:`${row.id}:segment:${index}`,page,index,segment}]:[]);
    return matches.length?matches:[{id:`${row.id}:page:${page}`,page,index:null,segment:null}];
  });
}
// A result of a replaced PDF (PD-REF-003): its pages are history only and are never located in the current file.
// Same wording as notes' old-file anchors (notes/noteAnchorModel.js, which this area may not import).
const OLD_FILE_REASON='来自替换前的旧 PDF，不能在当前文件中定位';
export const historyOldFile=row=>row?.old_file===true;
export const historyNoteDeleted=row=>row?.note_deleted===true||row?.note_deleted===1;

export function TranslationHistory({pid,rows,onLocate,notify,reload,error,preferredBatch,onViewNote,onOverlayChange,active=true,currentResultActive=false,onSelectHistory,serviceControl,taskControls,onBatchChange}){
  const [filter,setFilter]=useState('translation'),[selected,setSelected]=useState(''),[sourcePage,setSourcePage]=useState(null),[exportRow,setExportRow]=useState(null),[exportError,setExportError]=useState(''),[downloading,setDownloading]=useState(false),[note,setNote]=useState(null),[savedNotes,setSavedNotes]=useState({}),[saving,setSaving]=useState(false),[noteError,setNoteError]=useState(''),[retrying,setRetrying]=useState(false);
  const followedBatch=useRef('');
  const selectedByFilter=useRef({});
  const currentRows=useRef(rows);currentRows.current=rows;
  const latestReload=useRef(reload);latestReload.current=reload;
  const previousActive=useRef(active);
  useEffect(()=>{
    const reopening=active&&!previousActive.current;previousActive.current=active;
    if(reopening)Promise.resolve().then(()=>latestReload.current?.()).catch(()=>{});
  },[active]);
  const busy=useRef(false),groups=historyBatches(rows,filter),group=groups.find(g=>g.batch===selected)||groups[0];
  const noteOpen=useRef(0),noteSync=useRef(Promise.resolve(true));
  const noteDirty=Boolean(note&&(note.content!==note.initialContent||note.kind!==note.initialKind));
  async function closeNote(){
    if(saving)return;
    if(noteDirty&&!await noteSync.current)return;
    noteOpen.current++;setNote(null);
  }
  function updateNote(patch){
    if(!note?.ready)return;
    const opened=noteOpen.current;
    const next={...note,...patch};setNote(next);setNoteError('');
    noteSync.current=next.store.write({content:next.content,kind:next.kind}).then(()=>true,error=>{if(noteOpen.current===opened)setNoteError(error.message);return false;});
  }
  useEffect(()=>{onBatchChange?.(group?.batch||'');},[group?.batch,onBatchChange]);
  const raw=group?.rows||[],pages=[...new Set(raw.flatMap(historyResultPages))];
  const page=historySelectedPage(group,sourcePage);
  useEffect(()=>{if(group&&selected!==group.batch){setSelected(group.batch);selectedByFilter.current[filter]=group.batch;}},[group?.batch]);
  useEffect(()=>{onOverlayChange?.(Boolean(note||exportRow));return()=>onOverlayChange?.(false);},[Boolean(note),Boolean(exportRow),onOverlayChange]);
  const visible=raw.filter(row=>!historyResultPages(row).length||historyResultPages(row).includes(page));
  const noteDeleted=Boolean(note&&historyNoteDeleted(rows.find(row=>row.id===note.row.id&&row.batch===note.row.batch)||note.row));
  useEffect(()=>{if(preferredBatch&&followedBatch.current!==preferredBatch&&rows.some(row=>row.batch===preferredBatch)){followedBatch.current=preferredBatch;setFilter('translation');setSelected(preferredBatch);setSourcePage(null);}},[preferredBatch,rows]);
  const dictionaryCount=historyBatches(rows,'dictionary').length;
  function selectBatch(batch){const commit=()=>{selectedByFilter.current[filter]=batch;setSelected(batch);setSourcePage(null);};if(onSelectHistory)onSelectHistory(commit);else commit();}
  function selectFilter(value){setFilter(value);setSelected(selectedByFilter.current[value]||'');setSourcePage(null);}
  async function viewExisting(id){try{await onViewNote?.(id);}catch(e){notify(e.message);}}
  async function beginNote(row,paragraph=null){
    if(historyNoteDeleted(row)){notify(tr('关联笔记已删除，不能从旧任务再次保存；仍可复制结果。'));return;}
    const id=savedNotes[row.id]||row.note_id;if(id){await viewExisting(id);return;}
    const opened=++noteOpen.current,kind=historyDefaultNoteKind(row),content=paragraph||historyNoteContent(row);
    const initial={row,kind,initialKind:kind,content,initialContent:content,paragraph:Boolean(paragraph),ready:false};
    setNoteError('');setNote(initial);
    try{
      const store=createEditDraftStore(await editDraftKey('history-note:',{paper_id:pid,result_id:row.id,batch:row.batch,paragraph}));
      const held=await store.load();if(noteOpen.current!==opened)return;
      setNote({...initial,store,ready:true,...(held&&typeof held.content==='string'?{content:held.content,kind:held.kind}: {})});
      noteSync.current=Promise.resolve(true);
    }catch(error){if(noteOpen.current===opened)setNoteError(error.message);}
  }
  async function saveNote(event){
    event.preventDefault();if(busy.current||!note.ready||!note.kind||!note.content.trim())return;
    const latest=currentRows.current.find(row=>row.id===note.row.id&&row.batch===note.row.batch);
    if(!latest||historyNoteDeleted(latest)){setNoteError(tr('关联笔记已删除，不能从旧任务再次保存；仍可复制结果。'));return;}
    busy.current=true;setSaving(true);setNoteError('');
    try{const row=note.row,result=await api('/notes',json({paper_id:pid,task_token:row.batch,history_result_id:row.id,kind:note.kind,content:note.content}));setSavedNotes(value=>({...value,[row.id]:result.id}));await note.store.clear();setNote(null);try{await reload?.();}catch{notify(tr('笔记已保存，历史暂未刷新'));}}
    catch(e){setNoteError(e.message);}finally{busy.current=false;setSaving(false);}
  }
  async function download(){
    if(busy.current)return;busy.current=true;setDownloading(true);setExportError('');
    try{const textOnly=!historyPages(exportRow).length||historyOldFile(exportRow);await controlledDownload(`/api/papers/${pid}/bilingual?batch=${encodeURIComponent(exportRow.batch)}`,{filename:`PaperDesk-${exportRow.batch.slice(0,8)}.${textOnly?'txt':'pdf'}`,mime:textOnly?'text/plain':'application/pdf'});setExportRow(null);}
    catch(e){setExportError(e.message);}finally{busy.current=false;setDownloading(false);}
  }
  function exportLabel(row){const mode=historyMode(row),partial=historyCompleteness(row)==='partial';if(!historyPages(row).length||historyOldFile(row))return tr('导出原文与结果TXT');return (partial?tr('导出部分对照PDF'):{dictionary:tr('导出查词对照PDF'),translate_selection:tr('导出选区对照PDF'),translate_page:tr('导出本页对照PDF'),translate_full:tr('导出全文对照PDF'),unknown:tr('导出已存内容对照PDF')}[mode]);}
  // PD-AI-007 interface: the result comes first; history type is one compact selector beside the batch; the original
  // text and task details are on demand; a complete status is not repeated, only incomplete/unknown states are shown.
  // No history at all is one short line: no heading and no filter. A load failure keeps the heading with its alert.
  if(!rows.length&&!error&&!note&&!exportRow)return <section className="translation-history" aria-label={tr('历史记录')}>{taskControls}{serviceControl}</section>;
  const historyNavigation=<ResultMore label={tr('历史')}>
    <select className="history-type" aria-label={tr('历史类型筛选')} value={filter} onChange={e=>selectFilter(e.target.value)}>{[['translation','翻译'],['dictionary','查词'],['all','全部'],['unknown','类型未确认']].map(([value,label])=><option key={value} value={value}>{tr(label)}</option>)}</select>
    {group&&<select className="history-batch" aria-label={tr('历史批次')} value={group.batch} onChange={e=>selectBatch(e.target.value)}>{groups.map(g=><option key={g.batch} value={g.batch}>{tr(labels[g.mode])} · {date(g)} · {tr(provider(g.rows[0]))}</option>)}</select>}
    {pages.length>1&&<div className="translation-pages" role="group" aria-label={tr('来源页')}>{pages.map(p=><button key={p} aria-pressed={p===page} className={p===page?'active':''} onClick={()=>setSourcePage({batch:group.batch,page:p})}>{tr('来源第 ')}{p}{tr(' 页')}</button>)}</div>}
  </ResultMore>;
  return <section className="translation-history" aria-label={tr('历史记录')}>
    {error&&<div className="history-error" role="alert"><p>{tr('历史读取失败')}：{error}</p><button className="btn small" disabled={retrying} onClick={async()=>{setRetrying(true);try{await reload();}catch{}finally{setRetrying(false);}}}>{tr('重试')}</button></div>}
    {!group?<><div className="history-head">{rows.length>0&&historyNavigation}{taskControls}</div>{!error&&<p className="history-empty">{filter==='translation'?tr('暂无翻译记录'):tr('暂无此类历史记录')}{filter==='translation'&&dictionaryCount>0&&<> · <button type="button" className="history-switch" onClick={()=>setFilter('dictionary')}>{tr('查看查词')} ({dictionaryCount})</button></>}</p>}{serviceControl}</>:<>
      {currentResultActive&&<div className="history-head">{historyNavigation}<button className="btn small" onClick={()=>selectBatch(group.batch)}>{tr('打开此历史结果')}</button></div>}
      {!currentResultActive&&!visible.length&&<div className="history-head">{historyNavigation}{taskControls}<p role="status">{tr('该来源页尚未返回译文')}</p></div>}
      {!currentResultActive&&visible.map(row=>{const mode=historyMode(row),sources=historyResultPages(row),state=historyCompleteness(row),saved=savedNotes[row.id]||row.note_id,deleted=historyNoteDeleted(row),oldFile=historyOldFile(row);return <article className="translation-pair" data-result-id={row.id} data-note-id={saved||undefined} key={row.id}><header><div className="history-source-line"><small>{oldFile&&<span className="note-old-file" title={tr(OLD_FILE_REASON)}>{tr('旧文件')}</span>}{oldFile?' ':''}{sources.length?tr('来源第 ')+sources.join('、')+tr(' 页'):tr('未关联页码')}{row.target?' · '+translationTargetName({translation_target:row.target}):''}</small>{visible[0]?.id===row.id&&historyNavigation}</div>
          <div className="history-result-tools"><span className="history-result-provider" title={tr('本次结果来自')+' '+tr(provider(row))}>{tr(provider(row))}</span>
          <button className="btn small" disabled={deleted||!String(row.translated||'').trim()} onClick={()=>beginNote(row)}>{deleted?tr('关联笔记已删除'):saved?tr('查看笔记'):mode==='unknown'?tr('另存为笔记…'):!sources.length?tr('另存为普通笔记'):mode==='dictionary'?tr('存入生词笔记'):state!=='complete'?tr('另存为普通笔记'):tr('加入摘录笔记')}</button>
          <ResultMore>{visible[0]?.id===row.id&&taskControls&&<div className="history-new-task">{taskControls}{serviceControl}</div>}
          {oldFile?<button className="btn small" disabled title={tr(OLD_FILE_REASON)}>{tr('定位原文')}</button>:(targets=>targets.map(target=><button className="btn small" key={target.id} data-source-segment={target.id} title={(target.segment?.rects?.length?tr('定位原文'):tr('无坐标时仅定位到来源页'))+' · '+tr('来源第 ')+target.page+tr(' 页')} onClick={()=>{onLocate(target.page,target.segment?.rects?.[0]?.[1]||0,target.segment);if(!target.segment?.rects?.length)notify(tr('仅定位到来源页'));}}>{targets.length===1?tr('定位原文'):tr('定位')+' · '+tr('第 ')+target.page+tr(' 页')+(target.index!==null?' · '+tr('片段')+' '+(target.index+1):'')}</button>))(historySourceTargets(row))}{!oldFile&&!sources.length&&<button className="btn small" disabled title={tr('来源页码未知，请先核对来源')}>{tr('定位原文')}</button>}
          <button className="btn small" onClick={()=>navigator.clipboard.writeText(mode==='dictionary'?dictionaryCopyText(row.translated):row.translated||'').then(()=>notify(tr('已复制'))).catch(()=>notify(tr('复制失败')))}>{tr('复制')}</button>
          <button className="btn small" onClick={()=>{setExportError('');setExportRow(row);}}>{exportLabel(row)}</button>
          </ResultMore></div></header>
        {state!=='complete'&&<p className={'history-state is-'+state} role="status">{status(row)}</p>}
        {deleted&&<p className="history-state" role="status">{tr('关联笔记已删除，不能从旧任务再次保存；仍可复制结果。')}</p>}
        <div className="translation-result">{mode==='dictionary'?<DictionaryResult key={row.id||row.batch} text={row.translated} word={row.original} provider={row.source_provider||row.provider} active={active&&!note&&!exportRow}/>:<TranslationReading text={row.translated} targets={historySourceTargets(row)} oldFile={oldFile} noteDisabled={deleted} onLocate={target=>{if(!target||oldFile)return;onLocate(target.page,target.segment?.rects?.[0]?.[1]||0,target.segment);if(!target.segment?.rects?.length)notify(tr('仅定位到来源页'));}} onNote={content=>beginNote(row,content)}/>}</div>
        {mode!=='dictionary'&&<details className="history-original"><summary>{tr('原文')}</summary><p>{row.original}</p></details>}
        <details className="history-details"><summary>{tr('任务详情')}</summary><dl><dt>{tr('类型')}</dt><dd>{tr(labels[mode])}</dd><dt>{tr('时间')}</dt><dd>{date(row)}</dd><dt>{tr('服务')}</dt><dd>{tr(provider(row))}{row.model?' · '+row.model:''}</dd>{row.target&&<><dt>{tr('语言')}</dt><dd>{row.target}</dd></>}<dt>{tr('状态')}</dt><dd>{status(row)}</dd><dt>{tr('依据')}</dt><dd>{row.classification_basis||tr('未确认')}</dd><dt>{tr('缺译页')}</dt><dd>{row.missing_pages?.join('、')||tr('无已知缺页')}</dd><dt>{tr('跳过页')}</dt><dd>{row.skipped_pages?.join('、')||tr('无')}</dd><dt>{tr('批次')}</dt><dd className="history-batch-id">{row.source_provider||row.provider} · {row.batch}</dd></dl></details>
</article>;})}</>}
    {note&&<Modal title={tr('保存历史结果为笔记')} onClose={closeNote}><form onSubmit={saveNote}><p>{tr(labels[historyMode(note.row)])} · {status(note.row)}</p><p>{tr('来源页码')}：{historyResultPages(note.row).join('、')||tr('未关联页码')}{historyOldFile(note.row)?' · '+tr('旧文件'):''}</p>{historyOldFile(note.row)&&<p>{tr(OLD_FILE_REASON)}</p>}{note.paragraph&&<p className="history-state">{tr('所选译段保留此结果的完整原文来源，未推定逐段对应位置。')}</p>}<p>{tr('本次结果来自')} {tr(provider(note.row))}{note.row.target?' · '+note.row.target:''}</p>{historyMode(note.row)==='unknown'&&<label className="field">{tr('笔记类型')}<select required value={note.kind} onChange={e=>updateNote({kind:e.target.value})}><option value="">{tr('请选择笔记类型')}</option>{[['vocabulary','生词'],['excerpt','摘录'],['summary','普通笔记']].map(([kind,label])=><option key={kind} value={kind} disabled={!historyNoteKinds(note.row)[kind]}>{tr(label)}</option>)}</select><small>{tr('来源或完整性未确认时，不能保存为完整摘录。')}</small></label>}<label className="field">{tr('原文')}<blockquote>{note.row.original}</blockquote></label><label className="field">{tr('笔记内容')}<textarea rows={7} value={note.content} disabled={saving||noteDeleted||!note.ready} onChange={e=>updateNote({content:e.target.value})}/></label>{(noteError||noteDeleted)&&<p role="alert">{noteError||tr('关联笔记已删除，不能从旧任务再次保存；仍可复制结果。')}{!note.ready&&<button className="btn small" type="button" onClick={()=>beginNote(note.row,note.paragraph?note.initialContent:null)}>{tr('重试')}</button>}</p>}<footer><button className="btn" type="button" disabled={saving} onClick={closeNote}>{tr('关闭')}</button><button className="btn primary" type="submit" disabled={saving||noteDeleted||!note.ready||!note.kind||!note.content.trim()}>{saving?tr('保存中…'):tr('确认保存')}</button></footer></form></Modal>}
    {exportRow&&<Modal title={tr('确认导出范围')} onClose={()=>{if(!downloading)setExportRow(null);}}><p>{tr(labels[historyMode(exportRow)])} · {date(exportRow)}</p><p>{tr('批次')}：{exportRow.batch}</p><p>{tr('来源页码')}：{historyPages(exportRow).join('、')||tr('未关联页码')}</p><p>{status(exportRow)}</p><p>{tr('缺译页')}：{exportRow.missing_pages?.join('、')||tr('无已知缺页')}</p><p>{tr('跳过页')}：{exportRow.skipped_pages?.join('、')||tr('无')}</p>{['dictionary','translate_selection'].includes(historyMode(exportRow))&&<p>{tr('仅此词或选区，非整页译文')}</p>}<p>{tr('只导出此批次的实际请求范围；缺译或跳过页保持真实状态。')}</p>{exportError&&<p role="alert">{exportError}</p>}<footer><button className="btn" disabled={downloading} onClick={()=>setExportRow(null)}>{tr('取消')}</button><button className="btn primary" disabled={downloading} onClick={download}>{downloading?tr('正在生成…'):tr('确认生成')}</button></footer></Modal>}
  </section>;
}
