// PD-AI-001 模型选择 (HOF-20261121-011 r1-r3): the AI input box's model picker. The backend lists the configured,
// usable models in the settings response (`ai_models`, translation/model_choice.py) with their short names; the
// reader keeps a choice in memory only, so reopening the reader returns to the settings default. Choosing sends
// nothing: the next question's preview carries `model_choice` and the backend checks it against the saved profiles.
import {tr} from '../shared/i18n.js';

export const MODEL_SETTINGS_PATH='/?view=settings&section=model';

const same=(a,b)=>!!a&&!!b&&a.provider===b.provider&&String(a.model).trim()===String(b.model).trim();

/** The entry the picker shows: the reader's choice while it is still listed and usable, else the settings default. */
export function currentModel(entries=[],choice=null){
  const picked=choice&&entries.find(entry=>same(entry,choice)&&entry.available);
  return picked||entries.find(entry=>entry.default)||null;
}

/** Request field of a question: only a non-default choice is named; the default uses the saved settings as before. */
export function modelChoiceField(entries=[],choice=null){
  const current=currentModel(entries,choice);
  return current&&!current.default?{model_choice:{provider:current.provider,model:current.model}}:{};
}

/** Full identity of an entry for the menu, hover/focus and accessible names: service · model id (· host when remote). */
export function modelIdentity(entry){
  if(!entry)return '';
  return [tr(entry.service),entry.model,entry.local?tr('本机'):entry.host].filter(Boolean).join(' · ');
}

/** The short name shown in the input box: never abbreviated (r3); only the service name is translated. */
export function modelShortName(entry){
  return entry?tr(entry.short):'';
}

/** True when a prepared preview was made for another model than the one now picked: it must be previewed again. */
export function previewModelChanged(preview,entries=[],choice=null){
  if(!preview?.model_choice)return false;
  const current=currentModel(entries,choice);
  return !!current&&!same(preview.model_choice,current);
}
