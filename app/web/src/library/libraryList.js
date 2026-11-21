// Pure helpers for the library table: sorting, paging and folder paths.
const number=value=>{const n=parseFloat(value);return Number.isFinite(n)?n:null;};
const text=value=>String(value??'').trim()||null;
// Missing values always sort last, whatever the direction.
export const SORT_FIELDS={
  last_read:{get:p=>p.last_read_at||null,dir:'desc'},
  updated:{get:p=>p.updated||null,dir:'desc'},
  created:{get:p=>p.created||null,dir:'desc'},
  title:{get:p=>text(p.title),dir:'asc',text:true},
  authors:{get:p=>text((Array.isArray(p.authors)?p.authors:[]).join('; ')),dir:'asc',text:true},
  year:{get:p=>number(p.year),dir:'desc'},
  impact:{get:p=>number(p.impact_factor),dir:'desc'},
  importance:{get:p=>p.importance>0?p.importance:null,dir:'desc'},
};
export const defaultDirection=key=>(SORT_FIELDS[key]||SORT_FIELDS.updated).dir;
export function sortPapers(rows,key,dir=defaultDirection(key)){
  const field=SORT_FIELDS[key]||SORT_FIELDS.updated,sign=dir==='asc'?1:-1;
  const tie=(a,b)=>String(a.id??'').localeCompare(String(b.id??''));
  return [...rows].sort((a,b)=>{
    const x=field.get(a),y=field.get(b);
    if(x===null||y===null)return x===y?tie(a,b):x===null?1:-1;
    const order=field.text?String(x).localeCompare(String(y)):x-y;
    return order*sign||tie(a,b);
  });
}

export function pageSelection(rows,selected){
  const ids=new Set(selected),count=rows.reduce((n,p)=>n+Number(ids.has(p.id)),0);
  return {all:rows.length>0&&count===rows.length,some:count>0&&count<rows.length};
}
export function togglePageSelection(selected,rows,checked){
  const result=new Set(selected);
  for(const paper of rows)checked?result.add(paper.id):result.delete(paper.id);
  return [...result];
}
export const PAGE_SIZES=[20,50,100];
export function pageSlice(rows,page,size){
  const pages=Math.max(1,Math.ceil(rows.length/size)),current=Math.min(Math.max(1,page),pages);
  return {pages,page:current,items:rows.slice((current-1)*size,current*size),from:rows.length?(current-1)*size+1:0,to:Math.min(rows.length,current*size)};
}
// Page buttons: first, neighbours of the current page, last; '…n' marks a gap before n.
export function pageNumbers(page,pages){
  const wanted=[...new Set([1,page-1,page,page+1,pages])].filter(n=>n>=1&&n<=pages).sort((a,b)=>a-b),out=[];
  wanted.forEach((n,i)=>{if(i&&n-wanted[i-1]>1)out.push('…'+n);out.push(n);});
  return out;
}
export function folderChain(folders,current){
  const chain=[],seen=new Set();
  for(let f=current;f&&!seen.has(f.id);f=folders.find(x=>x.id===f.parent_id)){seen.add(f.id);chain.unshift(f);}
  return chain;
}
// QA A30: in a narrow library each paper is its title over one line "first author +N · year · status".
export function narrowPaperLine(paper,statusName=''){
  const authors=(Array.isArray(paper?.authors)?paper.authors:[]).map(text).filter(Boolean);
  const who=authors.length?authors[0]+(authors.length>1?' +'+(authors.length-1):''):'';
  return [who,text(paper?.year),statusName].filter(Boolean).join(' · ');
}
