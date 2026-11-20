// Tags and colour on one compact row under the note body (PD-NTE-006). The tag text stays the editor's existing
// comma-separated draft field (same parsing, saving and "deleted tags never come back from the body" rules); the row
// only shows it as chips with an add/edit entry. Colour keeps every existing value and shows dot + name, never colour
// alone. Escape or an outside click collapses an open editor without dropping what was typed.
import React,{useEffect,useRef,useState} from 'react';
import {Check,ChevronDown,Plus,X} from 'lucide-react';
import {tr} from '../shared/i18n';
import {markColors} from '../shared/annotationColors.js';
import {NOTE_COLORS,parseNoteTags} from './noteEditorModel';
import './note-meta.css';

const COLOR_NAMES={yellow:'黄色',blue:'蓝色',pink:'粉色',purple:'紫色',orange:'橙色'};

export function NoteMetaRow({tags,color,suggestions=[],disabled=false,onTags,onColor,escapeRef}){
  const [open,setOpen]=useState(''),root=useRef(null),input=useRef(null),colorButton=useRef(null);
  const list=parseNoteTags(tags);
  function close(restore){const was=open;setOpen('');if(restore&&was==='color')colorButton.current?.focus({preventScroll:true});}
  // The editor's own Escape handler asks this row first, so Escape closes the open control, not the whole editor.
  if(escapeRef)escapeRef.current=()=>{if(!open)return false;close(true);return true;};
  useEffect(()=>()=>{if(escapeRef)escapeRef.current=null;},[escapeRef]);
  useEffect(()=>{if(!open)return;const outside=event=>{if(!root.current?.contains(event.target))setOpen('');};document.addEventListener('pointerdown',outside,true);return()=>document.removeEventListener('pointerdown',outside,true);},[open]);
  useEffect(()=>{if(open==='tags')input.current?.focus({preventScroll:true});},[open]);
  const remove=tag=>onTags(list.filter(value=>value!==tag).join(', '));
  const add=tag=>onTags([...list,tag].join(', '));
  const swatch=key=><i className="note-color-dot" style={{background:markColors[key]}} aria-hidden="true"/>;
  return <div ref={root} className="note-meta-row" data-note-popover-open={open?'true':undefined}>
    <div className="note-meta-tags" role="group" aria-label={tr('独立标签')}>
      {list.map(tag=><span className="note-tag-chip" key={tag}><button type="button" className="note-tag-name" disabled={disabled} title={tr('编辑标签')} onClick={()=>setOpen('tags')}>#{tag}</button><button type="button" className="note-tag-remove" disabled={disabled} aria-label={tr`移除标签 ${tag}`} onClick={()=>remove(tag)}><X size={11}/></button></span>)}
      <button type="button" className="note-meta-add" disabled={disabled} aria-label={list.length?tr('添加标签'):undefined} aria-expanded={open==='tags'} onClick={()=>setOpen(value=>value==='tags'?'':'tags')}><Plus size={12}/>{!list.length&&tr('标签')}</button>
    </div>
    <div className="note-meta-color">
      <button ref={colorButton} type="button" className="note-color-current" disabled={disabled} aria-haspopup="listbox" aria-expanded={open==='color'} aria-label={tr`笔记颜色：${tr(COLOR_NAMES[color]||color)}`} onClick={()=>setOpen(value=>value==='color'?'':'color')}>{swatch(color)}<span>{tr(COLOR_NAMES[color]||color)}</span><ChevronDown size={12}/></button>
      {open==='color'&&<div className="note-color-options" role="listbox" aria-label={tr('笔记颜色')}>{NOTE_COLORS.map(key=><button key={key} type="button" role="option" aria-selected={key===color} className={key===color?'selected':''} onClick={()=>{onColor(key);close(true);}}>{swatch(key)}<span>{tr(COLOR_NAMES[key])}</span>{key===color&&<Check size={12}/>}</button>)}</div>}
    </div>
    {open==='tags'&&<div className="note-tag-editor">
      <label className="field">{tr('独立标签')}<input ref={input} value={tags} disabled={disabled} onChange={event=>onTags(event.target.value)} onKeyDown={event=>{if(event.key==='Enter'&&!event.isComposing){event.preventDefault();setOpen('');}}} placeholder={tr('标签用逗号分隔；删除后不会从正文自动加回')}/></label>
      {suggestions.length>0&&<div className="tag-list" aria-label={tr('正文标签建议')}>{suggestions.map(tag=><button type="button" className="tag" key={tag} disabled={disabled} onClick={()=>add(tag)}>{tr`添加建议 ${tag}`}</button>)}</div>}
      <button type="button" className="btn small" onClick={()=>setOpen('')}>{tr('完成')}</button>
    </div>}
  </div>;
}
