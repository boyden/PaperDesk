import React,{useLayoutEffect,useRef,useState} from 'react';
import {tr} from '../shared/i18n';

const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));

/** Only previews display geometry. The parent commits the existing paper layout. */
export function ReaderPanelResizer({side,layout,width,min,max,onPreview,onCommit,onCancel,onResizeStart}){
  const handle=useRef(null),gesture=useRef(null),callbacks=useRef(null),[dragging,setDragging]=useState(false);
  callbacks.current={onPreview,onCommit,onCancel,onResizeStart};
  function release(g){if(g&&handle.current?.hasPointerCapture?.(g.id))handle.current.releasePointerCapture(g.id);}
  function cancel(event){
    const g=gesture.current;if(!g||(event?.pointerId!==undefined&&event.pointerId!==g.id))return;
    gesture.current=null;setDragging(false);release(g);callbacks.current.onCancel?.();
  }
  function finish(event){
    const g=gesture.current;if(!g||event.pointerId!==g.id)return;
    // A press and release without a width change commits nothing: the displayed width may be one a temporarily
    // narrow window cut below the preference, which must not replace the saved width (PD-RDR-003).
    gesture.current=null;setDragging(false);release(g);if(g.width===g.start)callbacks.current.onCancel?.();else callbacks.current.onCommit?.(g.width);
  }
  useLayoutEffect(()=>{
    if(!dragging)return;
    const escape=event=>{if(event.key!=='Escape'||event.isComposing)return;event.preventDefault();event.stopImmediatePropagation();cancel();};
    window.addEventListener('keydown',escape,true);window.addEventListener('blur',cancel);window.addEventListener('resize',cancel);
    return()=>{window.removeEventListener('keydown',escape,true);window.removeEventListener('blur',cancel);window.removeEventListener('resize',cancel);};
  },[dragging]);
  useLayoutEffect(()=>{if(!['docked','drawer'].includes(layout))cancel();},[layout]);
  useLayoutEffect(()=>()=>cancel(),[]);
  if(!['docked','drawer'].includes(layout))return null;
  const name=tr(side==='left'?'调整左目录宽度':'调整右内容栏宽度');
  return <div ref={handle} role="separator" tabIndex={0} aria-orientation="vertical" aria-label={name}
    aria-controls={side==='left'?'reader-document-navigation':'reader-workspace-side'} aria-valuemin={min} aria-valuemax={max} aria-valuenow={width}
    title={tr('左右拖动调整宽度；双击恢复本侧默认；方向键微调')} data-resizing={dragging?'true':undefined}
    className={'reader-panel-resizer is-'+side+(layout==='drawer'?' is-drawer':'')}
    onPointerDown={event=>{
      if(event.button!==0||gesture.current)return;event.preventDefault();event.stopPropagation();event.currentTarget.focus({preventScroll:true});
      gesture.current={id:event.pointerId,x:event.clientX,start:width,width,min,max};event.currentTarget.setPointerCapture(event.pointerId);setDragging(true);callbacks.current.onResizeStart?.();
    }}
    onPointerMove={event=>{
      const g=gesture.current;if(!g||g.id!==event.pointerId)return;event.preventDefault();event.stopPropagation();
      // Rebase at every pointer move, including an overdrag: reversing at the boundary responds immediately instead
      // of making the user travel back through all the distance beyond the limit.
      const next=clamp(g.width+(event.clientX-g.x)*(side==='left'?1:-1),g.min,g.max);g.x=event.clientX;
      if(next===g.width)return;g.width=next;callbacks.current.onPreview?.(next);
    }}
    onPointerUp={finish} onPointerCancel={cancel} onLostPointerCapture={cancel}
    onDoubleClick={event=>{event.preventDefault();event.stopPropagation();cancel();callbacks.current.onResizeStart?.();callbacks.current.onCommit?.(null);}}
    onKeyDown={event=>{
      const step=event.shiftKey?32:8,direction=side==='left'?1:-1;
      const next={ArrowLeft:width-step*direction,ArrowRight:width+step*direction,Home:min,End:max}[event.key];
      if(next===undefined)return;event.preventDefault();event.stopPropagation();if(gesture.current)cancel();
      const value=clamp(next,min,max);if(value!==width){callbacks.current.onResizeStart?.();callbacks.current.onCommit?.(value);}
    }}/>
  ;
}
