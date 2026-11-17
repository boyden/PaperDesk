import React,{forwardRef,useCallback,useEffect,useImperativeHandle,useRef,useState} from 'react';
import {PdfViewerHost} from './viewer/PdfViewerHost';
import {OverlayManager} from './viewer/OverlayManager';
import {SelectionAdapter} from './viewer/SelectionAdapter';
import {ReaderBridge} from './viewer/ReaderBridge';
export {Drawing,markColors} from './viewer/OverlayManager';

/** Compatibility boundary: existing reader business props never enter PDF.js. */
export const PdfDocument=forwardRef(function PdfDocument(props,ref){
  const {pid,initialPage,initialOffset=0,zoom,notes,figures,references=[],search='',onSearchResults,
    cropMode,drawTool,markColor,selection,panMode=false,onClearSelection,onPage,onLayout,onSelection,
    onCrop,onFigure,onLink,onBlank,onDraw,onNote,flash}=props;
  const [controller,setController]=useState(null),[ready,setReady]=useState(0);
  const bridge=useRef(null),adapter=useRef(null),latest=useRef(props);latest.current=props;
  const onReady=useCallback(()=>setReady(n=>n+1),[]);
  useEffect(()=>{
    const abort=new AbortController();
    fetch(`/api/papers/${encodeURIComponent(pid)}/pages`,{signal:abort.signal})
      .then(async response=>{if(!response.ok)throw new Error('页面目录加载失败');return response.json();})
      .then(data=>{if(!abort.signal.aborted)latest.current.onLayout?.(data);})
      .catch(error=>{if(error.name!=='AbortError')latest.current.onLayout?.({pages:[],toc:[],error:error.message});});
    return()=>abort.abort();
  },[pid]);
  useEffect(()=>{
    if(!controller)return;
    const instance=new ReaderBridge({controller,onSearchResults:results=>latest.current.onSearchResults?.(results)});
    bridge.current=instance;
    const selectionAdapter=new SelectionAdapter({container:controller.container,
      onSelection:(...args)=>latest.current.onSelection?.(...args),onClearSelection:()=>latest.current.onClearSelection?.(),
      onLink:link=>latest.current.onLink?.(link),references:latest.current.references,
      disabled:Boolean(latest.current.cropMode||latest.current.drawTool||latest.current.panMode)});
    adapter.current=selectionAdapter;
    return()=>{instance.destroy();selectionAdapter.destroy();if(bridge.current===instance)bridge.current=null;if(adapter.current===selectionAdapter)adapter.current=null;};
  },[controller]);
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
    focus:()=>controller?.focus(),panBy:dx=>controller?.panBy(dx),search:query=>bridge.current?.search(query),
    goToSearchResult:page=>bridge.current?.goToSearchResult(page)}),[controller]);
  return <><PdfViewerHost pid={pid} initialPage={initialPage} initialOffset={initialOffset} zoom={zoom}
    onController={setController} onReady={onReady} onPage={onPage}/>
    <OverlayManager {...{controller,notes,figures,selection,flash,cropMode,drawTool,markColor,panMode,onCrop,onFigure,onBlank,onDraw,onNote}}/></>;
});
