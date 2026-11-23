// PD-AI-001 模型选择 (HOF-20261121-011 r1-r3): the AI input box's model picker. The backend lists the configured,
// usable models in the settings response (`ai_models`, translation/model_choice.py) with their short names; the
// reader keeps a choice in memory only, so reopening the reader returns to the settings default. Choosing sends
// nothing: the next question's preview carries `model_choice` and the backend checks it against the saved profiles.
// PD-NET-003 推理强度 (HOF-20261122-018/019): each entry lists the levels its model documents (`efforts`, [] = none) and
// the level a reader starts with (`effort`, '' = service default, nothing sent; the menu has no item for it and checks
// no level, HOF-20261123-003). The reader's choice is
// {provider, model, efforts: {"provider\u0000model": level}}: the model it picked and, per model, the level it picked
// there; both last only while this reader is open.
import {tr} from '../shared/i18n.js';
import {effortLabel} from '../shared/modelEffort.js';

export const MODEL_SETTINGS_PATH='/?view=settings&section=model';

const same=(a,b)=>!!a&&!!b&&a.provider===b.provider&&String(a.model).trim()===String(b.model).trim();

/** The entry the picker shows: the reader's choice while it is still listed and usable, else the settings default. */
export function currentModel(entries=[],choice=null){
  const picked=choice&&entries.find(entry=>same(entry,choice)&&entry.available);
  return picked||entries.find(entry=>entry.default)||null;
}

const key=entry=>entry.provider+'\u0000'+String(entry.model).trim();

/** The level an entry is asked with in this reader: the one picked for that model while the model still offers it,
 *  else the entry's own start level ('' = service default: nothing is sent and the menu checks no level). The menu
 *  offers explicit levels only (HOF-20261123-003), so a pick is always one of the model's `efforts`. */
export function currentEffort(entry,choice=null){
  if(!entry)return '';
  const efforts=entry.efforts||[],picked=choice?.efforts?.[key(entry)];
  if(efforts.includes(picked))return picked;
  return efforts.includes(entry.effort)?entry.effort:'';
}

/** The reader's choice after picking a model: that model, every level picked so far kept. */
export function chooseModelEntry(choice,entry){
  return {provider:entry.provider,model:entry.model,efforts:{...(choice?.efforts||{})}};
}

/** The reader's choice after picking a level for the shown model. */
export function chooseEffort(choice,entry,effort){
  return {provider:entry.provider,model:entry.model,efforts:{...(choice?.efforts||{}),[key(entry)]:effort}};
}

/** Request field of a question: only a choice that differs from the saved settings (another model, or another level
 *  of the saved model) is named, with its level; the saved default is asked as before. */
export function modelChoiceField(entries=[],choice=null){
  const current=currentModel(entries,choice);
  if(!current)return {};
  const effort=currentEffort(current,choice);
  return current.default&&effort===(current.effort||'')?{}:{model_choice:{provider:current.provider,model:current.model,effort}};
}

export {effortLabel};

/** The input box button: "模型 · 强度" (e.g. "GPT-6.1 Terra · Medium"); a model without a level control, or one asked
 *  at the service default (no explicit level, HOF-20261123-003), shows its name only. */
export function modelMenuLabel(entry,choice=null){
  if(!entry)return '';
  const effort=currentEffort(entry,choice);
  return modelShortName(entry)+(effort?' · '+effortLabel(effort):'');
}

/** The short name shown in the input box: never abbreviated (r3); only the service name is translated. */
export function modelShortName(entry){
  return entry?tr(entry.short):'';
}

/** True when a prepared preview was made for another model than the one now picked: it must be previewed again. */
export function previewModelChanged(preview,entries=[],choice=null){
  if(!preview?.model_choice)return false;
  const current=currentModel(entries,choice);
  return !!current&&(!same(preview.model_choice,current)||(preview.model_choice.effort||'')!==currentEffort(current,choice));
}
