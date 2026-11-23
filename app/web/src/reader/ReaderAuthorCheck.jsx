// 核对作者 (HOF-20261122-023, PD-LIB-016): the reader's explicit check of this paper's authors against a reliable ordered
// list. It reuses the metadata repair flow: a local preview of exactly what will be sent (only the DOI, or a title /
// identifier for a paper without one), Send, the proposed ordered list with the added names marked, and 保存作者 writes
// only after that confirmation and only while the stored authors are still the ones checked. A list that conflicts
// with the stored names (possibly a manual edit) is shown for reference and never written.
import React,{useState} from 'react';
import {api,json,Modal} from '../shared/ui';
import {tr} from '../shared/i18n';
import {authorCheckView} from './readerDetailsModel.js';

export function AuthorCheckResult({view}){
  return <>
    {view.rows.length>0&&<ol className="reader-author-check-list">{view.rows.map((row,index)=><li key={index} className={row.added?'added':undefined}>{row.name}{row.added&&<span className="reader-author-check-added"> · {tr('新增')}</span>}</li>)}</ol>}
    {view.source&&<p className="reader-author-check-source">{tr('作者来源')}：{view.source}</p>}
    <p role="status">{view.canSave?tr`将补全 ${view.added} 位作者；已有作者的写法保持不变。`:tr(view.reason||'未找到可确认的作者列表；作者保持不变。')}</p>
  </>;
}

export function ReaderAuthorCheck({paper,notify,onLatest}){
  const [open,setOpen]=useState(false),[preview,setPreview]=useState(null),[result,setResult]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
  function close(){if(busy)return;setOpen(false);setPreview(null);setResult(null);setError('');}
  async function start(){
    setOpen(true);setBusy(true);setError('');setPreview(null);setResult(null);
    try{setPreview(await api('/metadata-repair/preview',json({ids:[paper.id],check_authors:true})));}
    catch(e){setError(e.message);}finally{setBusy(false);}
  }
  async function send(){
    setBusy(true);setError('');
    try{const r=await api('/metadata-repair/run',json({token:preview.token,approval:'Send'}));setResult(r.results?.[0]||null);}
    catch(e){setError(e.message);}finally{setBusy(false);}
  }
  async function save(){
    setBusy(true);setError('');
    try{
      const r=await api('/metadata-repair/apply',json({token:preview.token,ids:[paper.id],only_authors:true}));
      let latest=null;try{latest=await api(`/papers/${paper.id}`);}catch{}
      if(latest)onLatest?.(latest);
      if(r.updated){notify?.(tr('作者已补全'));setBusy(false);setOpen(false);setPreview(null);setResult(null);return;}
      setError(tr('作者已在别处修改，未保存；已刷新，请重新核对'));
    }catch(e){setError(e.message);}
    setBusy(false);
  }
  const view=result?authorCheckView(result):null;
  return <>
    <button type="button" className="reader-author-check" onClick={start} title={tr('按 DOI 查询可靠题录，核对作者是否完整')}>{tr('核对作者')}</button>
    {open&&<Modal title={tr('核对作者')} onClose={close}>
      {!preview&&busy&&<p role="status">{tr('准备中…')}</p>}
      {preview&&!result&&<>
        {preview.requests.length?<>
          <p>{tr('点击 Send 后只发送下面的查询值；不会发送本地作者、笔记或 PDF。')}</p>
          <ol className="metadata-title-preview">{preview.requests.map((r,i)=><li key={i}><p>{r.source} · {r.query}</p></li>)}</ol>
        </>:<p role="status">{tr('这篇文献没有 DOI 或适用来源线索，无法核对作者；作者保持不变，可在资料中手动编辑。')}</p>}
        <footer><button type="button" className="btn" disabled={busy} onClick={close}>{tr('取消')}</button>{preview.requests.length>0&&<button type="button" className="btn primary" disabled={busy} onClick={send}>{busy?tr('查询中…'):'Send'}</button>}</footer>
      </>}
      {view&&<>
        <AuthorCheckResult view={view}/>
        <footer><button type="button" className="btn" disabled={busy} onClick={close}>{tr('关闭')}</button>{view.canSave&&<button type="button" className="btn primary" disabled={busy} onClick={save}>{busy?tr('保存中…'):tr('保存作者')}</button>}</footer>
      </>}
      {error&&<p role="alert">{error}</p>}
    </Modal>}
  </>;
}
