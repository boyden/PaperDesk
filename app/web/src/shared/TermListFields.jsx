import React from 'react';
import {tr} from './i18n';
import {KeywordLookup} from './KeywordLookup';

// Keywords and affiliations (PD-LIB-017) in the full paper forms: one item per line, saved with the form draft.
// With a stored paper, 按 DOI 查找关键词 sits under the keywords; its confirmed additions are saved at once and passed to
// onKeywordsSaved(latest paper, stored keywords, added) so the form can take them as its keywords baseline.
export function TermListFields({value,onChange,paper,onKeywordsSaved}){
  const area=(key,label)=><label className="field">{label}<textarea rows={2} value={value[key]??''} onChange={e=>onChange({[key]:e.target.value})}/></label>;
  return <div className="form-row">{paper?.id?<div className="term-field">{area('keywords',tr('关键词（每行一个）'))}<KeywordLookup paper={paper} draftDoi={value.doi} onSaved={onKeywordsSaved}/></div>:area('keywords',tr('关键词（每行一个）'))}{area('affiliations',tr('单位（每行一个）'))}</div>;
}
