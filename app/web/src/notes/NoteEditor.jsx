import {apiErrorMessage} from '../shared/apiErrorMessage';
import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {Check,Image,LoaderCircle,Move,X} from 'lucide-react';
import {Markdown,kindNames,cropURL} from '../shared/ui';
import {tr} from '../shared/i18n';
import {NOTE_COLORS,canMoveNotePage,noteEditorDraft,noteEditorDirty,noteEditorValues,suggestedNoteTags,parseNoteTags,createNoteEditorSaver} from './noteEditorModel';
import {NoteMarkdownTools} from './NoteMarkdownTools';
import {formatNoteMarkdown,markdownShortcut} from './noteMarkdown';

// Shared by paper notes, all-notes cards and saved query results. The caller
// supplies the existing POST/PATCH write; this editor never changes provenance.
export function NoteEditor({note,pages=0,paperId,title,onSave,onClose,guardRef}){
  const original=useRef(JSON.parse(JSON.stringify(note||{}))),root=useRef(null),drag=useRef(null),leaveAction=useRef(null),saver=useRef(createNoteEditorSaver()),saving=useRef(false);
  const [draft,setDraft]=useState(()=>noteEditorDraft(original.current)),[preview,setPreview]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[confirm,setConfirm]=useState(false),[offset,setOffset]=useState({x:0,y:0});
  const [linkDraft,setLinkDraft]=useState(null),[linkError,setLinkError]=useState('');
  const textarea=useRef(null),textSelection=useRef({start:0,end:0}),pendingSelection=useRef(null),formatEscape=useRef(null);
  const callbacks=useRef({onSave,onClose});callbacks.current={onSave,onClose};
  const source=original.current,dirty=noteEditorDirty(source,draft),guard=useRef(null);
  const close=()=>guard.current(()=>callbacks.current.onClose());
  guard.current=action=>{if(saving.current)return false;if(dirty){leaveAction.current=action;setConfirm(true);return false;}callbacks.current.onClose();action();return true;};
  useLayoutEffect(()=>{if(!guardRef)return;const value=action=>guard.current(action);guardRef.current=value;return()=>{if(guardRef.current===value)guardRef.current=null;};},[guardRef]);
  useEffect(()=>{
    const escape=event=>{if(event.key!=='Escape'||event.isComposing||event.defaultPrevented)return;if(event.target?.closest?.('select'))return;if(!root.current?.contains(event.target)&&document.querySelector('[data-note-popover-open="true"]'))return;event.preventDefault();event.stopImmediatePropagation();if(formatEscape.current?.())return;if(drag.current){setOffset(drag.current.offset);drag.current=null;}else if(confirm){setConfirm(false);leaveAction.current=null;}else close();};
    document.addEventListener('keydown',escape,true);return()=>document.removeEventListener('keydown',escape,true);
  },[dirty,confirm]);
  useEffect(()=>{if(!dirty)return;const warn=event=>{event.preventDefault();event.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[dirty]);
  function field(key,value){setDraft(current=>({...current,[key]:value}));setError('');}
  function rememberSelection(){if(textarea.current)textSelection.current={start:textarea.current.selectionStart,end:textarea.current.selectionEnd};}
  function restoreTextSelection(range=textSelection.current){textarea.current?.focus({preventScroll:true});textarea.current?.setSelectionRange(range.start,range.end);}
  useLayoutEffect(()=>{if(pendingSelection.current){const range=pendingSelection.current;pendingSelection.current=null;restoreTextSelection(range);}},[draft.content]);
  function startLink(){setLinkError('');setLinkDraft({label:draft.content.slice(textSelection.current.start,textSelection.current.end),url:''});}
  function cancelLink(){setLinkDraft(null);setLinkError('');restoreTextSelection();}
  function format(action,link){
    if(busy||preview)return;
    try{const result=formatNoteMarkdown(draft.content,textSelection.current.start,textSelection.current.end,action,link);textSelection.current={start:result.start,end:result.end};pendingSelection.current=textSelection.current;field('content',result.text);setLinkDraft(null);setLinkError('');if(result.text===draft.content){pendingSelection.current=null;restoreTextSelection();}}
    catch(reason){setLinkError(tr(reason.message));}
  }
  async function save(leaving=false){
    if(saving.current)return;
    let values;try{values=noteEditorValues(source,draft,pages);}catch(e){setError(apiErrorMessage(e.message));return;}
    saving.current=true;setBusy(true);setError('');
    try{await saver.current.save(values,source,(body,record)=>callbacks.current.onSave(body,record));const next=leaving?leaveAction.current:null;leaveAction.current=null;callbacks.current.onClose();next?.();}
    catch(e){setError(apiErrorMessage(e.message)||tr('保存失败，草稿已保留。'));}
    finally{saving.current=false;setBusy(false);}
  }
  function addImage(event){
    const file=event.target.files?.[0];event.target.value='';if(!file)return;
    if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>1000000){setError(tr('请选择不超过1MB的PNG、JPEG或WebP图片。'));return;}
    const reader=new FileReader();reader.onload=()=>{setDraft(current=>({...current,content:current.content+'\n\n![本地插图]('+reader.result+')\n'}));setPreview(false);};reader.onerror=()=>setError(tr('图片读取失败，原笔记仍保留。'));reader.readAsDataURL(file);
  }
  const segments=source.segments?.length?source.segments:[{page:source.page,quote:source.quote,rects:source.rects||[]}];
  const suggestions=source.id?[]:suggestedNoteTags(draft.content).filter(tag=>!parseNoteTags(draft.tags).some(value=>value.toLocaleLowerCase()===tag.toLocaleLowerCase()));
  const move=event=>{const value=drag.current;if(!value||value.pointer!==event.pointerId)return;event.preventDefault();const rect=root.current.getBoundingClientRect();setOffset({x:Math.max(value.offset.x+12-value.rect.left,Math.min(value.offset.x+window.innerWidth-12-value.rect.right,value.offset.x+event.clientX-value.x)),y:Math.max(value.offset.y+12-value.rect.top,Math.min(value.offset.y+window.innerHeight-12-Math.min(rect.height,window.innerHeight-24)-value.rect.top,value.offset.y+event.clientY-value.y))});};
  return <section ref={root} role="dialog" aria-label={title||tr(source.id?'编辑笔记':'新建阅读笔记')} className="floating-editor modal note-object-editor" style={{transform:`translate(${offset.x}px,${offset.y}px)`}}>
    <header onPointerDown={event=>{if(event.button!==0||event.target.closest('button,input,select,textarea,a'))return;event.preventDefault();drag.current={pointer:event.pointerId,x:event.clientX,y:event.clientY,offset,rect:root.current.getBoundingClientRect()};event.currentTarget.setPointerCapture(event.pointerId);}} onPointerMove={move} onPointerUp={()=>{drag.current=null;}} onPointerCancel={()=>{if(drag.current)setOffset(drag.current.offset);drag.current=null;}}><h2><Move size={16}/>{title||tr(source.id?'编辑笔记':'新建阅读笔记')}</h2><button type="button" disabled={busy} className="icon-btn" onClick={close} aria-label={tr('关闭笔记编辑器')}><X size={18}/></button></header>
    <div className="note-compose-tabs">
      {!source.id&&!['drawing','text','highlight','screenshot'].includes(source.kind)&&<select aria-label={tr('笔记类型')} value={draft.kind} disabled={busy||Number(draft.page)===0} onChange={event=>field('kind',event.target.value)}>{['summary','excerpt','vocabulary'].map(kind=><option key={kind} value={kind}>{kindNames[kind]}</option>)}</select>}
      {canMoveNotePage(source)&&Number.isSafeInteger(pages)&&pages>0?<label className="free-note-page">{tr('归属页')}<input type="number" min={1} max={pages} value={draft.page} disabled={busy} onChange={event=>field('page',event.target.value)} aria-label={tr('自由笔记页码')}/></label>:<span>{source.page>0?tr`来源第 ${source.page} 页`:tr('来源页码未知')}</span>}
      <button type="button" className="btn small" disabled={busy} onClick={()=>{setLinkDraft(null);setPreview(value=>!value);}}>{tr(preview?'继续编辑':'预览')}</button>
    </div>
    {segments.some(segment=>segment.quote)&&<div className="compose-quote" aria-label={tr('只读来源原文')}>{segments.filter(segment=>segment.quote).map((segment,index)=><blockquote key={index}><small>{segment.page>0?tr`第 ${segment.page} 页`:tr('来源页码未知')}</small><p>{segment.quote}</p></blockquote>)}</div>}
    {source.kind==='screenshot'&&source.rects?.[0]&&(source.paper_id||paperId)&&source.page>0&&<img className="compose-crop" src={cropURL(source.paper_id||paperId,source.page,source.rects[0])} alt={tr('所选截图')}/>}
    {!preview&&<NoteMarkdownTools disabled={busy} onFormat={format} onLink={startLink} onCancelLink={cancelLink} linkDraft={linkDraft} onLinkDraft={setLinkDraft} linkError={linkError} escapeRef={formatEscape}/>}
    <label className="field">{tr('个人正文')}{preview?<div className="note-preview"><Markdown text={draft.content}/></div>:<textarea ref={textarea} autoFocus className="note-editor" value={draft.content} disabled={busy} onSelect={rememberSelection} onBlur={rememberSelection} onKeyDown={event=>{const action=markdownShortcut(event);if(!action)return;event.preventDefault();event.stopPropagation();rememberSelection();if(action==='link')startLink();else format(action);}} onChange={event=>{field('content',event.target.value);setLinkDraft(null);rememberSelection();}} rows={8} placeholder={tr('写下你的观察与思考… 支持 Markdown 和 $LaTeX$ 公式')}/>}</label>
    <label className="btn small insert-local-image"><Image size={13}/>{tr('插入本地图片')}<input className="hidden" disabled={busy} type="file" accept="image/png,image/jpeg,image/webp" onChange={addImage}/></label>
    <label className="field">{tr('独立标签')}<input value={draft.tags} disabled={busy} onChange={event=>field('tags',event.target.value)} placeholder={tr('标签用逗号分隔；删除后不会从正文自动加回')}/></label>
    {suggestions.length>0&&<div className="tag-list" aria-label={tr('正文标签建议')}>{suggestions.map(tag=><button type="button" className="tag" key={tag} disabled={busy} onClick={()=>field('tags',[...parseNoteTags(draft.tags),tag].join(', '))}>{tr`添加建议 ${tag}`}</button>)}</div>}
    <label className="field">{tr('笔记颜色')}<select value={draft.color} disabled={busy} onChange={event=>field('color',event.target.value)}>{NOTE_COLORS.map(color=><option key={color} value={color}>{tr({yellow:'黄色',blue:'蓝色',pink:'粉色',purple:'紫色',orange:'橙色'}[color])}</option>)}</select></label>
    {error&&<p role="alert" className="selection-translation-save-error">{error}</p>}
    {confirm&&<div role="alertdialog" aria-label={tr('未保存的笔记修改')} className="selection-draft-confirm"><p>{tr('有未保存的修改，离开前如何处理？')}</p><button type="button" className="btn small primary" disabled={busy} onClick={()=>save(true)}>{tr('保存并离开')}</button><button type="button" className="btn small" disabled={busy} onClick={()=>{const next=leaveAction.current;leaveAction.current=null;setConfirm(false);callbacks.current.onClose();next?.();}}>{tr('放弃修改')}</button><button type="button" className="btn small" disabled={busy} onClick={()=>{leaveAction.current=null;setConfirm(false);}}>{tr('继续编辑')}</button></div>}
    <footer><small>{tr(source.id?'修改会保存到原笔记，来源保持不变。':'原文位置会随笔记保存。')}</small><button type="button" className="btn primary" disabled={busy||(!!source.id&&!dirty)} onClick={()=>save(false)}>{busy?<LoaderCircle size={16} className="spin"/>:<Check size={16}/>} {tr(busy?'保存中…':'保存笔记')}</button></footer>
  </section>;
}
