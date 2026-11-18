// UI source inspection uses only the original task selection, never the current PDF page.
export function selectionSourceSnapshot(paperTitle,selection={}){
  const quote=String(selection.quote||'');
  const raw=selection.segments?.length?selection.segments:[{page:selection.page,quote,rects:selection.rects}];
  const segments=raw.map(segment=>{
    const value=segment.page,page=value!==null&&value!==undefined&&value!==''&&Number.isInteger(Number(value))&&Number(value)>0?Number(value):null;
    const rects=page&&Array.isArray(segment.rects)?segment.rects.filter(r=>Array.isArray(r)&&r.length===4&&r.every(Number.isFinite)&&r[0]>=0&&r[1]>=0&&r[2]>0&&r[3]>0&&r[0]+r[2]<=1.000001&&r[1]+r[3]<=1.000001).map(r=>[...r]):[];
    return {page,quote:String(segment.quote??quote),rects};
  });
  return {paperTitle:String(paperTitle||''),quote,segments};
}

export function selectionSaveReason({working,text='',partial,saving}){
  if(saving)return '正在保存…';
  if(working)return '请等待查询完成后保存';
  if(!text.trim())return '还没有可保存的结果';
  if(partial)return '译文不完整，请重新翻译后保存';
  return '';
}
