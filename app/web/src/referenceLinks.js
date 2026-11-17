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
