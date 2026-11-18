import React,{useEffect,useId,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {tr} from './i18n';
import {Modal} from './ui';
import {TAKEAWAY_LIMIT,takeawayLength,takeawayFirstLine} from './takeaway';

export function TakeawayField({value='',onChange}){
  const id=useId(),input=useRef(null),length=takeawayLength(value),over=length>TAKEAWAY_LIMIT;
  const message=tr('阅读要点最多 1000 个字符，请缩短后保存；原内容未修改');
  useEffect(()=>{input.current?.setCustomValidity(over?message:'');},[over,message]);
  return <label className="field">{tr('一句话结论 / 我为什么读它')}<textarea ref={input} value={value} rows={3} aria-describedby={id} aria-invalid={over} onChange={e=>{e.currentTarget.setCustomValidity(takeawayLength(e.target.value)>TAKEAWAY_LIMIT?message:'');onChange(e.target.value);}}/><small id={id} className={over?'text-danger':'fineprint'} role={over?'alert':undefined}>{length} / {TAKEAWAY_LIMIT}{over?' · '+message:''}</small></label>;
}

export function TakeawayPreview({value,compact=false}){
  const [open,setOpen]=useState(false);
  if(!value)return null;
  return <><button type="button" className={'paper-takeaway takeaway-preview'+(compact?' compact':'')} title={value} aria-label={tr('查看完整阅读要点：')+value} onClick={e=>{e.stopPropagation();setOpen(true);}}>{compact?takeawayFirstLine(value):value}</button>{open&&createPortal(<Modal title={tr('阅读要点')} onClose={()=>setOpen(false)}><p className="takeaway-full">{value}</p></Modal>,document.body)}</>;
}
