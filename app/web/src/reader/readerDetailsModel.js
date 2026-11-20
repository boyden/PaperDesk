import {folderPath} from '../library/folderDragModel.js';

// Keep IDs out of the interface, even while folder metadata is loading.
export function readerFolderNames(ids, folders, unavailable) {
  const list=Array.isArray(folders)?folders:[];
  return (Array.isArray(ids)?ids:[]).map(id=>folderPath(list,id)||unavailable).join('、');
}

// Missing fields remain editable in the full form, rather than filling the summary with placeholders.
export function presentReaderDetails(fields) {
  return Object.entries(fields).filter(([,value])=>value!==null&&value!==undefined&&String(value).trim()!=='');
}

// PD-RDR-002: a recognizable DOI (bare, doi:, doi.org or dx.doi.org form) links to its https://doi.org/ address;
// anything else gets no link. Pure string work: nothing is requested until the user clicks.
export function doiHref(value) {
  const text=String(value??'').trim().replace(/^doi:\s*/i,'');
  const path=text.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i,'');
  let doi=path;
  if(path!==text){try{doi=decodeURIComponent(path);}catch{return '';}}
  if(!/^10\.\d{4,9}\/\S+$/.test(doi))return '';
  return 'https://doi.org/'+encodeURIComponent(doi).replace(/%2F/gi,'/');
}

function webUrl(value) {
  if(typeof value!=='string'||!value||value.length>2048)return '';
  try{const url=new URL(value);return (url.protocol==='http:'||url.protocol==='https:')&&url.hostname?value:'';}catch{return '';}
}

// Recorded sources as shown: every usable web URL first, then the local upload; nothing recorded is "unknown".
export function readerSources(sources) {
  const list=Array.isArray(sources)?sources:[];
  const urls=[...new Set(list.filter(s=>s?.kind==='web').map(s=>webUrl(s.url)).filter(Boolean))];
  const items=[...urls.map(url=>({kind:'web',url})),...(list.some(s=>s?.kind==='local')?[{kind:'local'}]:[])];
  return items.length?items:[{kind:'unknown'}];
}
