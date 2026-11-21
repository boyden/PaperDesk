export const ATTACHMENT_MAX_BYTES=30*1024*1024;
export const ATTACHMENT_NAME_ERROR='附件名称需为1至200个字符，不能含路径分隔符或控制字符';
export function attachmentName(value){
  const name=String(value??'').trim();
  return !name||Array.from(name).length>200||/[\/\\\u0000-\u001f\u007f-\u009f]/u.test(name)?{name,error:ATTACHMENT_NAME_ERROR}:{name,error:''};
}
export function attachmentFileError(file){return !file||!Number.isFinite(file.size)||file.size<1||file.size>ATTACHMENT_MAX_BYTES?'附件需为 1 字节至 30 MB':'';}
export function sortAttachments(items){return [...items].sort((a,b)=>(Number(b.created)||0)-(Number(a.created)||0)||(String(a.id)<String(b.id)?-1:String(a.id)>String(b.id)?1:0));}
export function upsertAttachment(items,saved){return sortAttachments([...items.filter(item=>item.id!==saved.id),saved]);}
export function attachmentDraftDirty(edit){return Boolean(edit&&edit.draft!==edit.item.name&&String(edit.draft).trim()!==edit.item.name);}
export function attachmentRenamePatch(edit){const result=attachmentName(edit.draft);if(result.error)throw new Error(result.error);return {name:result.name,expected_name:edit.item.name};}
/** Coalesces a pending user save, without turning a failed list read into a write retry. */
export function createAttachmentRenameSaver(){
  let pending=null;
  return {get busy(){return Boolean(pending);},save({edit,paperId,patch}){
    if(pending)return pending;
    let body;try{body=attachmentRenamePatch(edit);}catch(error){return Promise.reject(error);}
    if(body.name===edit.item.name)return Promise.resolve(edit.item);
    pending=Promise.resolve().then(()=>patch(edit.item.id,body)).then(saved=>{
      if(saved?.id!==edit.item.id||saved.paper_id!==paperId||saved.name!==body.name||saved.size!==edit.item.size||saved.created!==edit.item.created)throw new Error('附件改名结果尚未确认，请保留草稿后刷新列表。');
      return saved;
    }).finally(()=>{pending=null;});
    return pending;
  }};
}
// Compact size: bytes under 1 KB, then KB with one decimal under 1 MB, then MB.
export function attachmentSize(bytes){const n=Number(bytes)||0;return n<1024?n+' B':n<1024*1024?(n/1024).toFixed(1)+' KB':(n/1024/1024).toFixed(1)+' MB';}
// The extension stays visible when a long name is cut: base (truncatable) + extension (never cut). Dotfiles have no extension.
export function splitAttachmentName(name){const text=String(name??''),at=text.lastIndexOf('.');return at>0&&text.length-at<=10?{base:text.slice(0,at),ext:text.slice(at)}:{base:text,ext:''};}
const KINDS={image:/^(png|jpe?g|gif|webp|svg|bmp|tiff?|heic)$/,text:/^(pdf|docx?|txt|md|rtf|odt|tex|bib|ris|pptx?|key|html?)$/,table:/^(xlsx?|csv|tsv|ods|json)$/,archive:/^(zip|gz|tgz|rar|7z|tar|bz2)$/};
export function attachmentKind(name){const ext=splitAttachmentName(name).ext.slice(1).toLowerCase();return Object.keys(KINDS).find(kind=>KINDS[kind].test(ext))||'file';}
// Files from a drop: folders (directory entries, or the zero-byte typeless stand-in some browsers give) are reported, not uploaded.
export function droppedFiles(dataTransfer){
  const files=[],folders=[];
  const items=[...(dataTransfer?.items||[])].filter(item=>item.kind==='file');
  if(items.length){for(const item of items){const entry=item.webkitGetAsEntry?.(),file=item.getAsFile?.();if(entry?.isDirectory||!file)folders.push(entry?.name||file?.name||'');else files.push(file);}}
  else for(const file of dataTransfer?.files||[])(file.size===0&&!file.type&&!/\.[^.]+$/.test(file.name)?folders:files).push(file);
  return {files,folders};
}
