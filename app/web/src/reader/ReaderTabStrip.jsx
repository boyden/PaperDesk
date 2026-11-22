import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {tr} from '../shared/i18n';
import {ActionHint} from '../shared/ActionHint';
import {moveReaderTab,readerTabDropGap,readerTabGapIsNoop,readerTabRevealScroll,stepReaderTab,READER_TAB_DRAG_THRESHOLD,READER_TAB_LONG_PRESS_MS} from './readerTabOrder.js';

const EDGE_PX=24,EDGE_STEP=8,TOUCH_SLOP=8;
const MOVE_KEYS={ArrowLeft:-1,ArrowRight:1,Home:'first',End:'last'};

/**
 * The six right-panel tabs (PD-RDR-002). A click selects a tab; a drag (mouse/pen after 4 px, touch after a 350 ms
 * long press) moves it, shows an insertion line and never selects. Alt+Shift+Arrow/Home/End moves the focused tab.
 * A narrow panel scrolls the strip; the selected tab is kept in view.
 */
export function ReaderTabStrip({tabs,order,active,onSelect,onReorder,label}){
  const list=useRef(null),drag=useRef(null),suppressClick=useRef(false),[dragState,setDragState]=useState(null),[status,setStatus]=useState('');
  const byKey=Object.fromEntries(tabs.map(tab=>[tab.key,tab])),keys=order.filter(key=>byKey[key]);
  const buttons=()=>[...(list.current?.querySelectorAll('[role="tab"]')||[])];
  function reveal(key){
    const strip=list.current,button=strip?.querySelector('#reader-tab-'+key);if(!strip||!button)return;
    const box=button.parentElement,next=readerTabRevealScroll(strip.scrollLeft,strip.clientWidth,box.offsetLeft,box.offsetLeft+box.offsetWidth);
    if(next!==strip.scrollLeft)strip.scrollLeft=next;
  }
  useLayoutEffect(()=>reveal(active),[active,order.join()]);
  useEffect(()=>{
    const strip=list.current;if(!strip||typeof ResizeObserver!=='function')return;
    const observer=new ResizeObserver(()=>reveal(active));observer.observe(strip);return()=>observer.disconnect();
  },[active]);
  function finish(){
    const d=drag.current;drag.current=null;clearTimeout(d?.timer);setDragState(null);document.body.classList.remove('reader-tab-dragging');
    if(d?.active){suppressClick.current=true;setTimeout(()=>{suppressClick.current=false;},0);try{list.current?.releasePointerCapture?.(d.pointerId);}catch{}}
    return d;
  }
  function activate(){
    const d=drag.current;if(!d||d.active)return;d.active=true;clearTimeout(d.timer);
    try{list.current?.setPointerCapture?.(d.pointerId);}catch{}
    document.body.classList.add('reader-tab-dragging');setDragState({id:d.id,gap:null,left:0});
  }
  function track(x){
    const d=drag.current,strip=list.current;if(!d?.active||!strip)return;
    const box=strip.getBoundingClientRect();
    if(strip.scrollWidth>strip.clientWidth){if(x<box.left+EDGE_PX)strip.scrollLeft-=EDGE_STEP;else if(x>box.right-EDGE_PX)strip.scrollLeft+=EDGE_STEP;}
    const rects=buttons().map(button=>button.getBoundingClientRect()),gap=readerTabDropGap(rects,x);
    const edge=gap<rects.length?rects[gap].left-(gap>0?(rects[gap].left-rects[gap-1].right)/2:0):rects.at(-1).right;
    d.gap=gap;setDragState({id:d.id,gap,left:edge-box.left+strip.scrollLeft});
  }
  function pointerDown(event){
    if(drag.current||(event.pointerType==='mouse'&&event.button!==0))return;
    const tab=event.target.closest?.('[role="tab"]');if(!tab||!list.current?.contains(tab))return;
    drag.current={id:tab.dataset.tabKey,pointerId:event.pointerId,type:event.pointerType,x:event.clientX,y:event.clientY,active:false,gap:null,timer:null};
    if(event.pointerType==='touch')drag.current.timer=setTimeout(activate,READER_TAB_LONG_PRESS_MS);
  }
  function pointerMove(event){
    const d=drag.current;if(!d||event.pointerId!==d.pointerId)return;
    if(!d.active){
      const moved=Math.max(Math.abs(event.clientX-d.x),Math.abs(event.clientY-d.y));
      if(d.type==='touch'){if(moved>TOUCH_SLOP)finish();return;}
      if(moved<READER_TAB_DRAG_THRESHOLD)return;activate();
    }
    track(event.clientX);
  }
  function pointerUp(event){
    const d=drag.current;if(!d||event.pointerId!==d.pointerId)return;finish();
    if(!d.active||d.gap===null||readerTabGapIsNoop(keys,d.id,d.gap))return;
    commit(moveReaderTab(keys,d.id,d.gap),d.id);
  }
  function commit(next,id){
    if(next===keys)return;onReorder(next);
    setStatus(tr`${byKey[id].label} 已移到第 ${next.indexOf(id)+1} 位，共 ${next.length} 个`);
  }
  // Escape cancels a drag; while dragging by touch the strip must not scroll under the finger.
  useEffect(()=>{
    if(!dragState)return;
    const escape=event=>{if(event.key!=='Escape')return;event.preventDefault();event.stopImmediatePropagation();finish();};
    window.addEventListener('keydown',escape,true);return()=>window.removeEventListener('keydown',escape,true);
  },[!!dragState]);
  useEffect(()=>{
    const strip=list.current;if(!strip)return;
    const hold=event=>{if(drag.current?.active)event.preventDefault();};
    strip.addEventListener('touchmove',hold,{passive:false});return()=>{strip.removeEventListener('touchmove',hold);finish();};
  },[]);
  function keyDown(event){
    if(event.isComposing)return;
    const step=MOVE_KEYS[event.key];if(step===undefined)return;
    event.preventDefault();event.stopPropagation();
    if(event.altKey&&event.shiftKey){
      const id=event.target.closest?.('[role="tab"]')?.dataset.tabKey;if(!id)return;
      const next=stepReaderTab(keys,id,step);if(next===keys)return;commit(next,id);
      requestAnimationFrame(()=>{list.current?.querySelector('#reader-tab-'+id)?.focus({preventScroll:true});reveal(id);});
      return;
    }
    if(event.altKey||event.ctrlKey||event.metaKey)return;
    const at=keys.indexOf(active),next=step==='first'?0:step==='last'?keys.length-1:(at+step+keys.length)%keys.length;
    onSelect(keys[next],true);
  }
  function wheel(event){
    const strip=list.current;if(!strip||strip.scrollWidth<=strip.clientWidth||Math.abs(event.deltaY)<=Math.abs(event.deltaX))return;
    strip.scrollLeft+=event.deltaY;
  }
  const showLine=dragState&&dragState.gap!==null&&!readerTabGapIsNoop(keys,dragState.id,dragState.gap);
  return <>
    <div ref={list} className="reader-tabs" role="tablist" aria-label={label} data-reordering={dragState?'true':undefined}
      onKeyDown={keyDown} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={()=>finish()} onLostPointerCapture={event=>{if(drag.current?.active&&event.pointerId===drag.current.pointerId)finish();}}
      onClickCapture={event=>{if(suppressClick.current){suppressClick.current=false;event.preventDefault();event.stopPropagation();}}}
      onContextMenu={event=>{if(drag.current)event.preventDefault();}} onDragStart={event=>event.preventDefault()} onWheel={wheel}>
      {keys.map(key=>{const {Icon,label:text}=byKey[key];return <ActionHint key={key} label={text} reason="拖动或按 Alt+Shift+←/→ 调整顺序" placement="below">
        <button type="button" role="tab" id={'reader-tab-'+key} data-tab-key={key} data-dragging={dragState?.id===key?'true':undefined} tabIndex={active===key?0:-1} aria-label={text} aria-selected={active===key} aria-keyshortcuts="Alt+Shift+ArrowLeft Alt+Shift+ArrowRight" className={active===key?'active':''} onClick={()=>onSelect(key)}>
          <Icon size={14} aria-hidden="true"/><span className="reader-tab-text">{text}</span>
        </button>
      </ActionHint>;})}
      {showLine&&<span className="reader-tab-drop" aria-hidden="true" style={{left:dragState.left+'px'}}/>}
    </div>
    <span className="reader-tab-status" role="status" aria-live="polite">{status}</span>
  </>;
}
