import React,{useState} from 'react';
import {Modal} from './ui';
import {tr} from './i18n';
import './ai-answer-source.css';

const validImage=image=>typeof image==='string'&&/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(image);

const stateLabels={complete:'完整',partial:'部分',unfinished:'未完成',sending:'生成中',failed:'失败（未保存回答）',cancelled:'已取消',interrupted:'已中断，未自动重发',deleted:'回答已删除'};

/** Compact the actual pages, preserving every gap; this never expands a displayed range into sent pages. */
export function sourcePageRanges(pages=[]){
  const sorted=[...new Set(pages.filter(page=>Number.isSafeInteger(page)&&page>0))].sort((a,b)=>a-b),ranges=[];
  for(let index=0;index<sorted.length;index++){
    const start=sorted[index];let end=start;
    while(sorted[index+1]===end+1)end=sorted[++index];
    ranges.push(start===end?String(start):`${start}–${end}`);
  }
  return ranges.join(', ');
}

/** Actual attached text only; full-page internal context never becomes a user attachment. */
export function AiQuestionSelection({segments=[],text=''}){
  const parts=segments?.filter(part=>typeof part.quote==='string'&&part.quote.trim())||[];
  const shown=parts.length?parts:text?[{quote:text}]:[];
  return shown.map((part,index)=><details key={index} className="chat-question-selection"><summary>{tr('所选内容：')}{part.quote.slice(0,75)}{part.quote.length>75?'…':''}</summary><blockquote>{Number.isSafeInteger(part.page)&&part.page>0&&<small>{tr('来源页码')} {part.page}</small>}<p>{part.quote}</p></blockquote></details>);
}

/** A saved question shows its attachments, never the answer's coverage/source panel. */
export function AiQuestionAttachments({source}){
  const [opened,setOpened]=useState(null);
  if(source?.status!=='known')return null;
  return <><AiQuestionSelection segments={source.segments}/>
    {source.figures?.map((figure,index)=><div className="chat-question-figure" key={index}>
      {validImage(figure.image)?<button type="button" className="chat-pending-selection" onClick={()=>setOpened(figure)} aria-label={tr('查看附图')}>{tr('第 ')}{figure.page}{tr(' 页图表')}{figure.label?` · ${figure.label}`:''}</button>:<span>{figure.label||tr('图表')} · {tr('图像快照不可用')}</span>}
    </div>)}
    {opened&&<Modal title={tr('发送时的图表')} onClose={()=>setOpened(null)} wide><p>{source.paper_title} · {tr('来源页码')} {opened.page}{opened.label?` · ${opened.label}`:''}</p><img src={opened.image} alt={tr('发送时的图表')} style={{maxWidth:'100%',maxHeight:'76vh',objectFit:'contain'}}/></Modal>}
  </>;
}

/** The exact request snapshot; an image is never re-cropped from the current PDF. */
export function AiAnswerSource({source,currentPdfSha,onLocate,technicalDetails=''}){
  const [opened,setOpened]=useState(null);
  const technical=<details className="chat-answer-details chat-source-technical"><summary>{tr('技术信息')}</summary>
    {technicalDetails&&<p>{technicalDetails}</p>}
    {source?.status==='known'&&<>
      <p>PDF SHA-256: {source.pdf_sha256||tr('未知')}</p>
      <p>{[source.provider,source.model,source.effort,source.service_host].filter(Boolean).join(' · ')}</p>
      {source.sent_at&&<p>{tr('发送时间')} · {new Date(source.sent_at*1000).toLocaleString()}</p>}
    </>}
  </details>;
  if(!source||source.status!=='known')return <><p className="chat-source-unknown">{tr('来源未知：历史记录未保存可靠来源')}</p>{technicalDetails&&technical}</>;
  const mismatch=!!(currentPdfSha&&source.pdf_sha256&&currentPdfSha!==source.pdf_sha256);
  const pages=source.coverage?.text_pages||source.pages||[],ranges=sourcePageRanges(pages),missing=sourcePageRanges(source.coverage?.missing_pages);
  const noText=Array.isArray(source.coverage?.text_pages)&&pages.length===0&&!source.figures?.length;
  const warning=[mismatch?tr('来源对应的 PDF 版本已变化，无法定位'):'',source.state!=='complete'?tr(stateLabels[source.state]||'来源完整性未知'):'',noText?tr('无可提取正文'):''].filter(Boolean).join(' · ');
  const locate=part=>onLocate&&!mismatch&&Number.isSafeInteger(part.page)&&part.page>0&&<button type="button" className="chat-save" onClick={()=>onLocate(part,source)}>{tr('返回原文')}</button>;
  return <>
    {warning&&<p className="chat-source-warning" role="status">{warning}</p>}
    <details className="chat-answer-details chat-source"><summary>{tr('查看来源')}</summary>
    {source.question&&<div className="chat-source-question"><small>{tr('原问题')}</small><p>{source.question}</p></div>}
    <p>{source.paper_title}</p>
    {missing&&<p className="chat-source-missing">{tr('无可提取文字的页码')} {missing}</p>}
    {ranges&&<p>{tr('来源页码')} {ranges}{locate({page:pages[0]})}</p>}
    {source.segments?.map((part,index)=><blockquote key={index}><small>{tr('来源页码')} {part.page}</small>{locate(part)}<p>{part.quote}</p></blockquote>)}
    {source.figures?.map((figure,index)=><figure key={index} style={{margin:'10px 0'}}><figcaption>{tr('来源页码')} {figure.page}{figure.label?` · ${figure.label}`:''}{locate({page:figure.page,rects:figure.rect?[figure.rect]:[]})}</figcaption>{validImage(figure.image)?<><img src={figure.image} alt={tr('发送时的图表')} style={{display:'block',maxWidth:'100%',maxHeight:'180px',objectFit:'contain'}}/><button type="button" className="chat-save" onClick={()=>setOpened(figure)}>{tr('查看附图')}</button></>:<p>{tr('图像快照不可用')}</p>}</figure>)}
    {technical}
    {opened&&<Modal title={tr('发送时的图表')} onClose={()=>setOpened(null)} wide><p>{source.paper_title} · {tr('来源页码')} {opened.page}{opened.label?` · ${opened.label}`:''}</p><img src={opened.image} alt={tr('发送时的图表')} style={{maxWidth:'100%',maxHeight:'76vh',objectFit:'contain'}}/></Modal>}
  </details></>;
}
