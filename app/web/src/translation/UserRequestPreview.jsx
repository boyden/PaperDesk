import {tr} from '../shared/i18n';
import React from 'react';
import {Send} from 'lucide-react';
import {Modal} from '../shared/ui';
import {hasReadableReview} from '../shared/requestPreviewActions';
import './request-preview.css';

export function UserRequestPreview({preview,onSend,onClose,busy=false}){
  const review=preview.review,readable=hasReadableReview(preview),translation=preview.engine==='translation'||preview.mode?.startsWith('translate');
  const title=translation?tr("翻译这些内容"):tr("向 AI 提问");
  return <Modal title={title} onClose={onClose} wide><div className="user-request-preview">
    <p className="user-request-service">{tr(review?.service||"阅读助手")}{review?.model&&<span> · {review.model}</span>}{preview.remote&&review?.host&&<small>{review.host}</small>}</p>
    <p className="user-request-explanation">{preview.remote?tr("以下内容将交给此服务处理。核对后点击 Send。"):tr("这些内容将在本机处理。")}{translation&&review?.target&&tr` 译为${review.target}。`}</p>
    {review?.requests>1&&<p className="user-request-explanation">{tr`按模型上下文分为 ${review.requests} 次请求，下方逐一列出；只发送这些请求。`}</p>}
    {!readable?<p className="dictionary-error">{tr("请重新打开此操作，以显示要处理的完整内容。")}</p>:<div className="user-request-sections">{review.sections.map((section,index)=><section key={index} className="user-request-section"><h3>{section.label||tr("发送内容")}</h3>{section.text&&<div className="user-request-text">{section.text}</div>}{section.images?.map((image,i)=>/^data:image\/(png|jpeg|webp);base64,/.test(image.src)?<figure key={i}><img src={image.src} alt={image.alt||tr("选中的图片")}/><figcaption>{image.alt||tr("选中的图片")}</figcaption></figure>:<p key={i} className="dictionary-error">{tr("图片无法预览，请重新选择。")}</p>)}</section>)}</div>}
  </div><footer><button className="btn" onClick={onClose}>{tr("取消")}</button><button className="btn primary" disabled={busy||!readable} onClick={onSend}><Send size={15}/>{busy?tr("正在处理…"):preview.remote?(translation?tr("开始翻译 · Send"):tr("发送 · Send")):tr("在本机运行")}</button></footer></Modal>;
}
