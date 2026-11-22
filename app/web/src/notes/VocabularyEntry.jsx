// Compact vocabulary note (PD-NTE-012). Container (article, drag handle, ids) belongs to the list.
import React,{useLayoutEffect,useRef,useState} from 'react';
import {ArrowUpRight,Pencil} from 'lucide-react';
import {tr} from '../shared/i18n';
import {NoteCardMenu} from './NoteCardMenu.jsx';
import {vocabularyEntry,vocabularySource} from './vocabularyEntryModel.js';
import './vocabulary-entry.css';

export function VocabularyEntry({note,leading,onEdit,onDelete,deleteDisabled,sourceHref,onLocate,onTag,tags=[]}){
  const entry=vocabularyEntry(note),source=vocabularySource(note);
  const [expanded,setExpanded]=useState(false),[overflow,setOverflow]=useState(false),[showSource,setShowSource]=useState(false);
  const text=useRef(null);
  // The toggle appears only when the stored text really exceeds the two-line preview.
  // Re-measured when the width changes (panel resize, narrow window, zoom).
  useLayoutEffect(()=>{
    const node=text.current;if(!node||expanded)return;
    const measure=()=>setOverflow(node.scrollHeight>node.clientHeight+1);
    measure();
    if(typeof ResizeObserver!=='function')return;
    const observer=new ResizeObserver(measure);observer.observe(node);return()=>observer.disconnect();
  },[entry.text,entry.wordForms.join('\n'),expanded]);
  const sourceLabel=source.hasPaper?(source.title||tr('来源论文'))+(source.page?tr` · 第 ${source.page} 页`:' · '+tr('页码未知')):tr(source.reason);
  const sourceTitle=source.reason&&source.hasPaper?sourceLabel+'（'+tr(source.reason)+'）':sourceLabel;
  const sourceIcon=<ArrowUpRight size={14}/>;
  const sourceControl=!source.hasPaper
    ?<button type="button" className="vocab-icon" disabled aria-label={tr('定位来源')+'：'+tr(source.reason)} title={tr(source.reason)}>{sourceIcon}</button>
    :sourceHref
      ?<a className="vocab-icon" href={sourceHref} target="_blank" rel="noopener noreferrer" aria-label={tr('打开来源')+'：'+sourceTitle} title={sourceTitle}>{sourceIcon}</a>
      :<button type="button" className="vocab-icon" disabled={!source.canLocate} aria-label={tr('定位来源')+'：'+sourceTitle} title={sourceTitle} onClick={()=>onLocate?.(note)}>{sourceIcon}</button>;
  return <div className="vocab-entry">
    <div className="vocab-head">
      {leading}
      <span className="vocab-term" lang="en">{entry.term||<span className="vocab-term-missing">{tr('（未保存词语）')}</span>}</span>
      <span className="vocab-actions">
        {sourceControl}
        <button type="button" className="vocab-icon" aria-label={tr`编辑笔记 ${entry.term||note.id}`} title={tr('编辑')} onClick={event=>onEdit?.(note,event)}><Pencil size={14}/></button>
        <NoteCardMenu note={note} disabled={deleteDisabled} onDelete={onDelete} onShowSource={()=>setShowSource(value=>!value)} sourceOpen={showSource}/>
      </span>
    </div>
    {entry.phonetics.length>0&&<div className="vocab-phonetics">{entry.phonetics.map((item,index)=><span key={index}><b>{tr(item.label)}</b> <span lang="en">{item.notation}</span></span>)}</div>}
    {(entry.text||entry.wordForms.length>0)&&<div ref={text} className={'vocab-text'+(expanded?' expanded':'')+(entry.raw?' raw':'')}>{entry.text}{entry.wordForms.length>0&&<span className="vocab-forms">{'\n'+tr('词形变化：')+entry.wordForms.join('；')}</span>}</div>}
    {(overflow||expanded)&&<button type="button" className="vocab-toggle" aria-expanded={expanded} onClick={()=>setExpanded(value=>!value)}>{expanded?tr('收起'):tr('展开')}</button>}
    {tags.length>0&&<div className="vocab-tags">{tags.map(tag=><button type="button" className="tag" key={tag} onClick={()=>onTag?.(tag)}>{tag}</button>)}</div>}
    {showSource&&<dl className="vocab-source" aria-label={tr('出处')}>
      <dt>{tr('论文')}</dt><dd>{source.hasPaper?(source.title||tr('来源论文未知')):tr('没有可用的来源论文')}</dd>
      <dt>{tr('页码')}</dt><dd>{source.page?tr`第 ${source.page} 页`:tr('页码未知')}</dd>
      {source.context.length>0&&<><dt>{tr('原始上下文')}</dt>{source.context.map((value,index)=><dd key={index} className="vocab-context">{value}</dd>)}</>}
    </dl>}
  </div>;
}
