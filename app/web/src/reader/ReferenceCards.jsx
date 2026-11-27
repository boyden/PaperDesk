import {readerPortalHost} from '../shared/readerPortal';
import {paperPath} from '../shared/paperRoutes';
import {referenceLinkState,referenceRowActions,referenceTarget,referenceSourceLinks} from '../shared/referenceLinks';
import {tr} from '../shared/i18n';
import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {ArrowUpRight,BookOpen,Copy,ExternalLink,MoreHorizontal,Search,X} from 'lucide-react';
import {Modal} from '../shared/ui';
import './reference-cards.css';

const referenceLabel=item=>item.number||/^\d+$/.test(item.label||'')?`[${item.label}]`:item.label||tr("参考文献");
const copyReference=(item,notify)=>navigator.clipboard.writeText(item.text).then(()=>notify(tr("原始引文已复制"))).catch(()=>notify(tr("复制失败，可展开原文手动复制")));

export function ReferenceCard({item,onLocate,notify=()=>{}}){
  const label=referenceLabel(item),links=referenceSourceLinks(item),unlinked=referenceLinkState(item)==='unlinked';
  return <article className="reference-card">
    <header><span className="reference-label">{label}</span>{item.year&&<span className="reference-year">{item.year}</span>}{item.page&&<button type="button" className="reference-page" title={tr("定位参考文献")} aria-label={tr("定位参考文献")+" · "+tr("第 ")+item.page+tr(" 页")} onClick={()=>onLocate?.(item)}>{tr("第 ")}{item.page}{tr(" 页 ")}<ArrowUpRight size={12}/></button>}</header>
    {item.missing?<p>{tr("尚未识别到此条参考文献。请定位文末核对编号。")}</p>:<>
      {item.title?<h4>{item.title}</h4>:<p className="reference-raw-summary">{item.text}</p>}
      {item.title&&item.authors&&<p className="reference-authors">{item.authors}</p>}
      {(item.doi||item.arxiv)&&<p className="reference-identifier">{item.doi?`DOI: ${item.doi}`:`arXiv: ${item.arxiv}`}</p>}
      {item.title&&<details className="reference-original"><summary>{tr("参考文献原文")}</summary><p>{item.text}</p></details>}
      <div className="reference-links">{(item.local_matches||[]).map(match=><a key={match.id} className="btn small" href={paperPath(match)} target="_blank" rel="noopener noreferrer"><BookOpen size={13}/>{tr("在本地库打开")}</a>)}
        {links.slice(0,4).map((link,i)=><a className={'btn small '+(i===0?'reference-primary':'')} key={link.url} href={link.url} target="_blank" rel="noopener noreferrer" title={link.url}><ExternalLink size={13}/>{i===0?tr("打开文章"):link.label||tr("打开原始链接")}<span className="reference-link-domain">{referenceTarget(link.url).hostname}</span></a>)}
        {unlinked&&referenceTarget(item.search_url)&&<a className="btn small" href={item.search_url} target="_blank" rel="noopener noreferrer"><Search size={13}/>{tr("检索文章")}</a>}
      </div>
      {unlinked&&<p className="reference-state">{tr("原文无链接")}</p>}
    </>}
    <div className="reference-secondary">{!item.missing&&<button onClick={()=>copyReference(item,notify)}><Copy size={12}/>{tr("复制引文")}</button>}</div>
  </article>;
}

function ReferenceMoreMenu({item,actions,onDetails,onLocate,notify}){
  const [open,setOpen]=useState(false),root=useRef(null),trigger=useRef(null);
  useEffect(()=>{
    if(!open)return;
    const items=()=>[...(root.current?.querySelectorAll('[role="menuitem"]')||[])];
    items()[0]?.focus({preventScroll:true});
    const pointer=event=>{if(!root.current?.contains(event.target))setOpen(false);};
    const key=event=>{
      if(event.isComposing)return;
      if(event.key==='Escape'||event.key==='Tab'){if(event.key==='Escape'){event.preventDefault();trigger.current?.focus({preventScroll:true});}event.stopImmediatePropagation();setOpen(false);return;}
      if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;
      event.preventDefault();event.stopImmediatePropagation();
      const list=items(),at=list.indexOf(document.activeElement),next=event.key==='Home'?0:event.key==='End'?list.length-1:(at+(event.key==='ArrowUp'?-1:1)+list.length)%list.length;
      list[next]?.focus({preventScroll:true});
    };
    document.addEventListener('pointerdown',pointer,true);document.addEventListener('keydown',key,true);
    return()=>{document.removeEventListener('pointerdown',pointer,true);document.removeEventListener('keydown',key,true);};
  },[open]);
  const run=action=>()=>{setOpen(false);trigger.current?.focus({preventScroll:true});action();};
  const entries={details:[tr("查看引文卡片"),()=>onDetails(item)],locate:[tr("定位参考文献"),()=>onLocate?.(item)],copy:[tr("复制引文"),()=>copyReference(item,notify)]};
  return <div ref={root} className="reference-more"><button type="button" ref={trigger} className="icon-btn" title={tr("更多操作")} aria-label={tr`参考文献 ${referenceLabel(item)} 更多操作`} aria-haspopup="menu" aria-expanded={open} onClick={()=>setOpen(v=>!v)}><MoreHorizontal size={15}/></button>
    {open&&<div role="menu" data-note-popover-open="true" aria-label={tr("更多操作")}>{actions.map(key=><button type="button" role="menuitem" key={key} onClick={run(entries[key][1])}>{entries[key][0]}</button>)}</div>}</div>;
}

