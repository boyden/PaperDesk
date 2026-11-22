import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {MoreHorizontal,FileText,ChevronUp,ChevronDown,ChevronLeft,ChevronRight} from 'lucide-react';
import {tr,getLanguage} from '../shared/i18n';
import {ReadingStatusMenu} from './ReadingStatusMenu.jsx';
import {paperPath} from '../shared/paperRoutes';
import {pageNumbers,folderChain,PAGE_SIZES,pageSelection,togglePageSelection,narrowPaperLine} from './libraryList';
import {paginationParts} from '../shared/pagination.js';
import {statusNames} from '../shared/ui';
import {TakeawayPreview} from '../shared/TakeawayField';
import {PaperTags} from './PaperTags';
import {InlineField,MetricsEditor,TagManager,ColumnMenu,visibleColumns} from './InlineEdit.jsx';
import {beginPaperDrag} from './folderDragModel.js';
import {paperMenuRowProps,openPaperMenuFromButton} from './usePaperMenu.jsx';
import {AuthorCell,AuthorSummary} from './AuthorList.jsx';
import {TakeawayEditor} from './TakeawayEditor.jsx';
import {COLUMN_MIN,COLUMN_MAX,COLUMN_DEFAULT,FIXED_COLUMNS,RESIZABLE_COLUMNS,dragStartWidths,fillColumn,resizeColumn,resetColumn,tableWidth,keyboardWidth} from './columnWidthModel.js';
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

// 8 px handle on the header's right edge (PD-LIB-006). It never sorts and never starts a row drag.
function ColumnResizer({column,label,width,resizer}){
  if(!resizer)return null;
  return <span role="separator" aria-orientation="vertical" aria-label={tr`调整 ${label} 列宽`} aria-valuemin={COLUMN_MIN[column]} aria-valuemax={COLUMN_MAX} aria-valuenow={width?Math.round(width):undefined} tabIndex={0} title={tr('拖动调整列宽，双击恢复默认')}
    className={'col-resizer'+(resizer.active===column?' active':'')} onPointerDown={event=>resizer.start(event,column)} onPointerMove={resizer.move} onPointerUp={resizer.end} onPointerCancel={resizer.cancel} onLostPointerCapture={resizer.lost}
    onDoubleClick={event=>{event.stopPropagation();resizer.reset(column);}} onClick={event=>event.stopPropagation()} onKeyDown={event=>resizer.key(event,column)} draggable={false}/>;
}

function SortHeader({id,label,sort,dir,onSort,className,column,width,resizer}){
  const active=sort===id;
  return <th className={className} aria-sort={active?(dir==='asc'?'ascending':'descending'):'none'}><button type="button" className={'sort-head '+(active?'active':'')} onClick={()=>onSort(id)}>{label}{active?(dir==='asc'?<ChevronUp size={13}/>:<ChevronDown size={13}/>):<ChevronDown size={13} className="sort-idle"/>}</button><ColumnResizer column={column} label={label} width={width} resizer={resizer}/></th>;
}

function PlainHeader({className,label,column,width,resizer,children}){
  return <th className={className}>{label}{children}<ColumnResizer column={column} label={label} width={width} resizer={resizer}/></th>;
}

const COLUMN_CELL={title:'pt-title',tags:'pt-tags',authors:'pt-authors',year:'pt-year',journal:'pt-journal',quartile:'pt-quartile',impact:'pt-if',importance:'pt-importance',status:'pt-state',date:'pt-date'};
const COLUMN_COL={title:'c-title',tags:'c-tags',authors:'c-authors',year:'c-year',journal:'c-journal',quartile:'c-quartile',impact:'c-if',importance:'c-importance',status:'c-state',date:'c-date'};

