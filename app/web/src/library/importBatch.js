// Import batch report (PD-LIB-001): one entry per chosen file, counted from what the server actually returned.
// The report survives closing its panel; "view results" shows exactly the papers it names, and the current
// library scope only changes when the user asks for that.

const isPdf=file=>String(file?.name||'').toLowerCase().endsWith('.pdf');

// Folder picks ignore non-PDF files (PD-LIB-002); explicitly chosen or dropped non-PDF files are reported as
// failures with a reason, without blocking the PDFs next to them.
export function createImportReport(files,{folderPick=false}={}){
  const list=Array.from(files||[]);
  const items=[];let ignored=0;
  list.forEach((file,index)=>{
    if(isPdf(file))items.push({key:index,name:file.name,file,status:'pending',paperId:'',error:'',retryable:true});
    else if(folderPick)ignored++;
    else items.push({key:index,name:file.name,file:null,status:'failed',paperId:'',error:'not-pdf',retryable:false});
  });
  return {items,ignored,cancelled:false,running:false};
}

export function hasPdf(report){return report.items.some(item=>item.retryable);}

export function importCounts(report){
  const counts={total:report.items.length,added:0,duplicate:0,failed:0,cancelled:0,pending:0};
  for(const item of report.items)counts[item.status]++;
  return counts;
}

// Papers the user can open from this batch: new ones and the existing records that duplicates resolved to.
export function importedPaperIds(report){
  return [...new Set(report.items.filter(item=>item.paperId&&['added','duplicate'].includes(item.status)).map(item=>item.paperId))];
}

export function retryableItems(report){
  return report.items.filter(item=>item.retryable&&['failed','cancelled'].includes(item.status));
}

// Runs the pending entries one by one. Cancelling stops before the next file; the file already sent is
// still recorded with its real result, the rest are marked as not started.
export async function runImport(report,{send,isCancelled=()=>false,onProgress=()=>{}}){
  const queue=report.items.filter(item=>item.status==='pending');
  report.running=true;report.cancelled=false;
  for(let i=0;i<queue.length;i++){
    const item=queue[i];
    if(isCancelled()){for(const rest of queue.slice(i))rest.status='cancelled';report.cancelled=true;break;}
    onProgress({index:i,total:queue.length,item});
    try{
      const result=await send(item);
      item.paperId=result?.paper?.id||'';
      item.status=result?.duplicate?'duplicate':'added';item.error='';
    }catch(error){item.status='failed';item.error=error?.message||String(error);}
  }
  report.running=false;
  return report;
}

// Retrying puts the unfinished entries back in the same report so totals stay those of the original batch.
export function prepareRetry(report){
  for(const item of retryableItems(report)){item.status='pending';item.error='';}
  report.cancelled=false;
  return report;
}
