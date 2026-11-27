// Editable note fields only. Provenance is kept on the original note object.
import {answerFooter} from '../shared/aiAnswerFooterModel.js';
export const NOTE_COLORS=['yellow','blue','pink','purple','orange'];
const string=value=>typeof value==='string'?value:'';
// The server may project the personal body out of a strictly recognized, historical AI
// wrapper. Keep the stored content intact as the conditional-write baseline.
export function noteBody(note,unverifiableLabel='不可验证'){
  const content=typeof note?.personal_content==='string'?note.personal_content:string(note?.content);
  // An authoritative original answer can reuse its chat rendering. User-edited
  // Markdown, including text that resembles a footer, is always left verbatim.
  return note?.ai_source&&content===note.ai_source.answer?answerFooter(content,[],unverifiableLabel).body:content;
}
export function canMoveNotePage(note){
  return !note.ai_source&&Number.isSafeInteger(note.page)&&note.page>0&&!string(note.quote).trim()&&
    !note.rects?.length&&!note.segments?.length&&(!note.geometry||!Object.keys(note.geometry).length);
}
export function parseNoteTags(value){
  const supplied=Array.isArray(value)?value:string(value).split(/[,，\n]/u),seen=new Set(),result=[];
  for(const item of supplied){
    const tag=string(item).trim().replace(/^#+/u,'').trim(),key=tag.toLocaleLowerCase();
    if(tag&&!seen.has(key)){seen.add(key);result.push(tag);}
  }
  return result;
}
export function noteEditorDraft(note={},unverifiableLabel='不可验证'){
  const unlocatedNew=!note.id&&(!note.page||note.page===0)&&!string(note.quote).trim()&&!note.rects?.length&&!note.segments?.length&&!Object.keys(note.geometry||{}).length;
  return {content:noteBody(note,unverifiableLabel),tags:parseNoteTags(note.tags||[]).join(', '),
    color:NOTE_COLORS.includes(note.color)?note.color:'yellow',page:String(note.page??0),kind:unlocatedNew?'summary':note.kind||'excerpt'};
}
export function noteEditorDirty(note,draft,unverifiableLabel='不可验证'){
  const initial=noteEditorDraft(note,unverifiableLabel);
  return draft.content!==initial.content||JSON.stringify(parseNoteTags(draft.tags))!==JSON.stringify(parseNoteTags(initial.tags))||
    draft.color!==initial.color||(canMoveNotePage(note)&&draft.page!==initial.page)||(!note.id&&draft.kind!==initial.kind);
}
export function noteEditorValues(note,draft,pages=0,unverifiableLabel='不可验证'){
  if(Array.from(draft.content).length>2200000)throw new Error('笔记内容过长，请减少图片或拆分后保存。');
  if(!draft.content.trim()&&!string(note.quote).trim()&&!note.rects?.length&&!note.segments?.length&&!Object.keys(note.geometry||{}).length)throw new Error('请先填写笔记内容。');
  const tags=parseNoteTags(draft.tags);
  if(tags.length>30||tags.some(tag=>Array.from(tag).length>60))throw new Error('最多保存30个标签，每个标签最多60个字符。');
  if(!NOTE_COLORS.includes(draft.color))throw new Error('请选择有效的笔记颜色。');
  const initial=noteEditorDraft(note,unverifiableLabel),values={};
  if(!note.id||draft.content!==initial.content)values.content=draft.content;
  if(!note.id||JSON.stringify(tags)!==JSON.stringify(parseNoteTags(initial.tags)))values.tags=tags;
  if(!note.id||draft.color!==initial.color)values.color=draft.color;
  if(!note.id)values.kind=draft.kind;
  if((!note.id||draft.page!==initial.page)&&(canMoveNotePage(note)||(!note.id&&!note.quote&&!note.rects?.length&&!note.segments?.length&&!Object.keys(note.geometry||{}).length))){
    const value=Number(draft.page);
    if(!note.id&&value===0){values.page=0;values.kind='summary';}
    else{
      if(!Number.isSafeInteger(pages)||pages<1)throw new Error('尚未取得论文总页数，请保留当前归属页。');
      if(!Number.isSafeInteger(value)||value<1||value>pages)throw new Error(`页码应为1–${pages}之间的整数。`);
      values.page=value;
    }
  }
  return values;
}
export function suggestedNoteTags(content){
  const plain=string(content).replace(/```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]*`|https?:\/\/\S+/gu,' ');
  return parseNoteTags([...plain.matchAll(/(?:^|\s)#([^\s#.,，。:：;；!?！？/<>]{1,60})/gu)].map(match=>match[1]));
}
