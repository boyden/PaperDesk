import {AuthorFormField} from './AuthorList.jsx';
import {tr} from '../shared/i18n';
import {FolderMemberships} from './FolderTree';
import {TakeawayField} from '../shared/TakeawayField';
import {TermListFields} from '../shared/TermListFields';
import {paperEditForm,paperEditSnapshot,paperEditPatch,planPaperEdit,resolvePaperEdit,paperEditSubmission} from '../shared/paperEditModel';
import {PaperConflictChoices} from '../shared/PaperConflictChoices';
import {takeawayValid} from '../shared/takeaway';
import React,{useState,useEffect,useRef} from 'react';
import {Trash2} from 'lucide-react';
import {statusNames,api,Modal} from '../shared/ui';
export function EditPaper({ paper, folders, onSave, onClose, onDelete }) {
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
      if (leaving === 'delete') onDelete(); else onClose();
    } catch (e) { setError(e.message || tr('保存失败，请重试')); }
    finally { savingRef.current = false; setSaving(false); }
  }
  const field = (key, label, props = {}) => <label className="field">{label}<input value={form[key] || ''} onChange={e => setForm({ ...form, [key]: e.target.value })} {...props} /></label>;
  return <Modal title={tr("文献信息")} onClose={requestClose}><form onSubmit={save}><div inert={saving||!!conflict}>{field('title', tr("标题"), { required: true })}<AuthorFormField value={form.authors} onChange={authors=>setForm(current=>({...current,authors}))}/><div className="form-row">{field('year', tr("年份"))}{field('journal', tr("发表载体"))}</div>{field('doi', 'DOI')}<TermListFields value={form} onChange={values=>setForm(current=>({...current,...values}))}/><div className="form-row">{field('impact_factor',tr('影响因子'))}{field('quartile',tr('分区'))}{field('metric_year',tr('指标年份'))}</div><TakeawayField value={form.takeaway||''} onChange={takeaway=>setForm({...form,takeaway})}/>{field('remarks',tr("备注"))}{field('importance',tr("重要度（0–5）"),{type:'number',min:0,max:5})}{field('tags', tr("标签（用逗号分隔）"))}<div className="form-row"><FolderMemberships folders={folders} value={form} onChange={folder_ids=>setForm({...form,folder_ids})}/><label className="field">{tr("阅读状态")}<select value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}>{Object.entries(statusNames).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label></div></div>{conflict&&<PaperConflictChoices conflicts={conflict.conflicts} choices={choices} onChoose={(key,value)=>setChoices(v=>({...v,[key]:value}))} onResolve={()=>{const resolved=resolvePaperEdit(initial.current,form,conflict.latest,choices);initial.current=resolved.baseline;setForm(resolved.form);setConflict(null);save(null,resolved.form,resolved.baseline);}} onCancel={()=>setConflict(null)} busy={saving}/>}{error && <p role="alert">{error}</p>}{leaving ? <div role="alertdialog" aria-label={tr("未保存的修改")}><p>{tr("有未保存的修改，离开前如何处理？")}</p><footer><button className="btn primary" type="submit" disabled={saving||!!conflict}>{saving?tr("保存中…"):tr("保存并离开")}</button><button className="btn" type="button" disabled={saving} onClick={() => leaving === 'delete' ? onDelete() : onClose()}>{tr("放弃修改")}</button><button className="btn" type="button" disabled={saving} onClick={() => setLeaving('')}>{tr("继续编辑")}</button></footer></div> : <footer><button className="btn text-danger" type="button" disabled={saving} onClick={() => dirty ? setLeaving('delete') : onDelete()}><Trash2 size={16} />{tr(" 删除")}</button><button className="btn primary" type="submit" disabled={saving||!!conflict}>{saving?tr("保存中…"):tr("保存修改")}</button></footer>}</form></Modal>;
}
