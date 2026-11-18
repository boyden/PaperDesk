import {tr} from '../i18n';
import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Image as ImageIcon} from 'lucide-react';
import {CoordinateAdapter,clientPointToNormalized,normalizedRectStyle,notesForPage} from './CoordinateAdapter.js';
import './overlay.css';

export const markColors={yellow:'#facc15',blue:'#60a5fa',pink:'#f472b6',purple:'#a78bfa',orange:'#fb923c'};
export function Drawing({geometry:g,color='blue',content='',id='preview'}) {
  if(!g?.points?.length)return null;
  const points=g.points.map(([x,y])=>[x*1000,y*1000]),a=points[0],b=points.at(-1),stroke=markColors[color]||markColors.blue;
  const line={stroke,strokeWidth:2.5,fill:'none',vectorEffect:'non-scaling-stroke'};
  if(g.type==='text')return <foreignObject x={a[0]} y={a[1]} width={Math.max(10,1000-a[0])} height={Math.max(10,1000-a[1])}><div xmlns="http://www.w3.org/1999/xhtml" style={{color:stroke,fontSize:18,whiteSpace:'pre-wrap',maxWidth:420,lineHeight:1.4}}>{content}</div></foreignObject>;
  if(g.type==='pen')return <polyline points={points.map(p=>p.join(',')).join(' ')} {...line} strokeLinecap="round" strokeLinejoin="round"/>;
  if(g.type==='line'||g.type==='arrow')return <><defs><marker id={`pd-arrow-${id}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M 0 0 L 10 5 L 0 10 z" fill={stroke}/></marker></defs><line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} {...line} markerEnd={g.type==='arrow'?`url(#pd-arrow-${id})`:undefined}/></>;
  const x=Math.min(a[0],b[0]),y=Math.min(a[1],b[1]),w=Math.abs(a[0]-b[0]),h=Math.abs(a[1]-b[1]);
  return g.type==='ellipse'?<ellipse cx={x+w/2} cy={y+h/2} rx={w/2} ry={h/2} {...line}/>:<rect x={x} y={y} width={w} height={h} {...line}/>;
}
const rectangle=(a,b)=>[Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.abs(a[0]-b[0]),Math.abs(a[1]-b[1])];
function PageOverlay({entry,controller,notes,figures,selection,flash,cropMode,drawTool,markColor,onCrop,onFigure,onDraw,onNote,panMode}) {
  const drag=useRef(null),[draft,setDraft]=useState(null),[box,setBox]=useState(null);
  const adapter=CoordinateAdapter.forPageView(controller.getPageView(entry.page));
  const point=e=>adapter?.clientPointToStored([e.clientX,e.clientY],entry.mount.getBoundingClientRect())||clientPointToNormalized([e.clientX,e.clientY],entry.mount.getBoundingClientRect());
  const displayRect=r=>adapter?.storedRectToDisplay(r)||r;
  const style=r=>normalizedRectStyle(displayRect(r));
  const geometry=g=>g&&({...g,points:g.points?.map(p=>adapter?.storedPointToDisplay(p)||p)});
  const clear=()=>{drag.current=null;setDraft(null);setBox(null);};
  useEffect(clear,[cropMode,drawTool]);
  const pageNotes=notesForPage(notes,entry.page),active=Boolean(cropMode||drawTool);
  return <div className={'pd-overlay-content'+(active?' pd-overlay-editing':'')+(panMode?' pd-overlay-panning':'')}>
    <div className="pd-figure-layer">{figures.filter(f=>f.page===entry.page).map((figure,i)=><button key={figure.id||i} className="pdf-figure-hit" style={style(figure.rect)} aria-label={tr`放大第 ${entry.page} 页图表 ${i+1}`} title={tr("点击放大图表")} onClick={e=>{e.stopPropagation();window.getSelection()?.removeAllRanges();onFigure?.(figure);}}><span><ImageIcon size={14}/>{tr("放大图表")}</span></button>)}</div>
    <div className="pd-highlight-layer">{pageNotes.flatMap(n=>n.rects.map((r,i)=><div key={`${n.id}-${i}`} className={'pd-note-highlight'+(n.kind==='screenshot'?' screenshot-outline':'')} style={{...style(r),background:n.kind==='screenshot'?'transparent':markColors[n.color]||markColors.yellow}}/>))}{selection?.segments?.filter(s=>s.page===entry.page).flatMap((s,i)=>s.rects.map((r,j)=><div key={`selection-${i}-${j}`} className="pending-selection" style={style(r)}/>))}{flash?.page===entry.page&&flash.rects?.map((r,i)=><div key={`flash-${i}`} className="note-location-flash" style={style(r)}/>)}</div>
    <svg className="pd-drawing-layer" viewBox="0 0 1000 1000" preserveAspectRatio="none">{pageNotes.filter(n=>n.geometry?.type).map(n=><Drawing key={n.id} id={`${entry.page}-${n.id}`} geometry={geometry(n.geometry)} color={n.color} content={n.content}/>)}{draft&&<Drawing id={`draft-${entry.page}`} geometry={geometry(draft)} color={markColor}/>}</svg>
    {!active&&pageNotes.map(n=>{const anchor=n.rects[0]||n.geometry?.points?.[0]?.concat([.015,.015]);if(!anchor)return null;const display=displayRect(anchor);return <button key={n.id} className={'annotation-hit'+(n.kind==='screenshot'?' screenshot-hit':'')} aria-label={tr`查看${n.kind==='highlight'?tr("高亮"):tr("笔记")} · 第 ${entry.page} 页`} style={n.kind==='screenshot'?normalizedRectStyle(display):{left:`${display[0]*100}%`,top:`${display[1]*100}%`,background:markColors[n.color]||markColors.yellow}} onClick={e=>{e.stopPropagation();onNote?.(n);}}>·</button>;})}
    {active&&<div className="pd-draw-surface" onPointerDown={e=>{if(e.button!==0)return;e.preventDefault();e.stopPropagation();window.getSelection()?.removeAllRanges();const a=point(e);if(drawTool==='text'&&!cropMode){onDraw?.({page:entry.page,geometry:{type:'text',points:[a]}});return;}drag.current={start:a,points:[a],pointerId:e.pointerId};e.currentTarget.setPointerCapture(e.pointerId);}}
      onPointerMove={e=>{const d=drag.current;if(!d||d.pointerId!==e.pointerId)return;e.preventDefault();const b=point(e);if(cropMode)setBox(rectangle(d.start,b));else{d.points=drawTool==='pen'?[...d.points.slice(-2998),b]:[d.start,b];setDraft({type:drawTool,points:d.points});}}}
      onPointerUp={e=>{const d=drag.current;if(!d||d.pointerId!==e.pointerId)return;e.preventDefault();e.stopPropagation();const b=point(e),r=rectangle(d.start,b);clear();if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);if(cropMode){if(r[2]>.015&&r[3]>.015)onCrop?.({page:entry.page,rect:r});}else if(Math.hypot(r[2],r[3])>.005)onDraw?.({page:entry.page,geometry:{type:drawTool,points:drawTool==='pen'?[...d.points,b]:[d.start,b]}});}}
      onPointerCancel={clear} onLostPointerCapture={clear}/>}
    {box&&<div className="drag-rect" style={style(box)}/>}
  </div>;
}

/** React owns only its dedicated mounts; PDF.js may remove them during reset. */
export function OverlayManager({controller,notes=[],figures=[],selection,flash,cropMode=false,drawTool=null,markColor='yellow',panMode=false,onCrop,onFigure,onBlank,onDraw,onNote}) {
  const [entries,setEntries]=useState([]);
  const latest=useRef({});latest.current={onBlank,cropMode,drawTool,panMode};
  useEffect(()=>{
    if(!controller)return;
    const root=controller.viewerElement,container=controller.container,records=new Map();
    let alive=true,frame=0,revision=0;
    const schedule=()=>{if(alive&&!frame)frame=requestAnimationFrame(sync);};
    const observer=new IntersectionObserver(changes=>{for(const change of changes){const r=records.get(change.target);if(r)r.visible=change.isIntersecting;}schedule();},{root:container,rootMargin:'900px 0px'});
    function sync(){
      frame=0;if(!alive)return;
      const pages=new Set(root.querySelectorAll(':scope > .page[data-page-number]'));
      for(const [div,record] of records){if(!pages.has(div)){observer.unobserve(div);record.mount.remove();records.delete(div);}}
      const active=[];
      for(const div of pages){
        let record=records.get(div);
        if(!record){const mount=document.createElement('div');mount.className='pd-overlay-mount';mount.dataset.paperdeskOverlay='true';record={div,mount,page:Number(div.dataset.pageNumber),visible:false};records.set(div,record);observer.observe(div);}
        if(record.visible&&div.querySelector(':scope > .canvasWrapper')){
          if(record.mount.parentNode!==div)div.append(record.mount);
          active.push(record);
        }else record.mount.remove();
      }
      // A render revision refreshes viewport transforms after scale/rotation.
      setEntries(active.map(record=>({...record,revision:++revision})));
    }
    const mutations=new MutationObserver(changes=>{if(changes.some(change=>!change.target.closest?.('.pd-overlay-mount')&&[...change.addedNodes,...change.removedNodes].some(node=>node.nodeType===1&&!node.classList.contains('pd-overlay-mount'))))schedule();});
    mutations.observe(root,{childList:true,subtree:true});
    const off=['pagesinit','pagerendered','textlayerrendered','scalechanging','rotationchanging','pagesdestroy'].map(name=>controller.on(name,schedule));
    const blank=e=>{const p=latest.current;if(p.cropMode||p.drawTool||p.panMode||e.target.closest('button,a,input,textarea,select,.textLayer span,.annotationLayer'))return;const div=e.target.closest('.page[data-page-number]');if(div&&root.contains(div)){window.getSelection()?.removeAllRanges();p.onBlank?.({page:Number(div.dataset.pageNumber)});}};
    root.addEventListener('dblclick',blank);schedule();
    return()=>{alive=false;cancelAnimationFrame(frame);mutations.disconnect();observer.disconnect();off.forEach(unsubscribe=>unsubscribe());root.removeEventListener('dblclick',blank);for(const r of records.values())r.mount.remove();};
  },[controller]);
  return entries.map(entry=>createPortal(<PageOverlay {...{entry,controller,notes,figures,selection,flash,cropMode,drawTool,markColor,panMode,onCrop,onFigure,onDraw,onNote}}/>,entry.mount,`${entry.page}`));
}
