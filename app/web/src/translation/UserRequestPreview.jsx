import {tr} from '../shared/i18n';
import {effortLabel} from '../shared/modelEffort.js';
import React,{useState} from 'react';
import {ChevronDown,ChevronRight,Send} from 'lucide-react';
import {Modal} from '../shared/ui';
import {hasReadableReview} from '../shared/requestPreviewActions';
import {budgetLabel,coverageLabel,isQuestionPreview,overBudgetLabel} from './assistantPreviewModel.js';
import './request-preview.css';

// Reviewed requests that still open this dialog: translations, metadata and figure questions (PD-AI-003, PD-NET-001).
// An ordinary AI question is sent from the input box without it (HOF-20261121-013); its over-budget scope choice is
// reader/AiScopePrompt.jsx.
function Sections({sections}){
  return <div className="user-request-sections">{sections.map((section,index)=><section key={index} className={'user-request-section'+(section.empty?' user-request-empty':'')}>
    <h3>{tr(section.label||"发送内容")}</h3>
    {section.text&&<div className="user-request-text">{section.text}</div>}
    {section.images?.map((image,i)=>/^data:image\/(png|jpeg|webp);base64,/.test(image.src)?<figure key={i}><img src={image.src} alt={image.alt||tr("选中的图片")}/><figcaption>{image.alt||tr("选中的图片")}</figcaption></figure>:<p key={i} className="dictionary-error">{tr("图片无法预览，请重新选择。")}</p>)}
  </section>)}</div>;
}

export function UserRequestPreview({preview,onSend,onClose,busy=false}){
  const review=preview.review,readable=hasReadableReview(preview),translation=preview.engine==='translation'||preview.mode?.startsWith('translate');
  const question=isQuestionPreview(preview),[expanded,setExpanded]=useState(!question),sendable=!!preview.token&&readable;
  const title=translation?tr("翻译这些内容"):tr("向 AI 提问");
  return <Modal title={title} onClose={onClose} wide><div className="user-request-preview">
    <p className="user-request-service">{tr(review?.provider_name||review?.service||"阅读助手")}{review?.model&&<span> · {review.model}</span>}{review?.effort&&<span> · {effortLabel(review.effort)}</span>}{preview.remote&&review?.host&&<small>{review.host}</small>}</p>
    <p className="user-request-explanation">{preview.remote?tr("以下内容将交给此服务处理。核对后点击 Send。"):tr("这些内容将在本机处理。")}{translation&&review?.target&&tr` 译为${review.target}。`}</p>
    {review?.requests>1&&<p className="user-request-explanation">{preview.engine==='ai'?tr`按模型上下文分为 ${review.requests} 次请求，下方逐一列出；只发送这些请求。`:tr`按段发送 ${review.requests} 次，下方逐一列出；只发送这些内容。`}</p>}
    {question&&<div className="user-request-summary">
      <p><strong>{coverageLabel(preview.coverage)}</strong></p>
      <p>{budgetLabel(preview.budget)}</p>
      {review?.billing&&<p>{tr("远程服务按 API 用量计费，以服务实际返回的 token 为准。")}</p>}
      <p className="fineprint">{tr(preview.budget?.method||'')}</p>
      {overBudgetLabel(preview)&&<p className="dictionary-error" role="alert">{overBudgetLabel(preview)}</p>}
    </div>}
    {question&&<button type="button" className="btn small user-request-expand" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>{expanded?<ChevronDown size={14}/>:<ChevronRight size={14}/>}{expanded?tr("收起发送内容"):tr("展开查看全部发送内容")}</button>}
    {!readable?<p className="dictionary-error">{tr("请重新打开此操作，以显示要处理的完整内容。")}</p>:expanded&&<Sections sections={review.sections}/>}
  </div><footer><button className="btn" onClick={onClose}>{tr("取消")}</button><button className="btn primary" disabled={busy||!sendable} onClick={onSend}><Send size={15}/>{busy?tr("正在处理…"):preview.remote?(translation?tr("开始翻译 · Send"):tr("发送 · Send")):tr("在本机运行")}</button></footer></Modal>;
}
