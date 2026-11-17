import React,{useEffect,useState} from 'react';
import {ArrowUpRight,Copy,Download,EyeOff,Maximize2,Pin,Plus,ScanLine,Table2,Trash2} from 'lucide-react';
import {api,json,cropURL,Empty,Modal} from './ui';
import './figure-catalog.css';

const sources={grid:'网格表格',ruled:'三线表',raster:'嵌入图片',vector:'矢量图',mixed:'组合图',manual:'手动框选'};
const cellText=value=>{const text=String(value??'').replace(/[\t\r\n]+/g,' ');return /^[\s]*[=+@-]/.test(text)?"'"+text:text;};

export function FigureCatalog({pid,figures,onFigure,onLocate,onPin,onCapture,reload,notify,loading=false}){
  const [filter,setFilter]=useState('all'),[hidden,setHidden]=useState(0),[busy,setBusy]=useState(false),[edit,setEdit]=useState(null),[deleting,setDeleting]=useState(null);
  const tableCount=figures.filter(f=>f.kind==='table').length;
  const visible=figures.filter(f=>filter==='all'||f.kind===filter);
  useEffect(()=>{let active=true;api(`/papers/${pid}/figures/hidden`).then(r=>{if(active)setHidden(r.count);}).catch(e=>notify(e.message));return()=>{active=false;};},[pid,figures]);
  async function remove(f){setBusy(true);try{await api(`/papers/${pid}/figures/${f.id}`,{method:'DELETE'});await reload();setDeleting(null);notify(f.manual?'已删除手动图表':'已隐藏，可恢复自动识别');}catch(e){notify(e.message);}finally{setBusy(false);}}
  return <div className="figure-catalog"><div className="side-heading"><h3>图表与表格 <small>{figures.length}</small></h3><button className="btn small" onClick={()=>onCapture(null)}><Plus size={14}/>添加</button></div>
    <p className="side-description">图片、矢量图、网格表和三线表均可放大查看。遗漏或边界不准时，可手动框选校正。</p>
    {loading&&<p className="ai-working" role="status">正在识别图表与表格…首次分析整篇 PDF 可能需要片刻。</p>}
    <div className="catalog-filters" role="group" aria-label="图表类别">{[['all','全部',figures.length],['image','图片',figures.length-tableCount],['table','表格',tableCount]].map(([key,label,count])=><button key={key} className={filter===key?'active':''} aria-pressed={filter===key} onClick={()=>setFilter(key)}>{label} <small>{count}</small></button>)}</div>
    {!!hidden&&<button className="catalog-restore" disabled={busy} onClick={async()=>{setBusy(true);try{await api(`/papers/${pid}/figures/restore`,json({}));await reload();notify('已恢复隐藏的自动图表');}catch(e){notify(e.message);}finally{setBusy(false);}}}>恢复隐藏图表（{hidden}）</button>}
    {visible.map((f,i)=><article className="figure-card catalog-card" key={f.id||i}>
      <header><span className="catalog-badge">{f.kind==='table'&&<Table2 size={12}/>} {sources[f.source]||'图表'}{f.corrected?' · 已校正':''}</span><button onClick={()=>onLocate(f.page,f.rect[1])}>第 {f.page} 页 <ArrowUpRight size={12}/></button></header>
      <button className="figure-preview-button" aria-label={`打开第 ${f.page} 页${f.kind==='table'?'表格':'图表'} ${i+1}`} onClick={()=>onFigure(f)}><img loading="lazy" src={cropURL(pid,f.page,f.rect)} alt={f.caption||`第 ${f.page} 页${f.kind==='table'?'表格':'图表'}`}/><span><Maximize2 size={14}/>点击放大</span></button>
      <p className="catalog-caption">{f.caption||`${f.kind==='table'?'表格':'图像'} · 第 ${f.page} 页`}</p>
      {f.kind==='table'&&(f.cells?.length?<><details className="catalog-table"><summary>查看单元格 · {f.cells.length} 行 × {Math.max(...f.cells.map(r=>r.length))} 列</summary><div className="catalog-table-scroll"><table><tbody>{f.cells.slice(0,12).map((row,ri)=><tr key={ri}>{row.map((cell,ci)=><td key={ci}>{cell}</td>)}</tr>)}</tbody></table></div>{f.cells.length>12&&<small>预览前 12 行；复制与下载包含全部行。</small>}<p className="fineprint">请对照原表核对合并单元格、列顺序与数字。</p></details><div className="catalog-actions"><button className="btn small" onClick={()=>navigator.clipboard.writeText(f.cells.map(row=>row.map(cellText).join('\t')).join('\n')).then(()=>notify('表格已复制，可粘贴到电子表格')).catch(()=>notify('复制失败，请使用 CSV 下载'))}><Copy size={13}/>复制表格</button><a className="btn small" href={`/api/papers/${pid}/figures/${f.id}/table.csv`}><Download size={13}/>CSV</a></div></>:<p className="fineprint">保留原表图像；未识别出可靠单元格，暂不能导出数据。可重新框选带网格的范围。</p>)}
      <div className="catalog-actions"><button onClick={()=>onPin(f)}><Pin size={13}/>固定查看</button><button onClick={()=>onCapture(f)}><ScanLine size={13}/>重新框选</button><button onClick={()=>setEdit(f)}>编辑图注</button><button disabled={busy} onClick={()=>f.manual?setDeleting(f):remove(f)}>{f.manual?<Trash2 size={13}/>:<EyeOff size={13}/>} {f.manual?'删除':'隐藏'}</button></div>
      {deleting?.id===f.id&&<div className="inline-confirm">删除这项手动图表？<button disabled={busy} onClick={()=>remove(f)}>确认删除</button><button onClick={()=>setDeleting(null)}>取消</button></div>}
    </article>)}
    {!loading&&!visible.length&&<Empty icon={ScanLine} title={filter==='table'?'尚未识别到表格':'暂无此类图表'} text="点击添加，在 PDF 上框选图表区域。扫描表、无框表或复杂布局可能需要手动校正。"/>}
    {edit&&<FigureRegionEditor pid={pid} figure={edit} onClose={()=>setEdit(null)} onSaved={async()=>{setEdit(null);await reload();notify('图表已保存');}}/>}
  </div>;
}

