// One edit baseline and conflict rule for library and reader paper details.
// This module performs no I/O and never treats runtime reading state as a field.
export const PAPER_EDIT_FIELDS=['title','authors','year','journal','doi','keywords','affiliations','takeaway','remarks','tags','folder_ids','status','importance','impact_factor','quartile','metric_year'];
export const PAPER_EDIT_LABELS={title:'标题',authors:'作者',year:'年份',journal:'发表载体',doi:'DOI',keywords:'关键词',affiliations:'单位',takeaway:'阅读要点',remarks:'备注',tags:'标签',folder_ids:'文件夹',status:'阅读状态',importance:'重要度',impact_factor:'影响因子',quartile:'分区',metric_year:'指标年份'};
const setValues=value=>[...new Set((Array.isArray(value)?value:String(value??'').split(/[,，]/u)).map(item=>String(item).trim()).filter(Boolean))];
// Paper tag rule (PD-LIB-004), as on the server: trim, drop a leading #, ignore empties, count tags equal up to case once.
export const PAPER_TAG_LIMIT=30;
export const paperTagText=value=>String(value??'').trim().replace(/^#+/u,'').trim();
export const distinctTagCount=tags=>new Set((Array.isArray(tags)?tags:[]).map(paperTagText).filter(Boolean).map(tag=>tag.toLocaleLowerCase())).size;
const TAG_LIMIT_MESSAGE='文献标签最多 30 个，请减少后再保存';
const copy=value=>Array.isArray(value)?[...value]:value;
// Authors are an ordered array of names (PD-LIB-016): order matters, duplicates are kept.
const authorList=value=>Array.isArray(value)?value.map(name=>String(name??'').trim()):[];
// Keywords and affiliations (PD-LIB-017): ordered lists, one item per line in forms; blanks dropped, exact repeats kept once.
const TERM_FIELDS=['keywords','affiliations'];
const termList=value=>[...new Set((Array.isArray(value)?value:String(value??'').split(/\r?\n/u)).map(item=>String(item??'').trim()).filter(Boolean))];

export function paperEditSnapshot(paper={}){
  const value={};
  for(const field of PAPER_EDIT_FIELDS){
    if(field==='tags')value[field]=setValues(paper.tags);
    else if(field==='authors')value[field]=authorList(paper.authors);
    else if(TERM_FIELDS.includes(field))value[field]=termList(paper[field]);
    else if(field==='folder_ids')value[field]=setValues(Array.isArray(paper.folder_ids)?paper.folder_ids:[]);
    else if(field==='importance'){
      const number=Number(paper.importance??0);value[field]=Number.isFinite(number)?number:String(paper.importance??'');
    }else value[field]=String(paper[field]??(field==='status'?'unread':''));
  }
  return value;
}

export function paperEditForm(paper={}){
  const fields=paperEditSnapshot(paper);
  return {...paper,...fields,tags:fields.tags.join(', '),keywords:fields.keywords.join('\n'),affiliations:fields.affiliations.join('\n')};
}

export function samePaperEditValue(field,left,right){
  if(field==='tags'||field==='folder_ids')return JSON.stringify(setValues(left).sort())===JSON.stringify(setValues(right).sort());
  if(field==='authors')return JSON.stringify(authorList(left))===JSON.stringify(authorList(right));
  if(TERM_FIELDS.includes(field))return JSON.stringify(termList(left))===JSON.stringify(termList(right));
  return left===right;
}

export function paperEditPatch(baseline,draft){
  const base=paperEditSnapshot(baseline),next=paperEditSnapshot(draft),patch={};
  for(const field of PAPER_EDIT_FIELDS)if(!samePaperEditValue(field,base[field],next[field]))patch[field]=copy(next[field]);
  return patch;
}

// Bare DOI, doi: prefix and doi.org links are stored as the bare lower-case-prefix DOI (PD-LIB-004).
export function normalizeDoi(value){
  const text=String(value??'').trim();
  if(!text)return '';
  return text.replace(/^(?:https?:\/\/)?(?:dx\.)?doi\.org\//i,'').replace(/^doi:\s*/i,'').trim();
}

const YEAR=/^\d{4}$/;
const validYear=value=>value===''||YEAR.test(value)&&Number(value)>=1000&&Number(value)<=9999;
const METRIC_FIELDS=['impact_factor','quartile','metric_year'];

// The single validation used by the full form and every in-place cell editor.
// Only submitted fields are checked, so an old unrelated value never blocks another edit.
export function paperEditErrors(patch,next){
  const errors={};
  if('title' in patch&&!String(patch.title).trim())errors.title='标题不能为空';
  if('authors' in patch&&authorList(patch.authors).some(name=>!name))errors.authors='作者姓名不能为空';
  if('year' in patch&&!validYear(String(patch.year).trim()))errors.year='年份须为空或 1000–9999 的整数';
  if('metric_year' in patch&&!validYear(String(patch.metric_year).trim()))errors.metric_year='指标年份须为空或 1000–9999 的整数';
  if('impact_factor' in patch&&String(patch.impact_factor).trim()&&!Number.isFinite(Number(String(patch.impact_factor).trim())))errors.impact_factor='影响因子须为数字';
  if(METRIC_FIELDS.some(field=>field in patch)&&(String(next.impact_factor).trim()||String(next.quartile).trim())&&!String(next.metric_year).trim())errors.metric_year=errors.metric_year||'填写影响因子或分区时须同时填写指标年份';
  return errors;
}

export class PaperEditValidationError extends Error{
  constructor(errors){super(Object.values(errors)[0]);this.name='PaperEditValidationError';this.errors=errors;}
}

export function planPaperEdit(baseline,draft,latest){
  if(distinctTagCount(setValues(draft.tags))>PAPER_TAG_LIMIT)throw new Error(TAG_LIMIT_MESSAGE);
  // Normalize only what the user changed, so saving another field never rewrites an old stored DOI.
  if('doi' in draft&&String(draft.doi??'')!==String(baseline.doi??''))draft={...draft,doi:normalizeDoi(draft.doi)};
  const base=paperEditSnapshot(baseline),current=paperEditSnapshot(latest),patch=paperEditPatch(base,draft),conflicts=[];
  const errors=paperEditErrors(patch,{...current,...paperEditSnapshot(draft)});
  if(Object.keys(errors).length)throw new PaperEditValidationError(errors);
  for(const field of Object.keys(patch)){
    if(samePaperEditValue(field,current[field],patch[field]))delete patch[field];
    else if(!samePaperEditValue(field,current[field],base[field]))conflicts.push({field,base:copy(base[field]),latest:copy(current[field]),draft:copy(patch[field])});
  }
  return {patch,conflicts};
}

export function paperEditSubmission(patch,latest){
  if(Object.keys(patch).some(field=>!PAPER_EDIT_FIELDS.includes(field)))throw new Error('只能提交可编辑的资料字段');
  if('tags' in patch&&distinctTagCount(setValues(patch.tags))>PAPER_TAG_LIMIT)throw new Error(TAG_LIMIT_MESSAGE);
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
