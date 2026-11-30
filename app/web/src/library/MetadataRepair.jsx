import React,{useEffect,useRef,useState} from 'react';
import {api,json,Modal} from '../shared/ui';
import {tr} from '../shared/i18n';

const missing=value=>Array.isArray(value)?value.length===0:!String(value||'').trim();
const needsRepair=p=>!p.demo&&(['doi','year','journal','authors'].some(key=>missing(p[key]))||Array.isArray(p.authors)&&p.authors.length===1&&!missing(p.doi));
const eligible=row=>row.eligible||row.authors_eligible;
const emptyBatch=()=>({data:null,selected:[],processed:[],updated:0,stale:0});

// The frozen scope keeps IDs, never a second library copy. Removed papers cannot survive in cached review data.
function liveReview(data,ids){
  if(!data)return null;
  const results=data.results.filter(row=>ids.has(row.id));
  return {...data,results,titles:results.map(row=>row.title),requests:data.requests.filter(row=>ids.has(row.paper_id)),unresolved_authors:data.unresolved_authors.filter(row=>ids.has(row.paper_id))};
}

export function MetadataRepair({papers,livePapers=papers,onClose,reload}){
  const [scope]=useState(()=>papers.filter(needsRepair).map(p=>p.id));
  const [batch,setBatch]=useState(0),[batches,setBatches]=useState({}),[busy,setBusy]=useState(''),[error,setError]=useState(''),[refreshError,setRefreshError]=useState('');
  const lock=useRef(false),generation=useRef(0),mounted=useRef(true),liveIds=useRef(new Set());
  liveIds.current=new Set(livePapers.map(p=>p.id));
  const liveKey=scope.filter(id=>liveIds.current.has(id)).join('|'),count=Math.ceil(scope.length/50),current=batches[batch]||emptyBatch(),review=liveReview(current.data,liveIds.current);
  const currentRows=(review?.results||[]).filter(row=>!current.processed.includes(row.id));
  const selectable=new Set(currentRows.filter(eligible).map(row=>row.id)),selected=current.selected.filter(id=>selectable.has(id));
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;generation.current++;};},[]);
  useEffect(()=>{setBatches(value=>Object.fromEntries(Object.entries(value).map(([key,item])=>[key,{...item,data:liveReview(item.data,liveIds.current),selected:item.selected.filter(id=>liveIds.current.has(id)),processed:item.processed.filter(id=>liveIds.current.has(id))}])));},[liveKey]);
  function update(index,change){setBatches(value=>({...value,[index]:change(value[index]||emptyBatch())}));}
  function begin(kind){if(lock.current||!mounted.current)return null;lock.current=true;setBusy(kind);setError('');return ++generation.current;}
  const active=run=>mounted.current&&generation.current===run;
  function finish(run){if(generation.current!==run)return;lock.current=false;if(mounted.current)setBusy('');}
  function queryIds(index){const processed=new Set(batches[index]?.processed||[]);return scope.slice(index*50,(index+1)*50).filter(id=>liveIds.current.has(id)&&!processed.has(id));}
  async function query(index){
    if(refreshError)return;
    const ids=queryIds(index);if(!ids.length)return;
    const run=begin('query');if(run===null)return;
    setBatch(index);
    try{
      const data=await api('/metadata-repair/query',json({ids}));
      if(active(run))update(index,item=>({...item,data:liveReview(data,liveIds.current),selected:[]}));
    }catch(e){if(active(run))setError(e.message);}finally{finish(run);}
  }
  async function refresh(){
    const run=begin('refresh');if(run===null)return;
    try{await reload();if(active(run))setRefreshError('');}
    catch{if(active(run))setRefreshError(tr('资料已应用，列表刷新失败；请重试刷新。'));}finally{finish(run);}
  }
  async function apply(){
    if(refreshError)return;
    const ids=selected.filter(id=>liveIds.current.has(id));if(!ids.length||!current.data)return;
    const index=batch,run=begin('apply');if(run===null)return;
    try{
      const result=await api('/metadata-repair/apply',json({token:current.data.token,ids}));
      if(!active(run))return;
      const processed=new Set(result.processed_ids);
      update(index,item=>({...item,data:liveReview({...item.data,results:item.data.results.filter(row=>!processed.has(row.id))},liveIds.current),selected:item.selected.filter(id=>!processed.has(id)),processed:[...new Set([...item.processed,...processed])].filter(id=>liveIds.current.has(id)),updated:item.updated+result.updated,stale:item.stale+result.stale}));
      try{await reload();if(active(run))setRefreshError('');}
      catch{if(active(run))setRefreshError(tr('资料已应用，列表刷新失败；请重试刷新。'));}
    }catch(e){if(active(run))setError(e.message);}finally{finish(run);}
  }
  function choose(index){if(lock.current)return;setBatch(index);setError('');}
  const next=batch+1,canQuery=queryIds(batch).length>0;
  return <Modal title={tr('批量补全元数据')} onClose={busy==='apply'?()=>{}:onClose}>
    <p>{tr`原范围 ${scope.length} 篇，每批最多 50 篇。查询将发送本批标题、DOI或来源标识至 Crossref / arXiv / bioRxiv / medRxiv / DBLP。`}</p>
    {count>1&&<label className="field">{tr('选择批次')}<select value={batch} disabled={!!busy} onChange={e=>choose(Number(e.target.value))}>{Array.from({length:count},(_,i)=><option key={i} value={i}>{tr`第 ${i*50+1}–${Math.min(scope.length,(i+1)*50)} 篇`}{batches[i]?.data?' · '+tr('已查询'):''}</option>)}</select></label>}
    <div className="translation-actions"><button className="btn" disabled={!!busy||!!refreshError||!canQuery} onClick={()=>query(batch)}>{busy==='query'?tr('查询中…'):current.data?tr('重新查询本批'):tr('查询资料')}</button>{next<count&&<button className="btn" disabled={!!busy||!!refreshError} onClick={()=>{if(lock.current)return;if(batches[next]?.data||!queryIds(next).length)choose(next);else query(next);}}>{batches[next]?.data||!queryIds(next).length?tr('查看下一批'):tr('查询下一批')}</button>}</div>
    {!current.data&&!canQuery&&<p>{tr('本批没有可查询的文献。')}</p>}
    {(current.updated>0||current.stale>0)&&<p role="status">{tr`已补全 ${current.updated} 篇，${current.stale} 篇因资料变化而跳过`}</p>}
    {current.data&&<>
      <details><summary>{tr('查询来源和标题')}</summary><ol className="metadata-title-preview">{review.requests.map((row,index)=><li key={index}><strong>{row.title}</strong><p>{tr(row.source)} · {row.query}</p></li>)}</ol>{review.unresolved_authors.map(row=><p key={row.paper_id}>{row.title}：{tr('没有 DOI 或适用来源线索；作者将保持空值，不会查询。')}</p>)}</details>
      {currentRows.length>0?<><p>{tr('勾选核对过的候选后应用；已有字段保留。')}</p><div className="metadata-title-preview">{currentRows.map(row=>{
        const fields=[['doi','DOI'],['year',tr('年份')],['journal',tr('期刊')]].filter(([key])=>missing(row.before?.[key])&&row.candidate?.[key]);
        return <article className="metadata-candidate" key={row.id}><label><input type="checkbox" disabled={!eligible(row)||!!busy||!!refreshError} checked={selected.includes(row.id)} onChange={e=>{if(lock.current||!liveIds.current.has(row.id))return;const checked=e.target.checked;update(batch,item=>({...item,selected:checked?[...new Set([...item.selected,row.id])]:item.selected.filter(id=>id!==row.id)}));}}/><strong>{row.title}</strong></label>
          {row.candidate&&<>{row.candidate.title!==row.title&&<p>{row.candidate.title}</p>}{fields.length>0&&<p>{fields.map(([key,label])=>label+'：'+row.candidate[key]).join(' · ')}</p>}<small>{tr('来源')}：Crossref · {tr('标题相似度')} {Math.round(row.candidate.similarity*100)}%</small></>}
          {row.author_candidate&&<><p>{tr('作者候选')}：{(row.author_candidate.proposed||row.author_candidate.authors).join('; ')}</p><small>{tr('作者来源')}：{tr(row.author_source)} · {tr('标题相似度')} {Math.round(row.author_candidate.similarity*100)}%</small></>}
          {row.reason&&<p role="status">{tr(row.reason)}</p>}{row.author_reason&&<p role="status">{tr(row.author_reason)}</p>}
        </article>;
      })}</div></>:<p>{tr('本批没有待应用的候选。')}</p>}
    </>}
    {refreshError?<p role="alert">{refreshError} <button className="btn small" disabled={!!busy} onClick={refresh}>{tr('重试刷新')}</button></p>:error&&<p role="alert">{error}</p>}
    <footer><button className="btn" disabled={busy==='apply'} onClick={onClose}>{tr('关闭')}</button><button className="btn primary" disabled={!!busy||!!refreshError||!selected.length} onClick={apply}>{busy==='apply'?tr('正在保存…'):tr`应用已勾选候选 ${selected.length} 篇`}</button></footer>
  </Modal>;
}
