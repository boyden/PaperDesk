import React from 'react';
import {tr} from './i18n';

// Keywords and affiliations (PD-LIB-017) in the full paper forms: one item per line, saved with the form draft.
export function TermListFields({value,onChange}){
  const area=(key,label)=><label className="field">{label}<textarea rows={2} value={value[key]??''} onChange={e=>onChange({[key]:e.target.value})}/></label>;
  return <div className="form-row">{area('keywords',tr('关键词（每行一个）'))}{area('affiliations',tr('单位（每行一个）'))}</div>;
}
