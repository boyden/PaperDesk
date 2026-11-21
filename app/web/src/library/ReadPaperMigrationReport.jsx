import React,{useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {tr} from '../shared/i18n';
import {api,json,Empty} from '../shared/ui';
import {migrationSources,migrationNotes} from './migrationReportModel';
import {paperPath} from '../shared/paperRoutes';
import './migration-report.css';
const stateLabels={recorded:'台账已记录',not_recorded:'尚无转换台账',report_unreadable:'转换台账无法读取',source_unreadable:'原始载荷无法解析',present:'可查看原生笔记',unconfirmed_identity:'原条目身份未确认',not_present:'原生记录不存在',not_converted:'尚未转换'};
const count=value=>value===null||value===undefined?tr('未确认'):value;
const categories=[['retained','原记录已保留','retained_annotations'],['viewable','已转换可查看','viewable_annotations'],['anchored','有来源坐标','anchored_annotations'],['pending','待核对','pending_annotations'],['unsupported','不支持','unsupported_annotations'],['absent_native','原生记录不存在','absent_native_annotations']];
// NoteEditor (notes) is passed in by the app shell: library does not import notes (ADR-08 E2).
export function ReadPaperMigrationReport({notify,onRegisterLeaveGuard,NoteEditor}){
  const [report,setReport]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(false),[filter,setFilter]=useState('all'),[page,setPage]=useState(1),[source,setSource]=useState(null),[detailError,setDetailError]=useState(''),[selected,setSelected]=useState(''),[note,setNote]=useState(null);
  const pending=useRef(false),generation=useRef(0),editorGuard=useRef(null);
  useLayoutEffect(()=>{onRegisterLeaveGuard?.(action=>editorGuard.current?editorGuard.current(action):action());return()=>onRegisterLeaveGuard?.(null);},[onRegisterLeaveGuard]);
  async function load(){if(pending.current)return;pending.current=true;setLoading(true);setError('');try{setReport(await api('/readpaper-migration-report'));}catch(e){setError(e.message);}finally{pending.current=false;setLoading(false);}}
  async function open(id){const current=++generation.current;setSelected(id);setDetailError('');setSource(null);try{const value=await api('/readpaper-migration-report/'+encodeURIComponent(id));if(current===generation.current)setSource(value);}catch(e){if(current===generation.current)setDetailError(e.message);}}
  const sources=migrationSources(report?.sources||[],filter),last=Math.max(1,Math.ceil(sources.length/20)),current=Math.min(page,last),rows=sources.slice((current-1)*20,current*20);
  async function edit(entry){try{const [rows,paper]=await Promise.all([api('/notes?paper_id='+source.paper_id),api('/papers/'+source.paper_id)]),original=rows.find(n=>n.id===entry.native_note_id);if(!original)throw Error(tr('笔记已删除'));setNote({...original,paper_pages:paper.pages});}catch(e){notify(e.message);}}
  function rawDownload(){const text=source.source_json,blob=new Blob([text],{type:'application/json;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='ReadPaper-'+source.source_id+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);}
  return <><details className="migration-report" onToggle={e=>{if(e.currentTarget.open&&!report&&!loading)load();}}><summary>{tr('ReadPaper 迁移记录')}</summary>
    <p>{tr('仅查看本机原记录与转换台账，不会重新迁移。来源坐标覆盖不代表人工验证准确。')}</p>
    {loading&&<p role="status">{tr('正在读取迁移记录…')}</p>}{error&&<div role="alert">{error}<button className="btn small" onClick={load}>{tr('重试')}</button></div>}
    {report&&<>{report.summary.counts_complete===false&&<p role="alert">{tr('以下为可解析来源的合计；部分原载荷无法解析，原始内容仍可查看。')}</p>}<div className="migration-report-counts"><button className="btn small" aria-pressed={filter==='all'} onClick={()=>{setFilter('all');setPage(1);}}>{tr('全部')} · {report.summary.sources}</button>{categories.map(([id,label,key])=><button className="btn small" key={id} aria-pressed={filter===id} onClick={()=>{setFilter(id);setPage(1);}}>{tr(label)} · {count(report.summary[key])}</button>)}</div>
      <details><summary>{tr('分类定义')}</summary>{Object.entries(report.definitions).map(([id,text])=><p key={id}>{tr(text)}</p>)}</details>
      {!report.summary.sources?<Empty title={tr('尚无迁移记录')} text={tr('导入的原始记录与转换结果将在这里分别列出。')}/>:!rows.length?<p>{tr('此分类没有对应记录')}</p>:<ul className="migration-sources">{rows.map(s=><li key={s.source_id}><button onClick={()=>open(s.source_id)} aria-pressed={selected===s.source_id}>{s.title||s.source_id}</button><small>{tr('原批注')} {count(s.raw_counts?.annotations)} · {tr('待核对')} {count(s.counts?.pending)} · {tr(stateLabels[s.migration_state]||'未确认')}</small></li>)}</ul>}
      {last>1&&<div className="migration-report-pages"><button className="btn small" disabled={current===1} onClick={()=>setPage(current-1)}>{tr('上一页')}</button><span>{current}/{last}</span><button className="btn small" disabled={current===last} onClick={()=>setPage(current+1)}>{tr('下一页')}</button></div>}
    </>}
    {selected&&!source&&!detailError&&<p role="status">{tr('正在读取原记录…')}</p>}{detailError&&<p role="alert">{detailError}<button className="btn small" onClick={()=>open(selected)}>{tr('重试')}</button></p>}
    {source&&<MigrationDetail key={source.source_id+filter} initialFilter={filter} source={source} onEdit={edit} onDownload={rawDownload}/>}
  </details>{note&&createPortal(<NoteEditor key={note.id} note={note} pages={note.paper_pages} guardRef={editorGuard} onClose={()=>setNote(null)} onSave={async values=>{await api('/notes/'+note.id,json(values,'PATCH'));await load();if(source)await open(source.source_id);notify(tr('笔记已保存'));return {id:note.id};}}/>,document.body)}</>;
}
function MigrationDetail({source,onEdit,onDownload,initialFilter}){
  const [filter,setFilter]=useState(['anchored','pending','absent_native'].includes(initialFilter)?initialFilter:'all'),[page,setPage]=useState(1);
  const entries=migrationNotes(source.nativeNotes||[],filter),last=Math.max(1,Math.ceil(entries.length/30)),current=Math.min(page,last);
  return <section className="migration-source-detail" aria-label={tr('迁移记录明细')}><h4>{source.title||source.source_id}</h4>{source.paper_id&&<a className="btn small" href={paperPath({id:source.paper_id,short_id:source.short_id})} target="_blank" rel="noopener noreferrer">{tr('查看论文')}</a>}<p>{tr('原记录字节数')}：{source.source_json_bytes}</p><p className="fineprint">SHA256：{source.source_sha256}</p>
    {source.error&&<p role="alert">{source.error}</p>}<label>{tr('记录筛选')} <select value={filter} onChange={e=>{setFilter(e.target.value);setPage(1);}}>{[['all','全部'],['anchored','有来源坐标'],['pending','待核对'],['absent_native','原生记录不存在']].map(([id,label])=><option key={id} value={id}>{tr(label)}</option>)}</select></label>
    <ul className="migration-native-notes">{entries.slice((current-1)*30,current*30).map((n,index)=><li key={n.source_kind+':'+n.source_item_id+':'+index}><code>{n.source_kind} · {n.source_item_id}</code><span>{tr(stateLabels[n.native_state]||'未确认')} · {tr(n.anchored?'有来源坐标':'无来源坐标')} · {n.page>0?tr('第 ')+n.page+tr(' 页'):tr('来源页码未知')}</span>{n.native_exists?<button className="btn small" onClick={()=>onEdit(n)}>{tr('查看并编辑笔记')}</button>:<small>{tr('原载荷仍保留；不会自动重建已删除笔记。')}</small>}</li>)}</ul>
    {last>1&&<div className="migration-report-pages"><button className="btn small" disabled={current===1} onClick={()=>setPage(current-1)}>{tr('上一页')}</button><span>{current}/{last}</span><button className="btn small" disabled={current===last} onClick={()=>setPage(current+1)}>{tr('下一页')}</button></div>}
    {!!source.issues?.length&&<details><summary>{tr('转换问题')} · {source.issues.length}</summary><pre>{JSON.stringify(source.issues,null,2)}</pre></details>}
    <details><summary>{tr('原始载荷与转换台账')}</summary><button className="btn small" onClick={onDownload}>{tr('下载原始记录JSON')}</button><pre>{source.source_json}</pre><pre>{source.report_json}</pre></details>
  </section>;
}
