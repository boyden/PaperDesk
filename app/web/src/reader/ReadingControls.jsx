import {tr} from '../shared/i18n';
import React,{useEffect,useState} from 'react';
import {ChevronUp,ChevronDown,Minus,Plus,ArrowLeft,ArrowRight,Hand,Maximize,RotateCw} from 'lucide-react';
import './reader-navigation-controls.css';
import {validatePageInput,validateZoomInput} from './readingControlModel';

// onPan(direction): -1 left, 1 right; the document moves a quarter of its visible width (PD-RDR-009).
// panRange {left,right}: whether the page can still move that way; both false while it is not wider than the view (PD-RDR-009).
// The hand button always shows the hand: its pressed state, not a different icon, says it is on (QA A14).
// onRotate: one clockwise quarter turn of this reader's view (PD-RDR-004); rotation is the current 0/90/180/270.
export function ReadingControls({page,pages,zoom,onPage,onZoom,onPan,onFit,panMode,onPanMode,onActualSize,rotation=0,onRotate,panRange={left:false,right:false},minZoom=25,maxZoom=400}){
  const [pageText,setPageText]=useState(String(page)),[zoomText,setZoomText]=useState(String(Math.round(zoom))),[pageError,setPageError]=useState(''),[zoomError,setZoomError]=useState('');
  useEffect(()=>setPageText(String(page)),[page]);useEffect(()=>setZoomText(String(Math.round(zoom))),[zoom]);
  function commitPage(){const result=validatePageInput(pageText,pages);setPageError(result.error);setPageText(String(result.page??page));if(!result.error&&result.page!==page)onPage(result.page);}
  function commitZoom(){const result=validateZoomInput(zoomText,minZoom,maxZoom);setZoomError(result.error);setZoomText(String(result.zoom??Math.round(zoom)));if(!result.error)onZoom(result.zoom);}
  const rotateLabel=rotation?tr`顺时针旋转 90°（当前 ${rotation}°）`:tr("顺时针旋转 90°");
  return <div className="reading-controls" role="toolbar" aria-label={tr("PDF 阅读控制")}>
    <div className="reading-control-group reading-page-controls"><button aria-label={tr("上一页")} title={tr("上一页 · Page Up")} disabled={page<=1} onClick={()=>onPage(page-1)}><ChevronUp size={17}/></button><label><input aria-label={tr("跳转 PDF 页码")} inputMode="numeric" value={pageText} aria-invalid={!!pageError} onChange={e=>{setPageText(e.target.value);setPageError('');}} onBlur={commitPage} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();commitPage();}if(e.key==='Escape'){e.preventDefault();setPageText(String(page));setPageError('');}}}/><span>/ {pages}</span></label><button aria-label={tr("下一页")} title={tr("下一页 · Page Down")} disabled={page>=pages} onClick={()=>onPage(page+1)}><ChevronDown size={17}/></button></div>
    {pageError&&<span role="alert" className="reading-page-error">{tr(pageError)}</span>}
    <span className="reading-control-divider"/>
    <div className="reading-control-group"><button aria-label={tr("缩小 PDF 页面")} title={tr("缩小页面")} disabled={zoom<=minZoom} onClick={()=>onZoom(Math.max(minZoom,Math.round(zoom)-10))}><Minus size={17}/></button><label className="reading-zoom-value"><input aria-label={tr("相对适宽缩放")} title={tr("以适宽为100%，不是物理实际大小")} aria-invalid={!!zoomError} inputMode="numeric" value={zoomText} onChange={e=>{setZoomText(e.target.value);setZoomError('');}} onBlur={commitZoom} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur();}if(e.key==='Escape'){e.preventDefault();setZoomText(String(Math.round(zoom)));setZoomError('');}}}/><span>%</span></label><button aria-label={tr("放大 PDF 页面")} title={tr("放大页面")} disabled={zoom>=maxZoom} onClick={()=>onZoom(Math.min(maxZoom,Math.round(zoom)+10))}><Plus size={17}/></button><button className="reading-fit-button" aria-label={tr("PDF 适合宽度")} title={tr("适合宽度")} onClick={onFit}><Maximize size={15}/><span>{tr("适宽")}</span></button>{onActualSize&&<button title={tr("实际尺寸")} aria-label={tr("PDF 实际尺寸")} onClick={onActualSize}>1:1</button>}{onRotate&&<button className={rotation?'is-active':''} aria-label={rotateLabel} title={rotateLabel} onClick={onRotate}><RotateCw size={16}/></button>}</div>
    {zoomError&&<span role="alert" className="reading-page-error">{tr(zoomError)}</span>}
    <span className="reading-control-divider"/>
    <div className="reading-control-group"><button aria-label={tr("向左平移 PDF")} title={tr("向左平移")} disabled={!panRange.left} onClick={()=>onPan(-1)}><ArrowLeft size={17}/></button><button aria-label={tr("向右平移 PDF")} title={tr("向右平移")} disabled={!panRange.right} onClick={()=>onPan(1)}><ArrowRight size={17}/></button><button className={panMode?'is-active':''} aria-label={panMode?tr("切换为文字选择"):tr("切换为手型拖动")} aria-pressed={!!panMode} title={panMode?tr("手型拖动已开启，点击切换选文"):tr("手型拖动页面")} onClick={()=>onPanMode(!panMode)}><Hand size={17}/></button></div>
  </div>;
}
