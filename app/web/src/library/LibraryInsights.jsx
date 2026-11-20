// Personal library insights (PD-LIB-017): read-only, local. Entering refreshes the library once (GET only);
// filters and groups are computed in the browser from that payload, and a group's click shows exactly its counted IDs.
import React,{useEffect,useMemo,useRef,useState} from 'react';
import {ArrowLeft,LoaderCircle,Search} from 'lucide-react';
import {tr} from '../shared/i18n';
import {statusNames,Empty} from '../shared/ui';
import {folderPath} from './folderDragModel.js';
import {INSIGHT_DIMENSIONS,MULTI_VALUED,MISSING,TOP_LIMIT,insightScope,insightGroups,visibleGroups,groupPapers} from './libraryInsightsModel.js';
import './library-insights.css';

const DIMENSION_LABELS={year:'发表年份',authors:'作者',keywords:'关键词',affiliations:'单位',journal:'期刊/来源',tags:'标签',folders:'文件夹',status:'阅读状态'};
const MISSING_LABELS={tags:'无标签',folders:'未分类'};
const NOTES={year:'按发表年份统计，不是导入或阅读年份。',authors:'作者按姓名文本分组，同名不代表同一人。',
  keywords:'关键词来自题录，与个人标签分开统计。',affiliations:'单位按题录填写的文本分组，不推断作者与单位的对应关系。',
  journal:'按来源字段统计，会议与预印本按原记录显示。',tags:'标签是你的个人分类，不等同题录关键词。',
  folders:'按论文的直接文件夹归属统计。',status:'阅读状态是你记录的状态，入库或打开不等于读完。'};

