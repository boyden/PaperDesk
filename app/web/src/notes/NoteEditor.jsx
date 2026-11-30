import {apiErrorMessage} from '../shared/apiErrorMessage';
import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {Move,X} from 'lucide-react';
import {api,Markdown,kindNames,cropURL} from '../shared/ui';
import {tr} from '../shared/i18n';
import {NoteMetaRow} from './NoteMetaRow';
import {canMoveNotePage,noteEditorDraft,noteEditorDirty,noteEditorValues,suggestedNoteTags,parseNoteTags} from './noteEditorModel';
import {NoteMarkdownTools} from './NoteMarkdownTools';
import {formatNoteMarkdown,markdownShortcut} from './noteMarkdown';
import {createEditAutosave,editDraftKey} from '../shared/editAutosave';
import {createEditDraftStore} from '../shared/editDrafts';
import {isOldFileAnchor,OLD_FILE_REASON} from './noteAnchorModel';
import {NoteQuestion,NoteSource} from './NoteReading';
import {mergeNoteConflict,sameNoteDraft} from './noteConflict';

// Shared by paper notes, all-notes cards and saved query results. The caller
// supplies the existing POST/PATCH write; this editor never changes provenance.
export function NoteEditor({note,pages=0,paperId,title,onSave,onClose,guardRef}){
  const label=useRef(tr('不可验证')).current;
  const original=useRef(JSON.parse(JSON.stringify(note||{}))),root=useRef(null),drag=useRef(null),autosave=useRef(null),leaving=useRef(false),draftRef=useRef(noteEditorDraft(note||{},label));
  const [draft,setDraft]=useState(()=>noteEditorDraft(original.current,label)),[preview,setPreview]=useState(false),[ready,setReady]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(''),[retryLoad,setRetryLoad]=useState(0),[offset,setOffset]=useState({x:0,y:0});
  const [conflict,setConflict]=useState(false),[review,setReview]=useState(null),[showReview,setShowReview]=useState(false),[reviewBusy,setReviewBusy]=useState(false);
  const busy=!ready||reviewBusy;
  const [linkDraft,setLinkDraft]=useState(null),[linkError,setLinkError]=useState('');
  const textarea=useRef(null),textSelection=useRef({start:0,end:0}),pendingSelection=useRef(null),formatEscape=useRef(null),metaEscape=useRef(null);
  const callbacks=useRef({onSave,onClose});callbacks.current={onSave,onClose};
  const source=original.current,guard=useRef(null);
  useEffect(()=>{if(ready)textarea.current?.focus({preventScroll:true});},[ready]);
  const close=()=>guard.current(()=>{});
  guard.current=action=>{if(leaving.current)return false;leaving.current=true;(async()=>{try{if(!autosave.current||await autosave.current.leave()){callbacks.current.onClose();action();}}finally{leaving.current=false;}})();return false;};
  useLayoutEffect(()=>{if(!guardRef)return;const value=action=>guard.current(action);guardRef.current=value;return()=>{if(guardRef.current===value)guardRef.current=null;};},[guardRef]);
  useEffect(()=>{
    let current=true,controller,unsubscribe;
    setLoading(true);
    (async()=>{
      const initial=original.current,pid=initial.paper_id||paperId||'unknown';
      const key=initial.id?'note:'+pid+':'+initial.id:await editDraftKey('note-new:'+pid+':',{kind:initial.kind,page:initial.page,quote:initial.quote,rects:initial.rects,segments:initial.segments,geometry:initial.geometry,pdf_sha256:initial.pdf_sha256});
      if(!current)return;
      controller=createEditAutosave({sessionKey:key,record:initial,draft:noteEditorDraft(initial,label),store:createEditDraftStore(key),
        values:(record,value)=>noteEditorValues(record,value,pages,label),dirty:(record,value)=>noteEditorDirty(record,value,label),
        write:(body,record)=>callbacks.current.onSave(body,record,{autosave:true}),
        read:async record=>{const rows=await api('/notes?paper_id='+encodeURIComponent(record.paper_id||pid));const found=rows.find(row=>row.id===record.id);if(!found)throw Error(tr('笔记已删除'));return found;},
        merge:(base,mine,current,held)=>mergeNoteConflict(base,mine,current,held,label)});
      unsubscribe=controller.subscribe(value=>{if(!current)return;original.current=value.record;draftRef.current=value.draft;setDraft(value.draft);setError(value.error);setConflict(value.conflicted);setReview(value.review);if(!value.conflicted)setShowReview(false);});
      await controller.restore();if(current){autosave.current=controller;setReady(true);}else{unsubscribe();controller.dispose();}
    })().catch(reason=>{if(current)setError(reason);}).finally(()=>{if(current)setLoading(false);});
    return()=>{current=false;unsubscribe?.();controller?.dispose();};
  },[retryLoad]);
  useEffect(()=>{
    const escape=event=>{if(event.key!=='Escape'||event.isComposing||event.defaultPrevented)return;if(event.target?.closest?.('select'))return;if(!root.current?.contains(event.target)&&document.querySelector('[data-note-popover-open="true"]'))return;event.preventDefault();event.stopImmediatePropagation();if(formatEscape.current?.()||metaEscape.current?.())return;if(drag.current){setOffset(drag.current.offset);drag.current=null;}else close();};
    document.addEventListener('keydown',escape,true);return()=>document.removeEventListener('keydown',escape,true);
  },[]);
  function field(key,value){const next={...draftRef.current,[key]:value};draftRef.current=next;setDraft(next);autosave.current?.update(next);setError('');}
  async function inspectConflict(){if(reviewBusy)return;setReviewBusy(true);try{if(await autosave.current?.inspectConflict()){setPreview(false);setShowReview(true);}}finally{setReviewBusy(false);}}
  async function resolveConflict(){if(reviewBusy)return;setReviewBusy(true);try{await autosave.current?.resolveConflict();}finally{setReviewBusy(false);}}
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
  function addImage(event){
    const file=event.target.files?.[0];event.target.value='';if(!file)return;
    if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>1000000){setError('请选择不超过1MB的PNG、JPEG或WebP图片。');return;}
    const reader=new FileReader();reader.onload=()=>{field('content',draftRef.current.content+'\n\n![本地插图]('+reader.result+')\n');setPreview(false);};reader.onerror=()=>setError('图片读取失败，原笔记仍保留。');reader.readAsDataURL(file);
  }
  const segments=source.segments?.length?source.segments:[{page:source.page,quote:source.quote,rects:source.rects||[]}];
  const suggestions=source.id?[]:suggestedNoteTags(draft.content).filter(tag=>!parseNoteTags(draft.tags).some(value=>value.toLocaleLowerCase()===tag.toLocaleLowerCase()));
  const move=event=>{const value=drag.current;if(!value||value.pointer!==event.pointerId)return;event.preventDefault();const rect=root.current.getBoundingClientRect();setOffset({x:Math.max(value.offset.x+12-value.rect.left,Math.min(value.offset.x+window.innerWidth-12-value.rect.right,value.offset.x+event.clientX-value.x)),y:Math.max(value.offset.y+12-value.rect.top,Math.min(value.offset.y+window.innerHeight-12-Math.min(rect.height,window.innerHeight-24)-value.rect.top,value.offset.y+event.clientY-value.y))});};
  return <section ref={root} role="dialog" aria-label={title||tr(source.id?'编辑笔记':'新建阅读笔记')} className="floating-editor modal note-object-editor" style={{transform:`translate(${offset.x}px,${offset.y}px)`}}>
    <header onPointerDown={event=>{if(event.button!==0||event.target.closest('button,input,select,textarea,a'))return;event.preventDefault();drag.current={pointer:event.pointerId,x:event.clientX,y:event.clientY,offset,rect:root.current.getBoundingClientRect()};event.currentTarget.setPointerCapture(event.pointerId);}} onPointerMove={move} onPointerUp={()=>{drag.current=null;}} onPointerCancel={()=>{if(drag.current)setOffset(drag.current.offset);drag.current=null;}}><h2><Move size={16}/>{title||tr(source.id?'编辑笔记':'新建阅读笔记')}</h2><button type="button" className="icon-btn" onClick={close} aria-label={tr('关闭笔记编辑器')}><X size={18}/></button></header>
    <div className="note-compose-tabs">
      {!source.id&&!['drawing','text','highlight','screenshot'].includes(source.kind)&&<select aria-label={tr('笔记类型')} value={draft.kind} disabled={busy||Number(draft.page)===0} onChange={event=>field('kind',event.target.value)}>{['summary','excerpt','vocabulary'].map(kind=><option key={kind} value={kind}>{kindNames[kind]}</option>)}</select>}
      {canMoveNotePage(source)&&Number.isSafeInteger(pages)&&pages>0?<label className="free-note-page">{tr('归属页')}<input type="number" min={1} max={pages} value={draft.page} disabled={busy} onChange={event=>field('page',event.target.value)} aria-label={tr('自由笔记页码')}/></label>:<span>{source.page>0?tr`来源第 ${source.page} 页`:tr('来源页码未知')}</span>}
      <button type="button" className="btn small" disabled={busy} onClick={()=>{setLinkDraft(null);setPreview(value=>!value);}}>{tr(preview?'继续编辑':'预览')}</button>
    </div>
    <NoteQuestion note={source}/><NoteSource note={source}/>
    {!source.ai_source&&segments.some(segment=>segment.quote)&&<div className="compose-quote" aria-label={tr('只读来源原文')}>{segments.filter(segment=>segment.quote).map((segment,index)=><blockquote key={index}><small>{segment.page>0?tr`第 ${segment.page} 页`:tr('来源页码未知')}</small><p>{segment.quote}</p></blockquote>)}</div>}
    {source.kind==='screenshot'&&isOldFileAnchor(source)&&<p className="note-old-file-crop">{tr(OLD_FILE_REASON)}</p>}
    {source.kind==='screenshot'&&!isOldFileAnchor(source)&&source.rects?.[0]&&(source.paper_id||paperId)&&source.page>0&&<img className="compose-crop" src={cropURL(source.paper_id||paperId,source.page,source.rects[0])} alt={tr('所选截图')}/>}
    {!preview&&<NoteMarkdownTools disabled={busy} onFormat={format} onLink={startLink} onCancelLink={cancelLink} linkDraft={linkDraft} onLinkDraft={setLinkDraft} linkError={linkError} escapeRef={formatEscape} onImage={addImage}/>}
    {/* QA A27: no 个人正文 caption or footer explanation; the textarea keeps the name for screen readers. */}
    <div className="field note-body-field">{preview?<div className="note-preview"><Markdown text={draft.content}/></div>:<textarea ref={textarea} autoFocus className="note-editor" value={draft.content} disabled={busy} onSelect={rememberSelection} onBlur={rememberSelection} onKeyDown={event=>{const action=markdownShortcut(event);if(!action)return;event.preventDefault();event.stopPropagation();rememberSelection();if(action==='link')startLink();else format(action);}} onCompositionStart={()=>autosave.current?.composition(true)} onCompositionEnd={event=>{field('content',event.currentTarget.value);autosave.current?.composition(false);}} onChange={event=>{field('content',event.target.value);setLinkDraft(null);rememberSelection();}} rows={8} aria-label={tr('个人正文')} placeholder={tr('写下你的观察与思考… 支持 Markdown 和 $LaTeX$ 公式')}/>}</div>
    <NoteMetaRow tags={draft.tags} color={draft.color} suggestions={suggestions} disabled={busy} onTags={value=>field('tags',value)} onColor={value=>field('color',value)} escapeRef={metaEscape}/>
    {conflict&&<div className="note-conflict" role="region" aria-label={tr('核对笔记修改')}>
      <p>{tr('另一窗口也修改了这条笔记。')}</p>
      {showReview&&review?<><div className="note-conflict-versions">
        {[{label:tr('最新已保存'),draft:noteEditorDraft(review.current,label)},{label:tr('本窗输入'),draft:review.mine},...(review.other&&!sameNoteDraft(review.other.draft,review.mine)&&!sameNoteDraft(review.other.draft,noteEditorDraft(review.current,label))?[{label:tr('待同步输入'),draft:review.other.draft}]:[])].map((item,index)=><details key={index} open><summary>{item.label}</summary><textarea readOnly aria-label={item.label} value={item.draft.content} rows={4}/><small>{tr('标签')}: {item.draft.tags||'—'} · {tr('颜色')}: {item.draft.color} · {tr('归属页')}: {item.draft.page}</small></details>)}
      </div><details><summary>{tr('编辑前内容')}</summary><textarea readOnly aria-label={tr('编辑前内容')} value={noteEditorDraft(review.base,label).content} rows={3}/></details>
      <p>{tr('双方内容已合入上方编辑区，请核对后保存。')}</p>
      <button type="button" className="btn primary small" disabled={busy} onClick={resolveConflict}>{tr('保存合并内容')}</button> <button type="button" className="btn small" disabled={busy} onClick={()=>setShowReview(false)}>{tr('暂不处理')}</button>
      </>:<button type="button" className="btn small" disabled={busy} onClick={inspectConflict}>{tr('核对修改')}</button>}
    </div>}
    {error&&(!conflict||apiErrorMessage(error)!==apiErrorMessage('另一窗口也修改了这条笔记，请核对后继续。'))&&<p role="alert" className="selection-translation-save-error">{apiErrorMessage(error)} <button type="button" className="btn small" disabled={loading||reviewBusy} onClick={()=>{if(loading||reviewBusy)return;if(conflict)inspectConflict();else if(ready)autosave.current?.sync();else{setLoading(true);setRetryLoad(value=>value+1);}}}>{tr('重试')}</button></p>}

  </section>;
}
