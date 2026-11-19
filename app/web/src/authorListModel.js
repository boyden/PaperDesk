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

// Table summary: first two names in order, the rest as +N. The data itself is never shortened.
export function authorSummary(list){
  const names=authorNames(list);
  return {shown:names.slice(0,2),more:Math.max(0,names.length-2),total:names.length};
}
