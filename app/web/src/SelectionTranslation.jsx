import React,{useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {Check,ChevronDown,Languages,LoaderCircle,NotebookPen,Pencil,RefreshCw,X} from 'lucide-react';
import {pageContentBounds} from './viewer/CoordinateAdapter';
import {api,json,Markdown} from './ui';
import {createSelectionNoteSaver,placeSelectionTranslation,selectionNote,snapshotSelection,startSelectionTranslation} from './selectionTranslation';
import './selection-translation.css';

export function SelectionTranslation({paperId,selection,onClose,onSave,onChangeAction,onComplete,containerRef}){
  const identity=String(selection?.key||JSON.stringify(selection||{})),snapshot=useMemo(()=>snapshotSelection(selection),[identity]);
  const [state,setState]=useState({status:'waiting',key:snapshot.key}),[attempt,setAttempt]=useState({key:'',count:0}),[editor,setEditor]=useState({key:'',open:false,text:''}),[saveState,setSaveState]=useState({key:'',status:'idle'}),[actionState,setActionState]=useState({key:'',status:'idle'}),[position,setPosition]=useState(null);
  const node=useRef(null),request=useRef(null),current=useRef(snapshot.key),callbacks=useRef({onClose,onSave,onChangeAction,onComplete}),saver=useRef(createSelectionNoteSaver());
  current.current=snapshot.key;callbacks.current={onClose,onSave,onChangeAction,onComplete};
  const visible=state.key===snapshot.key?state:{status:'waiting',key:snapshot.key};
  const editing=editor.key===snapshot.key&&editor.open,text=editor.key===snapshot.key?editor.text:visible.content||'';
  const saved=saveState.key===snapshot.key&&saveState.status==='saved',saving=saveState.key===snapshot.key&&saveState.status==='saving';
  useEffect(()=>{
    const job=startSelectionTranslation({paperId,selection:snapshot,delay:attempt.key===snapshot.key?0:400,request:(path,body,signal)=>api(path,body===undefined?{signal}:{...json(body),signal}),onState:setState,onComplete:result=>callbacks.current.onComplete?.(result)});
    request.current=job;
    // Cancel before a new drag has produced a mouseup selection snapshot.
    const root=containerRef?.current||node.current?.closest('.reader'),scroller=root?.querySelector('.pdf-scroll');
    const selecting=event=>{if(event.button!==0)return;job.cancel();if(current.current===snapshot.key)setState({status:'cancelled',key:snapshot.key});};
    scroller?.addEventListener('pointerdown',selecting,true);
    return()=>{job.cancel();scroller?.removeEventListener('pointerdown',selecting,true);};
  },[paperId,snapshot,attempt,containerRef]);
  useLayoutEffect(()=>{
    const root=containerRef?.current||node.current?.closest('.reader'),scroller=root?.querySelector('.pdf-scroll');let frame=0,active=true;
    const update=()=>{
      if(!active||!node.current)return;
      const view=window.visualViewport,viewport={left:view?.offsetLeft||0,top:view?.offsetTop||0,right:(view?.offsetLeft||0)+(view?.width||window.innerWidth),bottom:(view?.offsetTop||0)+(view?.height||window.innerHeight)};
      const area=scroller?.getBoundingClientRect()||viewport,bounds={left:Math.max(viewport.left,area.left),top:Math.max(viewport.top,area.top),right:Math.min(viewport.right,area.right),bottom:Math.min(viewport.bottom,area.bottom)};let anchor=null;
      for(const segment of [...snapshot.segments].reverse()){
        const element=scroller?.querySelector(`.page[data-page-number="${Number(segment.page)}"]`);if(!element)continue;const page=pageContentBounds(element);
        const rects=(segment.rects||[]).map(([x,y,w,h])=>({left:page.left+x*page.width,top:page.top+y*page.height,right:page.left+(x+w)*page.width,bottom:page.top+(y+h)*page.height})).filter(r=>r.bottom>bounds.top&&r.top<bounds.bottom&&r.right>bounds.left&&r.left<bounds.right);
        if(rects.length){anchor={left:Math.min(...rects.map(r=>r.left)),top:Math.min(...rects.map(r=>r.top)),right:Math.max(...rects.map(r=>r.right)),bottom:Math.max(...rects.map(r=>r.bottom))};break;}
      }
      const toolbar=root?.querySelector('[aria-label="选中文本操作"]'),toolbarRect=toolbar&&toolbar.getAttribute('aria-hidden')!=='true'?toolbar.getBoundingClientRect():null;
      node.current.style.width=Math.min(390,Math.max(160,bounds.right-bounds.left-24))+'px';
      const next=placeSelectionTranslation(anchor,bounds,node.current.getBoundingClientRect(),toolbarRect);
      setPosition(previous=>JSON.stringify(previous)===JSON.stringify(next)?previous:next);
    };
    const schedule=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(update);};
    const observer=new ResizeObserver(schedule);if(node.current)observer.observe(node.current);if(scroller)observer.observe(scroller);
    const toolbar=root?.querySelector('[aria-label="选中文本操作"]');if(toolbar)observer.observe(toolbar);
    scroller?.addEventListener('scroll',schedule,{passive:true});window.addEventListener('resize',schedule);window.visualViewport?.addEventListener('resize',schedule);update();
    return()=>{active=false;cancelAnimationFrame(frame);observer.disconnect();scroller?.removeEventListener('scroll',schedule);window.removeEventListener('resize',schedule);window.visualViewport?.removeEventListener('resize',schedule);};
  },[snapshot,containerRef,visible.status,visible.content,editing]);
  function close(){request.current?.cancel();callbacks.current.onClose?.();}
  function retry(){setEditor({key:'',open:false,text:''});setAttempt(previous=>({key:snapshot.key,count:previous.count+1}));}
  async function changeAction(){
    const key=snapshot.key;request.current?.cancel();setActionState({key,status:'saving'});
    try{
      if(!callbacks.current.onChangeAction)throw new Error('暂时无法修改选区操作。');
      await callbacks.current.onChangeAction('toolbar');
      if(current.current===key)setActionState({key,status:'saved'});
    }catch(error){
      if(current.current!==key)return;
      setActionState({key,status:'error',error:error.message||'选区操作未保存，请重试。'});
      setState(previous=>previous.key===key&&!previous.content?{key,status:'error',error:'自动翻译已暂停，可以重新翻译。'}:previous);
    }
  }
  async function save(){
    const key=snapshot.key;if(saving||saved)return;setSaveState({key,status:'saving'});
    try{
      if(!callbacks.current.onSave)throw new Error('暂时无法保存笔记，请稍后重试。');
      const note=selectionNote(snapshot,visible,text);await saver.current.save(key,note,value=>callbacks.current.onSave(value));
      if(current.current===key){setSaveState({key,status:'saved'});setEditor({key,open:false,text});}
    }catch(error){if(current.current===key)setSaveState({key,status:'error',error:error.message});}
  }
  const working=['waiting','loading'].includes(visible.status);
  return <section className="selection-translation-card" ref={node} role="dialog" aria-label="选区译文" style={{...position,visibility:position?'visible':'hidden'}}>
    <header><strong><Languages size={15}/>译文</strong><label className="selection-translation-action"><select aria-label="选区操作" value="translate" disabled={actionState.key===snapshot.key&&actionState.status==='saving'} onChange={e=>{if(e.target.value==='toolbar')changeAction();}}><option value="translate">自动翻译</option><option value="toolbar">仅显示工具栏</option></select><ChevronDown size={11}/></label><button className="icon-btn" aria-label="关闭选区译文" onClick={close}><X size={16}/></button></header>
    <div className="selection-translation-content"><details className="selection-translation-original"><summary>原文 · {snapshot.quote.length} 字 · 第 {[...new Set(snapshot.segments.map(s=>s.page))].join('、')} 页</summary><p>{snapshot.quote}</p></details>
      {working&&<div className="selection-translation-working" role="status"><LoaderCircle size={17} className="spin"/>正在翻译…</div>}
      {visible.status==='cancelled'&&<p className="selection-translation-cancelled">重新选择文字后显示译文。</p>}
      {actionState.key===snapshot.key&&actionState.error&&<div className="selection-translation-error"><p role="alert">{actionState.error}</p><button className="btn small" onClick={changeAction}>重试切换</button></div>}
      {visible.status==='error'&&<div className="selection-translation-error"><p role="alert">{visible.error}</p><button className="btn small" onClick={retry}><RefreshCw size={13}/>重试</button></div>}
      {visible.content&&<><div className="selection-translation-meta"><span>{visible.provider}</span><button disabled={saved||saving} onClick={()=>setEditor({key:snapshot.key,open:!editing,text})}><Pencil size={12}/>{editing?'完成':'编辑译文'}</button></div>
        {visible.partial&&<p className="selection-translation-partial" role="alert">{visible.completed<visible.total?`仅完成 ${visible.completed} / ${visible.total} 段。`:'译文未完整返回。'}重试完成后再加入笔记。<button onClick={retry}>重试翻译</button></p>}
        {editing?<textarea aria-label="编辑选区译文" className="selection-translation-editor" value={text} onChange={e=>setEditor({key:snapshot.key,open:true,text:e.target.value})}/>:<div className="selection-translation-result"><Markdown text={text}/></div>}
      </>}
      {saveState.key===snapshot.key&&saveState.error&&<p className="selection-translation-save-error" role="alert">{saveState.error}</p>}
    </div>
    <footer><button className={'btn small '+(saved?'selection-translation-saved':'primary')} onClick={save} disabled={working||!visible.content||visible.partial||saving||saved||!text.trim()}>{saved?<Check size={14}/>:<NotebookPen size={14}/>} {saved?'已加入笔记':saving?'正在保存…':'加入笔记'}</button><span>{saved?'原文位置已保留':'保留原文与出处'}</span></footer>
  </section>;
}
