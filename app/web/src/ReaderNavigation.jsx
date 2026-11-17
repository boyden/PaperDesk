import React from 'react';
import {List,LayoutGrid,Search,PanelLeftClose} from 'lucide-react';

export function ReaderNavigation({pid,info,page,pages,mode,onMode,search,onSearch,results,onSearchResult,onPage,onClose}){
  const toc=info?.toc||[];
  const current=toc.reduce((last,item,i)=>item[2]>0&&item[2]<=page?i:last,-1);
  return <aside className="reader-navigation" aria-label="左侧文档导航">
    <header><strong>文档导航</strong><button className="icon-btn" aria-label="收起左侧导航" title="收起左侧导航" onClick={onClose}><PanelLeftClose size={16}/></button></header>
    <div className="navigation-tabs" role="tablist" aria-label="文档导航类型">{[['outline',List,'目录'],['pages',LayoutGrid,'缩略图'],['search',Search,'搜索']].map(([key,C,label])=><button role="tab" aria-selected={mode===key} aria-controls={'navigation-'+key} className={mode===key?'active':''} key={key} onClick={()=>onMode(key)}><C size={14}/>{label}</button>)}</div>
    <div className="navigation-content" role="tabpanel" id={'navigation-'+mode}>
      {mode==='outline'&&<>{toc.length?toc.map(([level,title,n],i)=><button className={'toc-item '+(i===current?'active':'')} aria-current={i===current?'location':undefined} disabled={n<1} key={i} onClick={()=>onPage(n)} style={{paddingLeft:10+Math.min(5,level-1)*12}}><span className="toc-title">{title}</span><span className="toc-page">{n>0?n:'—'}</span></button>):<div className="navigation-empty"><p>{info?'这份 PDF 没有内嵌目录。':'正在读取目录…'}</p>{info&&<><p>可以通过缩略图或全文搜索定位。</p><button className="btn small" onClick={()=>onMode('pages')}>查看页面缩略图</button></>}</div>}</>}
      {mode==='pages'&&<><p className="navigation-caption">共 {pages} 页 · 点击跳转</p><div className="page-grid thumbnail-grid navigation-thumbnails">{Array.from({length:pages},(_,i)=><button className={page===i+1?'active':''} aria-label={`跳到第 ${i+1} 页`} aria-current={page===i+1?'page':undefined} key={i} onClick={()=>onPage(i+1)}><img loading="lazy" src={`/api/papers/${pid}/page/${i+1}/image?scale=.35`} alt={`第 ${i+1} 页缩略图`}/><span>{i+1}</span></button>)}</div></>}
      {mode==='search'&&<><label className="search-box compact"><Search size={15}/><input aria-label="查找本文内容" value={search} onChange={e=>onSearch(e.target.value)} placeholder="查找本文内容…" autoFocus/></label>{search.trim()?<><p className="navigation-caption">在 {results.length} 个页面找到匹配</p>{results.map(r=><button className="search-result" key={r.page} onClick={()=>onSearchResult?.(r.page)}><strong>第 {r.page} 页</strong><span>{r.snippet}</span></button>)}</>:<p className="navigation-caption">输入词语，点击结果定位原文高亮。</p>}</>}
    </div><footer>第 {page} / {pages} 页</footer>
  </aside>;
}
