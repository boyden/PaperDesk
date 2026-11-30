import {tr} from '../shared/i18n';
import React,{useState,useEffect} from 'react';
import {Search,Plus,Compass,Check,LoaderCircle,ExternalLink} from 'lucide-react';
import {api,json,Empty} from '../shared/ui';
import {createDiscoverSearch,initialDiscoverSearchState} from './discoverSearchState';
import './discover.css';

// A result's venue · year line names only what the record has.
export const discoverSource=paper=>[paper?.journal,paper?.year].map(value=>String(value??'').trim()).filter(Boolean).join(' · ');
export function Discover({reload,notify}){
  const [q,setQ]=useState(''),[added,setAdded]=useState(new Set());
  const [state,setState]=useState(initialDiscoverSearchState);
  const [searchModel]=useState(()=>createDiscoverSearch({request:(path,body)=>api(path,json(body)),onChange:setState}));
  useEffect(()=>{searchModel.activate();return()=>searchModel.dispose();},[searchModel]);
  const busy=state.status==='loading',rows=state.rows;
  function search(e){e.preventDefault();if(!busy)return searchModel.search(q);}
  function changeQuery(value){setQ(value);searchModel.invalidate();}

  return <>
    <form className="discover-search" onSubmit={search}><Search size={20}/><input value={q} maxLength={500} onChange={e=>changeQuery(e.target.value)} placeholder={tr('输入论文标题、研究主题或 DOI')}/><button className="btn primary" aria-label={tr('搜索文献')} aria-busy={busy||undefined} disabled={busy||!q.trim()}>{busy?<LoaderCircle className="spin" size={16}/>:tr('搜索文献')}</button></form>
    <p className="fineprint">{tr('搜索词会发送到 Crossref。')}</p>
    {state.status==='error'&&<section className="discover-error" role="alert"><strong>{tr('文献搜索失败')}</strong><p>{tr('搜索词：')} <span>{state.query}</span></p><p>{tr(state.error)}</p><button type="button" className="btn" onClick={()=>searchModel.search(state.query)}>{tr('重试')}</button></section>}
    {!!rows.length&&<p className="discover-status">{tr('搜索结果：')} <strong>{state.resultsQuery}</strong></p>}
    {rows.map((p,i)=><article className="discovery-result" key={p.doi||i}>{discoverSource(p)&&<div className="paper-source">{discoverSource(p)}</div>}<h3>{p.title}</h3>{(p.authors||[]).length>0&&<p>{p.authors.join('; ')}</p>}<div>{p.doi?<a href={'https://doi.org/'+encodeURIComponent(p.doi)} target="_blank" rel="noopener noreferrer">{tr('查看来源 ')}<ExternalLink size={13}/></a>:<span/>}<button className="btn" disabled={added.has(p.doi)} onClick={async()=>{try{await api('/metadata',json(p));setAdded(current=>new Set([...current,p.doi]));await reload();}catch(error){notify(error.message);}}}>{added.has(p.doi)?<><Check size={15}/>{tr('已加入')}</>:<><Plus size={15}/>{tr(' 加入文献库')}</>}</button></div></article>)}
    {state.status==='success-empty'&&<><p className="discover-status">{tr('搜索词：')} <strong>{state.query}</strong></p><Empty icon={Compass} title={tr('没有找到匹配结果')} text={tr('试试完整标题、DOI 或英文关键词。')}/></>}
  </>;
}
