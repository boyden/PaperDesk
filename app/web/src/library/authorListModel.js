// Ordered author list operations (PD-LIB-016). Pure: every edit returns the next whole array.
// Names keep the user's text; only surrounding whitespace is trimmed. Duplicates are allowed.
export class AuthorListError extends Error{}

export const authorNames=value=>Array.isArray(value)?value.map(name=>String(name??'')):[];

function name(value){
  const text=String(value??'').trim();
  if(!text)throw new AuthorListError('作者姓名不能为空');
  return text;
}

export function addAuthor(list,value){return [...authorNames(list),name(value)];}
export function renameAuthor(list,index,value){
  const next=authorNames(list);
  if(index<0||index>=next.length)throw new AuthorListError('这位作者已不在列表中');
  next[index]=name(value);return next;
}
export function removeAuthor(list,index){
  const next=authorNames(list);
  if(index<0||index>=next.length)throw new AuthorListError('这位作者已不在列表中');
  next.splice(index,1);return next;
}
export function moveAuthor(list,from,to){
  const next=authorNames(list);
  if(from<0||from>=next.length)return next;
  const target=Math.max(0,Math.min(next.length-1,to));
  const [item]=next.splice(from,1);next.splice(target,0,item);return next;
}
export const sameAuthors=(left,right)=>JSON.stringify(authorNames(left))===JSON.stringify(authorNames(right));

// Table summary (PD-LIB-016 r31): up to five names in order, the rest as +N (N = authors not shown in full).
// With a measured cell, fewer names are shown so the names, the +N badge and the reserved entry space fit;
// the first name is always shown (it may ellipsize). The data itself is never shortened.
export const AUTHOR_SUMMARY_MAX=5;
export const AUTHOR_SEPARATOR='; ';
const SUMMARY_GAP=4;
// +N badge: 4 px padding each side, about 6.5 px per character at 11 px.
export const authorBadgeWidth=more=>8+Math.ceil(6.5*String('+'+more).length);
// width: the cell's inner width in px (null = not measured, show up to five); measure(text) returns the text width;
// reserved: px kept for the edit entry after the badge.
export function authorSummary(list,{width=null,measure=null,reserved=0,badge=authorBadgeWidth}={}){
  const names=authorNames(list),cap=Math.min(names.length,AUTHOR_SUMMARY_MAX);
  let count=cap;
  if(cap>1&&Number.isFinite(width)&&typeof measure==='function'){
    count=1;
    for(let k=cap;k>1;k--){
      const more=names.length-k,need=measure(names.slice(0,k).join(AUTHOR_SEPARATOR))+(more?SUMMARY_GAP+badge(more):0)+reserved;
      if(need<=width){count=k;break;}
    }
  }
  return {shown:names.slice(0,count),more:names.length-count,total:names.length};
}
