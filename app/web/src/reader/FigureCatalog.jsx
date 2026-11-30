import {tr,localizeLabels} from '../shared/i18n';
import React,{useEffect,useId,useRef,useState} from 'react';
import {ArrowUpRight,ChevronDown,ChevronUp,Copy,Download,EyeOff,MoreHorizontal,Pin,Plus,ScanLine,Trash2} from 'lucide-react';
import {api,json,cropURL,SideEmpty,Modal} from '../shared/ui';
import {AnalysisStatus} from './AnalysisStatus';
import {DownloadLink} from '../shared/DownloadLink';
import {exportFiles} from '../shared/controlledDownload.js';
import {createFigureDraft,figureLabel,figureCaptionPreview,splitFigureCaption,figureDraftDirty,figureDraftError,figureSavePayload,rectFromPoints,figureCloseAction,createFigureSaveSession,figureFilters} from './figureEditing';
import './figure-catalog.css';

const sources=localizeLabels({grid:'网格表格',ruled:'三线表',raster:'嵌入图片',vector:'矢量图',mixed:'组合图',manual:'手动框选'});
const cellText=value=>{const text=String(value??'').replace(/[\t\r\n]+/g,' ');return /^[\s]*[=+@-]/.test(text)?"'"+text:text;};
const catalogLabel=figure=>figureLabel(figure)||(figure.manual?tr("手动框选"):tr("已校正图表"));

function FigureMenu({figure,onPin,onEdit,onReframe,onRemove,busy}){
  const kind=figure.kind==='table'?tr("表格"):tr("图片 / 矢量图"),source=(sources[figure.source]||figure.source||tr("图表"))+(figure.corrected?tr(" · 已校正"):'');
  const details=useRef(null);
  useEffect(()=>{const outside=e=>{if(details.current&&!details.current.contains(e.target))details.current.open=false;};document.addEventListener('pointerdown',outside);return()=>document.removeEventListener('pointerdown',outside);},[]);
  const run=action=>{details.current.open=false;action(figure);};
  return <details className="catalog-menu" ref={details} onKeyDown={e=>{if(e.key==='Escape'&&!e.nativeEvent.isComposing){e.preventDefault();e.stopPropagation();details.current.open=false;details.current.querySelector('summary')?.focus();}}}>
    <summary aria-label={tr("图表操作")} title={tr("图表操作")}><MoreHorizontal size={17}/></summary>
    <div className="catalog-menu-items"><button onClick={()=>run(onPin)}><Pin size={13}/>{tr("固定查看")}</button><button onClick={()=>run(onEdit)}>{tr("编辑图表")}</button><button onClick={()=>run(onReframe)}><ScanLine size={13}/>{tr("重新框选")}</button><button disabled={busy} onClick={()=>run(onRemove)}>{figure.manual?<Trash2 size={13}/>:<EyeOff size={13}/>} {figure.manual?tr("删除"):tr("隐藏")}</button><div className="catalog-figure-details"><p>{tr("类型")}：{kind}</p><p>{tr("识别方式")}：{source}</p></div></div>
  </details>;
}

// PD-FIG-001: the card keeps one or two caption lines; a long caption expands in place. Detection details (type and
// method) sit in the card's closed ⋯ menu, so a short caption needs no toggle (QA A18).
function FigureCardText({figure:f}){
  const [open,setOpen]=useState(false),id=useId();
  const caption=splitFigureCaption(f.caption).caption,preview=figureCaptionPreview(caption);
  if(!caption)return null;
  return <>
    <p id={id} className={'catalog-caption'+(open?' is-expanded':'')}>{open?caption:preview.text}</p>
    {preview.truncated&&<button type="button" className="catalog-details-toggle" aria-expanded={open} aria-controls={id} onClick={()=>setOpen(v=>!v)}>{open?<ChevronUp size={12}/>:<ChevronDown size={12}/>}{tr(open?"收起":"展开图注")}</button>}
  </>;
}

