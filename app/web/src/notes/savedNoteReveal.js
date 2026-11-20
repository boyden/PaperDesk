// Shows a newly saved reader note without creating it again (PD-STC-008).
// Pure helpers: the caller supplies list reads, current panel view and UI effects.
import {noteBelongsToSection,noteMatchesKind,hasNoteSource,noteColor,noteTags,noteCategory} from './noteReviewModel.js';

export const NOTE_PANEL_CONDITIONS=Object.freeze({tag:'',color:'any',source:'any'});
const markKinds=['highlight','drawing','text'];

/** What the notes panel says when nothing is shown (PD-NTE-004): 'filtered' only when the tag/colour/source
 *  conditions hide notes of this category (clearing keeps the category); 'category' with the category to switch
 *  to when this category is empty but another has notes; 'none' when the paper has no notes at all. */
export function notesPanelEmptyState(notes,{category='all',...conditions}={}){
  const has=value=>notes.some(note=>noteMatchesPanel(note,{category:value}));
  if(has(category))return {kind:'filtered'};
  const {section}=noteCategory(category),sectionAll=section==='marks'?'marks':'all',otherAll=section==='marks'?'all':'marks';
  const target=[sectionAll,otherAll].find(value=>value!==category&&has(value));
  return target?{kind:'category',target}:{kind:'none'};
}

export function noteMatchesPanel(note,{category='all',tag='',color='any',source='any'}={}){
  const {section,kind}=noteCategory(category);
  return noteBelongsToSection(note,section)&&noteMatchesKind(note,kind)&&
    (!tag||noteTags(note).includes(tag))&&(color==='any'||noteColor(note)===color)&&
    (source==='any'||hasNoteSource(note)===(source==='with'));
}

// Smallest panel filter change that shows the note; filters it already passes are kept.
export function panelFiltersShowing(note,filters={}){
  const current={category:'all',...NOTE_PANEL_CONDITIONS,...filters};
  const only=values=>noteMatchesPanel(note,{category:'all',...NOTE_PANEL_CONDITIONS,...values});
  const fallback=markKinds.includes(note.kind)&&!noteBelongsToSection(note,'notes')?'marks':'all';
  return {
    category:noteMatchesPanel(note,{category:current.category})?current.category:fallback,
    tag:current.tag&&only({category:fallback,tag:current.tag})?current.tag:'',
    color:current.color!=='any'&&only({category:fallback,color:current.color})?current.color:'any',
    source:current.source!=='any'&&only({category:fallback,source:current.source})?current.source:'any',
  };
}

// visible: notes panel open on a matching view; filtered: open but hidden by filters;
// elsewhere: panel closed or on another tab; missing: the refreshed list lacks the note.
export function savedNotePlacement(note,{open=false,tab='',filters={}}={}){
  if(!note)return 'missing';
  if(!open||tab!=='notes')return 'elsewhere';
  return noteMatchesPanel(note,filters)?'visible':'filtered';
}

// After a successful create: re-read the list, then reveal or offer a view entry.
// A refresh failure offers a retry that only re-reads; it never repeats the create.
export async function announceSavedNote(options){
  const {id,message,reload,view,reveal,show,notify,text}=options;
  let rows;
  try{rows=await reload();}
  catch{notify(text.refreshFailed,{label:text.retry,run:()=>announceSavedNote(options)});return 'refresh-failed';}
  const note=id&&Array.isArray(rows)?rows.find(n=>n.id===id):null;
  const placement=savedNotePlacement(note,view());
  if(placement==='visible'){reveal(note.id);notify(message);}
  else if(placement==='missing')notify(message);
  else notify(message,{label:text.view,run:()=>show(note)});
  return placement;
}
