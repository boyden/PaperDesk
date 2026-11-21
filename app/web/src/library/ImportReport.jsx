import React,{useEffect,useRef} from 'react';
import {X} from 'lucide-react';
import {tr} from '../shared/i18n';
import {importCounts,importedPaperIds,retryableItems} from './importBatch.js';
import './import-report.css';

const statusLabel={queued:'未开始',added:'新增',duplicate:'已在库',pending:'待确认',replaced:'已替换',attached:'已添加 PDF',kept:'未替换',failed:'失败',cancelled:'未开始（已取消）'};
const errorText=error=>error==='not-pdf'?tr('不是 PDF 文件'):error==='gone'?tr('待确认的文件已不在，请重新选择原文件'):error;

// Completion summary of one import batch (PD-LIB-001). It never switches the library scope by itself. Each file shows
// its own status; files waiting for a decision are handled in the waiting list (onPending) and never count as added.
export function ImportReport({report,inRecent=false,onView,onRetry,onPending,onClose}){
  const counts=importCounts(report),ids=importedPaperIds(report),retry=retryableItems(report);
  const heading=useRef(null);
  useEffect(()=>{heading.current?.focus({preventScroll:true});},[]);
  const listed=report.items.filter(item=>item.status!=='added');
  const extra=[counts.pending&&tr`待确认 ${counts.pending} 个`,counts.replaced&&tr`已替换 ${counts.replaced} 篇`,counts.attached&&tr`已添加 PDF ${counts.attached} 篇`,counts.kept&&tr`未替换 ${counts.kept} 个`].filter(Boolean);
  return <section className="import-report" role="region" aria-labelledby="import-report-title">
    <header><h2 id="import-report-title" ref={heading} tabIndex={-1}>{report.cancelled?tr('导入已停止'):tr('导入完成')}</h2><button type="button" className="icon-btn" aria-label={tr('关闭导入报告')} onClick={onClose}><X size={15}/></button></header>
    <p className="import-report-counts" role="status">{tr`共 ${counts.total} 个文件：新增 ${counts.added} 篇 · 已在库中 ${counts.duplicate} 篇 · 失败 ${counts.failed} 个`}{extra.length?' · '+extra.join(' · '):''}{counts.cancelled?tr`，${counts.cancelled} 个未开始`:''}{report.ignored?tr`；已忽略 ${report.ignored} 个非 PDF 文件`:''}</p>
    {counts.pending>0&&<p className="import-report-note">{tr('待确认的文件已暂存在 PaperDesk，确认前不会新增论文；关闭报告或刷新后仍可在“待确认导入”中处理。')}</p>}
    {inRecent&&ids.length>0&&<p className="import-report-note">{tr('新导入的文献还没有阅读记录，因此不会出现在“继续阅读”中；可在导入结果或全部文献中找到。')}</p>}
    {listed.length>0&&<ul className="import-report-problems">{listed.map(item=><li key={item.key} data-status={item.status}><span className="import-report-name" title={item.name}>{item.name}</span><span>{tr(statusLabel[item.status])}{item.status==='failed'?'：'+errorText(item.error):''}</span></li>)}</ul>}
    <footer>
      {counts.pending>0&&onPending&&<button type="button" className="btn primary small" onClick={onPending}>{tr`处理待确认（${counts.pending}）`}</button>}
      {ids.length>0&&<button type="button" className={'btn small'+(counts.pending?'':' primary')} onClick={onView}>{tr`查看导入结果（${ids.length}）`}</button>}
      {retry.length>0&&<button type="button" className="btn small" onClick={onRetry}>{tr`重试 ${retry.length} 个文件`}</button>}
      <button type="button" className="btn small" onClick={onClose}>{tr('关闭')}</button>
    </footer>
  </section>;
}
