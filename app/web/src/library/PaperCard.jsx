// Card view (PD-LIB-005 U06): cover left; page count, status and note count share the right-hand information row.
// Checkbox, cover/title, status and More each do only their own action. Right-click on the cover, title or plain card
// space (or Shift+F10 / ContextMenu on the focused title) opens the paper menu for this paper only (PD-FLD-008 r27).
import React,{useState} from 'react';
import {FileText,MoreHorizontal,NotebookPen} from 'lucide-react';
import {tr} from '../shared/i18n';
import {paperPath} from '../shared/paperRoutes';
import {ReadingStatusMenu} from './ReadingStatusMenu.jsx';
import {TakeawayPreview} from '../shared/TakeawayField';
import {beginPaperDrag} from './folderDragModel.js';
import {InlineField} from './InlineEdit.jsx';
import {paperMenuRowProps,openPaperMenuFromButton} from './usePaperMenu.jsx';
import './paper-card.css';

export function PaperCard({paper:p,selected,onSelect,onStatus,onEdit,notify,selection,paperMenu,menuScope='',onSaveFields,onLatest}){
  // QA A08: the cover takes its 72×96 box only once it has loaded; before that, or without a PDF, a small icon.
  const [cover,setCover]=useState('loading');
  const showCover=!!p.filename&&cover!=='failed';
  const authors=Array.isArray(p.authors)?p.authors:[];
  const source=[p.demo?tr('示例文献'):p.journal,p.year].filter(Boolean).join(' · ');
  return <article className={'paper-card'+(selected?' selected':'')} draggable onDragStart={event=>beginPaperDrag(event,p.id,selection,count=>tr`移动 ${count} 篇`)} {...paperMenuRowProps(paperMenu,p,menuScope)}>
    <input className="paper-card-select" type="checkbox" aria-label={tr('选择文献：')+p.title} checked={selected} onChange={event=>onSelect(p,event.target.checked)}/>
    <a className={'paper-card-thumb'+(showCover&&cover==='ready'?'':' is-icon')} href={paperPath(p)} target="_blank" rel="noopener noreferrer" title={tr('打开论文')} tabIndex={-1} aria-hidden="true" data-paper-menu-title="">
      {showCover&&<img loading="lazy" src={`/api/papers/${p.id}/page/1/image?scale=.3&v=${(p.sha256||'').slice(0,16)}`} alt="" onLoad={()=>setCover('ready')} onError={()=>setCover('failed')}/>}{!(showCover&&cover==='ready')&&<FileText size={18}/>}
    </a>
    <div className="paper-card-text">
      {paperMenu?.isRenaming(p.id,menuScope)&&onSaveFields
        ?<InlineField startEditing multiline value={p.title} display={null} editLabel="重命名" onSave={(values,options)=>onSaveFields(p,typeof values==='string'?{title:values}:values,options)} onLatest={onLatest} onFinish={()=>paperMenu.finishRename(menuScope,p.id)}/>
        :<a className="paper-card-title" href={paperPath(p)} target="_blank" rel="noopener noreferrer" data-paper-menu-title={p.id} aria-haspopup={paperMenu?'menu':undefined} title={p.title}>{p.title}</a>}
      <p className="paper-card-authors" title={authors.join('; ')}>{authors.length?authors.join('; '):tr('作者待补充')}</p>
      {source&&<p className="paper-card-source" title={source}>{source}</p>}
      <div className="paper-card-meta">
        {p.filename&&<span className="paper-card-pages" title={p.pages?tr`${p.pages} 页`:tr('页数未知')}>{p.pages?tr`${p.pages} 页`:tr('页数未知')}</span>}
        <ReadingStatusMenu compact showProgress paper={p} onChange={onStatus?status=>onStatus(p,status):undefined} notify={notify}/>
        {p.note_count>0&&<span className="paper-card-flag paper-card-notes" title={tr`${p.note_count} 条笔记`}><NotebookPen size={11}/>{p.note_count}</span>}
      </div>
      <TakeawayPreview value={p.takeaway} compact/>
      <div className="paper-card-actions">
      {p.importance>0&&<span className="importance-stars" aria-label={tr`重要度 ${p.importance} 星`}>{'★'.repeat(p.importance)}</span>}
      {!p.filename&&<span className="paper-card-flag"><FileText size={11}/>{tr('仅元数据')}</span>}
      <button type="button" className="icon-btn paper-card-more" aria-label={tr('更多操作')+'：'+p.title} title={tr('更多操作')} aria-haspopup={paperMenu?'menu':undefined} aria-expanded={paperMenu?paperMenu.isOpen(p.id,menuScope):undefined} onClick={event=>paperMenu?openPaperMenuFromButton(paperMenu,event,p,menuScope):onEdit?.(p)}><MoreHorizontal size={17}/></button>
      </div>
    </div>
  </article>;
}
