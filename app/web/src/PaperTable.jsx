import React,{useEffect,useRef} from 'react';
import {Star,MoreHorizontal,FileText,NotebookPen,ChevronUp,ChevronDown,ChevronLeft,ChevronRight} from 'lucide-react';
import {tr,getLanguage} from './i18n';
import {ReadingStatusMenu} from './ReadingStatusMenu.jsx';
import {paperPath} from './paperRoutes';
import {pageNumbers,folderChain,PAGE_SIZES,pageSelection,togglePageSelection} from './libraryList';
import {TakeawayPreview} from './TakeawayField';
import {PaperTags} from './PaperTags';
import {InlineField,MetricsEditor,TagManager,ColumnMenu,visibleColumns} from './InlineEdit.jsx';
import './paper-table.css';

export {sortPapers,pageSlice,defaultDirection,PAGE_SIZES} from './libraryList';

function formatDate(seconds){
  if(!seconds)return '';
  const date=new Date(seconds*1000),sameYear=date.getFullYear()===new Date().getFullYear();
  return date.toLocaleDateString(getLanguage()==='en'?'en-US':'zh-CN',sameYear?{month:'short',day:'numeric'}:{year:'numeric',month:'numeric',day:'numeric'});
}

export function ImportanceStars({value=0,onChange,disabled}){
  return <span className="importance-input" role="group" aria-label={tr('重要度')}>{[1,2,3,4,5].map(n=><button key={n} type="button" disabled={disabled} className={n<=value?'on':''} aria-pressed={n<=value} aria-label={tr`重要度 ${n} 星`} title={n===value?tr('再次点击清除重要度'):tr`设为 ${n} 星`} onClick={e=>{e.stopPropagation();onChange(n===value?0:n);}}>★</button>)}</span>;
}

function SortHeader({id,label,sort,dir,onSort,className}){
  const active=sort===id;
  return <th className={className} aria-sort={active?(dir==='asc'?'ascending':'descending'):'none'}><button type="button" className={'sort-head '+(active?'active':'')} onClick={()=>onSort(id)}>{label}{active?(dir==='asc'?<ChevronUp size={13}/>:<ChevronDown size={13}/>):<ChevronDown size={13} className="sort-idle"/>}</button></th>;
}

