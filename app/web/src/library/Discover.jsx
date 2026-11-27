import {tr} from '../shared/i18n';
import React,{useState,useEffect,useRef} from 'react';
import {Search,Plus,Compass,Check,Send,LoaderCircle,ExternalLink} from 'lucide-react';
import {api,json,Modal,Empty} from '../shared/ui';
import {createDiscoverSearch,initialDiscoverSearchState} from './discoverSearchState';
import './discover.css';

// A result's venue · year line names only what the record has.
export const discoverSource=paper=>[paper?.journal,paper?.year].map(value=>String(value??'').trim()).filter(Boolean).join(' · ');
export function Discover({reload,notify}){
  const [q,setQ]=useState(''),[added,setAdded]=useState(new Set());
  const [state,setState]=useState(initialDiscoverSearchState),notifyRef=useRef(notify);
  notifyRef.current=notify;
  const [searchModel]=useState(()=>createDiscoverSearch({request:(path,body)=>api(path,json(body)),onChange:setState,onError:error=>notifyRef.current?.(error.message)}));
  useEffect(()=>{searchModel.activate();return()=>searchModel.dispose();},[searchModel]);
  const busy=state.status==='loading-preview'||state.status==='loading-results',searchPreview=state.preview,rows=state.rows;
  function search(e){e.preventDefault();if(!busy)searchModel.prepare(q);}
  function sendSearch(){return searchModel.send();}
  function changeQuery(value){setQ(value);searchModel.invalidate();}

  return <>
    <form className="discover-search" onSubmit={search}><Search size={20}/><input value={q} onChange={e=>changeQuery(e.target.value)} placeholder={tr('输入论文标题、研究主题或 DOI')}/><button className="btn primary" disabled={busy||!q.trim()}>{busy?<LoaderCircle className="spin" size={16}/>:tr('搜索文献')}</button></form>
    <p className="fineprint">{tr('搜索词会发送到 Crossref；不会发送你的文献正文或笔记。全文需从合法来源获取后自行导入。')}</p>
    {busy&&<p className="discover-status" role="status">{state.status==='loading-preview'?tr('正在准备搜索预览…'):tr('正在搜索文献…')} <strong>{state.query}</strong></p>}
    {state.status==='error'&&<section className="discover-error" role="alert"><strong>{tr('文献搜索失败')}</strong><p>{tr('搜索词：')} <span>{state.query}</span></p><p>{state.error}</p><button type="button" className="btn" onClick={()=>searchModel.prepare(state.query)}>{tr('重试（先预览）')}</button></section>}
    {state.status==='success'&&<p className="discover-status">{tr('搜索结果：')} <strong>{state.query}</strong></p>}
    {rows.map((p,i)=><article className="discovery-result" key={p.doi||i}>{discoverSource(p)&&<div className="paper-source">{discoverSource(p)}</div>}<h3>{p.title}</h3>{(p.authors||[]).length>0&&<p>{p.authors.join('; ')}</p>}<div>{p.doi?<a href={'https://doi.org/'+encodeURIComponent(p.doi)} target="_blank" rel="noreferrer">{tr('查看来源 ')}<ExternalLink size={13}/></a>:<span/>}<button className="btn" disabled={added.has(p.doi)} onClick={async()=>{try{const r=await api('/metadata',json(p));setAdded(new Set([...added,p.doi]));await reload();notify(r.duplicate?tr('该文献已在库中'):tr('已收藏元数据，可在文献库中添加 PDF'));}catch(error){notify(error.message);}}}>{added.has(p.doi)?<><Check size={15}/>{tr(' 已收藏')}</>:<><Plus size={15}/>{tr(' 加入文献库')}</>}</button></div></article>)}
    {searchPreview&&<Modal title={tr('预览文献搜索')} onClose={()=>searchModel.cancelPreview()}><p>{tr('以下完整搜索词将发送至 Crossref，不附本地文献内容。')}</p><pre className="metadata-title-preview">{searchPreview.query}</pre><p>Crossref · api.crossref.org</p><footer><button className="btn" onClick={()=>searchModel.cancelPreview()}>{tr('取消')}</button><button className="btn primary" disabled={busy} onClick={sendSearch}><Send size={15}/>{tr('发送 · Send')}</button></footer></Modal>}
    {state.status==='success-empty'&&<><p className="discover-status">{tr('搜索词：')} <strong>{state.query}</strong></p><Empty icon={Compass} title={tr('没有找到匹配结果')} text={tr('试试完整标题、DOI 或英文关键词。')}/></>}
  </>;
}