// Pointer, keyboard and cancel handling for the resize handles. Only a released drag or a key commits.
function useColumnResize({table,widths,visibleIds,onCommit}){
  const [live,setLive]=useState(null),drag=useRef(null);
  const measure=()=>Object.fromEntries(visibleIds.map(id=>[id,table.current?.querySelector('thead .'+COLUMN_CELL[id])?.getBoundingClientRect().width||0]));
  const available=()=>table.current?.parentElement?.clientWidth||0;
  // Saved widths win; other visible columns freeze at their measured width. The title is stored only when it
  // is the changed column, starting from its displayed width; once stored it is shown exactly (HOF-20261122-008).
  const base=column=>dragStartWidths(widths,measure(),visibleIds,column,available());
  function cancel(){if(!drag.current)return;drag.current.cleanup();drag.current=null;setLive(null);}
  function start(event,column){
    if(event.button!==0||!onCommit)return;
    event.preventDefault();event.stopPropagation();
    const startWidths=base(column);
    try{event.currentTarget.setPointerCapture?.(event.pointerId);}catch{/* no active pointer (e.g. synthetic input): window listeners still end the drag */}
    const escape=e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();cancel();}};
    const blur=()=>cancel();
    window.addEventListener('keydown',escape,true);window.addEventListener('blur',blur);
    drag.current={column,startX:event.clientX,startWidths,cleanup:()=>{window.removeEventListener('keydown',escape,true);window.removeEventListener('blur',blur);}};
    setLive(startWidths);
  }
  function move(event){const d=drag.current;if(!d)return;setLive(resizeColumn(d.startWidths,d.column,d.startWidths[d.column]+event.clientX-d.startX));}
  function end(event){const d=drag.current;if(!d)return;drag.current=null;d.cleanup();const next=resizeColumn(d.startWidths,d.column,d.startWidths[d.column]+event.clientX-d.startX);setLive(null);onCommit(next);}
  return {live,active:drag.current?.column||null,start,move,end,cancel,lost:cancel,
    reset(column){onCommit?.(resetColumn(base(column),column,available(),visibleIds));},
    key(event,column){const current=base(column),next=keyboardWidth(current[column],event.key,event.shiftKey);if(next==null)return;event.preventDefault();event.stopPropagation();onCommit?.(resizeColumn(current,column,next));}};
}

