import {AuthorFormField} from './AuthorList.jsx';
import {tr} from '../shared/i18n';
import {FolderMemberships} from './FolderTree';
import {TakeawayField} from '../shared/TakeawayField';
import {TermListFields} from '../shared/TermListFields';
import {keywordsSavedForm} from '../shared/doiKeywordsModel.js';
import {paperEditForm,paperEditSnapshot,paperEditPatch,planPaperEdit,resolvePaperEdit,paperEditSubmission} from '../shared/paperEditModel';
import {PaperConflictChoices} from '../shared/PaperConflictChoices';
import {takeawayValid} from '../shared/takeaway';
import React,{useState,useEffect,useRef} from 'react';
import {statusNames,api,Modal} from '../shared/ui';
import {ImportanceStars} from './PaperTable';
// QA A10: the five common fields first, every other field under 更多字段; importance uses the list's stars; 取消 closes
// (with the unsaved-changes prompt). Deleting a paper is in the paper menu, which knows the current folder (PD-LIB-014).
export function EditPaper({ paper, folders, onSave, onClose, onPaperChanged }) {
  const [form, setForm] = useState(()=>paperEditForm(paper));
  const initial = useRef(paperEditSnapshot(paper)),savingRef=useRef(false);
  const [conflict,setConflict]=useState(null),[choices,setChoices]=useState({});
  const [leaving, setLeaving] = useState(''), [saving, setSaving] = useState(false), [error, setError] = useState('');
  const dirty = Object.keys(paperEditPatch(initial.current,form)).length>0;
  useEffect(() => {
    if (!dirty) return;
    const warn = e => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const requestClose = () => {
    if (savingRef.current) return;
    if (leaving) { setLeaving(''); return; }
    if (dirty) setLeaving('close'); else onClose();
  };
  async function save(e,draft=form,baseline=initial.current) {
    e?.preventDefault();
    if (savingRef.current || !takeawayValid(draft.takeaway)) return;
    savingRef.current = true; setSaving(true); setError('');
    try {
      const latest=await api('/papers/'+paper.id),plan=planPaperEdit(baseline,draft,latest);
      if(plan.conflicts.length){setConflict({latest,conflicts:plan.conflicts});setChoices({});return;}
      if(Object.keys(plan.patch).length)await onSave(paperEditSubmission(plan.patch,latest));
      onClose();
    } catch (e) { setError(e.message || tr('保存失败，请重试')); }
    finally { savingRef.current = false; setSaving(false); }
  }
  // 按 DOI 查找关键词 saved keywords at once: they become this form's keywords baseline (doiKeywordsModel).
  function keywordsSaved(latest,stored,added){
    const next=keywordsSavedForm(initial.current,form,stored,added);initial.current=next.baseline;setForm(next.form);
    onPaperChanged?.(latest);
  }
  const field = (key, label, props = {}) => <label className="field">{label}<input value={form[key] || ''} onChange={e => setForm({ ...form, [key]: e.target.value })} {...props} /></label>;
  // A field that fails browser validation inside the closed 更多字段 opens it, so the browser can focus and explain it.
  const openInvalid = e => { const more = e.target.closest?.('details'); if (more && !more.open) more.open = true; };
  return <Modal title={tr("编辑信息")} onClose={requestClose}><form onSubmit={save} onInvalidCapture={openInvalid}><div inert={saving||!!conflict}>{field('title', tr("标题"), { required: true })}<AuthorFormField value={form.authors} onChange={authors=>setForm(current=>({...current,authors}))}/><div className="form-row">{field('year', tr("年份"))}{field('journal', tr("发表载体"))}</div>{field('doi', 'DOI')}
    <details className="paper-edit-more"><summary>{tr('更多字段')}</summary><TermListFields value={form} onChange={values=>setForm(current=>({...current,...values}))} paper={paper} onKeywordsSaved={keywordsSaved}/><div className="form-row">{field('impact_factor',tr('影响因子'))}{field('quartile',tr('分区'))}{field('metric_year',tr('指标年份'))}</div><TakeawayField value={form.takeaway||''} onChange={takeaway=>setForm({...form,takeaway})}/>{field('remarks',tr("备注"))}<div className="field paper-edit-importance"><span>{tr('重要度')}</span><ImportanceStars value={Number(form.importance)||0} onChange={importance=>setForm(current=>({...current,importance}))}/></div>{field('tags', tr("标签（用逗号分隔）"))}<div className="form-row"><FolderMemberships folders={folders} value={form} onChange={folder_ids=>setForm({...form,folder_ids})}/><label className="field">{tr("阅读状态")}<select value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}>{Object.entries(statusNames).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label></div></details></div>
    {conflict&&<PaperConflictChoices conflicts={conflict.conflicts} choices={choices} onChoose={(key,value)=>setChoices(v=>({...v,[key]:value}))} onResolve={()=>{const resolved=resolvePaperEdit(initial.current,form,conflict.latest,choices);initial.current=resolved.baseline;setForm(resolved.form);setConflict(null);save(null,resolved.form,resolved.baseline);}} onCancel={()=>setConflict(null)} busy={saving}/>}{error && <p role="alert">{error}</p>}{leaving ? <div role="alertdialog" aria-label={tr("未保存的修改")}><p>{tr("有未保存的修改，离开前如何处理？")}</p><footer><button className="btn primary" type="submit" disabled={saving||!!conflict}>{saving?tr("保存中…"):tr("保存并离开")}</button><button className="btn" type="button" disabled={saving} onClick={onClose}>{tr("放弃修改")}</button><button className="btn" type="button" disabled={saving} onClick={() => setLeaving('')}>{tr("继续编辑")}</button></footer></div> : <footer><button className="btn" type="button" disabled={saving} onClick={requestClose}>{tr("取消")}</button><button className="btn primary" type="submit" disabled={saving||!!conflict}>{saving?tr("保存中…"):tr("保存修改")}</button></footer>}</form></Modal>;
}
