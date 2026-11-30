import React from 'react';
import {Pencil} from 'lucide-react';
import {Markdown,Modal,cropURL} from '../shared/ui';
import {tr} from '../shared/i18n';
import {AiAnswerSource} from '../shared/AiAnswerSource';
import {answerFooter} from '../shared/aiAnswerFooter';
import {noteBody} from './noteEditorModel';
import {isOldFileAnchor,OLD_FILE_REASON} from './noteAnchorModel';
import './note-reading.css';

// Only the durable association identifies an AI note. Kind, an empty quote, and
// words in user-authored Markdown are never used to invent provenance.
export function NoteSource({note,currentPdfSha,onLocateSource}){
  const linked=note.ai_source;
  if(!linked){
    if(!note.task_token)return null;
    const source=note.translation_source||{};
    return <p className="note-translation-source" role={source.partial?'status':undefined}>{note.source_provider}{note.translation_model?' · '+note.translation_model:''}{note.translation_target?' · '+note.translation_target:''}{source.partial?' · '+tr('保存时未完成'):!source.completeness_known?' · '+tr('保存时完整性未知'):''}</p>;
  }
  const {question:ignored,...source}=linked.source||{status:'unknown'};
  const changed=isOldFileAnchor(note),mismatch=!!(currentPdfSha&&source.pdf_sha256&&currentPdfSha!==source.pdf_sha256);
  const footer=answerFooter(linked.answer);
  const technical=[footer.meta,footer.details,linked.answer_id?`answer_id: ${linked.answer_id}`:'',source.answered_at?`answered_at: ${source.answered_at}`:''].filter(Boolean).join(' · ');
  return <>{footer.meta.includes('摘要可能不完整')&&<p className="chat-source-warning" role="status">{tr('摘要可能不完整')}</p>}{changed&&!mismatch&&<p className="chat-source-warning" role="status">{tr(OLD_FILE_REASON)}</p>}<AiAnswerSource source={source} currentPdfSha={currentPdfSha} onLocate={changed?undefined:onLocateSource} technicalDetails={technical}/></>;
}

export function NoteQuestion({note}){
  return note.ai_source?.question?<div className="note-reading-question"><small>{tr('原问题')}</small><p>{note.ai_source.question}</p></div>:null;
}

/** Shared reading body for a saved-result view and both note lists. */
export function NoteContent({note,currentPdfSha,onLocateSource}){
  return <div className="note-reading-content"><NoteQuestion note={note}/>{noteBody(note,tr('不可验证')).trim()&&<Markdown text={noteBody(note,tr('不可验证'))}/>}<NoteSource note={note} currentPdfSha={currentPdfSha} onLocateSource={onLocateSource}/></div>;
}

/** Viewing never opens an input or starts an edit/autosave session. */
export function NoteReading({note,currentPdfSha,onLocateSource,onEdit,onClose}){
  const old=isOldFileAnchor(note),parts=(note.segments?.length?note.segments:[{page:note.page,quote:note.quote,rects:note.rects||[]}]).filter(part=>part.quote);
  return <Modal title={tr('查看笔记')} onClose={onClose} wide><div className="note-reading">
    {!note.ai_source&&parts.map((part,index)=><blockquote key={index}><small>{part.page>0?tr`第 ${part.page} 页`:tr('来源页码未知')}</small><p>{part.quote}</p>{!old&&onLocateSource&&part.page>0&&<button type="button" className="chat-save" onClick={()=>onLocateSource(part)}>{tr('返回原文')}</button>}</blockquote>)}
    {!note.ai_source&&old&&<p className="chat-source-warning" role="status">{tr(OLD_FILE_REASON)}</p>}
    {note.kind==='screenshot'&&!old&&note.rects?.[0]&&note.paper_id&&note.page>0&&<img className="note-reading-crop" src={cropURL(note.paper_id,note.page,note.rects[0])} alt={tr('所选截图')}/>}
    <NoteContent note={note} currentPdfSha={currentPdfSha} onLocateSource={onLocateSource}/>
    {onEdit&&<footer><button type="button" className="btn small" onClick={()=>onEdit(note)}><Pencil size={13}/>{tr('编辑')}</button></footer>}
  </div></Modal>;
}
