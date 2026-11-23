// 按 DOI 查找关键词 (PD-LIB-017, HOF-20261123-004): the pure part of the lookup dialog. The server
// (backend/library/doi_keywords.py) decides sources, identity and duplicate states; this module only turns its result
// into what the dialog shows, the default picks and the merge preview, and rebases an open edit form after a save.
// No I/O. Messages are Chinese source copy; the component passes them through tr().
import {paperEditSnapshot} from './paperEditModel.js';

// Same comparison as backend rules.term_key: NFKC, case and inner whitespace ignored.
export const termKey=text=>String(text??'').normalize('NFKC').toLowerCase().split(/\s+/u).filter(Boolean).join(' ');
// Same lookup key as backend rules.doi_key: doi.org link / doi: prefix removed, trailing '/' dropped, lower case.
export const doiKey=value=>String(value??'').trim().replace(/^(?:(?:https?:\/\/)?(?:dx\.)?doi\.org\/|doi:\s*)/iu,'').trim().replace(/\/+$/u,'').toLowerCase();

// The stored list unchanged in order and spelling, then each addition whose key is new.
export function mergeKeywordTerms(existing,additions){
  const merged=[...existing],seen=new Set(existing.map(termKey)),added=[];
  for(const item of additions){
    const text=String(item??'').split(/\s+/u).filter(Boolean).join(' ');
    if(text&&!seen.has(termKey(text))){seen.add(termKey(text));merged.push(text);added.push(text);}
  }
  return {merged,added};
}

// Why the lookup cannot start from this form yet ('' when it can). The server looks up the stored DOI only.
export function doiLookupBlock(storedDoi,draftDoi=storedDoi){
  if(doiKey(draftDoi)!==doiKey(storedDoi))return 'DOI 有未保存的修改；请先保存资料，再按 DOI 查找关键词。';
  if(!doiKey(storedDoi))return '这篇文献还没有 DOI；请先填写并保存 DOI，再查找关键词。';
  return '';
}

export const SOURCE_STATUS={
  found:'',
  no_keywords:'找到这条记录，但没有可用作关键词的字段。',
  none:'这个来源没有该 DOI 的记录。',
  mismatch:'返回记录的 DOI 与查询的 DOI 不一致，未采用。',
  ambiguous:'该 DOI 对应多条记录，无法确定是哪一篇，未采用。',
  timeout:'请求超时；可重新查找。',
  rate_limited:'来源限流（请求过多）；请稍后重新查找。',
  network:'暂时无法访问这个来源；可重新查找。',
  unreadable:'来源返回的内容无法识别；可稍后重新查找。',
};
export const RETRYABLE=new Set(['timeout','rate_limited','network','unreadable']);
export const KIND_LABELS={
  author_keywords:'作者关键词',
  free_subjects:'自由主题词（来源未区分关键词与主题，默认不勾选）',
};
export const TERM_STATES={existing:'已有',repeat:'与上方重复'};

// One section per source in the server's order; only 'new' terms can be ticked.
export function keywordLookupView(run){
  const sources=(run?.results||[]).map(result=>({
    source:result.source,name:result.name,status:result.status,statusText:SOURCE_STATUS[result.status]??SOURCE_STATUS.unreadable,
    title:result.title||'',titleMatch:!!result.title_match,
    groups:(result.groups||[]).map(group=>({kind:group.kind,label:KIND_LABELS[group.kind]||group.kind,
      terms:group.terms.map(term=>({id:term.id,text:term.text,state:term.state,selectable:term.state==='new',stateText:TERM_STATES[term.state]||''}))})),
    excluded:Object.entries(result.excluded||{}).map(([key,count])=>({key,count})),
  }));
  return {sources,candidates:sources.some(s=>s.groups.some(g=>g.terms.some(t=>t.selectable))),
    retryable:sources.some(s=>RETRYABLE.has(s.status))};
}

export function defaultKeywordPicks(run){
  return (run?.results||[]).flatMap(r=>(r.groups||[]).flatMap(g=>g.terms.filter(t=>t.state==='new'&&t.default).map(t=>t.id)));
}

// What 添加 will store: candidates in listed order, only ticked new ones, merged after the previewed keywords.
export function keywordMergePreview(run,picked){
  const chosen=new Set(picked);
  const additions=(run?.results||[]).flatMap(r=>(r.groups||[]).flatMap(g=>g.terms.filter(t=>t.state==='new'&&chosen.has(t.id)).map(t=>t.text)));
  return mergeKeywordTerms(run?.keywords||[],additions);
}

// After the server appended keywords, an open edit form takes the stored list as its keywords baseline. A draft with
// no unsaved keyword edits shows the stored list; unsaved keyword edits are kept and the added terms appended to them.
export function keywordsSavedForm(baseline,form,storedKeywords,added){
  const before=paperEditSnapshot({keywords:baseline.keywords}).keywords,draft=paperEditSnapshot({keywords:form.keywords}).keywords;
  const unchanged=JSON.stringify(before)===JSON.stringify(draft);
  const keywords=unchanged?[...storedKeywords]:mergeKeywordTerms(draft,added).merged;
  return {baseline:{...baseline,keywords:[...storedKeywords]},form:{...form,keywords:keywords.join('\n')}};
}
