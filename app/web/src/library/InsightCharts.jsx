// Chart pieces of the library insights dashboard (PD-LIB-017). Every mark is a button with its name and count in
// text (aria-label, visible label or legend), so nothing depends on colour or hover alone; hover adds a tooltip.
import React,{useEffect,useId,useRef,useState} from 'react';
import {Info,Search} from 'lucide-react';
import {tr} from '../shared/i18n';
import {statusNames} from '../shared/ui';
import {MISSING} from './libraryInsightsModel.js';

const RANK_TOP=8;
const STATUS_ORDER=['unread','reading','done'];
const share=(count,total)=>total?Math.round(count/total*100):0;
const papersText=count=>tr`${count} 篇论文`;

// Publication years as columns on a continuous axis; years without papers stay as gaps. Missing years sit apart.
export function YearChart({series,missing,selected,onPick}){
  const [hover,setHover]=useState(null);
  // Missing years sit apart at the start of the axis, before the earliest year.
  const columns=[...(missing?[{key:MISSING,label:tr('未填写'),count:missing,missing:true}]:[]),...series];
  if(!columns.length)return <p className="fineprint">{tr('范围内没有论文。')}</p>;
  const max=Math.max(1,...series.map(c=>c.count)),total=columns.reduce((n,c)=>n+c.count,0);
  const peak=series.reduce((best,c)=>c.count>(best?.count||0)?c:best,null);
  const step=Math.max(1,Math.ceil(series.length/10));
  const offset=missing?1:0;
  const tip=hover!=null&&columns[hover];
  return <div className="year-chart" onMouseLeave={()=>setHover(null)}>
    <div className="year-chart-plot">
      {columns.map((c,i)=>{
        const on=selected===c.key,height=c.count?Math.min(100,Math.max(2,c.count/max*100)):0,label=c.label+'：'+papersText(c.count);
        const cls='year-col'+(c.missing?' missing':'')+(on?' selected':'')+(selected&&!on?' dim':'');
        const bar=<span className="year-col-bar" style={{height:height+'%'}}>{(on||c===peak)&&c.count>0&&<em>{c.count}</em>}</span>;
        return c.count?<button key={c.key} type="button" className={cls} aria-pressed={on} aria-label={label}
          onMouseEnter={()=>setHover(i)} onFocus={()=>setHover(i)} onBlur={()=>setHover(null)} onClick={()=>onPick(c.key)}>{bar}</button>
          :<span key={c.key} className={cls} aria-hidden="true">{bar}</span>;
      })}
      {tip&&<div className="insight-tip" role="presentation" style={{left:((hover+.5)/columns.length*100)+'%'}}>
        <strong>{tip.label}</strong>{papersText(tip.count)} · {share(tip.count,total)}%</div>}
    </div>
    <div className="year-chart-axis" aria-hidden="true">{columns.map((c,i)=><span key={c.key} className={c.missing?'missing':''}>
      {c.missing||(i-offset)%step===0||i===columns.length-1&&(i-offset)%step>=Math.ceil(step/2)?c.label:''}</span>)}</div>
  </div>;
}

// Reading status as one segmented bar plus a legend that names every segment with its count and share.
export function StatusChart({result,selected,onPick}){
  const byKey=new Map(result.groups.map(g=>[g.key,g.ids.length]));
  const items=STATUS_ORDER.map(key=>({key,count:byKey.get(key)||0}));
  const total=items.reduce((n,s)=>n+s.count,0);
  if(!total)return <p className="fineprint">{tr('范围内没有论文。')}</p>;
  const cls=key=>'status-'+key+(selected===key?' selected':'')+(selected&&selected!==key?' dim':'');
  return <div className="status-chart">
    <div className="status-bar">{items.filter(s=>s.count).map(s=><button key={s.key} type="button" className={'status-seg '+cls(s.key)} style={{flexGrow:s.count}}
      aria-pressed={selected===s.key} aria-label={statusNames[s.key]+'：'+papersText(s.count)} title={statusNames[s.key]+' · '+papersText(s.count)} onClick={()=>onPick(s.key)}/>)}</div>
    <ul className="status-legend">{items.map(s=><li key={s.key}><button type="button" className={'status-item '+cls(s.key)} disabled={!s.count} aria-pressed={selected===s.key} onClick={()=>onPick(s.key)}>
      <i aria-hidden="true"/><span>{statusNames[s.key]}</span><strong>{s.count}</strong><small>{share(s.count,total)}%</small></button></li>)}</ul>
  </div>;
}