export function FigureRegionEditor({pid,figure,onClose,onSaved}){
  const [caption,setCaption]=useState(figure.caption||''),[kind,setKind]=useState(figure.kind||'image'),[busy,setBusy]=useState(false),[error,setError]=useState('');
  return <Modal title={figure.id?'校正图表':'保存图表区域'} onClose={onClose}>
    <form className="figure-region-form" onSubmit={async e=>{e.preventDefault();setBusy(true);setError('');try{const saved=await api(`/papers/${pid}/figures`,json({id:figure.id,page:figure.page,rect:figure.rect,caption,kind}));await onSaved(saved);}catch(e){setError(e.message);}finally{setBusy(false);}}}>
      <p>第 {figure.page} 页 · 此区域会保存在图表列表中。</p><img className="region-preview" src={cropURL(pid,figure.page,figure.rect)} alt="待保存的图表区域"/>
      <label className="field">类型<select value={kind} onChange={e=>setKind(e.target.value)}><option value="image">图片 / 矢量图</option><option value="table">表格</option></select></label>
      <label className="field">图注 / 表注<textarea rows={3} maxLength={1800} value={caption} onChange={e=>setCaption(e.target.value)} placeholder="例如：Table 1. 各方法性能比较"/></label>
      {kind==='table'&&<p className="fineprint">保存时会在框选范围内尝试识别网格单元格。未识别成功仍保留原表图像。</p>}
      {error&&<p role="alert" className="catalog-error">{error}</p>}<div className="modal-actions"><button className="btn" type="button" disabled={busy} onClick={onClose}>取消</button><button className="btn primary" type="submit" disabled={busy}>{busy?'保存中…':'保存图表'}</button></div>
    </form>
  </Modal>;
}
