// Display-only reading of a saved vocabulary note (PD-NTE-012). Nothing is rewritten or generated:
// phonetics and meanings come only from the stored content; anything not safely recognised is
// shown as the original text.
import {isOldFileAnchor,OLD_FILE_REASON} from './noteAnchorModel.js';
import {dictionaryPhonetic,dictionarySections} from '../shared/requestPreviewActions.js';
import {vocabularyContext} from './noteReviewModel.js';

export function vocabularyEntry(note={}){
  const term=String(note.quote||note.word||'').trim();
  const content=String(note.content||'').trim();
  const sections=dictionarySections(content);
  // Merriam-Webster's own notation is named as such, never as IPA; its audio address is not shown.
  const phonetics=sections.pronunciation.map(line=>{const phonetic=dictionaryPhonetic(line);return phonetic&&{label:phonetic.label==='韦氏'?'韦氏音标':phonetic.label,notation:phonetic.notation};}).filter(Boolean);
  // Recognised only when the paragraphs are exactly phonetics, meanings and word forms.
  const recognised=phonetics.length===sections.pronunciation.length&&(phonetics.length>0||sections.wordForms.length>0)&&!/^#|^>|^```/m.test(content);
  if(!recognised){
    return {term,phonetics:[],text:content,raw:true,wordForms:[]};
  }
  return {term,phonetics,text:sections.meanings.join('\n'),raw:false,wordForms:sections.wordForms};
}

// Source shown on demand (tooltip and "查看出处"); never invented when missing.
export function vocabularySource(note={}){
  const page=Number.isSafeInteger(note.page)&&note.page>0?note.page:null;
  const title=String(note.paper_title||'').trim();
  const hasPaper=Boolean(note.paper_id);
  const oldFile=isOldFileAnchor(note);
  const reason=!hasPaper?'没有可用的来源论文':oldFile?OLD_FILE_REASON:!page?'来源页码未知，只能打开论文，不能精确定位':'';
  return {page,title,hasPaper,canLocate:hasPaper&&Boolean(page)&&!oldFile,reason,context:vocabularyContext(note)};
}
