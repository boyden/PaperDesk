// Read-only progress summary for the status control (PD-LIB-005/011). Only stored, trusted values are shown;
// nothing is invented from the status (no fake 0%/100% or page 1).
export function readingProgressSummary(paper){
  if(!(Number(paper?.last_read_at)>0))return {kind:'none'};
  const known=paper.read_position_known===undefined||!!paper.read_position_known;
  const pages=Number(paper.pages),page=Number(paper.page),progress=Number(paper.reading_progress);
  const result={kind:'known'};
  if(known&&paper.reading_progress!=null&&Number.isFinite(progress)&&progress>=0)result.progress=Math.min(100,Math.round(progress));
  if(known&&Number.isInteger(page)&&page>=1&&(!(pages>0)||page<=pages)){result.page=page;if(Number.isInteger(pages)&&pages>0)result.pages=pages;}
  if(result.progress==null&&result.page==null)return {kind:'unknown'};
  return result;
}
