// Pure matching: no requests, and no guessed reference is substituted for a missing one.
export function parseReferenceLabels(marker){
  const value=String(marker).replace(/［/g,'[').replace(/］/g,']').replace(/\s/g,'');
  if(!/^\[\d{1,3}(?:[,，;；–—−-]\d{1,3})*\]$/.test(value))return [];
  const labels=[];
  for(const part of value.slice(1,-1).split(/[,，;；]/)){
    const endpoints=part.split(/[–—−-]/).map(Number);
    if(endpoints.length>2||endpoints.some(n=>n<1)||endpoints[1]<endpoints[0])return [];
    const end=endpoints[1]??endpoints[0];
    if(end-endpoints[0]>100||labels.length+end-endpoints[0]>150)return [];
    for(let n=endpoints[0];n<=end;n++)if(!labels.includes(String(n)))labels.push(String(n));
  }
  return labels;
}
const key=s=>String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
export function referenceLinkForWord(words,index,references=[]){
  const start=Math.max(0,index-14),end=Math.min(words.length,index+15);
  const windowWords=words.slice(start,end),offsets=[];
  let joined='';
  windowWords.forEach(w=>{offsets.push([joined.length,joined.length+String(w.text).length]);joined+=w.text+' ';});
  const [wordStart,wordEnd]=offsets[index-start];
  for(const match of joined.matchAll(/[\[［]\s*\d{1,3}(?:\s*[,，;；–—−-]\s*\d{1,3})*\s*[\]］]/g)){
    if(match.index>=wordEnd||match.index+match[0].length<=wordStart)continue;
    const labels=parseReferenceLabels(match[0]);
    if(labels.length)return {type:'reference',labels,label:'['+labels.join(',')+']'};
  }
  // Author/year links activate only when the parsed bibliography contains a match.
  for(const match of joined.matchAll(/\b([A-ZÀ-ÖØ-Þ][A-Za-zÀ-ÖØ-öø-ÿ'’\-]+)(?:\s+(?:et\s+al\.?|and\s+[A-Z][\w’'\-]+|&\s*[A-Z][\w’'\-]+))?\s*[,，]?\s*[（(]?\s*((?:19|20)\d{2}[a-z]?)\s*[)）]?/g)){
    if(match.index>=wordEnd||match.index+match[0].length<=wordStart)continue;
    const found=references.filter(r=>r.author_key===key(match[1])&&String(r.year).toLowerCase()===match[2].toLowerCase());
    if(found.length)return {type:'author-reference',referenceIds:found.map(r=>r.id),label:match[0].trim()};
  }
  return null;
}
// A PDF internal link points at (page, x, y) in normalized page coordinates.
// Publishers usually aim the link a line or two above an entry's first line,
// i.e. inside the previous entry, so pick the entry that *starts* at or just
// below the target in the same column. Only if none starts nearby, accept an
// entry that strictly contains the target. Otherwise return null: an unmatched
// link keeps its normal jump instead of a guessed entry.
export function referenceAtDestination(references,page,x,y,reach=0.03){
  if(!Number.isFinite(page)||!Number.isFinite(y))return null;
  const sameColumn=([rx,,rw])=>!Number.isFinite(x)||(x>=rx-0.06&&x<=rx+rw+0.02);
  let best=null,bestGap=Infinity,inside=null;
  for(const item of references||[]){
    const positions=item.positions?.length?item.positions:item.rect?[{page:item.page,rect:item.rect}]:[];
    const start=positions[0];
    if(start?.page===page&&start.rect&&sameColumn(start.rect)){
      const gap=start.rect[1]-y;
      if(gap>=-0.006&&gap<=reach&&gap<bestGap){bestGap=gap;best=item;}
    }
    if(!inside)for(const {page:p,rect} of positions)if(p===page&&rect&&sameColumn(rect)&&y>=rect[1]&&y<=rect[1]+rect[3]){inside=item;break;}
  }
  return best||inside;
}

// The server owns source-link validation. The display layer also refuses active
// schemes, relative URLs and credentials; derive the visible host from the same
// URL used for navigation rather than trusting a supplied source/label string.
export function referenceTarget(value){
  if(typeof value!=='string'||/[\s\u0000-\u001f\u007f]/u.test(value))return null;
  try{
    const target=new URL(value);
    if(!['http:','https:'].includes(target.protocol)||!target.hostname||target.username||target.password)return null;
    return {url:value,hostname:target.hostname.replace(/^www\./u,'')};
  }catch{return null;}
}
export const referenceSourceLinks=item=>(item?.links||[]).filter(link=>referenceTarget(link?.url));

// Link state of one reference card (PD-REF-001): 'missing' = entry not recognised,
// 'unlinked' = recognised but the source gives no definite link and nothing local
// matches (a search entry is not a link), 'linked' otherwise.
export function referenceLinkState(item){
  if(!item||item.missing)return 'missing';
  return referenceSourceLinks(item).length||(item.local_matches||[]).length?'linked':'unlinked';
}

// Actions of one row in the reader's reference list (PD-REF-001). One primary action:
// an existing library paper, else the first source link, else — only for an unlinked
// entry — a search, which is labelled as a search and never as a matched link.
// The remaining actions go into the row's "more" menu.
export function referenceRowActions(item,{details=true}={}){
  const state=referenceLinkState(item),match=(item?.local_matches||[])[0],link=referenceSourceLinks(item)[0];
  const primary=state==='missing'?null:match?{kind:'local',match}:link?{kind:'link',url:link.url,source:link.source||''}:referenceTarget(item.search_url)?{kind:'search',url:item.search_url}:null;
  const more=[details&&'details',item?.page&&'locate',state!=='missing'&&'copy'].filter(Boolean);
  return {state,primary,more};
}
