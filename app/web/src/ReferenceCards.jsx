import React from 'react';
import {ArrowUpRight,BookOpen,Copy,ExternalLink,Search} from 'lucide-react';
import {Modal} from './ui';
import './reference-cards.css';

export function ReferenceCard({item,onLocate,onOpenLocal,notify=()=>{},onExpand,compact=false}){
  const label=item.number||/^\d+$/.test(item.label||'')?`[${item.label}]`:item.label||'参考文献';
  const links=item.links||[];
  return <article className={'reference-card '+(compact?'compact':'')}>
    <header><span className="reference-label">{label}</span>{item.year&&<span className="reference-year">{item.year}</span>}{item.page&&<button className="reference-page" onClick={()=>onLocate?.(item)}>第 {item.page} 页 <ArrowUpRight size={12}/></button>}</header>
    {item.missing?<p>尚未识别到此条参考文献。请定位文末核对编号。</p>:<>
      {item.title?<h4>{item.title}</h4>:<p className="reference-raw-summary">{item.text}</p>}
      {item.title&&item.authors&&<p className="reference-authors">{item.authors}</p>}
      {(item.doi||item.arxiv)&&<p className="reference-identifier">{item.doi?`DOI: ${item.doi}`:`arXiv: ${item.arxiv}`}</p>}
      {!compact&&item.title&&<details className="reference-original"><summary>参考文献原文</summary><p>{item.text}</p></details>}
      <div className="reference-links">{(item.local_matches||[]).map(match=><button key={match.id} className="btn small" onClick={()=>onOpenLocal?.(match)}><BookOpen size={13}/>在本地库打开</button>)}
        {links.slice(0,compact?1:4).map((link,i)=><a className={'btn small '+(i===0?'reference-primary':'')} key={link.url} href={link.url} target="_blank" rel="noopener noreferrer" title={link.source||'参考文献提供的链接'}><ExternalLink size={13}/>{i===0?'打开文章':link.label||'打开原始链接'}</a>)}
        {item.search_url&&<a className="btn small" href={item.search_url} target="_blank" rel="noopener noreferrer"><Search size={13}/>检索文章</a>}
      </div>
      {!links.length&&!(item.local_matches||[]).length&&<p className="reference-hint">原文未提供可确定的文章链接，可检索标题或查看原文。</p>}
    </>}
    <div className="reference-secondary">{onExpand&&<button onClick={()=>onExpand(item)}>查看引文卡片</button>}{item.page&&<button onClick={()=>onLocate?.(item)}>定位参考文献</button>}{!item.missing&&<button onClick={()=>navigator.clipboard.writeText(item.text).then(()=>notify('原始引文已复制')).catch(()=>notify('复制失败，可展开原文手动复制'))}><Copy size={12}/>复制引文</button>}</div>
  </article>;
}

export function ReferencePopup({items,onClose,onLocate,onOpenLocal,notify}){
  return <Modal title="参考文献" onClose={onClose} wide><div className="reference-popup-list">{items.map((item,i)=><ReferenceCard key={item.id||item.label||i} item={item} onLocate={onLocate} onOpenLocal={onOpenLocal} notify={notify}/>)}</div><p className="fineprint">来自 PDF 原文与链接。标题和作者由本机整理，尚未在线核验；不确定时以原文为准。</p></Modal>;
}
