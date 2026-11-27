import {tr} from '../shared/i18n';
import React,{forwardRef,useCallback,useEffect,useImperativeHandle,useRef,useState} from 'react';
import {PdfViewerHost} from '../viewer/PdfViewerHost';
import {OverlayManager} from '../viewer/OverlayManager';
import {SelectionAdapter} from '../viewer/SelectionAdapter';
import {ReaderBridge} from '../viewer/ReaderBridge';
import {installReferenceLinks} from '../viewer/InternalLinks';
import {panAvailability,panStep} from './readingControlModel';
export {Drawing} from '../viewer/OverlayManager';

/** Compatibility boundary: existing reader business props never enter PDF.js. */
export const PdfDocument=forwardRef(function PdfDocument(props,ref){
  const {pid,initialPage,initialOffset=0,zoom,zoomMode,rotation=0,notes,figures,references=[],search='',onSearchResults,
    cropMode,drawTool,markColor,selection,panMode=false,onClearSelection,onPage,onLayout,onSelection,
    onCrop,onFigure,onLink,onBlank,onDraw,onNote,onReadingActivity,onZoom,flash}=props;
  const [controller,setController]=useState(null),[ready,setReady]=useState(0);
  const bridge=useRef(null),adapter=useRef(null),layoutAbort=useRef(null),latest=useRef(props);latest.current=props;
  const onReady=useCallback(doc=>{setReady(n=>n+1);latest.current.onReady?.(doc);},[]);
  const readLayout=useCallback(()=>{
    layoutAbort.current?.abort();
    const abort=layoutAbort.current=new AbortController();
    latest.current.onLayout?.({pages:[],toc:[],status:'loading'});
    fetch(`/api/papers/${encodeURIComponent(pid)}/pages`,{signal:abort.signal})
      .then(async response=>{if(!response.ok)throw new Error(tr("页面目录加载失败"));return response.json();})
      .then(data=>{if(!abort.signal.aborted)latest.current.onLayout?.({...data,status:'ready'});})
      .catch(error=>{if(!abort.signal.aborted&&error.name!=='AbortError')latest.current.onLayout?.({pages:[],toc:[],status:'error',error:error.message});});
  },[pid]);
  useEffect(()=>{readLayout();return()=>layoutAbort.current?.abort();},[readLayout]);
  useEffect(()=>{
    if(!controller)return;
    const instance=new ReaderBridge({controller,onSearchResults:results=>latest.current.onSearchResults?.(results),onSearchState:state=>latest.current.onSearchState?.(state)});
    bridge.current=instance;
    const selectionAdapter=new SelectionAdapter({container:controller.container,source:()=>controller.pdfDocument,
      onSelection:(...args)=>{if(args[0]?.length)controller.readingActivity('selection');latest.current.onSelection?.(...args);},onSelectionStart:()=>latest.current.onSelectionStart?.(),onClearSelection:()=>latest.current.onClearSelection?.(),
      onLink:link=>{controller.readingActivity('navigate');latest.current.onLink?.(link);},references:latest.current.references,
      disabled:Boolean(latest.current.cropMode||latest.current.drawTool||latest.current.panMode)});
    adapter.current=selectionAdapter;
    const removeReferenceLinks=installReferenceLinks(controller,{getReferences:()=>latest.current.references||[],
      onReferences:(items,anchor)=>{controller.readingActivity('navigate');latest.current.onLink?.({type:'reference-items',items,anchor});}});
    return()=>{removeReferenceLinks();instance.destroy();selectionAdapter.destroy();if(bridge.current===instance)bridge.current=null;if(adapter.current===selectionAdapter)adapter.current=null;};
  },[controller]);
  // Whether the page can still move left/right (PD-RDR-009); re-checked on scroll, on view resize and when zoom changes the page width.
  useEffect(()=>{
    if(!controller)return;
    const root=controller.container;let last='';
    const report=()=>{const state=panAvailability(root),key=state.left+'|'+state.right;if(key!==last){last=key;latest.current.onPanRange?.(state);}};
    report();root.addEventListener('scroll',report,{passive:true});
    const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(report);
    observer?.observe(root);if(root.firstElementChild)observer?.observe(root.firstElementChild);
    return()=>{root.removeEventListener('scroll',report);observer?.disconnect();};
  },[controller,ready]);
  useEffect(()=>{adapter.current?.setOptions({references,disabled:Boolean(cropMode||drawTool||panMode)});},[controller,references,cropMode,drawTool,panMode]);
  useEffect(()=>{const timer=setTimeout(()=>bridge.current?.search(search),250);return()=>clearTimeout(timer);},[controller,ready,search]);
  useEffect(()=>{controller?.container.classList.toggle('selection-retained',Boolean(selection));},[controller,selection]);
  useEffect(()=>{
    if(!controller)return;
    const root=controller.container;root.classList.toggle('pdf-pan-mode',panMode);
    if(!panMode||cropMode||drawTool)return()=>root.classList.remove('pdf-pan-mode');
    let drag=null;
    const end=()=>{const id=drag?.id;drag=null;root.classList.remove('is-panning');if(id!==undefined&&root.hasPointerCapture(id))root.releasePointerCapture(id);};
    const down=e=>{if(e.button!==0||e.target.closest('button,input,textarea,select,a'))return;e.preventDefault();e.stopPropagation();drag={id:e.pointerId,x:e.clientX,y:e.clientY,left:root.scrollLeft,top:root.scrollTop};root.setPointerCapture(e.pointerId);root.focus({preventScroll:true});root.classList.add('is-panning');};
    const move=e=>{if(!drag||drag.id!==e.pointerId)return;e.preventDefault();root.scrollLeft=drag.left-(e.clientX-drag.x);root.scrollTop=drag.top-(e.clientY-drag.y);};
    root.addEventListener('pointerdown',down,true);root.addEventListener('pointermove',move);
    for(const name of ['pointerup','pointercancel','lostpointercapture'])root.addEventListener(name,end);
    window.addEventListener('blur',end);
    return()=>{end();root.classList.remove('pdf-pan-mode');root.removeEventListener('pointerdown',down,true);root.removeEventListener('pointermove',move);for(const name of ['pointerup','pointercancel','lostpointercapture'])root.removeEventListener(name,end);window.removeEventListener('blur',end);};
  },[controller,panMode,cropMode,drawTool]);
  useImperativeHandle(ref,()=>({jumpTo:(...args)=>controller?.jumpTo(...args),position:()=>controller?.position()||null,
    fitWidth:()=>controller?.fitWidth(),retryLayout:readLayout,
    preserveResizePosition:()=>controller?.preserveResizePosition(),
    focus:()=>controller?.focus(),panBy:dx=>controller?.panBy(dx),
    // PD-RDR-009: a pan button moves a quarter of the visible document width.
    panStep:direction=>controller?.panBy(panStep(direction,controller.container.clientWidth)),search:query=>bridge.current?.search(query),
    goToSearchResult:result=>bridge.current?.goToSearchResult(result),findAgain:previous=>bridge.current?.findAgain(previous)}),[controller,readLayout]);
  return <><PdfViewerHost pid={pid} initialPage={initialPage} initialOffset={initialOffset} zoom={zoom} zoomMode={zoomMode} rotation={rotation} onZoom={onZoom}
    onController={setController} onReady={onReady} onPage={onPage} onReadingActivity={onReadingActivity}/>
    <OverlayManager {...{controller,notes,figures,selection,flash,cropMode,drawTool,markColor,panMode}}
      onCrop={value=>{controller?.readingActivity('annotation');onCrop?.(value);}}
      onDraw={value=>{controller?.readingActivity('annotation');onDraw?.(value);}}
      onFigure={value=>{controller?.readingActivity('navigate');onFigure?.(value);}}
      onNote={value=>{controller?.readingActivity('annotation');onNote?.(value);}}
      onBlank={value=>{controller?.readingActivity('annotation');onBlank?.(value);}}/></>;
});