export function FigureCatalog({pid,pdfSha,figures,onFigure,onLocate,onPin,onCapture,reload,notify,loading=false,analysis=null,analysisNoticeHidden=false,onRetry}){
  const [filter,setFilter]=useState('all'),[hidden,setHidden]=useState([]),[showHidden,setShowHidden]=useState(false),[busy,setBusy]=useState(false),[edit,setEdit]=useState(null),[deleting,setDeleting]=useState(null);
  const {active,chips,visible}=figureFilters(figures,filter);
  useEffect(()=>{let active=true;api(`/papers/${pid}/figures/hidden`).then(r=>{if(active)setHidden(r.items);}).catch(e=>notify(e.message));return()=>{active=false;};},[pid,figures]);
  async function restore(ids){setBusy(true);try{await api(`/papers/${pid}/figures/restore`,json({ids}));await reload();setHidden(v=>v.filter(item=>!ids.includes(item.id)));notify(tr("已恢复所选图表"));}catch(e){notify(e.message);}finally{setBusy(false);}}
  async function remove(f){setBusy(true);try{await api(`/papers/${pid}/figures/${f.id}`,{method:'DELETE'});await reload();setDeleting(null);notify(f.manual?tr("已删除手动图表"):tr("已隐藏，可恢复自动识别"));}catch(e){notify(e.message);}finally{setBusy(false);}}
  return <div className="figure-catalog"><div className="side-heading"><h3>{tr("图表与表格 ")}<small>{figures.length}</small></h3><button className="btn small" onClick={()=>onCapture(null)}><Plus size={14}/>{tr("添加")}</button></div>
    <AnalysisStatus state={analysis} loading={loading} hasContent={figures.length>0} hidden={analysisNoticeHidden} running={tr("正在识别图表与表格…首次分析整篇 PDF 可能需要片刻。")} onRetry={onRetry}/>
    {chips.length>0&&<div className="catalog-filters" role="group" aria-label={tr("图表类别")}>{chips.map(([key,label,count])=><button key={key} className={active===key?'active':''} aria-pressed={active===key} onClick={()=>setFilter(key)}>{tr(label)} <small>{count}</small></button>)}</div>}
    {!!hidden.length&&<button className="catalog-restore" aria-expanded={showHidden} disabled={busy} onClick={()=>setShowHidden(v=>!v)}>{tr("已隐藏图表")}（{hidden.length}）</button>}
    {showHidden&&hidden.length>0&&<section className="catalog-hidden-list" aria-label={tr("已隐藏图表")}><button className="btn small" disabled={busy} onClick={()=>restore(hidden.map(item=>item.id))}>{tr("恢复全部隐藏图表")}</button>{hidden.map(item=><article key={item.id}><img loading="lazy" src={cropURL(pid,item.page,item.rect)} alt={item.caption||tr("隐藏的图表")}/><p>{tr("第 ")}{item.page}{tr(" 页")} · {item.caption||tr("无图注")}</p><button className="btn small" disabled={busy} onClick={()=>restore([item.id])}>{tr("恢复此图表")}</button></article>)}</section>}
    {visible.map((f,i)=><article className="figure-card catalog-card" key={f.id||i}>
      <header><strong className="catalog-label">{catalogLabel(f)}</strong><button className="catalog-page" onClick={()=>onLocate(f.page,f.rect[1])}>{tr("第 ")}{f.page}{tr(" 页 ")}<ArrowUpRight size={12}/></button><FigureMenu figure={f} onPin={onPin} onEdit={setEdit} onReframe={item=>setEdit({...item,startReframe:true})} onRemove={item=>item.manual?setDeleting(item):remove(item)} busy={busy}/></header>
      <button className="figure-preview-button" aria-label={tr`打开第 ${f.page} 页${''} ${catalogLabel(f)}`} onClick={()=>onFigure(f,visible)}><img loading="lazy" src={cropURL(pid,f.page,f.rect)} alt={catalogLabel(f)}/></button>
      <FigureCardText figure={f}/>
      {f.kind==='table'&&<details className="catalog-table"><summary>{tr("查看单元格")}{!!f.cells?.length&&<> · {f.cells.length}{tr(" 行 × ")}{Math.max(...f.cells.map(r=>r.length))}{tr(" 列")}</>}</summary>{f.cells?.length?<><div className="catalog-table-scroll"><table><tbody>{f.cells.slice(0,12).map((row,ri)=><tr key={ri}>{row.map((cell,ci)=><td key={ci}>{cell}</td>)}</tr>)}</tbody></table></div>{f.cells.length>12&&<small>{tr("预览前 12 行；复制与下载包含全部行。")}</small>}<p className="fineprint">{tr("请对照原表核对合并单元格、列顺序与数字。")}</p><div className="catalog-actions"><button className="btn small" onClick={()=>navigator.clipboard.writeText(f.cells.map(row=>row.map(cellText).join('\t')).join('\n')).then(()=>notify(tr("表格已复制，可粘贴到电子表格"))).catch(()=>notify(tr("复制失败，请使用 CSV 下载")))}><Copy size={13}/>{tr("复制表格")}</button><DownloadLink className="btn small" href={`/api/papers/${pid}/figures/${f.id}/table.csv`} file={{...exportFiles.csv,filename:`table-page-${f.page}.csv`}}><Download size={13}/>CSV</DownloadLink></div><small>{tr("以公式符号开头的文本会加单引号，避免电子表格执行公式。")}</small></>:<p className="fineprint">{tr("保留原表图像；未识别出可靠单元格，暂不能导出数据。可重新框选带网格的范围。")}</p>}</details>}
      {deleting?.id===f.id&&<div className="inline-confirm">{tr("只删除此目录条目，原 PDF 和已有截图笔记会保留。确认删除？")}<button disabled={busy} onClick={()=>remove(f)}>{tr("确认删除")}</button><button onClick={()=>setDeleting(null)}>{tr("取消")}</button></div>}
    </article>)}
    {!loading&&analysis?.status!=='failed'&&!visible.length&&<SideEmpty text={tr("尚未识别出图表")}><button className="btn small" onClick={()=>onCapture(null)}><ScanLine size={14}/>{tr("框选图表")}</button></SideEmpty>}
    {edit&&<FigureRegionEditor pid={pid} pdfSha={pdfSha} figure={edit} figures={figures} onClose={()=>setEdit(null)} onSaved={async()=>{await reload();setEdit(null);notify(tr("图表已保存"));}}/>}
  </div>;
}

