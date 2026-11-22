import {tr} from '../shared/i18n';
import React,{useState} from 'react';
import {ChevronDown,ChevronRight,Send} from 'lucide-react';
import {Modal} from '../shared/ui';
import {hasReadableReview} from '../shared/requestPreviewActions';
import {budgetLabel,coverageLabel,isQuestionPreview,overBudgetLabel,scopeEstimate,toggledHistory} from './assistantPreviewModel.js';
import './request-preview.css';

function Sections({sections,history,onHistory,busy}){
  const selected=new Map((history||[]).map(h=>[h.id,h.selected]));
  return <div className="user-request-sections">{sections.map((section,index)=><section key={index} className={'user-request-section'+(section.empty?' user-request-empty':'')}>
    <h3>{section.history_id&&onHistory?<label className="user-request-history"><input type="checkbox" checked={selected.get(section.history_id)!==false} disabled={busy} onChange={()=>onHistory(section.history_id)}/>{tr(section.label)}</label>:tr(section.label||"发送内容")}</h3>
    {section.text&&<div className="user-request-text">{section.text}</div>}
    {section.images?.map((image,i)=>/^data:image\/(png|jpeg|webp);base64,/.test(image.src)?<figure key={i}><img src={image.src} alt={image.alt||tr("选中的图片")}/><figcaption>{image.alt||tr("选中的图片")}</figcaption></figure>:<p key={i} className="dictionary-error">{tr("图片无法预览，请重新选择。")}</p>)}
  </section>)}</div>;
}

/** PD-AI-001 放不下 / 可主动缩小: choose a page range (always) or outline chapters (when the PDF has them), then re-preview. */
function ScopeChooser({preview,onRescope,busy}){
  const total=preview.total_pages||0,chapters=preview.chapters||[];
  const initial=preview.scope?.kind==='pages'||preview.scope?.kind==='chapters'?preview.scope:{kind:'pages',from:1,to:total};
  const [scope,setScope]=useState(initial),estimate=scopeEstimate(preview,scope);
  const setRange=(key,value)=>setScope({kind:'pages',from:scope.kind==='pages'?scope.from:1,to:scope.kind==='pages'?scope.to:total,[key]:Number(value)});
  const toggleChapter=index=>{const current=scope.kind==='chapters'?scope.chapters:[];setScope({kind:'chapters',chapters:current.includes(index)?current.filter(i=>i!==index):[...current,index].sort((a,b)=>a-b)});};
  return <fieldset className="user-request-scope"><legend>{tr("发送范围")}</legend>
    <div className="user-request-scope-row"><button type="button" className={'btn small'+(preview.coverage?.kind==='full'?' pressed':'')} disabled={busy} onClick={()=>onRescope({scope:null})}>{tr("全文")}</button>
      {Number.isInteger(preview.queryBody?.page)&&preview.queryBody.page<=total&&<button type="button" className="btn small" disabled={busy} onClick={()=>onRescope({scope:{kind:'pages',from:preview.queryBody.page,to:preview.queryBody.page}})}>{tr("当前页")}</button>}
      <label>{tr("页码")} <input type="number" min="1" max={total} value={scope.kind==='pages'?scope.from:''} onChange={e=>setRange('from',e.target.value)} aria-label={tr("起始页")}/></label>
      <label>{tr("至")} <input type="number" min="1" max={total} value={scope.kind==='pages'?scope.to:''} onChange={e=>setRange('to',e.target.value)} aria-label={tr("结束页")}/></label>
      <span className="fineprint">{tr`共 ${total} 页`}</span></div>
    {chapters.length>0&&<div className="user-request-chapters" role="group" aria-label={tr("目录章节")}>{chapters.map(c=><label key={c.index}><input type="checkbox" checked={scope.kind==='chapters'&&scope.chapters.includes(c.index)} onChange={()=>toggleChapter(c.index)}/>{c.title} <small>{tr`第 ${c.start}–${c.end} 页`}</small></label>)}</div>}
    <p className="fineprint">{estimate.pages.length?tr`所选 ${estimate.pages.length}/${total} 页，正文约 ${estimate.tokens.toLocaleString('en-US')} token`+(estimate.fits?'':tr('，仍可能超出')):tr("请选择有效的页码范围或章节")}</p>
    <button type="button" className="btn small" disabled={busy||!estimate.pages.length} onClick={()=>onRescope({scope})}>{tr("按此范围重新预览")}</button>
  </fieldset>;
}

export function UserRequestPreview({preview,onSend,onClose,onRescope,busy=false}){
  const review=preview.review,readable=hasReadableReview(preview),translation=preview.engine==='translation'||preview.mode?.startsWith('translate');
  const question=isQuestionPreview(preview),[expanded,setExpanded]=useState(!question),sendable=!!preview.token&&readable;
  const title=translation?tr("翻译这些内容"):tr("向 AI 提问");
  const narrowable=question&&['full','pages','chapters'].includes(preview.coverage?.kind)&&onRescope;
  const history=question&&onRescope?id=>onRescope({history_ids:toggledHistory(preview.history,id)}):null;
  return <Modal title={title} onClose={onClose} wide><div className="user-request-preview">
    <p className="user-request-service">{tr(review?.provider_name||review?.service||"阅读助手")}{review?.model&&<span> · {review.model}</span>}{preview.remote&&review?.host&&<small>{review.host}</small>}</p>
    <p className="user-request-explanation">{preview.remote?tr("以下内容将交给此服务处理。核对后点击 Send。"):tr("这些内容将在本机处理。")}{translation&&review?.target&&tr` 译为${review.target}。`}</p>
    {review?.requests>1&&<p className="user-request-explanation">{tr`按模型上下文分为 ${review.requests} 次请求，下方逐一列出；只发送这些请求。`}</p>}
    {question&&<div className="user-request-summary">
      <p><strong>{coverageLabel(preview.coverage)}</strong></p>
      <p>{budgetLabel(preview.budget)}</p>
      {review?.billing&&<p>{tr("远程服务按 API 用量计费，以服务实际返回的 token 为准。")}</p>}
      <p className="fineprint">{tr(preview.budget?.method||'')}</p>
      {overBudgetLabel(preview)&&<p className="dictionary-error" role="alert">{overBudgetLabel(preview)}</p>}
    </div>}
    {narrowable&&<ScopeChooser key={JSON.stringify(preview.scope||null)} preview={preview} onRescope={onRescope} busy={busy}/>}
    {question&&<button type="button" className="btn small user-request-expand" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>{expanded?<ChevronDown size={14}/>:<ChevronRight size={14}/>}{expanded?tr("收起发送内容"):tr("展开查看全部发送内容")}</button>}
    {!readable?<p className="dictionary-error">{tr("请重新打开此操作，以显示要处理的完整内容。")}</p>:expanded&&<Sections sections={review.sections} history={preview.history} onHistory={history} busy={busy}/>}
  </div><footer><button className="btn" onClick={onClose}>{tr("取消")}</button><button className="btn primary" disabled={busy||!sendable} onClick={onSend}><Send size={15}/>{busy?tr("正在处理…"):preview.remote?(translation?tr("开始翻译 · Send"):tr("发送 · Send")):tr("在本机运行")}</button></footer></Modal>;
}
