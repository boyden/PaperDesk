// Source quotes of a reader note card (PD-NTE-004). Long quotes preview three lines with an explicit expand/collapse
// button (aria-expanded, keyboard reachable, never hover-only). Expanding is presentation only: no write, no PDF jump.
import React,{useId,useLayoutEffect,useRef,useState} from 'react';
import {ChevronDown,ChevronUp} from 'lucide-react';
import {tr} from '../shared/i18n';

export const QUOTE_PREVIEW_LINES=3;
// First-render estimate (about three lines of the 11 px quote in a narrow panel). In the browser the real clamp is
// measured before paint and re-measured on width changes, so the toggle appears exactly when text is cut off.
export const QUOTE_PREVIEW_CHARS=120;
export function quoteNeedsToggle(segments){
  const text=segments.map(segment=>segment.quote||'').join('\n');
  return text.length>QUOTE_PREVIEW_CHARS||text.split('\n').length>QUOTE_PREVIEW_LINES;
}

export function NoteQuotes({segments,onLocate}){
  const id=useId(),box=useRef(null);
  const [expanded,setExpanded]=useState(false),[overflow,setOverflow]=useState(()=>quoteNeedsToggle(segments));
  const text=segments.map(segment=>segment.quote).join('\n');
  useLayoutEffect(()=>{
    const node=box.current;if(!node||expanded)return;
    const measure=()=>setOverflow([...node.querySelectorAll('blockquote')].some(quote=>quote.scrollHeight>quote.clientHeight+1));
    measure();
    if(typeof ResizeObserver!=='function')return;
    const observer=new ResizeObserver(measure);observer.observe(node);return()=>observer.disconnect();
  },[text,expanded]);
  return <>
    <div ref={box} id={id} className={'note-quotes'+(expanded?' expanded':'')}>
      {segments.map((segment,index)=><blockquote key={index} onClick={()=>{if(segment.page>0&&onLocate)onLocate(segment);}}>{segments.length>1&&<small>{tr("第 ")}{segment.page}{tr(" 页 · ")}</small>}{segment.quote}</blockquote>)}
    </div>
    {(overflow||expanded)&&<button type="button" className="note-quote-toggle" aria-expanded={expanded} aria-controls={id} onClick={()=>setExpanded(value=>!value)}>{expanded?<ChevronUp size={12} aria-hidden="true"/>:<ChevronDown size={12} aria-hidden="true"/>}{tr(expanded?'收起原文':'展开原文')}</button>}
  </>;
}
