// PD-AI-001 压缩失败与边界 (HOF-20261121-013 r1, HOF-20261122-003): only when not even automatic compaction fits the
// chosen model (or it failed), the input box shows one short line and a choice of outline chapters (when the PDF has
// them) or a page range, then the user sends again. No window, estimate formula or full content is shown; nothing is cut silently or sent by itself.
import React,{useEffect,useRef,useState} from 'react';
import {Send} from 'lucide-react';
import {tr} from '../shared/i18n';
import {scopeEstimate} from '../translation/assistantPreviewModel.js';

/** The starting choice: the scope the over-budget preview was made for when it was already narrowed, else pages 1..n
 *  where n is the most leading pages the estimate fits (at least page 1). */
export function initialScope(preview){
  if(preview?.scope?.kind==='pages'||preview?.scope?.kind==='chapters')return preview.scope;
  const total=preview?.total_pages||0,available=preview?.budget?.available||0,tokens=new Map((preview?.page_tokens||[]).map(p=>[p.page,p.tokens]));
  let to=0,sum=0;
  while(to<total&&sum+(tokens.get(to+1)||0)<=available){sum+=tokens.get(to+1)||0;to++;}
  return {kind:'pages',from:1,to:Math.max(1,Math.min(total,to))};
}

/** One concise line naming the problem: why not even automatic compaction fits (HOF-20261122-003), else the full
 *  text (or the asked range) does not fit this model. */
export function overCapacityLine(preview){
  if(preview?.has_image)return tr('图表与该页文字超出当前模型容量，请缩小截图或选择容量更大的视觉模型。');
  if(preview?.compaction_error)return tr(preview.compaction_error);
  return preview?.coverage?.kind==='full'?tr('全文超出当前模型的容量，请选择章节或页码范围后发送。'):tr('所选范围超出当前模型的容量，请选择章节或页码范围后发送。');
}

export function AiScopePrompt({preview,onSend,onCancel,busy=false}){
  const total=preview.total_pages||0,chapters=preview.chapters||[];
  const [scope,setScope]=useState(()=>initialScope(preview)),estimate=scopeEstimate(preview,scope);
  const first=useRef(null);
  useEffect(()=>{first.current?.focus({preventScroll:true});},[]);
  const setRange=(key,value)=>setScope(current=>({kind:'pages',from:current.kind==='pages'?current.from:1,to:current.kind==='pages'?current.to:total,[key]:Number(value)}));
  const toggleChapter=index=>setScope(current=>{const list=current.kind==='chapters'?current.chapters:[];return {kind:'chapters',chapters:list.includes(index)?list.filter(i=>i!==index):[...list,index].sort((a,b)=>a-b)};});
  const send=()=>{if(!busy&&estimate.pages.length)onSend(scope);};
  return <section className="ai-scope-prompt" role="group" aria-label={tr('选择发送范围')} onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();onCancel();}}}>
    <p role="alert">{overCapacityLine(preview)}</p>
    {chapters.length>0&&<div className="ai-scope-chapters" role="group" aria-label={tr('目录章节')}>{chapters.map((c,i)=><label key={c.index}><input ref={i===0?first:undefined} type="checkbox" checked={scope.kind==='chapters'&&scope.chapters.includes(c.index)} onChange={()=>toggleChapter(c.index)}/><span>{c.title}</span><small>{tr`第 ${c.start}–${c.end} 页`}</small></label>)}</div>}
    <div className="ai-scope-range"><label>{tr('页码')} <input ref={chapters.length?undefined:first} type="number" min="1" max={total} value={scope.kind==='pages'?scope.from:''} onChange={e=>setRange('from',e.target.value)} aria-label={tr('起始页')}/></label>
      <label>{tr('至')} <input type="number" min="1" max={total} value={scope.kind==='pages'?scope.to:''} onChange={e=>setRange('to',e.target.value)} aria-label={tr('结束页')}/></label>
      <span>{estimate.pages.length?tr`将发送 ${estimate.pages.length}/${total} 页`+(estimate.fits?'':tr('，可能仍超出')):tr('请选择有效的页码范围或章节')}</span></div>
    <div className="ai-scope-actions"><button type="button" className="btn small" onClick={onCancel}>{tr('取消')}</button><button type="button" className="btn small primary" disabled={busy||!estimate.pages.length} onClick={send}><Send size={13}/>{tr('按此范围发送')}</button></div>
  </section>;
}
