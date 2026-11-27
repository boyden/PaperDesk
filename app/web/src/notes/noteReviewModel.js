import {noteBody} from './noteEditorModel.js';
// Local-only note review logic. These helpers neither query nor modify notes.
export const REVIEW_STORAGE_KEY='paperdesk.notes.review';
export const REVIEW_COLORS=['yellow','blue','pink','purple','orange'];
export const REVIEW_KINDS=['all','summary','excerpt','vocabulary','highlight','screenshot','drawing','text'];
export const REVIEW_PAGE_SIZES=[20,50,100];
export const NOTE_CATEGORIES=[
  {value:'all',section:'notes',kind:'all',label:'全部笔记'},
  {value:'summary',section:'notes',kind:'summary',label:'总结'},
  {value:'excerpt',section:'notes',kind:'excerpt',label:'摘录'},
  {value:'vocabulary',section:'notes',kind:'vocabulary',label:'生词'},
  {value:'marks',section:'marks',kind:'all',label:'全部标注'},
  {value:'highlight',section:'marks',kind:'highlight',label:'高亮'},
  {value:'drawing',section:'marks',kind:'drawing',label:'绘图'},
  {value:'text',section:'marks',kind:'text',label:'文字标注'},
];
export const noteCategory=value=>NOTE_CATEGORIES.find(item=>item.value===value)||NOTE_CATEGORIES[0];
export const noteCategoryValue=(section,kind)=>NOTE_CATEGORIES.find(item=>item.section===section&&item.kind===kind)?.value||'all';
const defaults={section:'notes',kind:'all',tag:'',paper:'',color:'any',source:'any',order:'desc',group:'time',size:50};
const string=value=>typeof value==='string'?value:'';
const comparable=value=>string(value).normalize('NFKC').replace(/\s+/gu,' ').trim();

