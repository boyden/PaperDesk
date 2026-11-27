import React,{useCallback,useEffect,useState} from 'react';
import {Download} from 'lucide-react';
import {tr} from '../shared/i18n';
import {api,kindNames,Modal} from '../shared/ui';
import {DownloadLink} from '../shared/DownloadLink';
import {exportFiles} from '../shared/controlledDownload.js';

// PD-EXP-001: before the annotated PDF is downloaded, list every note that is
// written only in simplified form or not written at all, and offer the full
// independent notes export. The list comes from the same backend routine that
// writes the PDF; nothing here guesses pages or reclassifies notes.
export function annotatedPdfReportView(report){
  const valid=item=>item&&typeof item.id==='string'&&Number.isInteger(item.page)&&Array.isArray(item.reasons);
  if(!report||!Number.isInteger(report.total)||!Number.isInteger(report.exported)||!Array.isArray(report.simplified)||!Array.isArray(report.skipped)
    ||![...report.simplified,...report.skipped].every(valid))return null;
  const listed=[...report.simplified,...report.skipped],inNotes=listed.filter(item=>item.in_notes_export).length;
  return {total:report.total,exported:report.exported,simplified:report.simplified,skipped:report.skipped,clean:listed.length===0,inNotes,marksOnly:listed.length-inNotes};
}

function ReportItem({item}){
  return <li><strong>{kindNames[item.kind]||item.kind}</strong> · {item.page>0?tr`第 ${item.page} 页`:tr('未关联页码')}{item.excerpt&&<span className="annotated-pdf-excerpt">{item.excerpt}</span>}
    <small>{item.reasons.map(reason=>tr(reason.label||reason.code)).join(tr('；'))}</small></li>;
}

export function AnnotatedPdfReport({paperId,state,onRetry}){
  if(state.status==='loading')return <p role="status">{tr('正在核对哪些笔记能写入 PDF 批注…')}</p>;
  if(state.status!=='ready')return <div role="alert"><p className="dictionary-error">{state.message||tr('导出清单读取失败')}</p><button type="button" className="btn small" onClick={onRetry}>{tr('重试')}</button></div>;
  const view=state.view;
  return <>
    <p>{tr`共 ${view.total} 条笔记与标注，其中 ${view.exported} 条按原样写入 PDF 批注。`}</p>
    {view.simplified.length>0&&<section><h3>{tr`${view.simplified.length} 条以简化形式写入`}</h3><p className="fineprint">{tr('原笔记不变；PDF 阅读器只能显示这些内容的源文本。')}</p><ul>{view.simplified.map(item=><ReportItem key={item.id} item={item}/>)}</ul></section>}
    {view.skipped.length>0&&<section><h3>{tr`${view.skipped.length} 条不会写入 PDF`}</h3><ul>{view.skipped.map(item=><ReportItem key={item.id} item={item}/>)}</ul></section>}
    {!view.clean&&<p className="annotated-pdf-notes-export">{tr('需要完整内容时，可另行导出独立笔记：')}<DownloadLink href={`/api/papers/${paperId}/export/md`} file={exportFiles.md}>{tr('Markdown 笔记')}</DownloadLink><DownloadLink href={`/api/papers/${paperId}/export/html`} file={exportFiles.html}>{tr('分享笔记 HTML')}</DownloadLink>
      {view.marksOnly>0&&<small>{tr`上列其中 ${view.marksOnly} 条是没有个人正文的纯标注，独立笔记导出不含此类标记。`}</small>}</p>}
  </>;
}

export function AnnotatedPdfExport({paperId,onClose}){
  const [state,setState]=useState({status:'loading'});
  const load=useCallback(async()=>{
    setState({status:'loading'});
    try{const view=annotatedPdfReportView(await api(`/papers/${paperId}/export/pdf/report`));setState(view?{status:'ready',view}:{status:'error',message:tr('导出清单格式无效，请重试。')});}
    catch(error){setState({status:'error',message:error.message});}
  },[paperId]);
  useEffect(()=>{load();},[load]);
  return <Modal title={tr('导出带标注的 PDF')} onClose={onClose} wide><div className="annotated-pdf-export"><AnnotatedPdfReport paperId={paperId} state={state} onRetry={load}/></div>
    <footer><button type="button" className="btn" onClick={onClose}>{tr('取消')}</button>
      {state.status==='ready'?<DownloadLink className="btn primary" href={`/api/papers/${paperId}/export/pdf`} file={exportFiles.pdf} onSaved={onClose}><Download size={15}/>{tr('下载带标注的 PDF')}</DownloadLink>:<button type="button" className="btn primary" disabled><Download size={15}/>{tr('下载带标注的 PDF')}</button>}
    </footer></Modal>;
}