// paperMenu (usePaperMenu) and menuScope (the explicit folder id, else ''): right-click on a title or plain row space,
// or Shift+F10 / ContextMenu on a focused title, opens the paper menu for that one paper (PD-FLD-008 r27).
export function PaperTable({rows,metricRows=rows,selected,setSelected,sort,dir,onSort,onEdit,onImportance,onTag,onStatus,notify,onSaveFields,onTagChange,onLatest,allTags=[],columnPreference={},onColumnPreference,columnWidths={},onColumnWidths,paperMenu,menuScope=''}){
  const dateKey=sort==='last_read'?'last_read_at':sort==='created'?'created':'updated';
  const toggle=(p,checked)=>setSelected(current=>togglePageSelection(current,[p],checked));
  const headerCheck=useRef(null),pageState=pageSelection(rows,selected);
  useEffect(()=>{if(headerCheck.current)headerCheck.current.indeterminate=pageState.some;},[pageState.some]);
  const quartile=metricRows.some(p=>String(p.quartile||'').trim()),impact=metricRows.some(p=>String(p.impact_factor||'').trim());
  const visible=visibleColumns(columnPreference,{quartileHasData:quartile,impactHasData:impact});
  const hidden=Object.entries(visible).filter(([,shown])=>!shown).map(([id])=>' hide-'+id).join('');
  // Columns the user explicitly chose to show are never auto-hidden by the adaptive layout.
  const pinned=Object.entries(columnPreference).filter(([,shown])=>shown===true).map(([id])=>' pin-'+id).join('');
  const table=useRef(null),shownIds=RESIZABLE_COLUMNS.filter(id=>id==='title'||visible[id]);
  // Columns actually laid out: in fixed-width mode only those with a width, the title, or an explicit choice.
  const visibleIds=Object.keys(columnWidths).length?shownIds.filter(id=>id==='title'||id in columnWidths||columnPreference[id]===true):shownIds;
  const resizer=useColumnResize({table,widths:columnWidths,visibleIds,onCommit:onColumnWidths});
  const widths=resizer.live||columnWidths,custom=Object.keys(widths).length>0;
  // With fixed widths the adaptive auto-hide is off: a column the layout had hidden (no frozen width)
  // stays hidden unless the user explicitly shows it, which then uses its default width.
  const frozenHidden=custom?RESIZABLE_COLUMNS.filter(id=>id!=='title'&&visible[id]&&!(id in widths)&&columnPreference[id]!==true).map(id=>' hide-'+id).join(''):'';
  // Exactly one <col> stays auto and takes the leftover of the table at max(100%, stored total): the title until the
  // user sets it (adaptive fill), then the actions column, so a narrowed title keeps its real width, the row lines
  // still reach the right edge and the actions button stays there. Nothing of the fill is saved (HOF-20261122-008).
  const fill=custom?fillColumn(widths):'title';
  const colStyle=id=>custom&&id!==fill&&widths[id]?{width:widths[id]}:undefined;
  const head=id=>({column:id,width:widths[id],resizer:onColumnWidths?resizer:null});
  // Adaptive mode: the title keeps at least 240 px; extra columns the user chose make the table scroll inside.
  // Recomputed when the container resizes too: the container queries change which columns show, and a stale
  // minimum from a wider layout would leave an oversized title and a needless scroll (r33).
  const fitMinimum=useRef(()=>{});
  fitMinimum.current=()=>{
    const node=table.current;if(!node)return;
    if(custom){node.style.minWidth='';return;}
    node.style.minWidth='';
    const shown=RESIZABLE_COLUMNS.filter(id=>id!=='title'&&(()=>{const th=node.querySelector('thead .'+COLUMN_CELL[id]);return th&&getComputedStyle(th).display!=='none';})());
    node.style.minWidth=shown.reduce((sum,id)=>sum+COLUMN_DEFAULT[id],240+FIXED_COLUMNS.check+FIXED_COLUMNS.actions)+'px';
  };
  useLayoutEffect(()=>fitMinimum.current());
  useEffect(()=>{
    const wrap=table.current?.parentElement;if(!wrap||typeof ResizeObserver==='undefined')return undefined;
    const observer=new ResizeObserver(()=>fitMinimum.current());observer.observe(wrap);
    return ()=>observer.disconnect();
  },[]);
  const save=(p,values,options)=>onSaveFields(p,values,options);
  const cell=(p,field,label,props={})=>onSaveFields?<InlineField value={p[field]} display={props.display??<span className="inline-edit-text" title={String(p[field]??'')}>{p[field]}</span>} editLabel={label} onSave={(values,options)=>save(p,typeof values==='string'?{[field]:values}:values,options)} onLatest={onLatest} {...props}/>:(props.display??p[field]);
  return <div className="paper-table-wrap"><table ref={table} className={'paper-table'+hidden+frozenHidden+pinned+(custom?' custom-widths':'')+(fill==='actions'?' fill-actions':'')+(resizer.live?' resizing':'')} style={custom?{width:`max(100%, ${tableWidth(widths,visibleIds)}px)`}:undefined}>
    <colgroup><col className="c-check"/>{RESIZABLE_COLUMNS.map(id=><col key={id} className={COLUMN_COL[id]} style={colStyle(id)}/>)}<col className="c-actions" style={fill==='actions'?{width:'auto'}:undefined}/></colgroup>
    <thead><tr>
      <th className="pt-check"><input ref={headerCheck} type="checkbox" aria-label={tr('选择当前页')} checked={pageState.all} disabled={!rows.length} onChange={e=>setSelected(current=>togglePageSelection(current,rows,e.target.checked))}/></th>
      <SortHeader id="title" label={tr('标题')} className="pt-title" sort={sort} dir={dir} onSort={onSort} {...head('title')}/>
      <PlainHeader className="pt-tags" label={tr('标签')} {...head('tags')}/>
      <SortHeader id="authors" label={tr('作者')} className="pt-authors" sort={sort} dir={dir} onSort={onSort} {...head('authors')}/>
      <SortHeader id="year" label={tr('年份')} className="pt-year" sort={sort} dir={dir} onSort={onSort} {...head('year')}/>
      <PlainHeader className="pt-journal" label={tr('发表载体')} {...head('journal')}/>
      <PlainHeader className="pt-quartile" label={tr('分区')} {...head('quartile')}/>
      <SortHeader id="impact" label="IF" className="pt-if" sort={sort} dir={dir} onSort={onSort} {...head('impact')}/>
      <SortHeader id="importance" label={tr('重要度')} className="pt-importance" sort={sort} dir={dir} onSort={onSort} {...head('importance')}/>
      <PlainHeader className="pt-state" label={tr('阅读状态')} {...head('status')}/>
      <SortHeader id={dateKey==='last_read_at'?'last_read':dateKey} label={dateKey==='last_read_at'?tr('最近阅读'):dateKey==='created'?tr('添加日期'):tr('更新日期')} className="pt-date" sort={sort} dir={dir} onSort={onSort} {...head('date')}/>
      <th className="pt-actions"><span className="sr-only">{tr('操作')}</span>{onColumnPreference&&<ColumnMenu visible={visible} isShown={id=>{const th=table.current?.querySelector('thead .'+COLUMN_CELL[id]);return !!th&&getComputedStyle(th).display!=='none';}} onToggle={(id,shown)=>onColumnPreference({...columnPreference,[id]:shown})} onResetWidths={onColumnWidths&&custom?()=>onColumnWidths({}):null}/>}</th>
    </tr></thead>
    <tbody>{rows.map(p=>{const checked=selected.includes(p.id);return <tr key={p.id} className={checked?'selected':''} draggable onDragStart={e=>beginPaperDrag(e,p.id,selected,count=>tr`移动 ${count} 篇`)} {...paperMenuRowProps(paperMenu,p,menuScope)}>
      <td className="pt-check"><input type="checkbox" aria-label={tr("选择文献：")+p.title} checked={checked} onChange={e=>toggle(p,e.target.checked)}/></td>
      <td className={'pt-title'+(p.takeaway?' has-takeaway':'')}><div className="pt-title-cell">{paperMenu?.isRenaming(p.id,menuScope)&&onSaveFields?<InlineField key="rename" startEditing multiline value={p.title} display={null} editLabel="重命名" onSave={(values,options)=>save(p,typeof values==='string'?{title:values}:values,options)} onLatest={onLatest} onFinish={()=>paperMenu.finishRename(menuScope,p.id)}/>:cell(p,'title','修改标题',{reveal:'cell',multiline:true,display:<a href={paperPath(p)} target="_blank" rel="noopener noreferrer" data-paper-menu-title={p.id} aria-haspopup={paperMenu?'menu':undefined} title={p.title}>{p.title}</a>})}</div>{String(p.takeaway||'').trim()&&<div className="pt-takeaway-row"><TakeawayPreview value={p.takeaway} compact/>{onSaveFields&&<TakeawayEditor paper={p} onSave={(values,options)=>save(p,values,options)} onLatest={onLatest}/>}</div>}{!p.filename&&<div className="pt-meta"><span><FileText size={11}/>{tr('仅元数据')}</span></div>}<div className="pt-narrow-line">{narrowPaperLine(p,statusNames[p.status]||'')}</div></td>
      <td className="pt-tags"><div className="pt-tags-cell"><PaperTags tags={p.tags} onTag={onTag}/>{onTagChange&&<TagManager paper={p} allTags={allTags} onChange={change=>onTagChange(p,change)}/>}</div></td>
      <td className="pt-authors">{onSaveFields?<AuthorCell paper={p} onSave={(values,options)=>save(p,values,options)} onLatest={onLatest}/>:<AuthorSummary authors={p.authors}/>}</td>
      <td className="pt-year">{cell(p,'year','修改年份',{inputMode:'numeric'})}</td>
      <td className="pt-journal" title={p.journal||''}>{p.demo?tr('示例文献'):cell(p,'journal','修改发表载体')}</td>
      <td className="pt-quartile">{onSaveFields?<MetricsEditor paper={p} field="quartile" onSave={(values,options)=>save(p,values,options)} onLatest={onLatest}/>:p.quartile||''}</td>
      <td className="pt-if">{onSaveFields?<MetricsEditor paper={p} field="impact_factor" onSave={(values,options)=>save(p,values,options)} onLatest={onLatest}/>:<span title={p.metric_year?tr`${p.metric_year} 年数据，手工记录`:''}>{p.impact_factor||''}</span>}</td>
      <td className="pt-importance"><ImportanceStars value={p.importance||0} onChange={v=>onImportance(p,v)}/></td>
      <td className="pt-state"><ReadingStatusMenu compact showProgress paper={p} onChange={onStatus?status=>onStatus(p,status):undefined} notify={notify}/></td>
      <td className="pt-date" title={tr`添加 ${formatDate(p.created)} · 更新 ${formatDate(p.updated)}`+' · '+tr('系统记录，只读')}>{formatDate(p[dateKey])}</td>
      <td className="pt-actions"><button type="button" className="icon-btn" aria-label={tr('更多操作')+'：'+p.title} title={tr('更多操作')} aria-haspopup={paperMenu?'menu':undefined} aria-expanded={paperMenu?paperMenu.isOpen(p.id,menuScope):undefined} onClick={event=>paperMenu?openPaperMenuFromButton(paperMenu,event,p,menuScope):onEdit?.(p)}><MoreHorizontal size={17}/></button></td>
    </tr>;})}</tbody>
  </table></div>;
}

