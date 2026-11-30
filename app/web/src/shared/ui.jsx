import {tr,localizeLabels} from './i18n';
import React, {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {focusReturnTarget,tabbables,trapTabIndex} from './focusModel.js';
import {X,BookOpen} from 'lucide-react';
import {marked} from 'marked';
import DOMPurify from 'dompurify';
import katex from 'katex';
import {apiErrorMessage} from './apiErrorMessage';
export const statusNames = localizeLabels({ unread: '未读', reading: '阅读中', done: '已读' });
export const kindNames = localizeLabels({ summary: '总结', excerpt: '摘录', vocabulary: '单词 / 短语', highlight: '高亮', screenshot: '截图', drawing: '绘图', text: '文字标注' });
export async function api(path, options = {}) {
  const r = await fetch('/api' + path, { ...options, headers: options.body instanceof FormData ? {} : { 'Content-Type': 'application/json', ...options.headers } });
  if (!r.ok) { let e; try { e = await r.json(); } catch { e = {}; } const rawMessage = typeof e?.detail === 'string' && e.detail.trim() ? e.detail : `请求失败 (${r.status})`; const error = new Error(apiErrorMessage(rawMessage)); error.rawMessage = rawMessage; error.status = r.status; throw error; }
  return r.json();
}
export const json = (body, method = 'POST') => ({ method, body: JSON.stringify(body) });
export const Icon = ({ icon: C, size = 18, ...props }) => <C size={size} strokeWidth={1.7} {...props} />;
export function Markdown({ text = '' }) {
  const formulas = [];
  let t = text.replace(/\$\$([\s\S]+?)\$\$|\$([^$\n]+)\$/g, (_, block, inline) => {
    const key = `PAPERDESKMATH${formulas.length}END`;
    formulas.push(katex.renderToString(block || inline, { displayMode: !!block, throwOnError: false, trust: false }));
    return key;
  });
  let rendered = marked.parse(t, { breaks: true });
  formulas.forEach((f, i) => { rendered = rendered.replace(`PAPERDESKMATH${i}END`, f); });
  return <div className="markdown" dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(rendered, { FORBID_TAGS: ['iframe', 'form', 'input', 'button'], FORBID_ATTR: ['srcset'] }) }} />;
}
// Every dialog renders at the top of the page (a portal on <body>), so one opened from a drawer that then closes stays
// visible and usable (PD-QLT-002). Focus moves into it, Tab stays inside, and closing returns focus to the control
// that had it when the dialog opened, captured before any autoFocus child takes it.
export function Modal({ title, children, onClose, wide = false }) {
  const dialog=useRef(null),close=useRef(onClose),opener=useRef(undefined);close.current=onClose;
  if(opener.current===undefined)opener.current=typeof document==='undefined'?null:document.activeElement;
  useLayoutEffect(()=>{
    const previous=opener.current,element=dialog.current,items=tabbables(element);
    if(!element.contains(document.activeElement)){const initial=items.find(node=>node.matches('input:not([type=file]),textarea,select'))||items[0]||element;initial.focus({preventScroll:true});}
    const escape=event=>{
      if(event.key!=='Escape'||event.defaultPrevented||event.isComposing||event.keyCode===229||event.target.closest('select'))return;
      const modals=[...document.querySelectorAll('[role=dialog][aria-modal=true]')];if(modals.at(-1)!==element)return;
      event.preventDefault();event.stopImmediatePropagation();close.current();
    };
    document.addEventListener('keydown',escape);
    return()=>{document.removeEventListener('keydown',escape);if(element.contains(document.activeElement)||document.activeElement===document.body)focusReturnTarget([previous])?.focus({preventScroll:true});};
  },[]);
  function keys(event){
    if(event.key!=='Tab'||event.isComposing||event.defaultPrevented)return;const items=tabbables(dialog.current);
    if(!items.length){event.preventDefault();dialog.current.focus();return;}
    const next=trapTabIndex(items.length,items.indexOf(document.activeElement),event.shiftKey);
    if(next>=0){event.preventDefault();items[next].focus();}
  }
  const body=<div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}><section ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className={'modal ' + (wide ? 'wide' : '')} onKeyDown={keys}><header><h2>{title}</h2><button type="button" className="icon-btn" onClick={onClose} aria-label={tr("关闭")}><X size={20} /></button></header>{children}</section></div>;
  // Server rendering (tests) has no document: render in place.
  return typeof document==='undefined'?body:createPortal(body,document.body);
}
export function Empty({ icon: C = BookOpen, title, text, children }) { return <div className="empty"><div className="empty-icon"><C size={30} strokeWidth={1.2} /></div><h3>{title}</h3><p>{text}</p>{children}</div>; }
// Side-panel empty state (QA A17): one grey line and its next step(s), sized for a 280–480 px panel.
export function SideEmpty({ text, children }) { return <div className="side-empty" role="status"><p>{text}</p>{children&&<div className="side-empty-actions">{children}</div>}</div>; }

export const cropURL = (id,page,r)=>`/api/papers/${id}/crop?page=${page}&x=${r[0]}&y=${r[1]}&w=${r[2]}&h=${r[3]}`;
