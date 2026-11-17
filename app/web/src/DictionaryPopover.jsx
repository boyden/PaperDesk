import React,{useEffect,useRef,useState} from 'react';
import {BookOpen,LoaderCircle,RefreshCw,X,Plus,Maximize2,Minimize2} from 'lucide-react';
import {api,json} from './ui';
import {dictionarySections,runDictionaryLookup} from './requestPreviewActions';
import './request-preview.css';

export function DictionaryPopover({preview,paperId,onClose,onSave,onComplete,onRenew,anchor}){
  const [current,setCurrent]=useState(preview),[status,setStatus]=useState('loading'),[result,setResult]=useState(''),[error,setError]=useState(''),[saving,setSaving]=useState(false);
  const node=useRef(null),active=useRef(null),request=useRef(null),started=useRef(new Set());
  const [position,setPosition]=useState({left:24,top:120});
  const [maximized,setMaximized]=useState(false);
  const gesture=useRef(null),manual=useRef(false),restore=useRef(null),frame=useRef(position);frame.current=position;
  const callbacks=useRef({onClose,onSave,onComplete,onRenew});callbacks.current={onClose,onSave,onComplete,onRenew};
  const review=current?.review,query=review?.query??review?.sections?.map(section=>section.text).join('\n\n')??'';
  const details=dictionarySections(result);

  useEffect(()=>{setCurrent(preview);},[preview.token]);
  useEffect(()=>{
    active.current=current.token;setStatus('loading');setResult('');setError('');
    // This popover is opened by 查词, or renewed by 重试. Both clicks start the
    // query immediately; rendering the result must not require a second click.
    const timer=setTimeout(()=>run(),0);
    return()=>{clearTimeout(timer);active.current=null;request.current?.abort();};
  },[current.token]);
  useEffect(()=>{
    const place=()=>{
      if(maximized){setPosition({left:12,top:12,width:Math.max(0,window.innerWidth-24),height:Math.max(0,window.innerHeight-24)});return;}
      if(manual.current){setPosition(value=>fit(value));return;}
      const width=Math.min(360,window.innerWidth-24),height=Math.min(node.current?.offsetHeight||300,window.innerHeight-24);
      const x=anchor?.x??Math.max(12,window.innerWidth-width-28),y=anchor?.y??96,bottom=y+(anchor?.height||0);
      const left=Math.max(12,Math.min(x,window.innerWidth-width-12)),below=bottom+10;
      const top=below+height<=window.innerHeight-12?below:Math.max(12,Math.min(y-height-10,window.innerHeight-height-12));
      setPosition({left,top});};
    place();window.addEventListener('resize',place);return()=>window.removeEventListener('resize',place);
  },[anchor?.x,anchor?.y,anchor?.width,anchor?.height,status,result,maximized]);
  useEffect(()=>{const key=event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();callbacks.current.onClose();}};
    document.addEventListener('keydown',key,true);return()=>document.removeEventListener('keydown',key,true);
  },[]);

  function fit(value){
    const availableWidth=Math.max(0,window.innerWidth-24),availableHeight=Math.max(0,window.innerHeight-24);
    const width=Math.min(value.width??node.current?.offsetWidth??360,availableWidth),height=Math.min(value.height??node.current?.offsetHeight??300,availableHeight);
    return {...value,...(value.width!=null?{width}:{}),...(value.height!=null?{height}:{}),left:Math.max(12,Math.min(value.left,window.innerWidth-width-12)),top:Math.max(12,Math.min(value.top,window.innerHeight-height-12))};
  }
  function changeWindow(base,edge,dx,dy){
    manual.current=true;
    if(edge==='move'){setPosition(fit({...frame.current,left:base.left+dx,top:base.top+dy}));return;}
    const minWidth=Math.min(280,window.innerWidth-24),minHeight=Math.min(180,window.innerHeight-24);
    let left=base.left,top=base.top,right=base.left+base.width,bottom=base.top+base.height;
    const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
    if(edge.includes('w'))left=clamp(left+dx,12,right-minWidth);
    if(edge.includes('e'))right=clamp(right+dx,left+minWidth,window.innerWidth-12);
    if(edge.includes('n'))top=clamp(top+dy,12,bottom-minHeight);
    if(edge.includes('s'))bottom=clamp(bottom+dy,top+minHeight,window.innerHeight-12);
    setPosition({left,top,width:right-left,height:bottom-top});
  }
  function beginWindow(event,edge='move'){
    if(event.button!==0||maximized||event.target.closest('button')&&edge==='move')return;
    event.preventDefault();event.stopPropagation();event.currentTarget.focus({preventScroll:true});
    gesture.current={id:event.pointerId,x:event.clientX,y:event.clientY,base:node.current.getBoundingClientRect(),edge};
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function moveWindow(event){const g=gesture.current;if(g?.id===event.pointerId)changeWindow(g.base,g.edge,event.clientX-g.x,event.clientY-g.y);}
  function endWindow(){gesture.current=null;}
  function windowKey(event,edge='move'){
    if(event.target!==event.currentTarget||maximized)return;
    const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];if(!delta)return;
    event.preventDefault();event.stopPropagation();const step=event.shiftKey?30:10;
    changeWindow(node.current.getBoundingClientRect(),edge,delta[0]*step,delta[1]*step);
  }
  function toggleMaximize(){
    manual.current=true;endWindow();
    if(maximized){setPosition(fit(restore.current||{left:24,top:120}));setMaximized(false);}
    else{restore.current={...frame.current,width:node.current.offsetWidth,height:node.current.offsetHeight};setMaximized(true);}
  }
  const windowEvents={onPointerMove:moveWindow,onPointerUp:endWindow,onPointerCancel:endWindow,onLostPointerCapture:endWindow};

  async function run(){
    const snapshot=current,token=snapshot.token;
    if(started.current.has(token))return;
    started.current.add(token);setStatus('loading');setError('');
    const abort=new AbortController();request.current=abort;
    try{
      const value=await runDictionaryLookup(snapshot,(path,body,signal)=>api(path,{...json(body),signal}),{signal:abort.signal});
      if(active.current!==token)return;
      const rows=await api(`/papers/${paperId}/translations`,{signal:abort.signal});
      if(active.current!==token)return;
      const saved=rows.filter(row=>row.batch===token),text=saved.map(row=>row.translated).join('\n\n');
      if(!text.trim())throw new Error('没有找到释义，请重新查询。');
      setResult(text);setStatus('success');
      Promise.resolve(callbacks.current.onComplete?.(value)).catch(()=>{});
    }catch(e){if(active.current===token&&e.name!=='AbortError'){setError(e.message);setStatus('error');}}
  }
  async function renew(){
    if(!callbacks.current.onRenew)return;
    const token=current.token;setStatus('renewing');setError('');
    try{const next=await callbacks.current.onRenew(current);if(active.current===token&&next?.token)setCurrent(next);}
    catch(e){if(active.current===token){setError(/单词|短语|200|词数/.test(e.message)?'选择一个单词或短语':e.message);setStatus('error');}}
  }
  async function save(){setSaving(true);try{await callbacks.current.onSave?.({quote:query,content:result,page:current.pages?.[0]||1,kind:'vocabulary'});callbacks.current.onClose();}catch(e){setError(e.message);}finally{setSaving(false);}}

  return <section ref={node} className="dictionary-popover" role="dialog" aria-label="查词" style={position}>
    <header className="dictionary-header" tabIndex={0} aria-label="移动查词窗口" title="拖动移动窗口；双击最大化或还原；方向键微调位置" onPointerDown={beginWindow} {...windowEvents} onKeyDown={windowKey} onDoubleClick={event=>{if(!event.target.closest('button'))toggleMaximize();}}><span><BookOpen size={15}/><span className="dictionary-title">{review?.service||'查词'}</span></span><div className="dictionary-window-actions"><button className="icon-btn" onClick={toggleMaximize} aria-label={maximized?'还原查词窗口':'最大化查词窗口'} title={maximized?'还原':'最大化'}>{maximized?<Minimize2 size={15}/>:<Maximize2 size={15}/>}</button><button className="icon-btn" onClick={onClose} aria-label="关闭查词"><X size={17}/></button></div></header>
    <div className="dictionary-content"><h3 className="dictionary-query">{query||'选择一个单词或短语'}</h3>
      {['loading','renewing'].includes(status)&&<div className="dictionary-working" role="status"><LoaderCircle size={16} className="spin"/>{status==='loading'?'正在查询…':'正在准备查询…'}<button onClick={onClose}>关闭</button></div>}
      {status==='success'&&<div className="dictionary-result"><div className="dictionary-pronunciation">{details.pronunciation.map((text,i)=><span key={i}>{text}</span>)}</div>{details.meanings.map((text,i)=>{const parts=text.match(/^((?:n|v|vt|vi|adj|adv|prep|pron|conj|interj|int|det|aux|num|art|abbr)\.)\s*([\s\S]*)$/);return <p key={i} className="dictionary-meaning">{parts?<><strong className="dictionary-part-of-speech">{parts[1]}</strong>{parts[2]}</>:text}</p>;})}{details.wordForms.length>0&&<div className="dictionary-word-forms"><h4>词形变化</h4>{details.wordForms.map((value,i)=><div key={i}>{value}</div>)}</div>}<div className="dictionary-actions"><button className="btn primary small" disabled={saving} onClick={save}><Plus size={14}/>{saving?'正在保存…':'存入生词笔记'}</button></div></div>}
      {!!error&&<p className="dictionary-error" role="alert">{error}</p>}
      {status==='error'&&<div className="dictionary-actions"><button className="btn" onClick={onClose}>关闭</button>{onRenew&&<button className="btn primary" onClick={renew}><RefreshCw size={14}/>重试</button>}</div>}
    </div>
    {!maximized&&Object.entries({n:'上',ne:'右上',e:'右',se:'右下',s:'下',sw:'左下',w:'左',nw:'左上'}).map(([edge,label])=><div key={edge} className={`dictionary-resize dictionary-resize-${edge}`} role="button" tabIndex={0} aria-label={`${label}调整查词窗口大小`} title="拖动调整窗口大小；方向键微调" onPointerDown={event=>beginWindow(event,edge)} {...windowEvents} onKeyDown={event=>windowKey(event,edge)}/>)}
  </section>;
}
