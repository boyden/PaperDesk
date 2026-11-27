import {tr,localizeLabels} from '../shared/i18n';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { X, ZoomIn, ZoomOut, RotateCcw, Move, Pin, ArrowUpRight, LoaderCircle, Minus, Maximize2, Minimize2, PanelsTopLeft, Sparkles, Ellipsis } from 'lucide-react';
import {initialFigureFrame,clampFigureFrame,moveFigureFrame,resizeFigureFrame} from './figureWindowGeometry';
import {clampFigureImage,zoomFigureImage,resizeFigureImage,stepFigureScale,figureViewerKeyAction} from './figureImageGeometry';
import {figureLabel} from './figureEditing';
import './figure-window.css';

const viewportSize=()=>({width:window.innerWidth,height:window.innerHeight});
const storageKey='paperdesk-figure-window';
const edges=localizeLabels({n:'上边缘',ne:'右上角',e:'右边缘',se:'右下角',s:'下边缘',sw:'左下角',w:'左边缘',nw:'左上角'});
function savedFrame(){
  try {const saved=JSON.parse(localStorage.getItem(storageKey));if(saved)return clampFigureFrame(saved,viewportSize());}catch{/* Storage can be unavailable. */}
  return initialFigureFrame(viewportSize());
}

export function FigureViewer({ figure, src, onClose, onPin, onLocate, onAsk, index=-1, total=0, onNavigate }) {
  const dialog=useRef(null),stage=useRef(null),image=useRef(null),windowGesture=useRef(null),pointers=useRef(new Map()),gesture=useRef(null),stageSize=useRef(null);
  const imageStart=useRef(null),viewRef=useRef({x:0,y:0,scale:1}),sizeRef=useRef({width:1,height:1});
  const [viewport,setViewport]=useState(viewportSize),[frame,setFrame]=useState(savedFrame),[collapsed,setCollapsed]=useState(false),[maximized,setMaximized]=useState(false);
  const [previewFrame,setPreviewFrame]=useState(null),[menuOpen,setMenuOpen]=useState(false),[menuFocus,setMenuFocus]=useState('first'),[helpOpen,setHelpOpen]=useState(false);
  const menuRoot=useRef(null),menuTrigger=useRef(null);
  const sourceIdentity=JSON.stringify([src,figure.id??null,figure.page,figure.rect??null]);
  const [imageAttempt,setImageAttempt]=useState(0),imageKey=sourceIdentity+':'+imageAttempt,imageIdentity=useRef(imageKey);imageIdentity.current=imageKey;
  const [imageState,setImageState]=useState({key:imageKey,status:'loading'});
  const loaded=imageState.key===imageKey&&imageState.status==='loaded',error=imageState.key===imageKey&&imageState.status==='error';
  const [view,setView]=useState({x:0,y:0,scale:1}),[dragging,setDragging]=useState(false);
  const [size,setSize]=useState({width:1,height:1});
  const setImageView=value=>{const next=typeof value==='function'?value(viewRef.current):value;viewRef.current=next;setView(next);};
  const constrain=value=>clampFigureImage(value,stageSize.current,sizeRef.current);
  const resetImage=()=>setImageView({x:0,y:0,scale:1});
  const currentFrame=previewFrame||frame;
  const visibleFrame=maximized?{x:8,y:8,width:Math.max(1,viewport.width-16),height:Math.max(1,viewport.height-16)}:collapsed?
    {...currentFrame,width:Math.min(currentFrame.width,360),height:44}:currentFrame;

  const menuBelow=viewport.height-visibleFrame.y-48,menuAbove=menuBelow<160&&visibleFrame.y>menuBelow;

  useEffect(()=>{
    const previous=document.activeElement,element=dialog.current;element.focus({preventScroll:true});
    return()=>{if(element.contains(document.activeElement)||document.activeElement===document.body)previous?.focus?.({preventScroll:true});};
  },[]);
  useEffect(()=>{
    const resize=()=>{cancelGestures();const next=viewportSize();setViewport(next);setFrame(value=>clampFigureFrame(value,next));};
    const blur=()=>cancelGestures();
    window.addEventListener('resize',resize);window.addEventListener('blur',blur);return()=>{window.removeEventListener('resize',resize);window.removeEventListener('blur',blur);};
  },[]);
  useEffect(()=>{try{localStorage.setItem(storageKey,JSON.stringify(clampFigureFrame(frame,viewport)));}catch{/* Reading works without storage. */}},[frame,viewport]);
  useEffect(()=>{setImageState({key:imageKey,status:'loading'});resetImage();pointers.current.clear();gesture.current=null;imageStart.current=null;stageSize.current=null;setDragging(false);closeMenu();setHelpOpen(false);},[sourceIdentity]);
  useEffect(()=>{
    if(!menuOpen)return;
    const outside=event=>{if(!menuRoot.current?.contains(event.target))closeMenu();};
    document.addEventListener('pointerdown',outside,true);return()=>document.removeEventListener('pointerdown',outside,true);
  },[menuOpen]);
  function closeMenu(restore=false){setMenuOpen(false);if(restore)menuTrigger.current?.focus?.({preventScroll:true});}
  function menuAction(action){closeMenu(true);action();}
  function menuKeys(event){
    if(event.isComposing||event.defaultPrevented)return;
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();closeMenu(true);return;}
    if(event.key==='Tab'){event.preventDefault();event.stopPropagation();closeMenu(true);return;}
    if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;
    event.preventDefault();event.stopPropagation();const items=[...event.currentTarget.querySelectorAll('[role="menuitem"]')],at=items.indexOf(document.activeElement);
    const next=event.key==='Home'?0:event.key==='End'?items.length-1:(at+(event.key==='ArrowDown'?1:-1)+items.length)%items.length;items[next]?.focus({preventScroll:true});
  }
  function imageResult(key,status){if(imageIdentity.current===key)setImageState({key,status});}
  function retryImage(){setImageAttempt(attempt=>attempt+1);}

  useLayoutEffect(()=>{
    const resize=()=>{
      const s=stage.current,im=image.current;if(!loaded||!s||!im?.naturalWidth||!s.clientWidth||!s.clientHeight)return;
      const next={width:s.clientWidth,height:s.clientHeight},previous=stageSize.current;
      const fit=Math.max(.001,Math.min(Math.max(1,next.width-32)/im.naturalWidth,Math.max(1,next.height-32)/im.naturalHeight));
      const fitted={width:im.naturalWidth*fit,height:im.naturalHeight*fit};sizeRef.current=fitted;setSize(fitted);
      setImageView(v=>resizeFigureImage(v,previous,next,fitted));
      stageSize.current=next;
    };
    const ro=new ResizeObserver(resize);ro.observe(stage.current);resize();return()=>ro.disconnect();
  },[loaded,collapsed]);
  useEffect(()=>{
    const el=stage.current;
    const wheel=e=>{e.preventDefault();if(!loaded)return;const r=el.getBoundingClientRect(),anchor={x:e.clientX-r.left-r.width/2,y:e.clientY-r.top-r.height/2};
      setImageView(v=>zoomFigureImage(v,v.scale*Math.exp(-e.deltaY*.002),anchor,stageSize.current,sizeRef.current));};
    el.addEventListener('wheel',wheel,{passive:false});return()=>el.removeEventListener('wheel',wheel);
  },[loaded]);

  function beginWindow(e,edge='move'){
    if(e.button!==0||maximized||(edge==='move'&&e.target.closest('button')))return;
    e.preventDefault();e.stopPropagation();dialog.current.focus({preventScroll:true});
    if(windowGesture.current||pointers.current.size)return;
    windowGesture.current={pointerId:e.pointerId,x:e.clientX,y:e.clientY,frame,visibleFrame,edge,target:e.currentTarget};e.currentTarget.setPointerCapture(e.pointerId);
  }
  function moveWindow(e){
    const g=windowGesture.current;if(!g||g.pointerId!==e.pointerId)return;
    const dx=e.clientX-g.x,dy=e.clientY-g.y;
    g.next=g.edge!=='move'?resizeFigureFrame(g.frame,g.edge,dx,dy,viewport):collapsed?moveCollapsed(g.frame,dx,dy):moveFigureFrame(g.frame,dx,dy,viewport);
    setPreviewFrame(g.next);
  }
  function finishWindow(event,cancel=false){const g=windowGesture.current;if(!g||event&&event.pointerId!==g.pointerId)return;windowGesture.current=null;setPreviewFrame(null);if(!cancel&&g.next)setFrame(g.next);if(g.target?.hasPointerCapture?.(g.pointerId))g.target.releasePointerCapture(g.pointerId);}
  function cancelGestures(){
    const active=Boolean(windowGesture.current||imageStart.current);
    finishWindow(null,true);
    if(imageStart.current)setImageView(constrain(imageStart.current));
    imageStart.current=null;gesture.current=null;
    const ids=[...pointers.current.keys()];pointers.current.clear();setDragging(false);
    for(const id of ids)if(stage.current?.hasPointerCapture?.(id))stage.current.releasePointerCapture(id);
    return active;
  }
  function moveCollapsed(value,dx,dy){return {...value,x:Math.max(8,Math.min(viewport.width-Math.min(value.width,360)-8,value.x+dx)),y:Math.max(8,Math.min(viewport.height-52,value.y+dy))};}
  function expandWindow(){setCollapsed(false);setFrame(value=>clampFigureFrame(value,viewport));}
  function toggleMaximize(){setCollapsed(false);setMaximized(value=>!value);setFrame(value=>clampFigureFrame(value,viewport));}
  function compactWindow(){setCollapsed(false);setMaximized(false);setFrame(value=>clampFigureFrame({...value,width:360,height:320},viewport));}
  function windowKey(e,edge){
    const directions={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]},direction=directions[e.key];if(!direction||maximized||e.defaultPrevented||e.isComposing||e.keyCode===229||e.ctrlKey||e.metaKey||e.altKey)return;
    e.preventDefault();e.stopPropagation();const step=e.shiftKey?30:10;
    setFrame(value=>edge?resizeFigureFrame(value,edge,direction[0]*step,direction[1]*step,viewport):collapsed?moveCollapsed(value,direction[0]*step,direction[1]*step):moveFigureFrame(value,direction[0]*step,direction[1]*step,viewport));
  }
  function beginGesture(){
    const points=[...pointers.current.values()];
    if(points.length===1)gesture.current={...points[0],view:viewRef.current};
    else if(points.length===2){const r=stage.current.getBoundingClientRect();gesture.current={distance:Math.hypot(points[1].x-points[0].x,points[1].y-points[0].y),center:{x:(points[0].x+points[1].x)/2-r.left-r.width/2,y:(points[0].y+points[1].y)/2-r.top-r.height/2},view:viewRef.current};}
  }
  function moveImage(e){
    if(!pointers.current.has(e.pointerId))return;
    pointers.current.set(e.pointerId,{x:e.clientX,y:e.clientY});const points=[...pointers.current.values()],g=gesture.current;
    if(points.length===1&&g&&!g.distance)setImageView(constrain({...g.view,x:g.view.x+e.clientX-g.x,y:g.view.y+e.clientY-g.y}));
    if(points.length===2&&g?.distance){const r=stage.current.getBoundingClientRect(),mid={x:(points[0].x+points[1].x)/2-r.left-r.width/2,y:(points[0].y+points[1].y)/2-r.top-r.height/2};const next=zoomFigureImage(g.view,g.view.scale*Math.hypot(points[1].x-points[0].x,points[1].y-points[0].y)/g.distance,g.center,stageSize.current,sizeRef.current);setImageView(constrain({...next,x:next.x+mid.x-g.center.x,y:next.y+mid.y-g.center.y}));}
  }
  function release(e){pointers.current.delete(e.pointerId);setDragging(pointers.current.size>0);if(!pointers.current.size){imageStart.current=null;gesture.current=null;}else beginGesture();}
  const stepImage=direction=>setImageView(v=>zoomFigureImage(v,stepFigureScale(v.scale,direction),{x:0,y:0},stageSize.current,sizeRef.current));
  function key(e){
    if(e.key==='Escape'&&!e.isComposing&&!e.defaultPrevented&&e.keyCode!==229&&dialog.current?.contains(document.activeElement)&&(menuOpen||helpOpen)){
      e.preventDefault();e.stopPropagation();if(menuOpen)closeMenu(true);else{setHelpOpen(false);menuTrigger.current?.focus?.({preventScroll:true});}return;
    }
    if(menuOpen)return;
    const action=figureViewerKeyAction(e,{focused:dialog.current?.contains(document.activeElement),gestureActive:Boolean(windowGesture.current||imageStart.current)});if(!action)return;
    e.preventDefault();e.stopPropagation();
    if(action==='cancel')cancelGestures();else if(action==='close')onClose();else if(action==='fit')resetImage();else stepImage(action==='in'?1:-1);
  }

  return <div className="figure-backdrop figure-floating-layer">
    <section className={'figure-viewer figure-floating-window'+(collapsed?' is-collapsed':'')+(visibleFrame.width<620?' is-compact':'')} role="dialog" aria-modal="false" aria-label={tr("图表查看器")} ref={dialog} tabIndex={-1} onKeyDown={key} style={{left:visibleFrame.x,top:visibleFrame.y,width:visibleFrame.width,height:visibleFrame.height}}>
      <header className="figure-viewer-header" tabIndex={0} aria-label={tr("拖动图表窗口")} title={tr("拖动移动窗口；双击最大化或还原；方向键微调位置")} onKeyDown={e=>{if(e.target===e.currentTarget)windowKey(e);}}
        onDoubleClick={e=>{if(!e.target.closest('button'))toggleMaximize();}} onPointerDown={e=>beginWindow(e)} onPointerMove={moveWindow} onPointerUp={finishWindow} onPointerCancel={event=>finishWindow(event,true)} onLostPointerCapture={event=>finishWindow(event,true)}>
        <div className="figure-window-title"><Move size={16}/><strong>{figureLabel(figure)||tr("图表")} · {tr("第 ")}{figure.page}{tr(" 页")}</strong></div>
        <div className="figure-window-actions">
          {collapsed&&<button type="button" className="icon-btn" aria-label={tr("展开图表窗口")} title={tr("展开窗口")} onClick={expandWindow}><PanelsTopLeft size={16}/></button>}
          <div className="figure-window-menu-anchor" ref={menuRoot}>
            <button type="button" className="icon-btn" ref={menuTrigger} aria-label={tr("图表窗口操作")} title={tr("更多")} aria-haspopup="menu" aria-expanded={menuOpen} onClick={()=>{setMenuFocus('first');setMenuOpen(open=>!open);}} onKeyDown={event=>{if(!event.isComposing&&['ArrowDown','ArrowUp'].includes(event.key)){event.preventDefault();event.stopPropagation();setMenuFocus(event.key==='ArrowUp'?'last':'first');setMenuOpen(true);}}}><Ellipsis size={17}/></button>
            {menuOpen&&<div className="figure-window-menu" style={{top:menuAbove?'auto':32,bottom:menuAbove?32:'auto',maxHeight:Math.max(0,menuAbove?visibleFrame.y-4:menuBelow)}} role="menu" aria-label={tr("图表窗口操作")} onPointerDown={event=>event.stopPropagation()} onDoubleClick={event=>event.stopPropagation()} onKeyDown={menuKeys}>
              <button type="button" role="menuitem" autoFocus={menuFocus==='first'} onClick={()=>menuAction(compactWindow)}><PanelsTopLeft size={16}/>{tr("紧凑图表窗口")}</button>
              <button type="button" role="menuitem" onClick={()=>menuAction(()=>{if(collapsed)expandWindow();else{setMaximized(false);setCollapsed(true);}})}>{collapsed?<PanelsTopLeft size={16}/>:<Minus size={17}/>} {collapsed?tr("展开图表窗口"):tr("收起图表窗口")}</button>
              <button type="button" role="menuitem" onClick={()=>menuAction(toggleMaximize)}>{maximized?<Minimize2 size={16}/>:<Maximize2 size={16}/>} {maximized?tr("还原图表窗口"):tr("最大化图表窗口")}</button>
              <button type="button" role="menuitem" autoFocus={menuFocus==='last'} onClick={()=>menuAction(()=>{setCollapsed(false);setHelpOpen(true);})}>{tr("图表操作帮助")}</button>
            </div>}
          </div>
          <button className="icon-btn" aria-label={tr("关闭图表")} title={tr("关闭图表")} onClick={onClose}><X size={19}/></button>
        </div>
      </header>
      <div className="figure-viewer-toolbar">
        <div className="figure-zoom-controls"><button className="icon-btn" aria-label={tr("缩小图表")} title={tr("缩小图片")} onClick={()=>stepImage(-1)}><ZoomOut size={17}/></button>
          <output aria-label={tr("图表缩放比例")}>{Math.round(view.scale*100)}%</output><button className="icon-btn" aria-label={tr("放大图表")} title={tr("放大图片")} onClick={()=>stepImage(1)}><ZoomIn size={17}/></button>
          <button className="btn small" onClick={resetImage}><RotateCcw size={13}/>{tr("适应窗口")}</button></div>
        <div className="figure-navigation-controls">{index>=0&&<><button className="btn small" disabled={index===0} onClick={()=>onNavigate(index-1)}>{tr("上一张")}</button><span>{index+1} / {total}</span><button className="btn small" disabled={index===total-1} onClick={()=>onNavigate(index+1)}>{tr("下一张")}</button></>}
          {onAsk&&<button className="btn small" aria-label={tr("就此图提问")} onClick={()=>{onAsk(figure);onClose();}}><Sparkles size={13}/><span className="figure-action-label">{tr("就此图提问")}</span></button>}
          <button className="btn small" aria-label={tr("固定到侧栏")} title={tr("固定到侧栏")} onClick={()=>{onPin(figure);onClose();}}><Pin size={13}/><span className="figure-action-label">{tr("固定到侧栏")}</span></button>
          <button className="btn small" aria-label={tr("定位原文")} title={tr("定位原文")} onClick={()=>{onLocate(figure);onClose();}}><ArrowUpRight size={13}/><span className="figure-action-label">{tr("定位原文")}</span></button></div>
      </div>
      {helpOpen&&<div className="figure-window-help" role="region" aria-label={tr("图表操作帮助")}><div><p>{tr("拖标题移动 · 拖边缘缩放窗口 · 滚轮缩放图片")}</p><p>{tr("图窗内：+ / − 缩放，0 适应，Esc 关闭；标题与边缘方向键微调，Shift 加速。")}</p></div><button type="button" className="icon-btn" autoFocus aria-label={tr("关闭图表帮助")} onClick={()=>{setHelpOpen(false);menuTrigger.current?.focus?.({preventScroll:true});}}><X size={16}/></button></div>}
      <div className={'figure-stage '+(dragging?'is-dragging':'')} ref={stage} aria-label={tr("可拖动缩放的图表")} onDoubleClick={()=>setImageView(v=>constrain({x:0,y:0,scale:v.scale>1?1:2}))}
        onPointerDown={e=>{if(e.button!==0||!loaded||windowGesture.current||pointers.current.size>=2)return;e.preventDefault();dialog.current.focus({preventScroll:true});e.currentTarget.setPointerCapture(e.pointerId);if(!pointers.current.size)imageStart.current={...viewRef.current};pointers.current.set(e.pointerId,{x:e.clientX,y:e.clientY});setDragging(true);beginGesture();}}
        onPointerMove={moveImage} onPointerUp={release} onPointerCancel={cancelGestures} onLostPointerCapture={event=>{if(pointers.current.has(event.pointerId))cancelGestures();}}>
        {!loaded&&!error&&<div className="figure-loading"><LoaderCircle className="spin" size={22}/>{tr("正在加载图表")}</div>}
        {error&&<div className="figure-loading" role="alert">{tr("图表加载失败")}<button type="button" className="btn small" onClick={retryImage}>{tr("重试")}</button></div>}
        <img key={imageKey} ref={image} src={src} alt={tr`第 ${figure.page} 页图表放大图`} draggable={false} onLoad={()=>imageResult(imageKey,'loaded')} onError={()=>imageResult(imageKey,'error')} style={{width:size.width,height:size.height,visibility:loaded?'visible':'hidden',transform:`translate(calc(-50% + ${view.x}px),calc(-50% + ${view.y}px)) scale(${view.scale})`}}/>
      </div>
      {figure.caption&&<footer><p>{figure.caption}</p></footer>}
      {!collapsed&&!maximized&&Object.entries(edges).map(([edge,label])=><div key={edge} className={'figure-window-resize resize-'+edge} role="button" tabIndex={0} aria-label={tr("调整图表窗口大小：")+label} title={tr("拖动")+label+tr("调整窗口大小")} onKeyDown={e=>windowKey(e,edge)} onPointerDown={e=>beginWindow(e,edge)} onPointerMove={moveWindow} onPointerUp={finishWindow} onPointerCancel={event=>finishWindow(event,true)} onLostPointerCapture={event=>finishWindow(event,true)}/>)}
    </section>
  </div>;
}
