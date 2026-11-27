// Export bytes must pass the same-origin HTTP contract before the browser saves them.
export const exportFiles={
  original:{filename:'original.pdf',mime:'application/pdf'},pdf:{filename:'annotated.pdf',mime:'application/pdf'},
  md:{filename:'reading-notes.zip',mime:'application/zip'},html:{filename:'reading-notes.html',mime:'text/html'},
  bib:{filename:'reference.bib',mime:'text/plain'},ris:{filename:'reference.ris',mime:'application/x-research-info-systems'},
  backup:{filename:'paperdesk-backup.zip',mime:'application/zip'},
  csv:{filename:'table.csv',mime:'text/csv'},attachment:{filename:'attachment',mime:'application/octet-stream'},
};

export function downloadFilename(disposition,fallback){
  let value='';
  const encoded=/filename\*\s*=\s*UTF-8''([^;]+)/i.exec(disposition||'');
  if(encoded){try{value=decodeURIComponent(encoded[1].trim());}catch{/* Use the ordinary filename or fallback. */}}
  if(!value){const plain=/filename\s*=\s*(?:"((?:\\.|[^"\\])*)"|([^;]+))/i.exec(disposition||'');value=(plain?.[1]?.replace(/\\(.)/g,'$1')||plain?.[2]||'').trim();}
  value=value.split(/[\\/]/).at(-1).replace(/[\u0000-\u001f\u007f]/g,'').trim();
  return value&&value!=='.'&&value!=='..'?value:fallback;
}

export async function controlledDownload(href,{filename,mime,signal},environment=globalThis){
  const origin=environment.location.origin,url=new URL(href,origin);
  if(url.origin!==origin||!url.pathname.startsWith('/api/'))throw new Error('下载地址无效。');
  const response=await environment.fetch(url.href,{method:'GET',credentials:'same-origin',redirect:'error',signal,headers:{Accept:mime}});
  if(!response.ok){
    let detail='';
    if((response.headers.get('content-type')||'').split(';')[0].trim()==='application/json'){
      try{const data=await response.json();if(typeof data.detail==='string')detail=data.detail;}catch{/* Keep the status when no valid error detail exists. */}
    }
    const error=new Error(detail||'下载失败，请重试。');error.status=response.status;throw error;
  }
  if(response.redirected||response.url&&new URL(response.url,origin).origin!==origin)throw new Error('下载地址无效。');
  const contentType=(response.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
  if(contentType!==mime)throw new Error('下载文件类型不符，请重试。');
  const blob=await response.blob();
  if(!blob.size)throw new Error('下载文件为空，请重试。');
  if(signal?.aborted)throw new DOMException('Aborted','AbortError');
  const name=downloadFilename(response.headers.get('content-disposition'),filename),objectUrl=environment.URL.createObjectURL(blob);
  let anchor;
  try{anchor=environment.document.createElement('a');anchor.href=objectUrl;anchor.download=name;environment.document.body.appendChild(anchor);anchor.click();}
  finally{anchor?.remove();environment.setTimeout(()=>environment.URL.revokeObjectURL(objectUrl),1000);}
  return {filename:name,bytes:blob.size,mime:contentType};
}
