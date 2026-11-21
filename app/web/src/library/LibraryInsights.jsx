// Personal library insights (PD-LIB-017): a read-only, local dashboard. Entering refreshes the library once (GET only);
// everything else is computed in the browser. Clicking any chart item cross-filters the other charts and the paper
// list below (dimensions combine with AND); each chart is drawn from the other selections so its own choice stays in view.
import React,{useEffect,useMemo,useState} from 'react';
import {LoaderCircle,Pencil,X} from 'lucide-react';
import {tr} from '../shared/i18n';
import {statusNames,Empty} from '../shared/ui';
import {folderPath} from './folderDragModel.js';
import {MULTI_VALUED,MISSING,insightScope,insightGroups,applyDrills,toggleDrill,insightSummary,yearSeries,splitRankCards} from './libraryInsightsModel.js';
import {YearChart,StatusChart,RankCard,InsightInfo,UnfilledRow} from './InsightCharts.jsx';
import './library-insights.css';

const DIMENSION_LABELS={year:'发表年份',authors:'作者',keywords:'关键词',affiliations:'单位',journal:'发表载体',tags:'标签',folders:'文件夹',status:'阅读状态'};
const MISSING_LABELS={tags:'无标签',folders:'未分类'};
const NOTES={year:'按发表年份统计，不是导入或阅读年份。',authors:'按姓名文本分组，同名不代表同一人。',
  keywords:'来自题录，与个人标签分开统计。',affiliations:'按题录填写的文本分组，不推断作者与单位的对应。',
  journal:'按发表载体字段统计，会议与预印本按原记录显示。',tags:'你的个人分类，不等同题录关键词。',
  folders:'按论文的直接文件夹归属统计。',status:'你记录的状态，入库或打开不等于读完。'};
const CARDS=['authors','journal','tags','folders','keywords','affiliations'];
const PAGE=30;

