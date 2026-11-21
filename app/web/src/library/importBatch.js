// Import batch report (PD-LIB-001): one entry per chosen file, counted from what the server actually returned.
// The report survives closing its panel; "view results" shows exactly the papers it names, and the current
// library scope only changes when the user asks for that.
//
// Every file gets its own status: queued, added (新增), duplicate (已在库), pending (待确认: same title or the title
// must be confirmed; the server holds the file), replaced (已替换), attached (已添加 PDF), kept (未替换), failed or
// cancelled. A pending file never counts as added; it waits while the other files continue.

const isPdf=file=>String(file?.name||'').toLowerCase().endsWith('.pdf');
let sequence=0;
// One request id per file, kept across retries, so a retry or a lost response never imports or stages a file twice.
export function newRequestId(){sequence+=1;return 'local-'+Date.now().toString(36)+'-'+sequence.toString(36)+'-'+Math.random().toString(36).slice(2,10);}

// Folder picks ignore non-PDF files (PD-LIB-002); explicitly chosen or dropped non-PDF files are reported as
// failures with a reason, without blocking the PDFs next to them.
export function createImportReport(files,{folderPick=false}={}){
  const list=Array.from(files||[]);
  const items=[];let ignored=0;
  list.forEach((file,index)=>{
    if(isPdf(file))items.push({key:index,name:file.name,file,requestId:newRequestId(),status:'queued',paperId:'',error:'',retryable:true,pending:null});
    else if(folderPick)ignored++;
    else items.push({key:index,name:file.name,file:null,requestId:'',status:'failed',paperId:'',error:'not-pdf',retryable:false,pending:null});
  });
  return {items,ignored,cancelled:false,running:false};
}

export function hasPdf(report){return report.items.some(item=>item.retryable);}

export const STATUSES=['queued','added','duplicate','pending','replaced','attached','kept','failed','cancelled'];

export function importCounts(report){
  const counts={total:report.items.length};
  for(const status of STATUSES)counts[status]=0;
  for(const item of report.items)counts[item.status]++;
  return counts;
}

// Papers the user can open from this batch: new ones, the existing records that duplicates resolved to, and the
// papers whose PDF was replaced or added. Pending and kept files name no paper.
export function importedPaperIds(report){
  return [...new Set(report.items.filter(item=>item.paperId&&['added','duplicate','replaced','attached'].includes(item.status)).map(item=>item.paperId))];
}

export function retryableItems(report){
  return report.items.filter(item=>item.retryable&&['failed','cancelled'].includes(item.status));
}

export function pendingItems(report){return report.items.filter(item=>item.status==='pending');}

const OUTCOME={imported:'added',existing:'duplicate',replaced:'replaced',attached:'attached',discarded:'kept',pending:'pending'};

// One server answer (an upload or a decision) applied to its file.
export function applyResult(item,result){
  const status=OUTCOME[result?.status];
  if(!status){item.status='failed';item.error='gone';item.pending=null;return item;}
  item.status=status;item.error='';
  item.paperId=result?.paper?.id||'';
  item.pending=status==='pending'?result.pending||null:null;
  return item;
}

// The result of a decision made in the waiting list, applied to the batch file with that request id (if any).
export function applyDecision(report,id,result){
  const item=report?.items.find(entry=>entry.requestId===id);
  if(item)applyResult(item,result);
  return report;
}

// Runs the queued entries one by one. Cancelling stops before the next file; the file already sent is
// still recorded with its real result, the rest are marked as not started.
export async function runImport(report,{send,isCancelled=()=>false,onProgress=()=>{}}){
  const queue=report.items.filter(item=>item.status==='queued');
  report.running=true;report.cancelled=false;
  for(let i=0;i<queue.length;i++){
    const item=queue[i];
    if(isCancelled()){for(const rest of queue.slice(i))rest.status='cancelled';report.cancelled=true;break;}
    onProgress({index:i,total:queue.length,item});
    try{applyResult(item,await send(item));}
    catch(error){item.status='failed';item.error=error?.message||String(error);}
  }
  report.running=false;
  return report;
}

// Retrying puts the unfinished entries back in the same report so totals stay those of the original batch.
export function prepareRetry(report){
  for(const item of retryableItems(report)){item.status='queued';item.error='';}
  report.cancelled=false;
  return report;
}
