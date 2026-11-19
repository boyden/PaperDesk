import {tr} from '../shared/i18n';
import React,{useLayoutEffect,useRef,useState} from 'react';
import {pageContentBounds} from '../viewer/CoordinateAdapter';
import {placeSelectionToolbar} from './selectionToolbarGeometry';
import './reader-navigation-controls.css';

export function SelectionToolbar({selection,containerRef,hidden=false,children}){
  const toolbar=useRef(null),[position,setPosition]=useState(null);
  useLayoutEffect(()=>{
    if(!selection||hidden){setPosition(null);return;}
    const root=containerRef?.current||toolbar.current?.closest('.reader'),scroller=root?.querySelector('.pdf-scroll');
    if(!scroller||!toolbar.current){setPosition(null);return;}
    let frame=0,active=true;
    const update=()=>{
      if(!active)return;
      if(scroller.classList.contains('selecting-text')){setPosition(null);return;}
      const r=scroller.getBoundingClientRect(),v=window.visualViewport;
      const bounds={left:Math.max(r.left,v?.offsetLeft||0),top:Math.max(r.top,v?.offsetTop||0),right:Math.min(r.right,(v?.offsetLeft||0)+(v?.width||window.innerWidth)),bottom:Math.min(r.bottom,(v?.offsetTop||0)+(v?.height||window.innerHeight))};
      const segments=selection.segments?.length?selection.segments:[selection];
      let anchor=null;
      // The last segment is usually the most recently selected/appended page.
      // Fall back to any visible segment when its page has scrolled away.
      for(const segment of [...segments].reverse()){
        const element=scroller.querySelector(`.page[data-page-number="${Number(segment.page)}"]`);
        if(!element)continue;const page=pageContentBounds(element);
        const visible=(segment.rects||[]).map(([x,y,w,h])=>({left:page.left+x*page.width,top:page.top+y*page.height,right:page.left+(x+w)*page.width,bottom:page.top+(y+h)*page.height})).filter(rect=>rect.right>bounds.left&&rect.left<bounds.right&&rect.bottom>bounds.top&&rect.top<bounds.bottom);
        if(visible.length){anchor={left:Math.min(...visible.map(r=>r.left)),top:Math.min(...visible.map(r=>r.top)),right:Math.max(...visible.map(r=>r.right)),bottom:Math.max(...visible.map(r=>r.bottom))};break;}
      }
      const maxWidth=Math.max(0,bounds.right-bounds.left-16);
      // Measure at the available width before calculating height and placement.
      toolbar.current.style.maxWidth=maxWidth+'px';
      const size=toolbar.current.getBoundingClientRect();
      setPosition(placeSelectionToolbar(anchor,bounds,size));
    };
    const schedule=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(update);};
    const observer=new ResizeObserver(schedule);observer.observe(toolbar.current);observer.observe(scroller);
    for(const segment of selection.segments?.length?selection.segments:[selection]){const page=scroller.querySelector(`.page[data-page-number="${Number(segment.page)}"]`);if(page)observer.observe(page);}
    scroller.addEventListener('scroll',schedule,{passive:true});scroller.addEventListener('pointerdown',schedule);
    window.addEventListener('resize',schedule);window.addEventListener('mouseup',schedule);
    window.visualViewport?.addEventListener('resize',schedule);window.visualViewport?.addEventListener('scroll',schedule);
    update();
    return()=>{active=false;cancelAnimationFrame(frame);observer.disconnect();scroller.removeEventListener('scroll',schedule);scroller.removeEventListener('pointerdown',schedule);window.removeEventListener('resize',schedule);window.removeEventListener('mouseup',schedule);window.visualViewport?.removeEventListener('resize',schedule);window.visualViewport?.removeEventListener('scroll',schedule);};
  },[selection,containerRef,hidden]);
  if(!selection)return null;
  return <div ref={toolbar} role="toolbar" aria-label={tr("选中文本操作")} aria-hidden={!position||hidden} className="selection-toolbar selection-context-toolbar" data-placement={position?.placement} onMouseDown={e=>e.preventDefault()} style={{left:position?.x||0,top:position?.y||0,maxWidth:position?.maxWidth,visibility:position&&!hidden?'visible':'hidden',pointerEvents:position&&!hidden?'auto':'none'}}>{children}</div>;
}
