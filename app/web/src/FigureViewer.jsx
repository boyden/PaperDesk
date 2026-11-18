import {tr,localizeLabels} from './i18n';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { X, ZoomIn, ZoomOut, RotateCcw, Move, Pin, ArrowUpRight, LoaderCircle, Minus, Maximize2, Minimize2, PanelsTopLeft } from 'lucide-react';
import {initialFigureFrame,clampFigureFrame,moveFigureFrame,resizeFigureFrame} from './figureWindowGeometry';
import {figureLabel} from './figureEditing';
import './figure-window.css';

const clamp = value => Math.min(6,Math.max(.25,value));
const viewportSize=()=>({width:window.innerWidth,height:window.innerHeight});
const storageKey='paperdesk-figure-window';
const edges=localizeLabels({n:'上边缘',ne:'右上角',e:'右边缘',se:'右下角',s:'下边缘',sw:'左下角',w:'左边缘',nw:'左上角'});
function savedFrame(){
  try {const saved=JSON.parse(localStorage.getItem(storageKey));if(saved)return clampFigureFrame(saved,viewportSize());}catch{/* Storage can be unavailable. */}
  return initialFigureFrame(viewportSize());
}

export function FigureViewer({ figure, src, onClose, onPin, onLocate, index=-1, total=0, onNavigate }) {
  const dialog=useRef(null),stage=useRef(null),image=useRef(null),windowGesture=useRef(null),pointers=useRef(new Map()),gesture=useRef(null),stageSize=useRef(null);
  const [viewport,setViewport]=useState(viewportSize),[frame,setFrame]=useState(savedFrame),[collapsed,setCollapsed]=useState(false),[maximized,setMaximized]=useState(false);
  const [view,setView]=useState({x:0,y:0,scale:1}),[dragging,setDragging]=useState(false);
  const [size,setSize]=useState({width:1,height:1}),[loaded,setLoaded]=useState(false),[error,setError]=useState(false);
  const resetImage=()=>setView({x:0,y:0,scale:1});
  const visibleFrame=maximized?{x:8,y:8,width:Math.max(1,viewport.width-16),height:Math.max(1,viewport.height-16)}:collapsed?
    {...frame,width:Math.min(frame.width,360),height:44}:frame;

  useEffect(()=>{
    const previous=document.activeElement,element=dialog.current;element.focus({preventScroll:true});
    return()=>{if(element.contains(document.activeElement)||document.activeElement===document.body)previous?.focus?.({preventScroll:true});};
  },[]);
  useEffect(()=>{
    const resize=()=>{const next=viewportSize();windowGesture.current=null;setViewport(next);setFrame(value=>clampFigureFrame(value,next));};
    window.addEventListener('resize',resize);return()=>window.removeEventListener('resize',resize);
  },[]);
  useEffect(()=>{try{localStorage.setItem(storageKey,JSON.stringify(clampFigureFrame(frame,viewport)));}catch{/* Reading works without storage. */}},[frame,viewport]);
  useEffect(()=>{setLoaded(false);setError(false);resetImage();pointers.current.clear();gesture.current=null;setDragging(false);},[src]);
  useLayoutEffect(()=>{
    const resize=()=>{
      const s=stage.current,im=image.current;if(!s||!im?.naturalWidth||!s.clientWidth||!s.clientHeight)return;
      const next={width:s.clientWidth,height:s.clientHeight},previous=stageSize.current;
      const fit=Math.max(.001,Math.min(Math.max(1,next.width-32)/im.naturalWidth,Math.max(1,next.height-32)/im.naturalHeight));
      setSize({width:im.naturalWidth*fit,height:im.naturalHeight*fit});
      if(previous)setView(v=>({...v,x:v.x*next.width/previous.width,y:v.y*next.height/previous.height}));
      stageSize.current=next;
    };
    const ro=new ResizeObserver(resize);ro.observe(stage.current);resize();return()=>ro.disconnect();
  },[loaded,collapsed]);
  useEffect(()=>{
    const el=stage.current;
    const wheel=e=>{e.preventDefault();const r=el.getBoundingClientRect(),x=e.clientX-r.left-r.width/2,y=e.clientY-r.top-r.height/2;
      setView(v=>{const scale=clamp(v.scale*Math.exp(-e.deltaY*.002)),ratio=scale/v.scale;return {scale,x:x-(x-v.x)*ratio,y:y-(y-v.y)*ratio};});};
    el.addEventListener('wheel',wheel,{passive:false});return()=>el.removeEventListener('wheel',wheel);
  },[]);

  function beginWindow(e,edge='move'){
    if(e.button!==0||maximized||(edge==='move'&&e.target.closest('button')))return;
    e.preventDefault();e.stopPropagation();dialog.current.focus({preventScroll:true});
    windowGesture.current={pointerId:e.pointerId,x:e.clientX,y:e.clientY,frame,visibleFrame,edge};e.currentTarget.setPointerCapture(e.pointerId);
  }
  function moveWindow(e){
    const g=windowGesture.current;if(!g||g.pointerId!==e.pointerId)return;
    const dx=e.clientX-g.x,dy=e.clientY-g.y;
    if(g.edge!=='move')setFrame(resizeFigureFrame(g.frame,g.edge,dx,dy,viewport));
    else if(collapsed)setFrame(moveCollapsed(g.frame,dx,dy));
    else setFrame(moveFigureFrame(g.frame,dx,dy,viewport));
  }
  const endWindow=()=>{windowGesture.current=null;};
  function moveCollapsed(value,dx,dy){return {...value,x:Math.max(8,Math.min(viewport.width-Math.min(value.width,360)-8,value.x+dx)),y:Math.max(8,Math.min(viewport.height-52,value.y+dy))};}
  function expandWindow(){setCollapsed(false);setFrame(value=>clampFigureFrame(value,viewport));}
  function toggleMaximize(){setCollapsed(false);setMaximized(value=>!value);setFrame(value=>clampFigureFrame(value,viewport));}
  function compactWindow(){setCollapsed(false);setMaximized(false);setFrame(value=>clampFigureFrame({...value,width:420,height:340},viewport));}
  function windowKey(e,edge){
    const directions={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]},direction=directions[e.key];if(!direction||maximized)return;
    e.preventDefault();e.stopPropagation();const step=e.shiftKey?30:10;
    setFrame(value=>edge?resizeFigureFrame(value,edge,direction[0]*step,direction[1]*step,viewport):collapsed?moveCollapsed(value,direction[0]*step,direction[1]*step):moveFigureFrame(value,direction[0]*step,direction[1]*step,viewport));
  }
  function beginGesture(){
    const points=[...pointers.current.values()];
    if(points.length===1)gesture.current={...points[0],view};
    else if(points.length===2)gesture.current={distance:Math.hypot(points[1].x-points[0].x,points[1].y-points[0].y),view};
  }
  function moveImage(e){
    if(!pointers.current.has(e.pointerId))return;
    pointers.current.set(e.pointerId,{x:e.clientX,y:e.clientY});const points=[...pointers.current.values()],g=gesture.current;
    if(points.length===1&&g&&!g.distance)setView({...g.view,x:g.view.x+e.clientX-g.x,y:g.view.y+e.clientY-g.y});
    if(points.length===2&&g?.distance)setView({...g.view,scale:clamp(g.view.scale*Math.hypot(points[1].x-points[0].x,points[1].y-points[0].y)/g.distance)});
  }
  function release(e){pointers.current.delete(e.pointerId);setDragging(pointers.current.size>0);beginGesture();}
  function key(e){
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();onClose();}
    if(e.key==='+'||e.key==='='){e.preventDefault();setView(v=>({...v,scale:clamp(v.scale*1.2)}));}
    if(e.key==='-'){e.preventDefault();setView(v=>({...v,scale:clamp(v.scale/1.2)}));}
    if(e.key==='0'){e.preventDefault();resetImage();}
  }

  return <div className="figure-backdrop figure-floating-layer">
    <section className={'figure-viewer figure-floating-window'+(collapsed?' is-collapsed':'')+(visibleFrame.width<620?' is-compact':'')} role="dialog" aria-modal="false" aria-label={tr("图表查看器")} ref={dialog} tabIndex={-1} onKeyDown={key} style={{left:visibleFrame.x,top:visibleFrame.y,width:visibleFrame.width,height:visibleFrame.height}}>
      <header className="figure-viewer-header" tabIndex={0} aria-label={tr("拖动图表窗口")} title={tr("拖动移动窗口；双击最大化或还原；方向键微调位置")} onKeyDown={e=>{if(e.target===e.currentTarget)windowKey(e);}}
        onDoubleClick={e=>{if(!e.target.closest('button'))toggleMaximize();}} onPointerDown={e=>beginWindow(e)} onPointerMove={moveWindow} onPointerUp={endWindow} onPointerCancel={endWindow} onLostPointerCapture={endWindow}>
        <div className="figure-window-title"><Move size={16}/><strong>{figureLabel(figure)||tr("图表")} · {tr("第 ")}{figure.page}{tr(" 页")}</strong><span>{tr("拖边缘调整大小")}</span></div>
        <div className="figure-window-actions">
          {!collapsed&&<button className="icon-btn" aria-label={tr("紧凑图表窗口")} title={tr("紧凑窗口")} onClick={compactWindow}><PanelsTopLeft size={16}/></button>}
          <button className="icon-btn" aria-label={collapsed?tr("展开图表窗口"):tr("收起图表窗口")} title={collapsed?tr("展开窗口"):tr("收起为标题栏")} onClick={()=>{if(collapsed)expandWindow();else{setMaximized(false);setCollapsed(true);}}}>{collapsed?<PanelsTopLeft size={16}/>:<Minus size={17}/>}</button>
          <button className="icon-btn" aria-label={maximized?tr("还原图表窗口"):tr("最大化图表窗口")} title={maximized?tr("还原窗口"):tr("最大化窗口")} onClick={toggleMaximize}>{maximized?<Minimize2 size={16}/>:<Maximize2 size={16}/>}</button>
          <button className="icon-btn" aria-label={tr("关闭图表")} title={tr("关闭图表")} onClick={onClose}><X size={19}/></button>
        </div>
      </header>
      <div className="figure-viewer-toolbar">
        <div className="figure-zoom-controls"><button className="icon-btn" aria-label={tr("缩小图表")} title={tr("缩小图片")} onClick={()=>setView(v=>({...v,scale:clamp(v.scale/1.2)}))}><ZoomOut size={17}/></button>
          <output aria-label={tr("图表缩放比例")}>{Math.round(view.scale*100)}%</output><button className="icon-btn" aria-label={tr("放大图表")} title={tr("放大图片")} onClick={()=>setView(v=>({...v,scale:clamp(v.scale*1.2)}))}><ZoomIn size={17}/></button>
          <button className="btn small" onClick={resetImage}><RotateCcw size={13}/>{tr("适应窗口")}</button></div>
        <div className="figure-navigation-controls">{index>=0&&<><button className="btn small" disabled={index===0} onClick={()=>onNavigate(index-1)}>{tr("上一张")}</button><span>{index+1} / {total}</span><button className="btn small" disabled={index===total-1} onClick={()=>onNavigate(index+1)}>{tr("下一张")}</button></>}
          <button className="btn small" aria-label={tr("固定到侧栏")} title={tr("固定到侧栏")} onClick={()=>{onPin(figure);onClose();}}><Pin size={13}/><span className="figure-action-label">{tr("固定到侧栏")}</span></button>
          <button className="btn small" aria-label={tr("定位原文")} title={tr("定位原文")} onClick={()=>{onLocate(figure);onClose();}}><ArrowUpRight size={13}/><span className="figure-action-label">{tr("定位原文")}</span></button></div>
      </div>
      <div className={'figure-stage '+(dragging?'is-dragging':'')} ref={stage} aria-label={tr("可拖动缩放的图表")} onDoubleClick={()=>setView(v=>v.scale>1?{x:0,y:0,scale:1}:{...v,scale:2})}
        onPointerDown={e=>{if(e.button!==0)return;e.preventDefault();dialog.current.focus({preventScroll:true});e.currentTarget.setPointerCapture(e.pointerId);pointers.current.set(e.pointerId,{x:e.clientX,y:e.clientY});setDragging(true);beginGesture();}}
        onPointerMove={moveImage} onPointerUp={release} onPointerCancel={release}>
        {!loaded&&!error&&<div className="figure-loading"><LoaderCircle className="spin" size={22}/>{tr("正在加载图表")}</div>}
        {error&&<div className="figure-loading">{tr("图表加载失败，请关闭后重试")}</div>}
        <img ref={image} src={src} alt={tr`第 ${figure.page} 页图表放大图`} draggable={false} onLoad={()=>{setLoaded(true);setError(false);}} onError={()=>{setError(true);setLoaded(false);}} style={{width:size.width,height:size.height,visibility:loaded?'visible':'hidden',transform:`translate(calc(-50% + ${view.x}px),calc(-50% + ${view.y}px)) scale(${view.scale})`}}/>
      </div>
      <footer><span>{tr("拖标题移动 · 拖边缘缩放窗口 · 滚轮缩放图片")}</span>{figure.caption&&<p>{figure.caption}</p>}</footer>
      {!collapsed&&!maximized&&Object.entries(edges).map(([edge,label])=><div key={edge} className={'figure-window-resize resize-'+edge} role="button" tabIndex={0} aria-label={tr("调整图表窗口大小：")+label} title={tr("拖动")+label+tr("调整窗口大小")} onKeyDown={e=>windowKey(e,edge)} onPointerDown={e=>beginWindow(e,edge)} onPointerMove={moveWindow} onPointerUp={endWindow} onPointerCancel={endWindow} onLostPointerCapture={endWindow}/>)}
    </section>
  </div>;
}
