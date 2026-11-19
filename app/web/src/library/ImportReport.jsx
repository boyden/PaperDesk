import React,{useEffect,useRef} from 'react';
import {X} from 'lucide-react';
import {tr} from '../shared/i18n';
import {importCounts,importedPaperIds,retryableItems} from './importBatch.js';
import './import-report.css';

const statusLabel={failed:'失败',cancelled:'未开始（已取消）'};

// Completion summary of one import batch (PD-LIB-001). It never switches the library scope by itself.
export function ImportReport({report,inRecent=false,onView,onRetry,onClose}){
  const counts=importCounts(report),ids=importedPaperIds(report),retry=retryableItems(report);
  const heading=useRef(null);
  useEffect(()=>{heading.current?.focus({preventScroll:true});},[]);
  const problems=report.items.filter(item=>['failed','cancelled'].includes(item.status));
  return <section className="import-report" role="region" aria-labelledby="import-report-title">
    <header><h2 id="import-report-title" ref={heading} tabIndex={-1}>{report.cancelled?tr('导入已停止'):tr('导入完成')}</h2><button type="button" className="icon-btn" aria-label={tr('关闭导入报告')} onClick={onClose}><X size={15}/></button></header>
    <p className="import-report-counts" role="status">{tr`共 ${counts.total} 个文件：新增 ${counts.added} 篇 · 已在库中 ${counts.duplicate} 篇 · 失败 ${counts.failed} 个`}{counts.cancelled?tr`，${counts.cancelled} 个未开始`:''}{report.ignored?tr`；已忽略 ${report.ignored} 个非 PDF 文件`:''}</p>
    {inRecent&&ids.length>0&&<p className="import-report-note">{tr('新导入的文献还没有阅读记录，因此不会出现在“继续阅读”中；可在导入结果或全部文献中找到。')}</p>}
    {problems.length>0&&<ul className="import-report-problems">{problems.map(item=><li key={item.key}><span className="import-report-name" title={item.name}>{item.name}</span><span>{tr(statusLabel[item.status])}{item.status==='failed'?'：'+(item.error==='not-pdf'?tr('不是 PDF 文件'):item.error):''}</span></li>)}</ul>}
    <footer>
      {ids.length>0&&<button type="button" className="btn primary small" onClick={onView}>{tr`查看导入结果（${ids.length}）`}</button>}
      {retry.length>0&&<button type="button" className="btn small" onClick={onRetry}>{tr`重试 ${retry.length} 个文件`}</button>}
      <button type="button" className="btn small" onClick={onClose}>{tr('关闭')}</button>
    </footer>
  </section>;
}
