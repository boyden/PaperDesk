// PD-RDR-001 不存在页面体验: a paper address whose paper does not exist (HTTP 404 from GET /papers/{id}). One clear
// title, one line, one primary button back to the library, and a small decorative book page with a wandering bookmark
// in the brand colours. No stack traces, IDs or invented paper. Only a real 404 reaches it: network, 403 and 503
// errors keep their own message and retry, and an existing paper without a PDF keeps its add-PDF page.
import React,{useEffect,useRef} from 'react';
import {tr} from '../shared/i18n';
import './paper-not-found.css';

// True only for "this paper does not exist": the API's machine-readable 404.
export const paperMissing=error=>error?.status===404;

function LostBookmark(){
  return <svg className="paper-not-found-art" viewBox="0 0 160 120" width="160" height="120" aria-hidden="true" focusable="false">
    <path d="M30 22h52a8 8 0 0 1 8 8v70a6 6 0 0 0-6-6H30z" fill="var(--brand-soft)" stroke="var(--brand)" strokeWidth="2" strokeLinejoin="round"/>
    <path d="M90 30a8 8 0 0 1 8-8h32v72H96a6 6 0 0 0-6 6" fill="#fff" stroke="var(--brand)" strokeWidth="2" strokeLinejoin="round"/>
    <path d="M40 40h36M40 52h30M40 64h34M100 40h22M100 52h18M100 64h22" stroke="var(--brand)" strokeOpacity=".35" strokeWidth="2" strokeLinecap="round"/>
    <path className="paper-not-found-bookmark" d="M128 6h14v26l-7-6-7 6z" fill="var(--brand)"/>
    <path d="M118 30c-6 10-2 18-10 26" fill="none" stroke="var(--muted)" strokeWidth="1.6" strokeDasharray="3 4" strokeLinecap="round"/>
    <text x="102" y="86" fontSize="16" fontWeight="600" fill="var(--brand)" fillOpacity=".55">?</text>
  </svg>;
}

export function PaperNotFound({onBack}){
  // Focus moves to the title so keyboard and screen-reader users land on the message, then Tab reaches the button.
  const title=useRef(null);
  useEffect(()=>{title.current?.focus({preventScroll:true});},[]);
  return <section className="paper-not-found" aria-labelledby="paper-not-found-title">
    <LostBookmark/>
    <h1 id="paper-not-found-title" ref={title} tabIndex={-1}>{tr('找不到这篇文献')}</h1>
    <p>{tr('它可能已被删除，或链接有误')}</p>
    <button type="button" className="btn primary" onClick={onBack}>{tr('返回文献库')}</button>
  </section>;
}
