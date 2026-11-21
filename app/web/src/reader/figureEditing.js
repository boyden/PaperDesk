// Figure numbers stay in the existing caption field, with no second protocol.
const captionPrefix=/^\s*((?:Fig(?:ure)?\.?|Table|图|表)\s*S?\d+[a-zA-Z]?)(?=\s|[.:：。\-–—]|$)[\s.:：。\-–—]*/i;
export function splitFigureCaption(value=''){
  const caption=String(value||''),match=caption.match(captionPrefix);
  return match?{label:match[1],caption:caption.slice(match[0].length)}:{label:'',caption};
}
export function figureLabel(figure){return splitFigureCaption(figure.caption).label;}
// PD-FIG-001: a card shows at most about two lines of caption; CJK characters count double.
// truncated=true means the full caption is only available through the card's expand control.
const wide=/[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]/;
export function figureCaptionPreview(value='',limit=100){
  const full=String(value||'').replace(/\s+/g,' ').trim();
  let units=0,end=0;
  for(const ch of full){units+=wide.test(ch)?2:1;if(units>limit)break;end+=ch.length;}
  if(end>=full.length)return {text:full,truncated:false};
  let cut=full.slice(0,end);const space=cut.lastIndexOf(' ');if(space>end*.6)cut=cut.slice(0,space);
  return {text:cut.replace(/[\s,.;:，。；：、\-–—]+$/,'')+'…',truncated:true};
}
// PD-FIG-001/005: automatic candidates without a matched figure number are display-filtered
// out of the list, counts and window navigation; manual and corrected items always stay.
export function isCatalogFigure(figure){return !!(figure.manual||figure.corrected||figureLabel(figure));}
export function catalogFigures(figures){return figures.filter(isCatalogFigure);}
export function createFigureDraft(figure){return {...splitFigureCaption(figure.caption),kind:figure.kind||'image',page:figure.page,rect:[...figure.rect]};}
export function figureDraftDirty(figure,draft){return !figure.id||JSON.stringify(createFigureDraft(figure))!==JSON.stringify(draft);}
export function figureDraftCaption(figure,draft){
  const original=splitFigureCaption(figure.caption);
  // Type and region edits must not rewrite an unchanged source caption.
  if(draft.label===original.label&&draft.caption===original.caption)return figure.caption||'';
  return [draft.label.trim(),draft.caption.trim()].filter(Boolean).join('. ');
}
export function figureDraftError(figure,draft){
  if(!Number.isInteger(draft.page)||draft.page<1)return '图表页码无效';
  const r=draft.rect;
  if(!Array.isArray(r)||r.length!==4||r.some(v=>!Number.isFinite(v))||r[0]<0||r[1]<0||r[2]<=0||r[3]<=0||r[0]+r[2]>1.000001||r[1]+r[3]>1.000001)return '图表范围必须位于 PDF 页面内';
  if(!['image','table'].includes(draft.kind))return '请选择图片或表格';
  if(draft.label.trim()&&!/^(?:Fig(?:ure)?\.?|Table|图|表)\s*S?\d+[a-zA-Z]?$/i.test(draft.label.trim()))return '请填写原文图号，例如 Figure 1、Table 2 或图 3';
  if([...figureDraftCaption(figure,draft)].length>1800)return '图号与图注合计不能超过 1800 字，请修改后再保存';
  return '';
}
export function figureSavePayload(figure,draft){
  const error=figureDraftError(figure,draft);if(error)throw new Error(error);
  return {id:figure.id,page:draft.page,rect:[...draft.rect],kind:draft.kind,caption:figureDraftCaption(figure,draft)};
}
export function rectFromPoints(start,end){
  const clamp=v=>Math.max(0,Math.min(1,v)),a=start.map(clamp),b=end.map(clamp);
  return [Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.abs(b[0]-a[0]),Math.abs(b[1]-a[1])];
}
export function figureCloseAction({dirty,busy,confirming}){return busy?'wait':confirming?'continue':dirty?'confirm':'close';}
// Retry a failed list refresh without writing the already-saved figure a second time.
export function createFigureSaveSession(write,refresh){
  let saved=null,pending=null;
  return {get saved(){return saved;},save(payload){
    if(pending)return pending;
    pending=Promise.resolve().then(async()=>{if(!saved)saved=await write(payload);await refresh(saved);return saved;}).finally(()=>{pending=null;});
    return pending;
  }};
}

// Figure-panel filter chips (QA A16): a category with no figure is not offered, and the row is shown only when there is a
// real choice (both images and tables). A filter whose category has become empty falls back to 全部.
export function figureFilters(figures,filter='all'){
  const tables=figures.filter(f=>f.kind==='table').length,counts={all:figures.length,image:figures.length-tables,table:tables};
  const active=filter!=='all'&&counts[filter]?filter:'all';
  const chips=counts.image&&counts.table?[['all','全部',counts.all],['image','图片',counts.image],['table','表格',counts.table]]:[];
  return {active,chips,visible:active==='all'?figures:figures.filter(f=>f.kind===active)};
}
