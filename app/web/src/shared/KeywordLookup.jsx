// 按 DOI 查找关键词 (PD-LIB-017, HOF-20261123-004) next to the keywords field of the paper edit forms. Nothing is sent
// when the form opens: the click shows exactly which requests Send will make (only the stored DOI leaves), Send runs
// them, the candidates are listed by source and kind, and 添加所选关键词 appends the ticked ones to the stored keywords
// only while they are still the previewed ones. Rules live in doiKeywordsModel.js and backend/library/doi_keywords.py.
import React,{useState} from 'react';
import {api,json,Modal} from './ui';
import {tr} from './i18n';
import './keyword-lookup.css';
import {doiLookupBlock,defaultKeywordPicks,keywordLookupView,keywordMergePreview} from './doiKeywordsModel.js';

const EXCLUDED={
  mesh:count=>tr`另有 ${count} 个 MeSH 主题词（NLM 标引的主题词，不是作者关键词），未列出。`,
  indexer_keywords:count=>tr`另有 ${count} 个由其他机构标引的词，不是作者关键词，未列出。`,
  classifications:count=>tr`另有 ${count} 个学科分类（如 arXiv 类别、FOS），不是关键词，未列出。`,
};

export function KeywordSourceResult({source,picked,onToggle}){
  return <section className="keyword-lookup-source" aria-label={source.name}>
    <h3>{source.name}</h3>
    {source.statusText&&<p className="keyword-lookup-status">{tr(source.statusText)}</p>}
    {source.title&&!source.titleMatch&&<p className="keyword-lookup-warning">{tr('返回记录的题名与本地标题不同，请核对后再勾选：')}<span>{source.title}</span></p>}
    {source.groups.map(group=><fieldset key={group.kind} className="keyword-lookup-group">
      <legend>{tr(group.label)}</legend>
      {group.terms.map(term=><label key={term.id} className={term.selectable?undefined:'keyword-lookup-taken'}>
        <input type="checkbox" disabled={!term.selectable} checked={term.selectable?picked.includes(term.id):false} onChange={()=>onToggle(term.id)}/>
        <span>{term.text}</span>{term.stateText&&<small> · {tr(term.stateText)}</small>}
      </label>)}
    </fieldset>)}
    {source.excluded.map(item=>EXCLUDED[item.key]&&<p key={item.key} className="keyword-lookup-note">{EXCLUDED[item.key](item.count)}</p>)}
  </section>;
}

export function KeywordLookup({paper,draftDoi,onSaved}){
  const [open,setOpen]=useState(false),[preview,setPreview]=useState(null),[run,setRun]=useState(null),[picked,setPicked]=useState([]);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[note,setNote]=useState('');
  function reset(){setPreview(null);setRun(null);setPicked([]);setError('');}
  function close(){if(busy)return;setOpen(false);reset();}
  async function start(){
    const blocked=doiLookupBlock(paper.doi,draftDoi);
    setNote(blocked?tr(blocked):'');
    if(blocked)return;
    reset();setOpen(true);setBusy(true);
    try{setPreview(await api(`/papers/${paper.id}/doi-keywords/preview`,json({})));}
    catch(e){setError(e.message);}finally{setBusy(false);}
  }
  async function send(){
    setBusy(true);setError('');
    try{const r=await api('/doi-keywords/run',json({token:preview.token,approval:'Send'}));setRun(r);setPicked(defaultKeywordPicks(r));}
    catch(e){setError(e.message);}finally{setBusy(false);}
  }
  async function add(){
    setBusy(true);setError('');
    try{
      const r=await api('/doi-keywords/apply',json({token:run.token,ids:picked}));
      let latest=null;try{latest=await api(`/papers/${paper.id}`);}catch{}
      onSaved?.(latest||{...paper,keywords:r.keywords},r.keywords,r.added);
      setNote(tr`已添加 ${r.added.length} 个关键词。`);setBusy(false);setOpen(false);reset();return;
    }catch(e){setError(e.message);if(e.status===409){setRun(null);setPreview(null);}}
    setBusy(false);
  }
  const view=run?keywordLookupView(run):null,merge=run?keywordMergePreview(run,picked):null;
  const toggle=id=>setPicked(current=>current.includes(id)?current.filter(x=>x!==id):[...current,id]);
  // The dialog is rendered in a portal; keep its keys from reaching the edit form behind it (Escape there leaves the form).
  const ownKeys=event=>{if(event.key==='Escape'&&!event.isComposing&&event.keyCode!==229){event.preventDefault();close();}event.stopPropagation();};
  return <>
    <button type="button" className="keyword-lookup-action" onClick={start} title={tr('只把已保存的 DOI 发送给 PubMed 和 DataCite，查找文章关键词；确认前不修改资料')}>{tr('按 DOI 查找关键词')}</button>
    {note&&<p className="keyword-lookup-note" role="status">{note}</p>}
    {open&&<span onKeyDown={ownKeys}><Modal title={tr('按 DOI 查找关键词')} onClose={close} wide>
      {!preview&&!view&&busy&&<p role="status">{tr('准备中…')}</p>}
      {preview&&!view&&<>
        <p>{tr`点击 Send 后只发送 DOI：${preview.doi}；不会发送标题、作者、笔记或 PDF。`}</p>
        <ol className="metadata-title-preview">{preview.requests.map(r=><li key={r.source}><p>{r.source}</p><code>{r.url}</code>{r.then&&<p className="keyword-lookup-note">{tr('找到记录后，再按返回的 PMID 读取该记录：')}<code>{r.then}</code></p>}</li>)}</ol>
        <p className="keyword-lookup-note">{tr('只采用来源明确标为作者关键词的字段；学科分类、MeSH 主题词不作为关键词。')}</p>
        <footer><button type="button" className="btn" disabled={busy} onClick={close}>{tr('取消')}</button><button type="button" className="btn primary" disabled={busy} onClick={send}>{busy?tr('查询中…'):'Send'}</button></footer>
      </>}
      {view&&<>
        <p className="keyword-lookup-note">DOI：{run.doi}</p>
        {view.sources.map(source=><KeywordSourceResult key={source.source} source={source} picked={picked} onToggle={toggle}/>)}
        {!view.candidates&&<p role="status">{tr('没有可添加的新关键词；关键词保持不变。')}</p>}
        {view.candidates&&<p role="status" className="keyword-lookup-merge">{merge.added.length?tr`将添加 ${merge.added.length} 个：${merge.added.join('、')}。已有关键词的顺序和写法保持不变。`:tr('未勾选关键词。')}</p>}
        <footer><button type="button" className="btn" disabled={busy} onClick={close}>{tr('关闭')}</button>{view.retryable&&<button type="button" className="btn" disabled={busy} onClick={start}>{tr('重新查找')}</button>}{view.candidates&&<button type="button" className="btn primary" disabled={busy||!merge.added.length} onClick={add}>{busy?tr('保存中…'):tr('添加所选关键词')}</button>}</footer>
      </>}
      {error&&<><p role="alert">{error}</p>{!preview&&!view&&!busy&&<footer><button type="button" className="btn" onClick={close}>{tr('关闭')}</button><button type="button" className="btn" onClick={start}>{tr('重新查找')}</button></footer>}</>}
    </Modal></span>}
  </>;
}
