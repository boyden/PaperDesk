import {tr,localizeLabels} from './i18n';
import React, {useEffect,useRef,useState} from 'react';
import {X,BookOpen} from 'lucide-react';
import {marked} from 'marked';
import DOMPurify from 'dompurify';
import katex from 'katex';
export const statusNames = localizeLabels({ unread: '未读', reading: '阅读中', done: '已读' });
export const kindNames = localizeLabels({ summary: '总结', excerpt: '摘录', vocabulary: '单词 / 短语', highlight: '高亮', screenshot: '截图', drawing: '绘图', text: '文字标注' });
export async function api(path, options = {}) {
  const r = await fetch('/api' + path, { ...options, headers: options.body instanceof FormData ? {} : { 'Content-Type': 'application/json', ...options.headers } });
  if (!r.ok) { let e; try { e = await r.json(); } catch { e = {}; } throw new Error(typeof e.detail === 'string' ? e.detail : tr`请求失败 (${r.status})`); }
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
export function Modal({ title, children, onClose, wide = false }) {
  useEffect(() => { const fn = e => { if (e.key === 'Escape') onClose(); }; document.addEventListener('keydown', fn); return () => document.removeEventListener('keydown', fn); }, [onClose]);
  return <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}><section role="dialog" aria-modal="true" aria-label={title} className={'modal ' + (wide ? 'wide' : '')}><header><h2>{title}</h2><button className="icon-btn" onClick={onClose} aria-label={tr("关闭")}><X size={20} /></button></header>{children}</section></div>;
}
export function Empty({ icon: C = BookOpen, title, text, children }) { return <div className="empty"><div className="empty-icon"><C size={30} strokeWidth={1.2} /></div><h3>{title}</h3><p>{text}</p>{children}</div>; }

export const cropURL = (id,page,r)=>`/api/papers/${id}/crop?page=${page}&x=${r[0]}&y=${r[1]}&w=${r[2]}&h=${r[3]}`;