// One compact row per entry in the reader's reference list (PD-REF-001): number, title,
// authors and year. The title opens the full card; one primary action; the rest in "more".
export function ReferenceRow({item,onDetails,onLocate,notify=()=>{}}){
  const {primary,more}=referenceRowActions(item),meta=[item.title&&item.authors,item.year].filter(Boolean).join(' · ');
  const external={target:'_blank',rel:'noopener noreferrer'};
  return <article className="reference-row">
    <span className="reference-label">{referenceLabel(item)}</span>
    <div className="reference-row-text">{item.missing?<p className="reference-row-missing">{tr("尚未识别到此条参考文献")}</p>:<button type="button" className="reference-row-title" onClick={()=>onDetails(item)}>{item.title||item.text}</button>}{meta&&!item.missing&&<p className="reference-row-meta">{meta}</p>}</div>
    <div className="reference-row-actions">
      {primary?.kind==='local'&&<a className="icon-btn reference-row-primary" href={paperPath(primary.match)} {...external} title={tr("在本地库打开")} aria-label={tr("在本地库打开")}><BookOpen size={15}/></a>}
      {primary?.kind==='link'&&<a className="icon-btn reference-row-primary reference-row-external" href={primary.url} {...external} title={primary.url} aria-label={tr("打开文章")+" · "+referenceTarget(primary.url).hostname}><ExternalLink size={15}/><span className="reference-row-domain">{referenceTarget(primary.url).hostname}</span></a>}
      {primary?.kind==='search'&&<a className="reference-row-search" href={primary.url} {...external} title={tr("原文无链接，在外部检索此标题")} aria-label={tr("原文无链接，在外部检索此标题")}><Search size={12}/>{tr("检索")}</a>}
      {!!more.length&&<ReferenceMoreMenu item={item} actions={more} onDetails={onDetails} onLocate={onLocate} notify={notify}/>}
    </div>
  </article>;
}

// Provenance remains available once per open card collection, on demand. No
// online lookup runs while viewing it, and parsed metadata is never called verified.
export function ReferenceSourceInfo({items}){
  return <details className="reference-source-info"><summary>{tr("来源")}</summary>
    <p>{tr("来自 PDF 原文与链接。标题和作者由本机整理，尚未在线核验；不确定时以原文为准。")}</p>
    {(items||[]).some(item=>referenceLinkState(item)==='unlinked')&&<p>{tr("原文未提供可确定的文章链接，可检索标题或查看原文。")}</p>}
  </details>;
}

export function ReferencePopup({items,onClose,onLocate,notify}){
  return <Modal title={tr("参考文献")} onClose={onClose} wide><div className="reference-popup-list">{items.map((item,i)=><ReferenceCard key={item.id||item.label||i} item={item} onLocate={onLocate} notify={notify}/>)}</div><ReferenceSourceInfo items={items}/></Modal>;
}

function scrollParent(node){
  for(let el=node?.parentElement;el&&el!==document.body;el=el.parentElement){
    const y=getComputedStyle(el).overflowY;if((y==='auto'||y==='scroll')&&el.scrollHeight>el.clientHeight)return el;
  }
  return null;
}
// Non-modal card next to the clicked citation (PD-REF-001): follows scrolling,
// hides while the citation is off-screen, closes on Esc or a click elsewhere.
export function ReferencePopover({items,anchor,onClose,onLocate,notify}){
  const portalHost=readerPortalHost();
  const box=useRef(null),[pos,setPos]=useState(null),close=useRef(onClose);close.current=onClose;
  useLayoutEffect(()=>{
    let frame=0;
    const place=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{
      if(!anchor?.isConnected){close.current();return;}
      const r=anchor.getBoundingClientRect(),view=scrollParent(anchor)?.getBoundingClientRect()||{top:0,bottom:innerHeight,left:0,right:innerWidth};
      if(r.bottom<=view.top||r.top>=view.bottom||r.right<=view.left||r.left>=view.right){setPos({hidden:true});return;}
      const w=box.current?.offsetWidth||420,h=box.current?.offsetHeight||260,gap=8;
      let top=r.bottom+gap;
      if(top+h>innerHeight-8&&r.top-gap-h>=8)top=r.top-gap-h;
      top=Math.max(8,Math.min(top,innerHeight-h-8));
      setPos({top,left:Math.max(8,Math.min(r.left,innerWidth-w-8))});
    });};
    place();
    const resize=new ResizeObserver(place);if(box.current)resize.observe(box.current);
    addEventListener('scroll',place,true);addEventListener('resize',place);
    return()=>{cancelAnimationFrame(frame);resize.disconnect();removeEventListener('scroll',place,true);removeEventListener('resize',place);};
  },[anchor,items]);
  useEffect(()=>{
    const key=e=>{if(e.key==='Escape'){e.stopPropagation();close.current();}};
    const down=e=>{if(box.current?.contains(e.target)||anchor?.contains?.(e.target))return;close.current();};
    document.addEventListener('keydown',key,true);document.addEventListener('pointerdown',down,true);
    return()=>{document.removeEventListener('keydown',key,true);document.removeEventListener('pointerdown',down,true);};
  },[anchor]);
  const style=!pos||pos.hidden?{visibility:'hidden',top:0,left:0}:{top:pos.top,left:pos.left};
  return createPortal(<div ref={box} className="reference-popover" role="dialog" aria-label={tr("参考文献")} style={style}>
    <header><strong>{tr("参考文献")}{items.length>1&&<small>{items.length}</small>}</strong><button className="icon-btn" aria-label={tr("关闭")} onClick={()=>close.current()}><X size={15}/></button></header>
    <div className="reference-popover-list">{items.map((item,i)=><ReferenceCard key={item.id||item.label||i} item={item} onLocate={onLocate} notify={notify}/>)}</div>
    <ReferenceSourceInfo items={items}/>
  </div>,portalHost);
}
