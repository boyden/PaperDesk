// Displayed page uses clipped surface area, not the restoration reading line or visible percentage.
// Candidates are in document order, so an exact area tie keeps the upper page, except the explicit document-end rule.
export function largestVisiblePage(viewport,candidates,{lastPage,atBottom=false}={}){
  const left=viewport.left,top=viewport.top,right=left+viewport.width,bottom=top+viewport.height;
  let page=null,largestArea=0;
  if(!(viewport.width>0&&viewport.height>0))return null;
  // At small zoom several complete pages can tie. Once the last page is fully visible at the scroll boundary,
  // it owns the terminal navigation state (PD-RDR-005); do not move the viewport or the restoration anchor.
  // One CSS pixel absorbs integer scroll extents versus subpixel page rectangles.
  if(atBottom){
    const last=candidates.find(candidate=>candidate.page===lastPage)?.bounds;
    if(last?.width>0&&last?.height>0&&last.left>=left-1&&last.top>=top-1&&last.left+last.width<=right+1&&last.top+last.height<=bottom+1)return lastPage;
  }
  for(const candidate of candidates){
    const rect=candidate.bounds;
    const width=Math.max(0,Math.min(right,rect.left+rect.width)-Math.max(left,rect.left));
    const height=Math.max(0,Math.min(bottom,rect.top+rect.height)-Math.max(top,rect.top));
    const area=width*height;
    if(area>largestArea){largestArea=area;page=candidate.page;}
  }
  return page;
}
