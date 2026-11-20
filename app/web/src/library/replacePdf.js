// 替换 PDF (PD-REF-003): one entry shared by the reader's 资料 panel and the paper menu. The user picks a file and it is
// replaced at once: no second confirmation, no version choice. Cancelling the picker sends nothing. The server keeps the
// paper, its notes and attachments, backs up the old PDF with its anchors, and refuses a reader of the old file.

export const canReplacePdf=paper=>Boolean(paper?.filename);

// Opens the system file picker for one PDF; onFile runs only when a file was actually chosen.
export function choosePdfFile(onFile,doc=globalThis.document){
  const input=doc.createElement('input');
  input.type='file';input.accept='.pdf,application/pdf';
  input.addEventListener('change',()=>{const file=input.files?.[0];if(file)onFile(file);},{once:true});
  input.click();
}

// request is the app's api(path, options) helper.
export function replacePdf(request,paperId,file){
  const body=new FormData();body.append('file',file);
  return request('/papers/'+encodeURIComponent(paperId)+'/pdf',{method:'POST',body});
}

// What to tell the user after the server answered.
export function replacePdfMessage(result){
  return result?.replaced?'已替换 PDF，旧文件已备份':'所选文件与当前 PDF 相同，未替换';
}