// How a chart counts (PD-LIB-017, HOF-20261120-015): behind an info button instead of a line under every chart.
// Hover shows it, click/tap or Enter toggles it, Esc or a click elsewhere closes it; screen readers get it as the
// button's description at any time.
export function InsightInfo({title,note}){
  const [open,setOpen]=useState(false),id=useId(),box=useRef(null);
  useEffect(()=>{
    if(!open)return;
    const away=event=>{if(!box.current?.contains(event.target))setOpen(false);};
    document.addEventListener('pointerdown',away,true);return()=>document.removeEventListener('pointerdown',away,true);
  },[open]);
  return <span ref={box} className={'insight-info'+(open?' open':'')} onKeyDown={event=>{if(event.key==='Escape'&&open){event.stopPropagation();setOpen(false);}}}>
    <button type="button" className="insight-info-button" aria-label={tr`${title}统计口径`} aria-expanded={open} aria-describedby={id} onClick={()=>setOpen(value=>!value)}><Info size={13}/></button>
    <span id={id} role="note" className="insight-info-text">{note}</span>
  </span>;
}

// A ranked list with inline bars: top items first, expandable with search; the missing group stays last and hatched.
export function RankCard({title,note,result,missingLabel,selected,onPick}){
  const [expanded,setExpanded]=useState(false),[search,setSearch]=useState('');
  const query=search.trim().toLocaleLowerCase();
  const matched=query?result.groups.filter(g=>g.label.toLocaleLowerCase().includes(query)):result.groups;
  const items=expanded?matched:matched.slice(0,RANK_TOP);
  const rows=[...items.map(g=>({key:g.key,label:g.label,count:g.ids.length})),...(result.missing.length&&!query?[{key:MISSING,label:missingLabel,count:result.missing.length,missing:true}]:[])];
  // Named bars scale to the largest named group; a larger missing group is capped at a full bar (its count is printed).
  const max=Math.max(1,...result.groups.map(g=>g.ids.length));
  return <section className={'insight-card rank-card'+(expanded?' expanded':'')} aria-label={title}>
    <header><h2>{title}</h2><InsightInfo title={title} note={note}/><span className="rank-card-count">{tr`${result.groups.length} 项`}</span></header>
      {expanded&&result.groups.length>RANK_TOP&&<label className="search-box rank-card-search"><Search size={14}/><input value={search} aria-label={tr`搜索${title}`} placeholder={tr('搜索名称')} onChange={e=>setSearch(e.target.value)}/></label>}
      {!rows.length?<p className="fineprint">{tr('没有匹配的名称。')}</p>:<ol className="rank-rows">{rows.map(r=>{
        const on=selected===r.key;
        return <li key={r.key}><button type="button" className={'rank-row'+(r.missing?' missing':'')+(on?' selected':'')+(selected&&!on?' dim':'')}
          aria-pressed={on} aria-label={r.label+'：'+papersText(r.count)} title={r.label} onClick={()=>onPick(r.key)}>
          <span className="rank-row-label">{r.label}</span><span className="rank-row-count">{r.count}</span>
          <span className="rank-row-track" aria-hidden="true"><span style={{width:Math.min(100,Math.max(2,r.count/max*100))+'%'}}/></span></button></li>;})}</ol>}
      {result.groups.length>RANK_TOP&&<button type="button" className="rank-card-more" onClick={()=>{setExpanded(v=>!v);setSearch('');}}>{expanded?tr`只看前 ${RANK_TOP} 项`:tr`全部 ${result.groups.length} 项`}</button>}
  </section>;
}

// Dimensions with no named value in view: one line each with the missing count and a way to see (and fill in) them.
export function UnfilledRow({title,note,result,selected,onPick}){
  const on=selected===MISSING;
  return <li className="insights-unfilled-row">
    <strong>{title}</strong><InsightInfo title={title} note={note}/>
    <span>{result.missing.length?tr`${result.missing.length} 篇未填写`:tr('范围内没有论文。')}</span>
    {result.missing.length>0&&<button type="button" className={'btn small'+(on?' primary':'')} aria-pressed={on} onClick={()=>onPick(MISSING)}>{on?tr('已选这些论文'):tr('查看并补充')}</button>}
  </li>;
}
