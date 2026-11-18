// One edit baseline and conflict rule for library and reader paper details.
// This module performs no I/O and never treats runtime reading state as a field.
export const PAPER_EDIT_FIELDS=['title','authors','year','journal','doi','takeaway','remarks','tags','folder_ids','status','importance','impact_factor','quartile','metric_year'];
export const PAPER_EDIT_LABELS={title:'标题',authors:'作者',year:'年份',journal:'期刊 / 来源',doi:'DOI',takeaway:'阅读要点',remarks:'备注',tags:'标签',folder_ids:'文件夹',status:'阅读状态',importance:'重要度',impact_factor:'影响因子',quartile:'分区',metric_year:'指标年份'};
const setValues=value=>[...new Set((Array.isArray(value)?value:String(value??'').split(/[,，]/u)).map(item=>String(item).trim()).filter(Boolean))];
const copy=value=>Array.isArray(value)?[...value]:value;

export function paperEditSnapshot(paper={}){
  const value={};
  for(const field of PAPER_EDIT_FIELDS){
    if(field==='tags')value[field]=setValues(paper.tags);
    else if(field==='folder_ids')value[field]=setValues(Array.isArray(paper.folder_ids)?paper.folder_ids:paper.folder_id?[paper.folder_id]:[]);
    else if(field==='importance'){
      const number=Number(paper.importance??0);value[field]=Number.isFinite(number)?number:String(paper.importance??'');
    }else value[field]=String(paper[field]??(field==='status'?'unread':''));
  }
  return value;
}

export function paperEditForm(paper={}){
  const fields=paperEditSnapshot(paper);
  return {...paper,...fields,tags:fields.tags.join(', ')};
}

export function samePaperEditValue(field,left,right){
  if(field==='tags'||field==='folder_ids')return JSON.stringify(setValues(left).sort())===JSON.stringify(setValues(right).sort());
  return left===right;
}

export function paperEditPatch(baseline,draft){
  const base=paperEditSnapshot(baseline),next=paperEditSnapshot(draft),patch={};
  for(const field of PAPER_EDIT_FIELDS)if(!samePaperEditValue(field,base[field],next[field]))patch[field]=copy(next[field]);
  return patch;
}

export function planPaperEdit(baseline,draft,latest){
  if(setValues(draft.tags).length>30)throw new Error('文献标签最多 30 个，请减少后再保存');
  const base=paperEditSnapshot(baseline),current=paperEditSnapshot(latest),patch=paperEditPatch(base,draft),conflicts=[];
  for(const field of Object.keys(patch)){
    if(samePaperEditValue(field,current[field],patch[field]))delete patch[field];
    else if(!samePaperEditValue(field,current[field],base[field]))conflicts.push({field,base:copy(base[field]),latest:copy(current[field]),draft:copy(patch[field])});
  }
  return {patch,conflicts};
}

export function paperEditSubmission(patch,latest){
  if(Object.keys(patch).some(field=>!PAPER_EDIT_FIELDS.includes(field)))throw new Error('只能提交可编辑的资料字段');
  if('tags' in patch&&setValues(patch.tags).length>30)throw new Error('文献标签最多 30 个，请减少后再保存');
  const current=paperEditSnapshot(latest);
  return {...patch,expected_fields:Object.fromEntries(Object.keys(patch).map(field=>[field,copy(current[field])]))};
}

// Explicit decisions rebase the draft onto the reviewed latest version.
// A second GET + planPaperEdit before PATCH catches another intervening edit.
export function resolvePaperEdit(baseline,draft,latest,choices={}){
  const {patch,conflicts}=planPaperEdit(baseline,draft,latest);
  for(const conflict of conflicts){
    const choice=choices[conflict.field];
    if(!['draft','latest'].includes(choice))throw new Error('请逐项选择采用最新值或保留我的修改');
    if(choice==='latest')delete patch[conflict.field];
  }
  return {baseline:paperEditSnapshot(latest),form:paperEditForm({...latest,...patch})};
}
