import {folderPath} from '../library/folderDragModel.js';
import {moveTreeRows} from '../library/paperMenuModel.js';

// PD-RDR-002 folder row: one entry per membership with the folder's name, its full path for hover, and no internal ID.
// A membership whose folder is not (yet) known shows the unavailable text instead.
export function readerFolderRow(ids, folders, unavailable) {
  const list=Array.isArray(folders)?folders:[];
  return [...new Set(Array.isArray(ids)?ids:[])].map(id=>{
    const folder=list.find(item=>item.id===id),path=folder?folderPath(list,id):'';
    return {id,name:folder?.name||unavailable,path:path||unavailable};
  });
}

// The picker lists every folder in tree order (parents before children); folders whose parent is missing still
// appear at the end, so no membership is hidden.
export function folderTreeOrder(folders) {
  const list=Array.isArray(folders)?folders:[];
  const ordered=moveTreeRows(list,'',new Set(list.map(folder=>folder.id))).map(row=>row.folder);
  const seen=new Set(ordered.map(folder=>folder.id));
  return [...ordered,...list.filter(folder=>!seen.has(folder.id))];
}

const sameSet=(a,b)=>a.length===b.length&&a.every(id=>b.includes(id));

// 完成 writes the whole chosen set once, carrying the memberships it was based on (PD-FLD-005/008): a change made
// elsewhere meanwhile is refused (409) instead of overwritten. An unchanged choice writes nothing.
export function folderMembershipPatch(held, chosen) {
  const base=[...new Set(held||[])],next=[...new Set(chosen||[])];
  return sameSet(base,next)?null:{folder_ids:next,expected_fields:{folder_ids:base}};
}

// Saves the picker. Results: {ok:true,unchanged} | {ok:true,saved} | {ok:false,conflict:true,latest,error} | {ok:false,error}.
// A conflict re-reads the paper so the picker can show the current memberships; any other failure keeps the choice.
export async function saveReaderFolders({held,chosen,save,load}) {
  const patch=folderMembershipPatch(held,chosen);
  if(!patch)return {ok:true,unchanged:true};
  try{return {ok:true,saved:await save(patch)};}
  catch(error){
    if(error?.status!==409)return {ok:false,error};
    let latest=null;try{latest=await load();}catch{}
    return {ok:false,conflict:true,latest,error};
  }
}

// Missing fields remain editable in the full form, rather than filling the summary with placeholders. 文件夹 and 发表载体
// are the exceptions (PD-RDR-002, HOF-20261121-003): their rows stay, empty or not, so a value can be added in place.
const ALWAYS_SHOWN=new Set(['folder_ids','journal']);
export function presentReaderDetails(fields) {
  return Object.entries(fields).filter(([key,value])=>ALWAYS_SHOWN.has(key)||value!==null&&value!==undefined&&String(value).trim()!=='');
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

// PD-RDR-002 来源 (HOF-20261122-023): the current PDF's single source. A usable web page address is shown as a link;
// only a confirmed local upload reads "已上传 / Uploaded"; an unknown source or an unusable address reads
// "来源未知 / Source unknown" (a display rule; the record is not rewritten). The server sends web addresses only in
// their safe form (no credentials, signatures or tokens).
export function readerSource(source) {
  const url=source?.kind==='web'?webUrl(source.url):'';
  return url?{kind:'web',url}:source?.kind==='local'?{kind:'uploaded'}:{kind:'unknown'};
}

// 核对作者 (HOF-20261122-023, PD-LIB-016): what the reader shows for one metadata-repair check result. Rows are the
// proposed ordered list with the added names marked; only a 'complete' result can be saved, and the save writes the
// server's completed list (stored spellings kept). 'same', 'conflict' (possibly a manual edit) and a missing candidate
// show the server's reason and offer nothing to save.
export function authorCheckView(result) {
  const candidate=result?.author_candidate||null;
  const added=new Set(Array.isArray(candidate?.added)?candidate.added:[]);
  const names=Array.isArray(candidate?.proposed)?candidate.proposed:[];
  return {
    status:candidate?.status||'unconfirmed',
    rows:names.map((name,index)=>({name,added:added.has(index)})),
    added:added.size,
    canSave:Boolean(result?.authors_eligible&&candidate?.status==='complete'&&added.size),
    source:result?.author_source||candidate?.source||'',
    reason:result?.author_reason||'',
  };
}

// PD-RDR-002 / PD-LIB-011: the summary stars use the same 0–5 importance as the library list.
export function readerImportance(value) {
  const number=Number(value);
  return Number.isInteger(number)&&number>=0&&number<=5?number:0;
}

// One click saves immediately: show the target at once, send it with the confirmed value as the
// expected one (a concurrent change is rejected, not overwritten), and fall back to the confirmed
// value when the save fails. Only importance is submitted, so other fields and drafts are untouched.
export async function saveReaderImportance({confirmed,next,save,show}) {
  const before=readerImportance(confirmed),target=readerImportance(next);
  if(target===before)return {ok:true,value:before};
  show(target);
  try{
    const saved=await save({importance:target,expected_fields:{importance:before}});
    const value=readerImportance(saved?.importance??target);show(value);
    return {ok:true,value,saved};
  }catch(error){show(before);return {ok:false,value:before,error};}
}

// PD-RDR-002 发表载体 (HOF-20261121-003 r1): the in-place editor writes only journal, with the value it started from as
// the expected one (a change made elsewhere meanwhile is refused with 409, never overwritten). Whitespace is collapsed;
// an unchanged value writes nothing; clearing is allowed. The server marks a venue written here as manual (PD-REF-003).
export const venueKey=value=>String(value??'').normalize('NFKC').replace(/\s+/g,' ').trim().toLowerCase();
export function venuePatch(confirmed,next) {
  const base=String(confirmed??''),value=String(next??'').replace(/\s+/g,' ').trim();
  return value===base.replace(/\s+/g,' ').trim()?null:{journal:value,expected_fields:{journal:base}};
}

// PD-REF-003 替换时的 Venue: the venue recognised in a replacing PDF while a manual venue was kept. Offered only while
// it differs from the stored venue; 使用 writes it as the venue, 忽略 clears the offer alone.
export function venueCandidate(paper) {
  const candidate=String(paper?.journal_candidate??'').trim();
  return candidate&&venueKey(candidate)!==venueKey(paper?.journal)?candidate:'';
}
export const adoptVenueCandidatePatch=paper=>({journal:venueCandidate(paper),expected_fields:{journal:String(paper?.journal??'')}});
export const dismissVenueCandidatePatch=paper=>({journal_candidate:'',expected_fields:{journal_candidate:String(paper?.journal_candidate??'')}});

// Results as saveReaderFolders: {ok:true,unchanged} | {ok:true,saved} | {ok:false,conflict:true,latest,error} | {ok:false,error}.
export async function saveReaderVenue({patch,save,load}) {
  if(!patch)return {ok:true,unchanged:true};
  try{return {ok:true,saved:await save(patch)};}
  catch(error){
    if(error?.status!==409)return {ok:false,error};
    let latest=null;try{latest=await load();}catch{}
    return {ok:false,conflict:true,latest,error};
  }
}