export function PaperTable({rows,metricRows=rows,selected,setSelected,sort,dir,onSort,onEdit,onStar,onImportance,onTag,onStatus,notify,onSaveFields,onTagChange,onLatest,allTags=[],columnPreference={},onColumnPreference}){
  const dateKey=sort==='last_read'?'last_read_at':sort==='created'?'created':'updated';
  const toggle=(p,checked)=>setSelected(current=>togglePageSelection(current,[p],checked));
  const headerCheck=useRef(null),pageState=pageSelection(rows,selected);
  useEffect(()=>{if(headerCheck.current)headerCheck.current.indeterminate=pageState.some;},[pageState.some]);
  const quartile=metricRows.some(p=>String(p.quartile||'').trim()),impact=metricRows.some(p=>String(p.impact_factor||'').trim());
  const visible=visibleColumns(columnPreference,{quartileHasData:quartile,impactHasData:impact});
  const hidden=Object.entries(visible).filter(([,shown])=>!shown).map(([id])=>' hide-'+id).join('');
  const save=(p,values,options)=>onSaveFields(p,values,options);
  const cell=(p,field,label,props={})=>onSaveFields?<InlineField value={p[field]} display={props.display??<span>{p[field]}</span>} editLabel={label} onSave={(values,options)=>save(p,typeof values==='string'?{[field]:values}:values,options)} onLatest={onLatest} {...props}/>:(props.display??p[field]);
  return <div className="paper-table-wrap"><table className={'paper-table'+hidden}>
    <colgroup><col className="c-check"/><col className="c-title"/><col className="c-tags"/><col className="c-authors"/><col className="c-year"/><col className="c-journal"/><col className="c-quartile"/><col className="c-if"/><col className="c-importance"/><col className="c-date"/><col className="c-actions"/></colgroup>
    <thead><tr>
      <th className="pt-check"><input ref={headerCheck} type="checkbox" aria-label={tr('选择当前页')} checked={pageState.all} disabled={!rows.length} onChange={e=>setSelected(current=>togglePageSelection(current,rows,e.target.checked))}/></th>
      <SortHeader id="title" label={tr('标题')} className="pt-title" sort={sort} dir={dir} onSort={onSort}/>
      <th className="pt-tags">{tr('标签')}</th>
      <SortHeader id="authors" label={tr('作者')} className="pt-authors" sort={sort} dir={dir} onSort={onSort}/>
      <SortHeader id="year" label={tr('年份')} className="pt-year" sort={sort} dir={dir} onSort={onSort}/>
      <th className="pt-journal">{tr('期刊 / 来源')}</th>
      <th className="pt-quartile">{tr('分区')}</th>
      <SortHeader id="impact" label="IF" className="pt-if" sort={sort} dir={dir} onSort={onSort}/>
      <SortHeader id="importance" label={tr('重要度')} className="pt-importance" sort={sort} dir={dir} onSort={onSort}/>
      <SortHeader id={dateKey==='last_read_at'?'last_read':dateKey} label={dateKey==='last_read_at'?tr('最近阅读'):dateKey==='created'?tr('添加日期'):tr('更新日期')} className="pt-date" sort={sort} dir={dir} onSort={onSort}/>
      <th className="pt-actions"><span className="sr-only">{tr('操作')}</span>{onColumnPreference&&<ColumnMenu visible={visible} onToggle={(id,shown)=>onColumnPreference({...columnPreference,[id]:shown})}/>}</th>
    </tr></thead>
    <tbody>{rows.map(p=>{const checked=selected.includes(p.id);return <tr key={p.id} className={checked?'selected':''} draggable onDragStart={e=>e.dataTransfer.setData('application/paperdesk-paper',p.id)}>
      <td className="pt-check"><input type="checkbox" aria-label={tr("选择文献：")+p.title} checked={checked} onChange={e=>toggle(p,e.target.checked)}/></td>
      <td className={'pt-title'+(p.takeaway?' has-takeaway':'')}><div className="pt-title-cell"><ReadingStatusMenu compact paper={p} onChange={onStatus?status=>onStatus(p,status):undefined} notify={notify}/>{cell(p,'title','修改标题',{alwaysVisible:true,multiline:true,display:<a href={paperPath(p)} target="_blank" rel="noopener noreferrer" title={p.title}>{p.title}</a>})}</div><TakeawayPreview value={p.takeaway} compact/>{p.last_read_at>0&&<div className="pt-meta">{Math.round(p.reading_progress||0)}% · {tr('第 ')}{p.page}/{p.pages}{tr(' 页')}</div>}{(!p.filename||p.note_count>0)&&<div className="pt-meta">{!p.filename&&<span><FileText size={11}/>{tr('仅元数据')}</span>}{p.note_count>0&&<span><NotebookPen size={11}/>{p.note_count}</span>}</div>}</td>
      <td className="pt-tags"><PaperTags tags={p.tags} onTag={onTag}/>{onTagChange&&<TagManager paper={p} allTags={allTags} onChange={change=>onTagChange(p,change)}/>}</td>
      <td className="pt-authors" title={p.authors||''}>{cell(p,'authors','修改作者',{emptyLabel:'添加作者'})}</td>
      <td className="pt-year">{cell(p,'year','修改年份',{inputMode:'numeric'})}</td>
      <td className="pt-journal" title={p.journal||''}>{p.demo?tr('示例文献'):cell(p,'journal','修改期刊')}</td>
      <td className="pt-quartile">{onSaveFields?<MetricsEditor paper={p} field="quartile" onSave={(values,options)=>save(p,values,options)} onLatest={onLatest}/>:p.quartile||''}</td>
      <td className="pt-if">{onSaveFields?<MetricsEditor paper={p} field="impact_factor" onSave={(values,options)=>save(p,values,options)} onLatest={onLatest}/>:<span title={p.metric_year?tr`${p.metric_year} 年数据，手工记录`:''}>{p.impact_factor||''}</span>}</td>
      <td className="pt-importance"><ImportanceStars value={p.importance||0} onChange={v=>onImportance(p,v)}/></td>
      <td className="pt-date" title={tr`添加 ${formatDate(p.created)} · 更新 ${formatDate(p.updated)}`+' · '+tr('系统记录，只读')}>{formatDate(p[dateKey])}</td>
      <td className="pt-actions"><button type="button" aria-label={p.starred?tr("取消星标"):tr("添加星标")} className={'icon-btn '+(p.starred?'starred':'')} onClick={()=>onStar(p)}><Star size={15} fill={p.starred?'currentColor':'none'}/></button><button type="button" className="icon-btn" aria-label={tr("编辑文献信息")} title={tr("编辑文献信息")} onClick={()=>onEdit(p)}><MoreHorizontal size={17}/></button></td>
    </tr>;})}</tbody>
  </table></div>;
}

export function Pagination({total,page,pages,from,to,size,onPage,onSize}){
  if(!total)return null;
  return <nav className="pagination" aria-label={tr('分页')}>
    <span className="page-range">{tr`第 ${from}–${to} 篇，共 ${total} 篇`}</span>
    <div className="page-buttons">
      <button type="button" className="icon-btn" disabled={page<=1} aria-label={tr('上一页')} onClick={()=>onPage(page-1)}><ChevronLeft size={15}/></button>
      {pageNumbers(page,pages).map(n=>typeof n==='string'?<span key={n} className="page-gap">…</span>:<button type="button" key={n} className={n===page?'current':''} aria-current={n===page?'page':undefined} onClick={()=>onPage(n)}>{n}</button>)}
      <button type="button" className="icon-btn" disabled={page>=pages} aria-label={tr('下一页')} onClick={()=>onPage(page+1)}><ChevronRight size={15}/></button>
    </div>
    <select aria-label={tr('每页篇数')} value={size} onChange={e=>onSize(Number(e.target.value))}>{PAGE_SIZES.map(n=><option key={n} value={n}>{tr`${n} 篇/页`}</option>)}</select>
    <form className="page-jump" onSubmit={e=>{e.preventDefault();const n=parseInt(e.currentTarget.elements.page.value,10);if(n)onPage(Math.min(pages,Math.max(1,n)));e.currentTarget.reset();}}><label>{tr('跳至')}<input name="page" inputMode="numeric" pattern="[0-9]*" aria-label={tr('跳转页码')} placeholder={String(page)}/></label><span>{tr`/ ${pages} 页`}</span></form>
  </nav>;
}

export function FolderBreadcrumb({folders,current,onNavigate}){
  const chain=folderChain(folders,current);
  return <nav className="folder-breadcrumb" aria-label={tr('文件夹路径')}><button type="button" onClick={()=>onNavigate('library')}>{tr('全部文献')}</button>{chain.map((f,i)=><React.Fragment key={f.id}><span aria-hidden="true">/</span>{i===chain.length-1?<strong aria-current="page">{f.name}</strong>:<button type="button" onClick={()=>onNavigate('folder:'+f.id)}>{f.name}</button>}</React.Fragment>)}</nav>;
}