export function FigureRegionEditor({pid,pdfSha,figure,figures=[],onClose,onSaved}){
  const initial=useRef(figure.originalFigure||figure),[draft,setDraft]=useState(()=>createFigureDraft(figure)),[busy,setBusy]=useState(false),[error,setError]=useState(''),[leaving,setLeaving]=useState(false),[reframing,setReframing]=useState(!!figure.startReframe),[drawing,setDrawing]=useState(null),[savedFigure,setSavedFigure]=useState(null);
  const saving=useRef(false),session=useRef(null),leavePanel=useRef(null),closeState=useRef(null),lastFocus=useRef(null);
  if(!session.current)session.current=createFigureSaveSession(async payload=>{const saved=await api(`/papers/${pid}/figures`,json(pdfSha?{...payload,pdf_sha256:pdfSha}:payload));setSavedFigure(saved);return saved;},saved=>onSaved(saved));
  const dirty=!savedFigure&&figureDraftDirty(initial.current,draft),validError=figureDraftError(figure,draft),previewRect=drawing?rectFromPoints(drawing.start,drawing.end):draft.rect;
  const duplicate=draft.label.trim()&&figures.some(f=>f.id!==figure.id&&figureLabel(f).replace(/[\s.]/g,'').toLowerCase()===draft.label.replace(/[\s.]/g,'').toLowerCase());
  const change=(field,value)=>{setDraft(d=>({...d,[field]:value}));setError('');};
  function requestClose(){const action=figureCloseAction({dirty,busy,confirming:leaving});if(action==='close')onClose();if(action==='confirm'){lastFocus.current=document.activeElement;setLeaving(true);}if(action==='continue')setLeaving(false);}
  closeState.current={requestClose,dirty};
  useEffect(()=>{const escape=e=>{if(e.key!=='Escape')return;e.stopImmediatePropagation();if(e.isComposing)return;e.preventDefault();closeState.current.requestClose();};const unload=e=>{if(closeState.current.dirty){e.preventDefault();e.returnValue='';}};document.addEventListener('keydown',escape,true);window.addEventListener('beforeunload',unload);return()=>{document.removeEventListener('keydown',escape,true);window.removeEventListener('beforeunload',unload);};},[]);
  useEffect(()=>{if(leaving)leavePanel.current?.querySelector('button')?.focus();else lastFocus.current?.focus?.();},[leaving]);
  async function save(){
    if(saving.current)return;const invalid=figureDraftError(figure,draft);if(!savedFigure&&invalid){setError(tr(invalid));return;}
    saving.current=true;setBusy(true);setError('');
    try{await session.current.save(savedFigure?null:figureSavePayload(figure,draft));}
    catch(e){if(session.current.saved)setLeaving(false);setError(session.current.saved?tr("图表已保存，但列表暂未刷新。请重试刷新，或关闭后重新打开。"):e.message);}
    finally{saving.current=false;setBusy(false);}
  }
  function point(e){const r=e.currentTarget.getBoundingClientRect();return [(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height];}
  function begin(e){if(e.button!==0||busy||savedFigure)return;e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);const start=point(e);setDrawing({pointerId:e.pointerId,start,end:start});}
  function finish(e){if(!drawing||drawing.pointerId!==e.pointerId)return;const rect=rectFromPoints(drawing.start,point(e));setDrawing(null);if(rect[2]>.001&&rect[3]>.001){change('rect',rect);setReframing(false);}else setError(tr("请拖出有面积的图表范围"));}
  return <Modal title={figure.id?tr("编辑图表"):tr("保存图表区域")} onClose={requestClose}>
    <form className="figure-region-form" onSubmit={e=>{e.preventDefault();save();}}>
      <p>{tr("第 ")}{draft.page}{tr(" 页 · 修改仅保存到图表目录，原 PDF 和已有截图笔记来源保持原样。")}</p>
      <div className="region-preview-pair">{figure.id&&JSON.stringify(initial.current.rect)!==JSON.stringify(draft.rect)&&<figure><figcaption>{tr("原范围")}</figcaption><img className="region-preview" src={cropURL(pid,initial.current.page,initial.current.rect)} alt={tr("原图表范围")}/></figure>}<figure><figcaption>{tr("待保存范围")}</figcaption><img className="region-preview" src={cropURL(pid,draft.page,draft.rect)} alt={tr("待保存的图表区域")}/></figure></div>
      <fieldset disabled={busy||!!savedFigure||leaving}>
        <label className="field">{tr("图号 / 表号")}<input value={draft.label} onChange={e=>change('label',e.target.value)} placeholder={tr("例如：Figure 1 或 Table 2；无可靠图号可留空")}/></label>
        {duplicate&&<p className="catalog-warning" role="status">{tr("本文已有相同图号，请核对原文；保存不会覆盖另一项。")}</p>}
        <label className="field">{tr("类型")}<select value={draft.kind} onChange={e=>change('kind',e.target.value)}><option value="image">{tr("图片 / 矢量图")}</option><option value="table">{tr("表格")}</option></select></label>
        <label className="field">{tr("图注 / 表注")}<textarea rows={3} value={draft.caption} onChange={e=>change('caption',e.target.value)} placeholder={tr("填写图注；图号由上方单独填写")}/></label>
        <button className="btn small" type="button" aria-expanded={reframing} onClick={()=>{setReframing(v=>!v);setDrawing(null);}}><ScanLine size={14}/>{reframing?tr("收起重新框选"):tr("重新框选")}</button>
        {reframing&&<div className="region-redraw"><p>{tr("在本页预览上拖出新范围；也可用下方百分比输入精确调整。保存前不会修改原条目。")}</p><div className="region-redraw-page" onPointerDown={begin} onPointerMove={e=>{if(drawing?.pointerId===e.pointerId)setDrawing({...drawing,end:point(e)});}} onPointerUp={finish} onPointerCancel={()=>setDrawing(null)}><img draggable={false} src={cropURL(pid,draft.page,[0,0,1,1])} alt={tr("整页框选预览")}/><span className="region-old-outline" style={{left:initial.current.rect[0]*100+'%',top:initial.current.rect[1]*100+'%',width:initial.current.rect[2]*100+'%',height:initial.current.rect[3]*100+'%'}}/><span className="region-new-outline" style={{left:previewRect[0]*100+'%',top:previewRect[1]*100+'%',width:previewRect[2]*100+'%',height:previewRect[3]*100+'%'}}/></div></div>}
        <details className="region-coordinates" open={reframing||undefined}><summary>{tr("精确调整范围（页面百分比）")}</summary><div>{['横向起点','纵向起点','宽度','高度'].map((label,index)=><label key={label}>{tr(label)}<input type="number" min="0" max="100" step="any" value={Number.isFinite(draft.rect[index])?Number((draft.rect[index]*100).toFixed(5)):''} onChange={e=>change('rect',draft.rect.map((v,i)=>i===index?e.target.value===''?NaN:Number(e.target.value)/100:v))}/></label>)}</div></details>
      </fieldset>
      {draft.kind==='table'&&<p className="fineprint">{tr("保存时会在框选范围内尝试识别网格单元格。未识别成功仍保留原表图像。")}</p>}
      {(error||validError)&&<p role="alert" className="catalog-error">{error||tr(validError)}</p>}
      {leaving?<div className="region-leave-confirm" role="group" aria-label={tr("保留图表草稿")} ref={leavePanel}><p>{tr("图表修改尚未保存。")}</p><div className="modal-actions"><button className="btn primary" type="button" disabled={busy||!!validError} onClick={save}>{busy?tr("保存中…"):tr("保存并离开")}</button><button className="btn" type="button" disabled={busy} onClick={onClose}>{tr("放弃修改")}</button><button className="btn" type="button" disabled={busy} onClick={()=>setLeaving(false)}>{tr("继续编辑")}</button></div></div>:<div className="modal-actions"><button className="btn" type="button" disabled={busy} onClick={requestClose}>{tr("取消")}</button><button className="btn primary" type="submit" disabled={busy||(!savedFigure&&!!validError)}>{busy?tr("保存中…"):savedFigure?tr("重试刷新"):tr("保存图表")}</button></div>}
    </form>
  </Modal>;
}
