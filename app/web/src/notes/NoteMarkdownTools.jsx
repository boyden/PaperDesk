import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {Bold,Italic,List,Link,MoreHorizontal,Heading,Quote,Code,Table,FunctionSquare,Image,X} from 'lucide-react';
import {tr} from '../shared/i18n';
import './note-markdown.css';

export const NOTE_FORMATS=[['bold','粗体','Cmd/Ctrl+B',Bold],['italic','斜体','Cmd/Ctrl+I',Italic],['list','列表','',List],['link','链接','Cmd/Ctrl+K',Link]];
const moreFormats=[['list','列表',List],['link','链接',Link],['heading','标题',Heading],['quote','引用',Quote],['code','代码块',Code],['table','表格',Table],['formula','公式',FunctionSquare],['block-formula','块公式',FunctionSquare]];
/** The textarea selection belongs to the parent, even while link inputs focus. */
// onImage (QA A27): 插入图片 is one more icon in the row; it opens the local file picker (PNG/JPEG/WebP, PD-NTE-006).
export function NoteMarkdownTools({disabled,onFormat,onLink,onCancelLink,linkDraft,onLinkDraft,linkError,escapeRef,onImage}){
  const [more,setMore]=useState(false),moreButton=useRef(null),root=useRef(null),imageInput=useRef(null);
  useEffect(()=>{if(!more)return;const close=event=>{if(!root.current?.contains(event.target))setMore(false);};document.addEventListener('pointerdown',close,true);return()=>document.removeEventListener('pointerdown',close,true);},[more]);
  useLayoutEffect(()=>{if(!escapeRef)return;const escape=()=>{if(linkDraft){onCancelLink();return true;}if(more){setMore(false);moreButton.current?.focus({preventScroll:true});return true;}return false;};escapeRef.current=escape;return()=>{if(escapeRef.current===escape)escapeRef.current=null;};},[more,linkDraft,onCancelLink,escapeRef]);
  const run=action=>{setMore(false);if(action==='link')onLink();else onFormat(action);};
  const label=(name,shortcut)=>tr(name)+(shortcut?' · '+shortcut:'');
  return <div className="note-markdown-tools" ref={root} onKeyDown={event=>{if(event.key!=='Escape'||event.isComposing)return;if(linkDraft){event.preventDefault();event.stopPropagation();onCancelLink();}else if(more){event.preventDefault();event.stopPropagation();setMore(false);moreButton.current?.focus({preventScroll:true});}}}>
    <div className="note-markdown-row" role="toolbar" aria-label={tr('笔记格式')}>
      {NOTE_FORMATS.map(([action,name,shortcut,Icon])=><button type="button" key={action} disabled={disabled} title={label(name,shortcut)} aria-label={label(name,shortcut)} onPointerDown={event=>event.preventDefault()} onClick={()=>run(action)}><Icon size={16}/><span className="note-format-hint">{label(name,shortcut)}</span></button>)}
      {onImage&&<button type="button" className="note-format-image" disabled={disabled} title={tr('插入图片')} aria-label={tr('插入图片')} onPointerDown={event=>event.preventDefault()} onClick={()=>{setMore(false);imageInput.current?.click();}}><Image size={16}/><span className="note-format-hint">{tr('插入图片')}</span></button>}
      <button type="button" ref={moreButton} disabled={disabled} aria-expanded={more} aria-label={tr('更多格式')} title={tr('更多格式')} onPointerDown={event=>event.preventDefault()} onClick={()=>setMore(value=>!value)}><MoreHorizontal size={16}/><span className="note-format-hint">{tr('更多格式')}</span></button>
    </div>
    {onImage&&<input ref={imageInput} className="hidden" tabIndex={-1} aria-hidden="true" disabled={disabled} type="file" accept="image/png,image/jpeg,image/webp" onChange={onImage}/>}
    {more&&<div className="note-format-more" role="group" aria-label={tr('更多格式')}>{moreFormats.map(([action,name,Icon])=><button type="button" key={action} className={['list','link'].includes(action)?'note-format-overflow':undefined} disabled={disabled} onPointerDown={event=>event.preventDefault()} onClick={()=>run(action)}><Icon size={16}/>{tr(name)}</button>)}</div>}
    {linkDraft&&<div className="note-format-link" role="group" aria-label={tr('插入链接')}><header><strong>{tr('插入链接')}</strong><button type="button" aria-label={tr('取消')} disabled={disabled} onClick={onCancelLink}><X size={16}/></button></header><label>{tr('显示文字')}<input autoFocus value={linkDraft.label} disabled={disabled} onChange={event=>onLinkDraft({...linkDraft,label:event.target.value})}/></label><label>{tr('链接地址')}<input value={linkDraft.url} disabled={disabled} onChange={event=>onLinkDraft({...linkDraft,url:event.target.value})}/></label>{linkError&&<p role="alert">{linkError}</p>}<footer><button type="button" className="btn small" disabled={disabled} onClick={onCancelLink}>{tr('取消')}</button><button type="button" className="btn small primary" disabled={disabled} onClick={()=>onFormat('link',linkDraft)}>{tr('插入链接')}</button></footer></div>}
  </div>;
}
