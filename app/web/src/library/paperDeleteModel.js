// Deleting a paper (PD-LIB-013, HOF-20261120-011): which results the confirmation offers and what it says. Pure: no I/O.
import {folderIds} from './libraryFolderActions.js';

// The folder the paper is being deleted from: a real folder the paper is in. 全部文献, 继续阅读 and 未分类 have none,
// and a stale list (the paper already left that folder, or the folder is gone) offers no removal either.
export function deleteFolderScope(paper,scopeId,folders){
  if(!paper||!scopeId||!folderIds(paper).includes(scopeId))return null;
  return folders.find(folder=>folder.id===scopeId)||null;
}

// In a folder: 从此文件夹移除 and 从文献库删除; elsewhere only 从文献库删除.
export const deleteChoices=folder=>folder?['remove','delete']:['delete'];

// Related data that deleting the paper also removes, in display order. Counts come from the paper's own lists;
// null means that list could not be read.
export const IMPACT_KINDS=[['pdf','PDF'],['replaced','旧 PDF 备份'],['notes','笔记'],['translations','译文'],['attachments','附件'],['chats','AI 对话'],['reading','阅读记录']];

const count=rows=>Array.isArray(rows)?rows.length:null;
// counts: {notes,translations,attachments,chats} as arrays (or null when unread) and replaced, the number of old-PDF
// backups kept from replacements before they stopped being made (PD-LIB-013; null when unread). Returns {kinds,known}.
export function deleteImpact(paper,lists={}){
  const counts={notes:count(lists.notes),translations:count(lists.translations),attachments:count(lists.attachments),chats:count(lists.chats),
    replaced:Number.isInteger(lists.replaced)?lists.replaced:null};
  const known=Object.values(counts).every(value=>value!==null);
  const has={pdf:!!paper?.filename,replaced:counts.replaced>0,reading:Number(paper?.last_read_at)>0||Number(paper?.reading_progress)>0,
    notes:counts.notes>0,translations:counts.translations>0,attachments:counts.attachments>0,chats:counts.chats>0};
  return {kinds:IMPACT_KINDS.filter(([id])=>has[id]).map(([id])=>id),known};
}

// "PDF、笔记和译文" / "PDF, notes and translations".
export function joinLabels(labels,language='zh'){
  if(labels.length<2)return labels[0]||'';
  const head=labels.slice(0,-1).join(language==='en'?', ':'、');
  return head+(language==='en'?' and ':'和')+labels.at(-1);
}

// The single impact line under the title. `label` translates one kind label; `phrase` fills the sentence templates.
export function deleteImpactText(paper,lists,{label=text=>text,language='zh'}={}){
  const {kinds,known}=deleteImpact(paper,lists);
  if(!known)return {kind:'unknown'};
  if(!kinds.length)return {kind:'none'};
  const names=Object.fromEntries(IMPACT_KINDS);
  return {kind:'list',list:joinLabels(kinds.map(id=>label(names[id])),language)};
}

// What 从此文件夹移除 leaves: the other folders, or (for the last one) 未分类.
export const removalLeavesUnfiled=(paper,folderId)=>folderIds(paper).filter(id=>id!==folderId).length===0;
