import {paperPath} from '../shared/paperRoutes';
import {referenceLinkState} from '../shared/referenceLinks';
import {tr} from '../shared/i18n';
import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {ArrowUpRight,BookOpen,Copy,ExternalLink,Search,X} from 'lucide-react';
import {Modal} from '../shared/ui';
import './reference-cards.css';

export function ReferenceCard({item,onLocate,notify=()=>{},onExpand,compact=false}){
  const label=item.number||/^\d+$/.test(item.label||'')?`[${item.label}]`:item.label||tr("参考文献");
  const links=item.links||[];
  return <article className={'reference-card '+(compact?'compact':'')}>
    <header><span className="reference-label">{label}</span>{item.year&&<span className="reference-year">{item.year}</span>}{item.page&&<button className="reference-page" onClick={()=>onLocate?.(item)}>{tr("第 ")}{item.page}{tr(" 页 ")}<ArrowUpRight size={12}/></button>}</header>
    {item.missing?<p>{tr("尚未识别到此条参考文献。请定位文末核对编号。")}</p>:<>
      {item.title?<h4>{item.title}</h4>:<p className="reference-raw-summary">{item.text}</p>}
      {item.title&&item.authors&&<p className="reference-authors">{item.authors}</p>}
      {(item.doi||item.arxiv)&&<p className="reference-identifier">{item.doi?`DOI: ${item.doi}`:`arXiv: ${item.arxiv}`}</p>}
      {!compact&&item.title&&<details className="reference-original"><summary>{tr("参考文献原文")}</summary><p>{item.text}</p></details>}
      <div className="reference-links">{(item.local_matches||[]).map(match=><a key={match.id} className="btn small" href={paperPath(match)} target="_blank" rel="noopener noreferrer"><BookOpen size={13}/>{tr("在本地库打开")}</a>)}
        {links.slice(0,compact?1:4).map((link,i)=><a className={'btn small '+(i===0?'reference-primary':'')} key={link.url} href={link.url} target="_blank" rel="noopener noreferrer" title={link.source||tr("参考文献提供的链接")}><ExternalLink size={13}/>{i===0?tr("打开文章"):link.label||tr("打开原始链接")}</a>)}
        {item.search_url&&<a className="btn small" href={item.search_url} target="_blank" rel="noopener noreferrer"><Search size={13}/>{tr("检索文章")}</a>}
      </div>
      {referenceLinkState(item)==='unlinked'&&<p className="reference-state">{tr("原文无链接")}</p>}
    </>}
    <div className="reference-secondary">{onExpand&&<button onClick={()=>onExpand(item)}>{tr("查看引文卡片")}</button>}{item.page&&<button onClick={()=>onLocate?.(item)}>{tr("定位参考文献")}</button>}{!item.missing&&<button onClick={()=>navigator.clipboard.writeText(item.text).then(()=>notify(tr("原始引文已复制"))).catch(()=>notify(tr("复制失败，可展开原文手动复制")))}><Copy size={12}/>{tr("复制引文")}</button>}</div>
  </article>;
}

// The shared reason for unlinked entries is stated once per list (PD-REF-001);
// each card only carries the short "no link in source" state.
export function ReferenceNoLinkNote({items,className='reference-hint'}){
  return (items||[]).some(item=>referenceLinkState(item)==='unlinked')?<p className={className}>{tr("原文未提供可确定的文章链接，可检索标题或查看原文。")}</p>:null;
}

export function ReferencePopup({items,onClose,onLocate,notify}){
  return <Modal title={tr("参考文献")} onClose={onClose} wide><div className="reference-popup-list">{items.map((item,i)=><ReferenceCard key={item.id||item.label||i} item={item} onLocate={onLocate} notify={notify}/>)}</div><ReferenceNoLinkNote items={items} className="fineprint"/><p className="fineprint">{tr("来自 PDF 原文与链接。标题和作者由本机整理，尚未在线核验；不确定时以原文为准。")}</p></Modal>;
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
    <ReferenceNoLinkNote items={items} className="fineprint"/>
    <p className="fineprint">{tr("来自 PDF 原文与链接。标题和作者由本机整理，尚未在线核验；不确定时以原文为准。")}</p>
  </div>,document.body);
}