export function reviewPreferences(value={}){
  if(!value||typeof value!=='object'||Array.isArray(value))value={};
  const section=['notes','marks'].includes(value.section)?value.section:['highlight','drawing','text'].includes(value.kind)?'marks':'notes';
  const kinds=section==='marks'?['all','highlight','drawing','text']:['all','summary','excerpt','vocabulary'];
  return {section,kind:kinds.includes(value.kind)?value.kind:defaults.kind,
    tag:string(value.tag),paper:string(value.paper),
    color:['any','none',...REVIEW_COLORS].includes(value.color)?value.color:defaults.color,
    source:['any','with','without'].includes(value.source)?value.source:defaults.source,
    order:['asc','desc'].includes(value.order)?value.order:defaults.order,
    group:['time','tags'].includes(value.group)?value.group:defaults.group,
    size:REVIEW_PAGE_SIZES.includes(value.size)?value.size:defaults.size};
}
export function loadReviewPreferences(storage){
  try{return reviewPreferences(JSON.parse((storage||globalThis.localStorage)?.getItem(REVIEW_STORAGE_KEY)||'{}'));}
  catch{return reviewPreferences();}
}
export function saveReviewPreferences(value,storage){
  try{const target=storage||globalThis.localStorage;if(!target?.setItem)return false;target.setItem(REVIEW_STORAGE_KEY,JSON.stringify(reviewPreferences(value)));return true;}
  catch{return false;}
}
export function noteTags(note){return [...new Set((Array.isArray(note.tags)?note.tags:[]).filter(t=>typeof t==='string').map(t=>t.trim()).filter(Boolean))];}
export function noteTime(note){
  const value=note.created;
  return typeof value==='number'&&Number.isFinite(value)&&value>0&&Number.isFinite(new Date(value*1000).getTime())?value:null;
}
export function localDayKey(seconds){
  if(noteTime({created:seconds})===null)return null;
  const d=new Date(seconds*1000);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
export function hasPersonalThought(note){
  const content=comparable(noteBody(note));
  return !!content&&content!==comparable(note.quote);
}
export function isOrganizedNote(note){
  return !['highlight','drawing','text'].includes(note.kind)||(note.kind==='highlight'&&hasPersonalThought(note));
}
export function noteBelongsToSection(note,section='notes'){
  return section==='marks'?['highlight','drawing','text'].includes(note.kind):isOrganizedNote(note);
}
export function hasUnlocatableNoteSource(note){
  if(note.ai_source||hasNoteSource(note))return false;
  return note.source_available===false||!!(string(note.quote).trim()||note.segments?.length||note.rects?.length||note.geometry?.points?.length);
}
export function noteMatchesKind(note,kind='all'){
  return kind==='all'||(kind==='excerpt'?['excerpt','screenshot'].includes(note.kind)||(note.kind==='highlight'&&hasPersonalThought(note)):note.kind===kind);
}
const page=value=>Number.isSafeInteger(value)&&value>0;
const rectangles=value=>Array.isArray(value)&&value.some(r=>Array.isArray(r)&&r.length===4&&r.every(Number.isFinite)&&r[2]>0&&r[3]>0);
export function hasNoteSource(note){
  if(!note.paper_id||note.source_available===false)return false;
  const segments=Array.isArray(note.segments)?note.segments:[];
  return segments.some(s=>page(s.page)&&(comparable(s.quote)||rectangles(s.rects)))||
    (page(note.page)&&!!(comparable(note.quote)||rectangles(note.rects)||note.geometry?.points?.length));
}
export const noteColor=note=>REVIEW_COLORS.includes(note.color)?note.color:'none';
export function uniqueNotes(notes){
  const seen=new Set();
  return (Array.isArray(notes)?notes:[]).filter(note=>{
    if(!note||typeof note!=='object')return false;
    if(note.id===null||note.id===undefined)return true;
    if(seen.has(note.id))return false;
    seen.add(note.id);return true;
  });
}
export function sortReviewNotes(notes,order='desc'){
  const sign=order==='asc'?1:-1;
  return [...notes].sort((a,b)=>{
    const x=noteTime(a),y=noteTime(b);
    if(x===null||y===null){if(x!==y)return x===null?1:-1;}
    else if(x!==y)return (x-y)*sign;
    return String(a.id??'').localeCompare(String(b.id??''));
  });
}
export function filterReviewNotes(notes,options={}){
  const prefs=reviewPreferences(options),query=string(options.q).trim().toLocaleLowerCase();
  return sortReviewNotes(uniqueNotes(notes).filter(note=>
    noteBelongsToSection(note,prefs.section)&&noteMatchesKind(note,prefs.kind)&&
    (!prefs.tag||noteTags(note).includes(prefs.tag))&&(!prefs.paper||note.paper_id===prefs.paper)&&
    (prefs.color==='any'||noteColor(note)===prefs.color)&&
    (prefs.source==='any'||hasNoteSource(note)===(prefs.source==='with'))&&
    (!query||[noteBody(note),note.ai_source?.question,note.quote,note.paper_title,...noteTags(note)].join(' ').toLocaleLowerCase().includes(query))
  ),prefs.order);
}
// Page unique notes first. A multi-tag note appears once per group on that page;
// its repeated presentation never consumes another page slot or increases total.
export function reviewPage(notes,options={}){
  const size=reviewPreferences(options).size,pages=Math.max(1,Math.ceil(notes.length/size));
  const requested=Number.isFinite(options.page)?Math.trunc(options.page):1;
  const current=Math.max(1,Math.min(pages,requested));
  return {page:current,pages,size,total:notes.length,from:notes.length?(current-1)*size+1:0,
    to:Math.min(notes.length,current*size),items:notes.slice((current-1)*size,current*size)};
}
export function groupReviewNotes(notes,{group='time',order='desc',tag='',locale='zh-CN'}={}){
  const map=new Map();
  for(const note of uniqueNotes(notes)){
    const tags=noteTags(note);
    const keys=group==='tags'?(tag?[tag]:tags.length?tags:[null]):[localDayKey(noteTime(note))];
    for(const key of keys){if(!map.has(key))map.set(key,[]);map.get(key).push(note);}
  }
  const sign=order==='asc'?1:-1;
  const entries=[...map].sort(([a],[b])=>{
    if(a===null||b===null)return a===b?0:a===null?1:-1;
    return (group==='tags'?a.localeCompare(b,locale,{sensitivity:'base',numeric:true}):a.localeCompare(b))*sign;
  });
  return entries.map(([key,rows])=>({key:`${group}:${key===null?'missing':'value:'+key}`,
    value:key,rows:sortReviewNotes(rows,order),date:group==='time'&&key!==null?new Date(`${key}T12:00:00`):null}));
}

export function vocabularyContext(note){
  const term=comparable(note.quote||note.word),values=[note.source_sentence,note.sentence,note.context,
    ...(Array.isArray(note.segments)?note.segments.map(s=>s.quote):[])];
  return [...new Set(values.filter(value=>comparable(value)&&comparable(value)!==term).map(value=>string(value).trim()))];
}
export function createVocabularyReview(notes){
  return {entries:uniqueNotes(notes).filter(note=>note.kind==='vocabulary'),index:0,revealed:[],allVisible:false,showContext:true};
}
export function vocabularyReviewAction(state,action){
  if(!state)return state;
  switch(action.type){
    case 'reveal':return state.revealed.includes(state.index)?state:{...state,revealed:[...state.revealed,state.index]};
    case 'next':return {...state,index:Math.min(Math.max(0,state.entries.length-1),state.index+1)};
    case 'previous':return {...state,index:Math.max(0,state.index-1)};
    case 'show-all':return {...state,allVisible:true};
    case 'hide-all':return {...state,allVisible:false,revealed:[]};
    case 'context':return {...state,showContext:!!action.value};
    default:return state;
  }
}
export function vocabularyReviewCard(state){
  const note=state?.entries?.[state.index];
  if(!note)return null;
  const visible=state.allVisible||state.revealed.includes(state.index);
  const definition=string(note.content).trim();
  return {note,term:string(note.quote||note.word),context:state.showContext?vocabularyContext(note):[],
    visible,hasDefinition:!!definition,definition:visible?definition:null};
}
export function vocabularyKeyAction(event){
  if(event.repeat||event.defaultPrevented||event.isComposing||event.altKey||event.ctrlKey||event.metaKey)return null;
  if(event.target?.closest?.('input,textarea,select,button,a,[contenteditable="true"]'))return null;
  return event.key===' '||event.code==='Space'?'reveal':event.key==='ArrowRight'?'next':event.key==='ArrowLeft'?'previous':null;
}

// All-notes cards (PD-NTE-004, HOF-20261120-015) open as a short summary; a long note gets 展开全文 to read the rest.
// Long means more body text or lines, or a longer quote, than a collapsed card shows. Nothing is cut from the data.
export const NOTE_SUMMARY_LIMITS={content:240,lines:3,quote:160};
export function noteIsLong(note,limits=NOTE_SUMMARY_LIMITS){
  const content=noteBody(note).trim(),quote=String(note?.quote||'').trim();
  return content.length>limits.content||content.split(/\r?\n/).length>limits.lines||quote.length>limits.quote;
}
