import {VocabularyEntry} from './VocabularyEntry.jsx';
import {noteEditSubmission} from './noteEditSubmission';
import {noteTags,uniqueNotes,noteCategory} from './noteReviewModel';
import {noteMatchesPanel,notesPanelEmptyState,NOTE_PANEL_CONDITIONS} from './savedNoteReveal.js';
import {NoteControls} from './NoteControls';
import {NoteCardMenu} from './NoteCardMenu';
import {canMoveNotePage} from './noteEditorModel';
import {NoteColorPicker} from './NoteColorPicker';
import {NoteQuotes} from './NoteQuotes';
import {isOldFileAnchor,OLD_FILE_REASON} from './noteAnchorModel.js';
import './reader-note.css';
import {tr} from '../shared/i18n';
import React,{useEffect,useRef,useState} from 'react';
import {Pencil,ArrowUpRight,Maximize2,NotebookPen,Move} from 'lucide-react';
import {api,json,Markdown,Empty,kindNames,cropURL} from '../shared/ui';
import {markColors} from '../shared/annotationColors.js';
export function NotesPanel({pid,notes,page,pages=1,compose,onLocate,onFigure,notify,reload,activeId,filter,setFilter,conditions:panelConditions=NOTE_PANEL_CONDITIONS,setConditions,reveal}){
  const {tag,color,source}=panelConditions,setCondition=key=>value=>setConditions(current=>({...current,[key]:value})),setTag=setCondition('tag'),setColor=setCondition('color'),setSource=setCondition('source');
  const [revealed,setRevealed]=useState(null),[dropTarget,setDropTarget]=useState(null),[draggingNote,setDraggingNote]=useState(null),drag=useRef(null),nodes=useRef(new Map());
  const {section:group}=noteCategory(filter);
  const colorNames={yellow:'黄色',blue:'蓝色',pink:'粉色',purple:'紫色',orange:'橙色',none:'无颜色'};
  const conditions=[tag&&{key:'tag',label:'#'+tag,onRemove:()=>setTag('')},color!=='any'&&{key:'color',label:tr(colorNames[color]),onRemove:()=>setColor('any')},source!=='any'&&{key:'source',label:tr(source==='with'?'有来源':'无来源'),onRemove:()=>setSource('any')}].filter(Boolean);
  const shown=uniqueNotes(notes).filter(n=>noteMatchesPanel(n,{category:filter,tag,color,source})).sort((a,b)=>a.page-b.page||a.sort_order-b.sort_order||a.created-b.created);
  function clearFilters(){setConditions({...NOTE_PANEL_CONDITIONS});}
  useEffect(()=>{if(activeId)nodes.current.get(activeId)?.scrollIntoView({block:'nearest',behavior:'smooth'});},[activeId,filter]);
  // A newly saved note scrolls into the list and pulses briefly; the PDF keeps its position (PD-STC-008).
  useEffect(()=>{const node=reveal&&nodes.current.get(reveal.id);if(!node)return;node.scrollIntoView({block:'nearest',behavior:'smooth'});setRevealed(reveal.id);const timer=setTimeout(()=>setRevealed(null),2200);return()=>clearTimeout(timer);},[reveal]);
  async function patch(n,values){try{await api('/notes/'+n.id,json(noteEditSubmission(n,values),'PATCH'));await reload();}catch(e){notify(e.message);}}
  function cancelDrag(){drag.current=null;setDraggingNote(null);setDropTarget(null);}
  useEffect(()=>{if(!draggingNote)return;const key=e=>{if(e.key==='Escape'&&!e.isComposing){e.preventDefault();e.stopImmediatePropagation();cancelDrag();}};window.addEventListener('keydown',key,true);window.addEventListener('blur',cancelDrag);return()=>{window.removeEventListener('keydown',key,true);window.removeEventListener('blur',cancelDrag);};},[draggingNote]);
  async function drop(e,target){e.preventDefault();const id=drag.current;cancelDrag();if(!id||!target||id===target.id)return;const moving=notes.find(n=>n.id===id);if(!moving)return;if(moving.page!==target.page&&!canMoveNotePage(moving)){notify(tr("锚定笔记不能跨页移动，请保留原文来源"));return;}const ids=notes.filter(n=>n.page===target.page).sort((a,b)=>a.sort_order-b.sort_order||a.created-b.created).map(n=>n.id).filter(n=>n!==id);const index=target.id?ids.indexOf(target.id):ids.length;ids.splice(index<0?ids.length:index,0,id);try{await api(`/papers/${pid}/reorder`,json({ids,target_page:target.page,moving_id:id}));await reload();}catch(e){notify(e.message);}}
  function pointerTarget(e){const node=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-note-id],[data-note-drop-page]');return node?.dataset.noteId?notes.find(n=>n.id===node.dataset.noteId):node?.dataset.noteDropPage?{page:Number(node.dataset.noteDropPage)}:null;}
  return <div className="notes-panel" onDoubleClick={e=>{if(e.target===e.currentTarget)compose({page},'summary');}}>
    <NoteControls category={filter} count={shown.length} onCategory={setFilter} conditions={conditions} onClear={clearFilters} onCreate={()=>compose({page},'summary')}>
      <label>{tr('笔记标签')}<select aria-label={tr('笔记标签筛选')} value={tag} onChange={e=>setTag(e.target.value)}><option value="">{tr('全部标签')}</option>{[...new Set([...notes.flatMap(noteTags),...(tag?[tag]:[])])].sort().map(t=><option key={t}>{t}</option>)}</select></label>
      <label>{tr('颜色')}<select aria-label={tr('本篇笔记颜色')} value={color} onChange={e=>setColor(e.target.value)}><option value="any">{tr('任意颜色')}</option><option value="none">{tr('无颜色')}</option>{Object.keys(markColors).map(key=><option key={key} value={key}>{tr(colorNames[key])}</option>)}</select></label>
      <label>{tr('来源')}<select aria-label={tr('本篇笔记来源')} value={source} onChange={e=>setSource(e.target.value)}><option value="any">{tr('任意来源')}</option><option value="with">{tr('有来源')}</option><option value="without">{tr('无来源')}</option></select></label>
    </NoteControls>
    {draggingNote&&canMoveNotePage(notes.find(n=>n.id===draggingNote))&&<div className="note-page-drop-targets" role="group" aria-label={tr("选择笔记移动页")}><p>{tr("拖到目标页末尾，或卡片上方插入")}</p>{Array.from({length:pages},(_,i)=><div key={i} data-note-drop-page={i+1} className={dropTarget==='page:'+(i+1)?'active':''}>{tr("第 ")}{i+1}{tr(" 页末尾")}</div>)}</div>}
    {shown.map((n,i)=>{const oldFile=isOldFileAnchor(n),quotes=(n.segments?.length?n.segments:[{page:n.page,quote:n.quote,rects:n.rects}]).filter(s=>s.quote),tags=noteTags(n);return <React.Fragment key={n.id}>{(i===0||n.page!==shown[i-1].page)&&<h4 className="note-page-label">{n.page>0?<>{tr("第 ")}{n.page}{tr(" 页")}</>:tr("来源页码未知")}</h4>}<article data-note-id={n.id} ref={el=>{if(el)nodes.current.set(n.id,el);else nodes.current.delete(n.id);}} onDragEnd={cancelDrag} onDragOver={e=>{if(drag.current)e.preventDefault();}} onDrop={e=>drop(e,n)} className={'reader-note '+(activeId===n.id?'note-focused':'')+(revealed===n.id?' note-just-saved':'')+(dropTarget===n.id?' note-drop-target':'')+(n.kind==='vocabulary'?' vocab-card':'')}>
      {n.kind==='vocabulary'?<VocabularyEntry note={n} tags={tags} onTag={setTag} onEdit={()=>compose(n)} onLocate={onLocate} onDelete={async()=>{try{await api('/notes/'+n.id,{method:'DELETE'});await reload();notify(tr("已删除，可撤销恢复"));}catch(e){notify(e.message);}}} leading={<button className="note-drag-handle" title={tr("拖动排序")} aria-label={tr`拖动笔记 ${n.quote?.slice(0,24)||kindNames[n.kind]}`} onPointerDown={e=>{if(e.button!==0)return;e.preventDefault();drag.current=n.id;setDraggingNote(n.id);e.currentTarget.setPointerCapture(e.pointerId);}} onPointerMove={e=>{if(!drag.current)return;const target=pointerTarget(e);setDropTarget(target?.id||(target?'page:'+target.page:null));}} onPointerUp={e=>{if(!drag.current)return;drop(e,pointerTarget(e));}} onPointerCancel={cancelDrag} onLostPointerCapture={cancelDrag}><Move size={12}/></button>}/>:<>
      <div className="note-heading"><span><button className="note-drag-handle" title={tr("拖动排序")} aria-label={tr`拖动笔记 ${n.content.slice(0,24)||kindNames[n.kind]}`} onPointerDown={e=>{if(e.button!==0)return;e.preventDefault();drag.current=n.id;setDraggingNote(n.id);e.currentTarget.setPointerCapture(e.pointerId);}} onPointerMove={e=>{if(!drag.current)return;const target=pointerTarget(e);setDropTarget(target?.id||(target?'page:'+target.page:null));}} onPointerUp={e=>{if(!drag.current)return;drop(e,pointerTarget(e));}} onPointerCancel={cancelDrag} onLostPointerCapture={cancelDrag}><Move size={12}/></button>{kindNames[n.kind]}{oldFile&&<span className="note-old-file" title={tr(OLD_FILE_REASON)}>{tr('旧文件')}</span>}</span><div className="note-card-actions">{group==='marks'&&<NoteColorPicker value={n.color} onChange={color=>patch(n,{color})}/>}{n.page>0&&<button className="note-locate" disabled={oldFile} aria-label={tr("定位来源")+" · "+tr("第 ")+n.page+tr(" 页")+(oldFile?' · '+tr(OLD_FILE_REASON):'')} title={tr(oldFile?OLD_FILE_REASON:"定位来源")} onClick={()=>onLocate(n)}><ArrowUpRight size={14}/></button>}<button type="button" className="note-edit" aria-label={tr`编辑笔记 ${(n.content||n.quote||'').slice(0,24)||kindNames[n.kind]}`} title={tr("编辑")} onClick={()=>compose(n)}><Pencil size={14}/></button><NoteCardMenu note={n} onDelete={async()=>{try{await api('/notes/'+n.id,{method:'DELETE'});await reload();notify(tr("已删除，可撤销恢复"));}catch(e){notify(e.message);}}}/></div></div>
      {quotes.length>0&&<NoteQuotes segments={quotes} onLocate={oldFile?null:s=>onLocate({...n,page:s.page,rects:s.rects})}/>}
      {n.kind==='screenshot'&&n.rects[0]&&oldFile&&<p className="note-old-file-crop">{tr('截图区域属于替换前的旧 PDF，旧文件已保存在本机替换备份中')}</p>}{n.kind==='screenshot'&&n.rects[0]&&!oldFile&&<button className="figure-preview-button" aria-label={tr`放大第 ${n.page} 页截图笔记`} onClick={()=>onFigure({page:n.page,rect:n.rects[0]})}><img className="note-crop" src={cropURL(pid,n.page,n.rects[0])} alt={tr("截图笔记")}/><span><Maximize2 size={14}/>{tr("点击放大")}</span></button>}
      {n.content?.trim()&&<Markdown text={n.content}/>}{tags.length>0&&<div className="tag-list">{tags.map(t=><button className="tag" key={t} onClick={()=>setTag(t)}>#{t}</button>)}</div>}
    </>}</article></React.Fragment>;})}
    {!shown.length&&<NotesEmpty state={notesPanelEmptyState(uniqueNotes(notes),{category:filter,tag,color,source})} group={group} onClear={clearFilters} onCategory={setFilter} onCreate={()=>compose({page},'summary')}/>}<div className="note-blank" title={tr('双击此处新建笔记')} onDoubleClick={()=>compose({page},'summary')}/>
  </div>;
}

// One message and one useful next step per empty case (PD-NTE-004); clearing filters never changes the category.
function NotesEmpty({state,group,onClear,onCategory,onCreate}){
  if(state.kind==='filtered')return <Empty icon={NotebookPen} title={tr('没有符合筛选的笔记')} text={tr('清除标签、颜色或来源条件后，显示本分类的全部内容。')}><button className="btn small" onClick={onClear}>{tr('清除筛选')}</button></Empty>;
  if(state.kind==='category')return <Empty icon={NotebookPen} title={group==='marks'?tr('暂无此类标注'):tr('暂无此类笔记')} text={tr('本篇的其他分类有内容。')}><button className="btn small" onClick={()=>onCategory(state.target)}>{tr`查看${tr(noteCategory(state.target).label)}`}</button></Empty>;
  return <Empty icon={NotebookPen} title={group==='marks'?tr('暂无标注'):tr('暂无笔记')} text={group==='marks'?tr('在 PDF 上高亮、绘图或添加文字后会显示在这里。'):tr('选中原文保存摘录，或新建一条自己的笔记。')}><button className="btn small" onClick={onCreate}>{tr('新建笔记')}</button></Empty>;
}
