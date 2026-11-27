import React,{useEffect,useRef,useState} from 'react';
import {Copy} from 'lucide-react';
import {api} from '../shared/ui';
import {tr} from '../shared/i18n';
import {DownloadLink} from '../shared/DownloadLink';
import {exportFiles} from '../shared/controlledDownload.js';

// Mounted per paper/DOI/PDF identity by ReaderInfo. Copy only uses the displayed text.
export function CitationPanel({paperId,notify}){
  const [result,setResult]=useState(null),[loading,setLoading]=useState(''),[error,setError]=useState('');
  const active=useRef(null),cache=useRef({}),lastStyle=useRef('bib');
  useEffect(()=>()=>{active.current?.abort();active.current=null;},[]);
  async function show(style){
    if(active.current)return;
    lastStyle.current=style;
    setError('');
    if(cache.current[style]){setResult(cache.current[style]);return;}
    const controller=new AbortController();active.current=controller;setLoading(style);
    try{
      const response=await api(`/papers/${paperId}/citation?style=${style}`,{signal:controller.signal});
      if(active.current!==controller)return;
      if(typeof response.text!=='string'||!response.text.trim())throw new Error(tr('未取得可靠引用'));
      const next={style,text:response.text};cache.current[style]=next;setResult(next);
    }catch(e){if(active.current===controller&&e.name!=='AbortError')setError(e.message);}
    finally{if(active.current===controller){active.current=null;setLoading('');}}
  }
  async function copy(){
    try{await navigator.clipboard.writeText(result.text);notify(tr('引用已复制'));}
    catch{notify(tr('复制失败，可手动选中引用'));}
  }
  return <section className="reader-citation"><h3>{tr('引用')}</h3>
    <div className="translation-actions">
      <button type="button" className="btn small" aria-pressed={result?.style==='plain'} aria-busy={loading==='plain'||undefined} disabled={!!loading} onClick={()=>show('plain')}>{tr('生成简式引用')}{loading==='plain'?'…':''}</button>
      <button type="button" className="btn small" aria-pressed={result?.style==='bib'} aria-busy={loading==='bib'||undefined} disabled={!!loading} onClick={()=>show('bib')}>BibTeX{loading==='bib'?'…':''}</button>
      <DownloadLink className="btn small" href={`/api/papers/${paperId}/citation?style=ris`} file={exportFiles.ris}>RIS</DownloadLink>
    </div>
    {error&&<p role="alert" className="reader-citation-error">{error} <button type="button" className="btn small" onClick={()=>show(lastStyle.current)}>{tr('重试')}</button></p>}
    {result&&<div className="reader-citation-result">
      <button type="button" className="btn small reader-citation-copy" onClick={copy}><Copy size={13}/>{tr('复制')}</button>
      {result.style==='bib'?<pre tabIndex={0} aria-label="BibTeX"><code>{result.text}</code></pre>:<p className="citation-text">{result.text}</p>}
    </div>}
  </section>;
}
