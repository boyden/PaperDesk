import {AuthorFormField} from './AuthorList.jsx';
import {tr} from '../shared/i18n';
import {FolderMemberships} from './FolderTree';
import {TakeawayField} from '../shared/TakeawayField';
import {TermListFields} from '../shared/TermListFields';
import {usePaperAutosave} from '../shared/paperAutosave';
import {apiErrorMessage} from '../shared/apiErrorMessage';
import {PaperConflictChoices} from '../shared/PaperConflictChoices';
import React,{useState} from 'react';
import {statusNames,api,Modal} from '../shared/ui';
import {ImportanceStars} from './PaperTable';
// Ordinary full-form editing autosaves; closing retains incomplete input without a leave dialog.
export function EditPaper({ paper, folders, onSave, onClose, onPaperChanged }) {
  const [viewPaper,setViewPaper]=useState(paper);
  const edit=usePaperAutosave({paper:viewPaper,load:()=>api('/papers/'+paper.id),save:onSave,onSaved:setViewPaper});
  const {form,ready,conflict,choices,error}=edit;
  async function requestClose(){if(await edit.leave())onClose();}
  const setForm=next=>edit.update(typeof next==='function'?next(form):next);
  const keywordsSaved=(latest,stored,added)=>{edit.keywordsSaved(latest,stored,added);onPaperChanged?.(latest);};
  const field = (key, label, props = {}) => <label className="field">{label}<input value={form[key] || ''} onChange={e => setForm({ ...form, [key]: e.target.value })} {...props} /></label>;
  // A field that fails browser validation inside the closed 更多字段 opens it, so the browser can focus and explain it.
  const openInvalid = e => { const more = e.target.closest?.('details'); if (more && !more.open) more.open = true; };
  return <Modal title={tr("编辑信息")} onClose={requestClose}><form onSubmit={e=>{e.preventDefault();edit.retry();}} onInvalidCapture={openInvalid} onCompositionStart={()=>edit.composition(true)} onCompositionEnd={()=>edit.composition(false)}><fieldset disabled={!ready||!!conflict} style={{border:0,padding:0,margin:0}}>{field('title', tr("标题"), { required: true })}<AuthorFormField value={form.authors} onChange={authors=>setForm(current=>({...current,authors}))}/><div className="form-row">{field('year', tr("年份"))}{field('journal', tr("发表载体"))}</div>{field('doi', 'DOI')}
    <details className="paper-edit-more"><summary>{tr('更多字段')}</summary><TermListFields value={form} onChange={values=>setForm(current=>({...current,...values}))} paper={viewPaper} onKeywordsSaved={keywordsSaved}/><div className="form-row">{field('impact_factor',tr('影响因子'))}{field('quartile',tr('分区'))}{field('metric_year',tr('指标年份'))}</div><TakeawayField value={form.takeaway||''} onChange={takeaway=>setForm({...form,takeaway})}/>{field('remarks',tr("备注"))}<div className="field paper-edit-importance"><span>{tr('重要度')}</span><ImportanceStars value={Number(form.importance)||0} onChange={importance=>setForm(current=>({...current,importance}))}/></div>{field('tags', tr("标签（用逗号分隔）"))}<div className="form-row"><FolderMemberships folders={folders} value={form} onChange={folder_ids=>setForm({...form,folder_ids})}/><label className="field">{tr("阅读状态")}<select value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}>{Object.entries(statusNames).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label></div></details></fieldset>
    {conflict&&<PaperConflictChoices conflicts={conflict.conflicts} choices={choices} onChoose={edit.choose} onResolve={edit.resolve} onCancel={edit.clearConflict} busy={edit.saving}/>}
    {error&&<p role="alert">{apiErrorMessage(error)} <button className="btn small" type="button" onClick={edit.retry}>{tr('重试')}</button></p>}
  </form></Modal>;
}
