import {dictionaryCopyText} from '../shared/requestPreviewActions.js';

export const TRANSLATION_MODES=['translate_selection','translate_page','translate_full'];
export const historyMode=row=>['dictionary',...TRANSLATION_MODES].includes(row?.mode)?row.mode:'unknown';
export function historyBatches(rows,filter='translation'){
  const groups=new Map();
  for(const row of rows){
    const mode=historyMode(row);
    if(filter==='translation'&&!TRANSLATION_MODES.includes(mode)||filter==='dictionary'&&mode!=='dictionary'||filter==='unknown'&&mode!=='unknown')continue;
    if(!groups.has(row.batch))groups.set(row.batch,{batch:row.batch,mode,created:row.created||0,rows:[]});
    const group=groups.get(row.batch);group.rows.push(row);group.created=Math.max(group.created,row.created||0);
    if(group.mode!==mode)group.mode='unknown';
  }
  return [...groups.values()].sort((a,b)=>b.created-a.created||String(a.batch).localeCompare(String(b.batch)));
}
export function historyPages(row){
  const pages=Array.isArray(row.source_pages)?row.source_pages.map(p=>typeof p==='number'?p:p?.page):[];
  return [...new Set((pages.length?pages:[row.page]).filter(p=>Number.isSafeInteger(p)&&p>0))];
}
// A full-document batch has many requested pages, but each stored result is
// associated with its own page. An overall cross-page selection keeps all sources.
export function historyResultPages(row){
  const pages=historyPages(row);
  if(historyMode(row)==='translate_selection')return pages;
  return Number.isSafeInteger(row.page)&&pages.includes(row.page)?[row.page]:pages;
}
export function historySelectedPage(group,selection){
  const pages=[...new Set((group?.rows||[]).flatMap(historyResultPages))];
  return selection&&selection.batch===group?.batch&&pages.includes(selection.page)?selection.page:pages[0];
}
export function historyCompleteness(row){
  if(row.partial)return 'partial';
  return row.completeness_known===true||row.completeness_known===1?'complete':'unknown';
}
export function historyNoteKinds(row){
  const located=historyPages(row).length>0,complete=historyCompleteness(row)==='complete';
  return {vocabulary:located,excerpt:located&&complete,summary:true};
}
export function historyDefaultNoteKind(row){
  if(historyMode(row)==='unknown')return '';
  if(!historyResultPages(row).length)return 'summary';
  if(historyMode(row)==='dictionary')return 'vocabulary';
  return historyCompleteness(row)==='complete'?'excerpt':'summary';
}

// Note content made from a history result (PD-STC-008). History keeps a dictionary result's audio address as its
// playback source; a note and its exports carry only the pronunciation, as Copy does.
export function historyNoteContent(row){
  const content=String(row?.translated||'');
  return historyMode(row)==='dictionary'?dictionaryCopyText(content):content;
}
