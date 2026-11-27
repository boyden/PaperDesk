import {tr} from '../shared/i18n';
import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {List,LayoutGrid,Search,ChevronUp,ChevronDown} from 'lucide-react';
import {ActionHint} from '../shared/ActionHint';

export function ReaderNavigation({pid,pdfVersion='',info,page,pages,mode,onMode,search,onSearch,focusRequest=0,results,searchState,onFindAgain,onSearchResult,onPage,onRetryLayout,toggle,layout='docked',hidden=false}){
  const toc=info?.toc||[];
  const current=toc.reduce((last,item,i)=>item[2]>0&&item[2]<=page?i:last,-1);
  const content=useRef(null),input=useRef(null),tabs=useRef(new Map()),positions=useRef({}),keyboardTabs=useRef(false),focusHandled=useRef(0);
  const modes=['outline','pages','search'];
  const query=search.trim(),fresh=searchState?.query===query,pending=!!query&&(!fresh||searchState?.pending===true);
  const matches=fresh?results:[],canNavigate=!hidden&&!!query&&!pending&&searchState?.total>0;
  const [wrapNotice,setWrapNotice]=useState('');
  useEffect(()=>{setWrapNotice('');if(!fresh||!searchState?.wrapped)return;setWrapNotice(searchState.previous?'已回到最后一处':'已回到第一处');const timer=setTimeout(()=>setWrapNotice(''),2000);return()=>clearTimeout(timer);},[fresh,searchState?.query,searchState?.wrapped,searchState?.current,searchState?.previous]);
  function searchKey(event){if(event.key!=='Enter'||event.isComposing||event.keyCode===229)return;event.preventDefault();event.stopPropagation();if(canNavigate)onFindAgain?.(event.shiftKey===true);}
  useLayoutEffect(()=>{if(content.current&&!hidden)content.current.scrollTop=positions.current[mode]||0;},[mode,hidden]);
  useEffect(()=>{if(keyboardTabs.current){keyboardTabs.current=false;return;}if(mode==='search'&&!hidden)input.current?.focus({preventScroll:true});},[mode,hidden]);
  // An explicit open request (toolbar button or Ctrl/Cmd+F) focuses the input even when search is already showing; the query is kept and selected.
  useEffect(()=>{if(!focusRequest||focusRequest===focusHandled.current||mode!=='search'||hidden||!input.current)return;focusHandled.current=focusRequest;input.current.focus({preventScroll:true});input.current.select();},[focusRequest,mode,hidden]);
  function changeMode(value){if(content.current)positions.current[mode]=content.current.scrollTop;onMode(value);}
  function tabKey(event){
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
    event.preventDefault();event.stopPropagation();const at=modes.indexOf(mode),next=event.key==='Home'?0:event.key==='End'?modes.length-1:(at+(event.key==='ArrowLeft'?-1:1)+modes.length)%modes.length;
    keyboardTabs.current=modes[next]!==mode;changeMode(modes[next]);tabs.current.get(modes[next])?.focus({preventScroll:true});
  }
  return <aside id="reader-document-navigation" className={'reader-navigation'+(layout==='drawer'?' is-drawer':'')} data-layout={layout} hidden={hidden} inert={hidden} aria-label={tr("左侧文档导航")}>
    <header className="reader-navigation-header">{layout==='drawer'&&toggle}<div className="navigation-tabs" role="tablist" aria-label={tr("文档导航类型")} onKeyDown={tabKey}>{[['outline',List,tr("目录")],['pages',LayoutGrid,tr("缩略图")],['search',Search,tr("搜索")]].map(([key,C,label])=><ActionHint key={key} label={label}><button ref={node=>{if(node)tabs.current.set(key,node);else tabs.current.delete(key);}} id={'navigation-tab-'+key} role="tab" tabIndex={mode===key?0:-1} aria-label={label} aria-selected={mode===key} aria-controls={'navigation-'+key} className={mode===key?'active':''} onClick={()=>{keyboardTabs.current=false;changeMode(key);}}><C size={16}/></button></ActionHint>)}</div></header>
    <div ref={content} className="navigation-content" role="tabpanel" id={'navigation-'+mode} aria-labelledby={'navigation-tab-'+mode} onScroll={event=>{if(!hidden)positions.current[mode]=event.currentTarget.scrollTop;}}>
      {mode==='outline'&&<>{info?.error?<div className="navigation-empty" role="alert"><p>{tr('页面目录加载失败')}</p><button className="btn small" onClick={onRetryLayout}>{tr('重试')}</button></div>:!info||info.status==='loading'?<p className="navigation-empty" role="status">{tr('正在读取目录…')}</p>:toc.length?toc.map(([level,title,n],i)=><button className={'toc-item '+(i===current?'active':'')} aria-current={i===current?'location':undefined} disabled={n<1} key={i} onClick={()=>onPage(n)} style={{paddingLeft:10+Math.min(5,level-1)*12}}><span className="toc-title">{title}</span><span className="toc-page">{n>0?n:'—'}</span></button>):<div className="navigation-empty"><p>{tr("这份 PDF 没有内嵌目录。")}</p><p>{tr("可以通过缩略图或全文搜索定位。")}</p><button className="btn small" onClick={()=>onMode('pages')}>{tr("查看页面缩略图")}</button></div>}</>}
      {mode==='pages'&&<><p className="navigation-caption">{tr("共 ")}{pages}{tr(" 页 · 点击跳转")}</p><div className="page-grid thumbnail-grid navigation-thumbnails">{Array.from({length:pages},(_,i)=><button className={page===i+1?'active':''} aria-label={tr`跳到第 ${i+1} 页`} aria-current={page===i+1?'page':undefined} key={i} onClick={()=>onPage(i+1)}><img loading="lazy" src={`/api/papers/${pid}/page/${i+1}/image?scale=.35&v=${pdfVersion.slice(0,16)}`} alt={tr`第 ${i+1} 页缩略图`}/><span>{i+1}</span></button>)}</div></>}
      {mode==='search'&&<><label className="search-box compact"><Search size={15}/><input ref={input} aria-label={tr("查找本文内容")} value={search} onChange={e=>onSearch(e.target.value)} onKeyDown={searchKey} placeholder={tr("查找本文内容…")}/></label>{query?<><div className="translation-actions"><p className="navigation-caption" aria-live="polite">{pending?tr('正在查找…'):tr`当前第 ${searchState?.current||0} 处／共 ${searchState?.total||0} 处`}</p><ActionHint label={tr('上一处')}><button className="icon-btn" aria-label={tr('上一处')} disabled={!canNavigate} onClick={()=>{if(canNavigate)onFindAgain?.(true);}}><ChevronUp size={16}/></button></ActionHint><ActionHint label={tr('下一处')}><button className="icon-btn" aria-label={tr('下一处')} disabled={!canNavigate} onClick={()=>{if(canNavigate)onFindAgain?.(false);}}><ChevronDown size={16}/></button></ActionHint></div>{fresh&&wrapNotice&&<p role="status">{tr(wrapNotice)}</p>}{matches.map(r=><button className={'search-result'+(r.selected?' active':'')} key={r.id} aria-current={r.selected?'location':undefined} disabled={!canNavigate} onClick={()=>{if(canNavigate)onSearchResult?.(r);}}><strong>{tr("第 ")}{r.page}{tr(" 页")} · {r.ordinal}</strong><span>{r.snippet}</span></button>)}</>:<p className="navigation-caption">{tr("输入词语，点击结果定位原文高亮。")}</p>}</>}
    </div>
  </aside>;
}