export function LibraryInsights({lib,reload,onOpenPaper,onEdit,onBack}){
  const [load,setLoad]=useState('loading'),[filters,setFilters]=useState({folder:'',tag:'',status:'all'});
  const [dimension,setDimension]=useState('year'),[mode,setMode]=useState('chart'),[search,setSearch]=useState(''),[expanded,setExpanded]=useState(false);
  const [selected,setSelected]=useState(null),lastKey=useRef(null),resultsHeading=useRef(null),root=useRef(null);
  function refresh(){setLoad('loading');reload().then(()=>setLoad('ready'),()=>setLoad('error'));}
  useEffect(refresh,[]);
  useEffect(()=>{setSearch('');setExpanded(false);},[dimension]);
  const scope=useMemo(()=>insightScope(lib.papers,filters),[lib.papers,filters]);
  const result=useMemo(()=>insightGroups(scope,dimension,lib.folders),[scope,dimension,lib.folders]);
  const shown=visibleGroups(result,{search,expanded});
  const tags=useMemo(()=>[...new Set(lib.papers.flatMap(p=>Array.isArray(p.tags)?p.tags:[]))].sort((a,b)=>a.localeCompare(b)),[lib.papers]);
  const filtered=Boolean(filters.folder||filters.tag||filters.status!=='all');
  const scopeLabel=filtered?[filters.folder&&tr('文件夹')+'：'+folderPath(lib.folders,filters.folder),filters.tag&&tr('标签')+'：'+filters.tag,filters.status!=='all'&&tr('阅读状态')+'：'+statusNames[filters.status]].filter(Boolean).join(' · '):tr('全部文献');
  const label=key=>key===MISSING?tr(MISSING_LABELS[dimension]||'未填写'):dimension==='status'?statusNames[key]:result.groups.find(g=>g.key===key)?.label??key;
  const clear=()=>{setFilters({folder:'',tag:'',status:'all'});setSelected(null);};
  function choose(key){lastKey.current=key;setSelected({dimension,key});requestAnimationFrame(()=>resultsHeading.current?.focus());}
  function back(){setSelected(null);requestAnimationFrame(()=>root.current?.querySelector('[data-insight-key="'+CSS.escape(lastKey.current||'')+'"]')?.focus());}
  const papers=selected&&selected.dimension===dimension?groupPapers(scope,result,selected.key):null;

  const filterBar=<div className="insights-filters" role="group" aria-label={tr('统计范围')}>
    <label>{tr('文件夹')}<select value={filters.folder} onChange={e=>setFilters(f=>({...f,folder:e.target.value}))}><option value="">{tr('全部')}</option>{lib.folders.map(f=><option key={f.id} value={f.id}>{folderPath(lib.folders,f.id)}</option>)}</select></label>
    <label>{tr('标签')}<select value={filters.tag} onChange={e=>setFilters(f=>({...f,tag:e.target.value}))}><option value="">{tr('全部')}</option>{tags.map(t=><option key={t} value={t}>{t}</option>)}</select></label>
    <label>{tr('阅读状态')}<select value={filters.status} onChange={e=>setFilters(f=>({...f,status:e.target.value}))}><option value="all">{tr('全部')}</option>{Object.entries(statusNames).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
    {filtered&&<button type="button" className="btn small" onClick={clear}>{tr('清除筛选')}</button>}
  </div>;
  const scopeLine=<p className="insights-scope" aria-live="polite">{tr('范围')}：<strong>{scopeLabel}</strong> · {tr`${scope.length} 篇论文`}</p>;

  if(load!=='ready')return <section className="library-insights">{load==='loading'?<div className="loading" role="status"><LoaderCircle className="spin"/>{tr('正在读取文献库')}</div>:<Empty title={tr('暂时无法读取文献库')} text={tr('分析只读取本机资料，没有写入任何内容。')}><div className="empty-actions"><button className="btn primary" onClick={refresh}>{tr('重试')}</button></div></Empty>}</section>;
  if(!lib.papers.length)return <section className="library-insights"><Empty title={tr('文献库还没有论文')} text={tr('导入论文后，可在这里查看年份、作者、来源等组成。')}><div className="empty-actions"><button className="btn primary" onClick={onBack}>{tr('返回文献库')}</button></div></Empty></section>;

  if(selected)return <section className="library-insights" ref={root}>
    <div className="insights-results-head"><button type="button" className="btn small" onClick={back}><ArrowLeft size={14}/>{tr('返回图表')}</button></div>
    <h2 ref={resultsHeading} tabIndex={-1} className="insights-results-title">{tr(DIMENSION_LABELS[selected.dimension])}：{label(selected.key)} · {tr`${papers?.length||0} 篇论文`}</h2>
    {scopeLine}
    {papers?<ul className="insights-papers">{papers.map(p=><li key={p.id}><div><strong>{p.title}</strong><small>{[(p.authors||[]).slice(0,3).join('; ')+((p.authors||[]).length>3?' …':''),p.year,p.journal].filter(Boolean).join(' · ')||tr('未填写题录')}</small></div>
      <span className="insights-paper-actions"><button type="button" className="btn small" onClick={()=>onEdit(p)}>{tr('编辑资料')}</button><button type="button" className="btn small primary" onClick={()=>onOpenPaper(p)}>{tr('打开论文')}</button></span></li>)}</ul>
      :<p className="fineprint">{tr('资料已变化，这一组在当前范围内已没有论文。')}</p>}
  </section>;

  const bars=[...shown.items.map(g=>({key:g.key,label:dimension==='status'?statusNames[g.key]:g.label,count:g.ids.length})),...(result.missing.length&&!search.trim()?[{key:MISSING,label:label(MISSING),count:result.missing.length,missing:true}]:[])];
  const width=count=>result.max?Math.max(2,Math.round(count/result.max*100)):0;
  return <section className="library-insights" ref={root}>
    {filterBar}{scopeLine}
    <div className="insights-dimensions" role="group" aria-label={tr('统计维度')}>{INSIGHT_DIMENSIONS.map(d=><button key={d} type="button" aria-pressed={dimension===d} className={dimension===d?'selected':''} onClick={()=>setDimension(d)}>{tr(DIMENSION_LABELS[d])}</button>)}</div>
    {!scope.length?<Empty title={tr('当前筛选没有论文')} text={scopeLabel}><div className="empty-actions"><button className="btn primary" onClick={clear}>{tr('清除筛选')}</button></div></Empty>:<>
      <div className="insights-toolbar"><h2>{tr(DIMENSION_LABELS[dimension])}</h2>
        {result.groups.length>TOP_LIMIT&&<label className="search-box insights-search"><Search size={15}/><input value={search} aria-label={tr('搜索分组')} placeholder={tr('搜索名称')} onChange={e=>setSearch(e.target.value)}/></label>}
        <div className="insights-mode" role="group" aria-label={tr('显示方式')}><button type="button" aria-pressed={mode==='chart'} onClick={()=>setMode('chart')}>{tr('图表')}</button><button type="button" aria-pressed={mode==='list'} onClick={()=>setMode('list')}>{tr('文字列表')}</button></div></div>
      {!result.groups.length?<div className="insights-empty"><p>{tr`范围内的论文都还没有填写${tr(DIMENSION_LABELS[dimension])}。`}</p><button type="button" className="btn small primary" data-insight-key={MISSING} onClick={()=>choose(MISSING)}>{tr`查看这 ${result.missing.length} 篇并补充资料`}</button></div>
      :!bars.length?<p className="fineprint">{tr('没有匹配的名称。')}</p>
      :mode==='chart'?<ol className="insight-bars">{bars.map(b=><li key={b.key}><button type="button" data-insight-key={b.key} className={'insight-bar'+(b.missing?' missing':'')} aria-label={b.label+'：'+tr`${b.count} 篇论文`} onClick={()=>choose(b.key)}><span className="insight-bar-label">{b.label}</span><span className="insight-bar-track" aria-hidden="true"><span style={{width:width(b.count)+'%'}}/></span><span className="insight-bar-count">{b.count}</span></button></li>)}</ol>
      :<table className="insight-table"><thead><tr><th scope="col">{tr(DIMENSION_LABELS[dimension])}</th><th scope="col">{tr('论文数')}</th></tr></thead><tbody>{bars.map(b=><tr key={b.key}><td><button type="button" data-insight-key={b.key} onClick={()=>choose(b.key)}>{b.label}</button></td><td>{b.count}</td></tr>)}</tbody></table>}
      {(shown.hidden>0||expanded&&result.groups.length>TOP_LIMIT&&!search.trim())&&<button type="button" className="btn small insights-more" onClick={()=>setExpanded(v=>!v)}>{expanded?tr('只看前十项'):tr`显示全部 ${result.groups.length} 项`}</button>}
      <p className="fineprint">{tr(NOTES[dimension])}{MULTI_VALUED.has(dimension)&&result.exceeds?' '+tr('一篇论文可进入多个分组，各组合计可能超过范围内论文数。'):''}</p>
    </>}
  </section>;
}