export function Pagination({total,page,pages,from,to,size,onPage,onSize}){
  if(!total)return null;
  const parts=paginationParts(total,pages,PAGE_SIZES);
  return <nav className="pagination" aria-label={tr('分页')}>
    <span className="page-range">{parts.pager?tr`第 ${from}–${to} 篇，共 ${total} 篇`:tr`共 ${total} 篇`}</span>
    {parts.pager&&<div className="page-buttons">
      <button type="button" className="icon-btn" disabled={page<=1} aria-label={tr('上一页')} onClick={()=>onPage(page-1)}><ChevronLeft size={15}/></button>
      {pageNumbers(page,pages).map(n=>typeof n==='string'?<span key={n} className="page-gap">…</span>:<button type="button" key={n} className={n===page?'current':''} aria-current={n===page?'page':undefined} onClick={()=>onPage(n)}>{n}</button>)}
      <button type="button" className="icon-btn" disabled={page>=pages} aria-label={tr('下一页')} onClick={()=>onPage(page+1)}><ChevronRight size={15}/></button>
    </div>}
    {parts.size&&<select aria-label={tr('每页篇数')} value={size} onChange={e=>onSize(Number(e.target.value))}>{PAGE_SIZES.map(n=><option key={n} value={n}>{tr`${n} 篇/页`}</option>)}</select>}
    {parts.pager&&<form className="page-jump" onSubmit={e=>{e.preventDefault();const n=parseInt(e.currentTarget.elements.page.value,10);if(n)onPage(Math.min(pages,Math.max(1,n)));e.currentTarget.reset();}}><label>{tr('跳至')}<input name="page" inputMode="numeric" pattern="[0-9]*" aria-label={tr('跳转页码')} placeholder={String(page)}/></label><span>{tr`/ ${pages} 页`}</span></form>}
  </nav>;
}

export function FolderBreadcrumb({folders,current,onNavigate}){
  const chain=folderChain(folders,current);
  return <nav className="folder-breadcrumb" aria-label={tr('文件夹路径')}><button type="button" onClick={()=>onNavigate('library')}>{tr('全部文献')}</button>{chain.map((f,i)=><React.Fragment key={f.id}><span aria-hidden="true">/</span>{i===chain.length-1?<strong aria-current="page">{f.name}</strong>:<button type="button" onClick={()=>onNavigate('folder:'+f.id)}>{f.name}</button>}</React.Fragment>)}</nav>;
}