export function LibraryInsights({lib,reload,onOpenPaper,onEdit,onBack}){
  const [load,setLoad]=useState('loading'),[filters,setFilters]=useState({folder:'',tag:'',status:'all'});
  const [drills,setDrills]=useState([]),[limit,setLimit]=useState(PAGE);
  function refresh(){setLoad('loading');reload().then(()=>setLoad('ready'),()=>setLoad('error'));}
  useEffect(refresh,[]);
  useEffect(()=>setLimit(PAGE),[filters,drills]);
  const scope=useMemo(()=>insightScope(lib.papers,filters),[lib.papers,filters]);
  const inView=useMemo(()=>applyDrills(scope,drills,lib.folders),[scope,drills,lib.folders]);
  const summary=useMemo(()=>insightSummary(inView),[inView]);
  const charts=useMemo(()=>Object.fromEntries(['year','status',...CARDS].map(d=>[d,insightGroups(applyDrills(scope,drills,lib.folders,d),d,lib.folders)])),[scope,drills,lib.folders]);
  const tags=useMemo(()=>[...new Set(lib.papers.flatMap(p=>Array.isArray(p.tags)?p.tags:[]))].sort((a,b)=>a.localeCompare(b)),[lib.papers]);
  const filtered=Boolean(filters.folder||filters.tag||filters.status!=='all');
  const scopeLabel=filtered?[filters.folder&&tr('文件夹')+'：'+folderPath(lib.folders,filters.folder),filters.tag&&tr('标签')+'：'+filters.tag,filters.status!=='all'&&tr('阅读状态')+'：'+statusNames[filters.status]].filter(Boolean).join(' · '):tr('全部文献');
  const keyLabel=(dimension,key)=>key===MISSING?tr(MISSING_LABELS[dimension]||'未填写'):dimension==='status'?statusNames[key]:dimension==='folders'?folderPath(lib.folders,key):key;
  const selectedKey=dimension=>drills.find(d=>d.dimension===dimension)?.key;
  const pick=dimension=>key=>setDrills(current=>toggleDrill(current,dimension,key));
  const clearAll=()=>{setFilters({folder:'',tag:'',status:'all'});setDrills([]);};

  if(load!=='ready')return <section className="library-insights">{load==='loading'?<div className="loading" role="status"><LoaderCircle className="spin"/>{tr('正在读取文献库')}</div>:<Empty title={tr('暂时无法读取文献库')} text={tr('分析只读取本机资料，没有写入任何内容。')}><div className="empty-actions"><button className="btn primary" onClick={refresh}>{tr('重试')}</button></div></Empty>}</section>;
  if(!lib.papers.length)return <section className="library-insights"><Empty title={tr('文献库还没有论文')} text={tr('导入论文后，可在这里查看年份、作者、发表载体等组成。')}><div className="empty-actions"><button className="btn primary" onClick={onBack}>{tr('返回文献库')}</button></div></Empty></section>;

  // QA A28: the paper count is in the 范围 line and the list header, the read share in the status chart's legend.
  const stats=[[tr('发表年份'),summary.firstYear?(summary.firstYear===summary.lastYear?summary.firstYear:summary.firstYear+'–'+summary.lastYear):'—'],[tr('作者'),summary.authors],[tr('发表载体'),summary.sources]];
  const shown=inView.slice(0,limit);
  // How each chart counts sits behind its info button (HOF-20261120-015); multi-valued charts add the overlap note.
  const note=d=>tr(NOTES[d])+(MULTI_VALUED.has(d)&&charts[d].exceeds?' '+tr('一篇论文可进入多个分组。'):'');
  const cards=splitRankCards(CARDS,charts);
  return <section className="library-insights">
    {/* QA A28: the three scope choices fold into one 范围 control; chart clicks stay the main filter. */}
    <details className="insights-filters">
      <summary className="insights-scope" aria-live="polite">{tr('范围')}：<strong>{scopeLabel}</strong> · {tr`${scope.length} 篇论文`}</summary>
      <div className="insights-filter-fields" role="group" aria-label={tr('统计范围')}>
        <label>{tr('文件夹')}<select value={filters.folder} onChange={e=>setFilters(f=>({...f,folder:e.target.value}))}><option value="">{tr('全部')}</option>{lib.folders.map(f=><option key={f.id} value={f.id}>{folderPath(lib.folders,f.id)}</option>)}</select></label>
        <label>{tr('标签')}<select value={filters.tag} onChange={e=>setFilters(f=>({...f,tag:e.target.value}))}><option value="">{tr('全部')}</option>{tags.map(t=><option key={t} value={t}>{t}</option>)}</select></label>
        <label>{tr('阅读状态')}<select value={filters.status} onChange={e=>setFilters(f=>({...f,status:e.target.value}))}><option value="all">{tr('全部')}</option>{Object.entries(statusNames).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
      </div>
    </details>
    {drills.length>0&&<div className="insights-chips" role="group" aria-label={tr('图表中的选择')}>
      <span>{tr('已选')}</span>
      {drills.map(d=><button key={d.dimension} type="button" className="insights-chip" onClick={()=>pick(d.dimension)(d.key)} aria-label={tr`取消选择 ${tr(DIMENSION_LABELS[d.dimension])}：${keyLabel(d.dimension,d.key)}`}>
        <small>{tr(DIMENSION_LABELS[d.dimension])}</small>{keyLabel(d.dimension,d.key)}<X size={12}/></button>)}
      <button type="button" className="btn small" onClick={()=>setDrills([])}>{tr('清除选择')}</button>
    </div>}
    <dl className="insights-stats">{stats.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    {!scope.length?<Empty title={tr('当前筛选没有论文')} text={scopeLabel}><div className="empty-actions"><button className="btn primary" onClick={clearAll}>{tr('清除筛选')}</button></div></Empty>:<>
      <div className="insights-hero">
        <section className="insight-card insight-card-year" aria-label={tr('发表年份')}>
          <header><h2>{tr('发表年份')}</h2><InsightInfo title={tr('发表年份')} note={note('year')}/></header>
          <YearChart series={yearSeries(charts.year)} missing={charts.year.missing.length} selected={selectedKey('year')} onPick={pick('year')}/>
        </section>
        <section className="insight-card insight-card-status" aria-label={tr('阅读状态')}>
          <header><h2>{tr('阅读状态')}</h2><InsightInfo title={tr('阅读状态')} note={note('status')}/></header>
          <StatusChart result={charts.status} selected={selectedKey('status')} onPick={pick('status')}/>
        </section>
      </div>
      <div className="insights-grid">{cards.ranked.map(d=><RankCard key={d} title={tr(DIMENSION_LABELS[d])} note={note(d)}
        result={charts[d]} missingLabel={keyLabel(d,MISSING)} selected={selectedKey(d)} onPick={pick(d)}/>)}</div>
      {cards.unfilled.length>0&&<ul className="insights-unfilled" aria-label={tr('未填写的字段')}>{cards.unfilled.map(d=><UnfilledRow key={d} title={tr(DIMENSION_LABELS[d])} note={note(d)} result={charts[d]} selected={selectedKey(d)} onPick={pick(d)}/>)}</ul>}
      <section className="insight-card insights-papers-card" aria-label={tr('对应论文')}>
        <header><h2>{drills.length?tr`选中的论文 · ${inView.length} 篇`:tr`范围内的论文 · ${inView.length} 篇`}</h2>{!drills.length&&<small>{tr('点击上方任意图表项，查看对应的论文。')}</small>}</header>
        {!inView.length?<div className="insights-empty"><p>{tr('这些选择组合起来没有论文。')}</p><button type="button" className="btn small primary" onClick={()=>setDrills([])}>{tr('清除选择')}</button></div>
        :<ul className="insights-papers">{shown.map(p=><li key={p.id}><div><button type="button" className="insights-paper-title" onClick={()=>onOpenPaper(p)}>{p.title}</button><small>{[(p.authors||[]).slice(0,3).join('; ')+((p.authors||[]).length>3?' …':''),p.year,p.journal].filter(Boolean).join(' · ')||tr('未填写题录')}</small></div>
          <span className="insights-paper-actions"><button type="button" className="icon-btn insights-paper-edit" aria-label={tr('编辑信息')+'：'+p.title} title={tr('编辑信息')} onClick={()=>onEdit(p)}><Pencil size={14}/></button></span></li>)}</ul>}
        {inView.length>limit&&<button type="button" className="btn small insights-more" onClick={()=>setLimit(n=>n+PAGE)}>{tr`再显示 ${Math.min(PAGE,inView.length-limit)} 篇（共 ${inView.length} 篇）`}</button>}
      </section>
    </>}
  </section>;
}
