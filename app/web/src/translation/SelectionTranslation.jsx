import {tr} from '../shared/i18n';
import {apiErrorMessage} from '../shared/apiErrorMessage';
import {readerPortalHost} from '../shared/readerPortal';
import {createEditDraftStore} from '../shared/editDrafts';
import {editDraftKey} from '../shared/editAutosave';
import React,{useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Check,Copy,Languages,BookOpen,LoaderCircle,NotebookPen,Pencil,RefreshCw,X,Maximize2,Minimize2,RotateCcw,PanelRight,MoreHorizontal,MapPin} from 'lucide-react';
import {changeSelectionWindow,defaultSelectionWidth,fitSelectionWindow,windowArea,readSelectionWindowSize,writeSelectionWindowSize} from './selectionWindow';
import {createDictionarySession} from './dictionarySession';
import {DictionaryMenu} from './DictionaryMenu.jsx';
import {ActionHint} from '../shared/ActionHint.jsx';
import {DictionaryResult} from './DictionaryResult';
import {dictionaryCopyText} from '../shared/requestPreviewActions';
import {dictionaryMenuPosition} from './dictionaryMenuModel';
import {selectionSaveReason,selectionSourceSnapshot} from './selectionCardModel';
import {storedRectToPageClient} from '../viewer/CoordinateAdapter';
import {api,json,Markdown} from '../shared/ui';
import {createSelectionNoteSaver,placeSelectionTranslation,remainingSelection,combineSelectionResults,selectionAttemptState,selectionNote,snapshotSelection,startSelectionTranslation,selectionHistoryResult} from './selectionTranslation.js';
import './selection-translation.css';

function SelectionCardMore({presentation,maximized,onMaximize,onReset,onPanel,sourceOpen,onSource,hidden}){
  const [open,setOpen]=useState(false),[position,setPosition]=useState(null),trigger=useRef(null),popup=useRef(null);
  function close(focus=false){setOpen(false);if(focus)trigger.current?.focus({preventScroll:true});}
  useEffect(()=>{if(hidden)close();},[hidden]);
  useLayoutEffect(()=>{
    if(!open)return;
    const update=()=>{if(!trigger.current||!popup.current)return;const v=window.visualViewport;setPosition(dictionaryMenuPosition(trigger.current.getBoundingClientRect(),{left:v?.offsetLeft||0,top:v?.offsetTop||0,width:v?.width||window.innerWidth,height:v?.height||window.innerHeight},popup.current.getBoundingClientRect()));};
    update();popup.current?.querySelector('button')?.focus({preventScroll:true});
    window.addEventListener('resize',update);window.addEventListener('scroll',update,true);window.visualViewport?.addEventListener('resize',update);window.visualViewport?.addEventListener('scroll',update);
    return()=>{window.removeEventListener('resize',update);window.removeEventListener('scroll',update,true);window.visualViewport?.removeEventListener('resize',update);window.visualViewport?.removeEventListener('scroll',update);};
  },[open]);
  useEffect(()=>{
    if(!open)return;
    const outside=e=>{if(!trigger.current?.contains(e.target)&&!popup.current?.contains(e.target))close();};
    const escape=e=>{if(e.key==='Escape'&&!e.isComposing&&!document.querySelector('[data-action-hint-open="true"]')){e.preventDefault();e.stopPropagation();close(true);}};
    document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',escape,true);
    return()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',escape,true);};
  },[open]);
  function keys(e){
    if(e.key==='Tab'){close(true);return;}if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;e.preventDefault();e.stopPropagation();
    const items=[...popup.current.querySelectorAll('button')],at=items.indexOf(document.activeElement),next=e.key==='Home'?0:e.key==='End'?items.length-1:(at+(e.key==='ArrowUp'?-1:1)+items.length)%items.length;items[next]?.focus();
  }
  const action=fn=>()=>{close(true);fn?.();};
  return <><ActionHint label={tr('更多操作')}><button ref={trigger} type="button" className="selection-card-icon" aria-label={tr('更多操作')} aria-haspopup="menu" aria-expanded={open} onClick={()=>setOpen(value=>!value)} onKeyDown={e=>{if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();setOpen(true);}}}><MoreHorizontal size={16}/></button></ActionHint>{open&&createPortal(<div ref={popup} className="selection-card-menu" role="menu" aria-label={tr('更多操作')} data-selection-menu-open="true" onPointerDown={e=>e.stopPropagation()} onMouseDown={e=>{e.preventDefault();e.stopPropagation();}} onKeyDown={keys} style={position?{...position,visibility:'visible'}:{left:0,top:0,visibility:'hidden'}}>
    {presentation==='card'&&<><button type="button" role="menuitem" onClick={action(onMaximize)}>{maximized?<Minimize2 size={16}/>:<Maximize2 size={16}/>} {maximized?tr('还原'):tr('最大化')}</button><button type="button" role="menuitem" onClick={action(onReset)}><RotateCcw size={16}/>{tr('恢复默认位置与大小')}</button></>}
    {onPanel&&presentation==='card'&&<button type="button" role="menuitem" onClick={action(onPanel)}><PanelRight size={16}/>{tr('到翻译面板')}</button>}
    <button type="button" role="menuitem" aria-expanded={sourceOpen} onClick={action(onSource)}><MapPin size={16}/>{sourceOpen?tr('收起出处'):tr('查看出处')}</button>
  </div>,readerPortalHost())}</>;
}

export function SelectionCardHeader({dictionary,sourceEngine,dictionaryEngines={},service='',presentation='card',maximized=false,hidden=false,text='',working=false,partial=false,saveState='',saved=false,saveDisabled=false,onSelect,onCopy,onSave,onClose,onMaximize,onReset,onPanel,sourceOpen=false,onSource}){
  const reason=selectionSaveReason({working,text,partial,saving:saveState==='saving'}),copyDisabled=!text.trim(),saveLabel=saved?tr('查看笔记'):saveState==='deleted'?tr('存为笔记'):partial?tr('保存已有部分'):dictionary?tr('存入生词笔记'):tr('加入摘录笔记'),serviceName=service||tr('来源未知');
  return <><span className="selection-type-icon" aria-hidden="true">{dictionary?<BookOpen size={16}/>:<Languages size={16}/>}</span><div className="selection-source-slot">{dictionary?<DictionaryMenu engines={dictionaryEngines} selected={sourceEngine} disabled={hidden||saveState==='saving'} disabledReason={saveState==='saving'?tr('正在保存…'):''} label={tr('切换词典')} onSelect={onSelect}/>:<ActionHint label={serviceName}><span className="selection-service" tabIndex={0}>{serviceName}</span></ActionHint>}</div><span className="selection-header-drag-space" aria-hidden="true"/>
    <ActionHint label={tr('复制')} disabled={copyDisabled} reason={copyDisabled?tr('还没有可复制的结果'):''}><button type="button" className="selection-card-icon" aria-label={tr('复制')} disabled={copyDisabled} onClick={onCopy}><Copy size={16}/></button></ActionHint>
    <ActionHint label={saveLabel} disabled={!!reason||saveDisabled} reason={reason}><button type="button" className={'selection-card-icon'+(saved?' is-saved':'')} aria-label={saveLabel} disabled={!!reason||saveDisabled} onClick={onSave}>{saveState==='saving'?<LoaderCircle size={16} className="spin"/>:saved?<Check size={16}/>:<NotebookPen size={16}/>}</button></ActionHint>
    <SelectionCardMore presentation={presentation} maximized={maximized} onMaximize={onMaximize} onReset={onReset} onPanel={onPanel} sourceOpen={sourceOpen} onSource={onSource} hidden={hidden}/>
    <ActionHint label={tr('关闭选区卡片')}><button type="button" className="selection-card-icon" aria-label={tr('关闭选区卡片')} onClick={onClose}><X size={16}/></button></ActionHint>
  </>;
}

export function SelectionSourceDetails({source,onLocate,onClose}){
  return <section className="selection-source-details" aria-label={tr('出处')}><div><strong>{tr('出处')}</strong><button type="button" onClick={onClose}>{tr('收起出处')}</button></div><p className="selection-source-paper">{source.paperTitle||tr('论文标题未知')}</p>{source.segments.map((segment,index)=>{const reliable=Number.isInteger(segment.page)&&segment.page>0;return <article key={index}><strong>{reliable?tr`第 ${segment.page} 页`:tr('页码未知')}</strong><p>{segment.quote}</p><button type="button" className="btn small" disabled={!reliable||!onLocate} onClick={()=>{if(reliable)onLocate?.(segment);}}><MapPin size={13}/>{tr('定位原文')}</button>{!reliable?<small>{tr('来源页码未知，无法定位')}</small>:!segment.rects.length&&<small>{tr('无可靠坐标，仅定位到来源页')}</small>}</article>;})}</section>;
}

export function canHandleSelectionEscape(event,hidden,surface){
  return event.key==='Escape'&&!event.defaultPrevented&&!event.isComposing&&!hidden&&!surface.querySelector('[data-dictionary-menu-open="true"],[data-action-hint-open="true"],[data-selection-menu-open="true"],[data-note-popover-open="true"]');
}

// One lifecycle and one anchor for dictionary, manual and automatic translation.
export function SelectionTranslation({paperId,paperTitle,pdfSha,selection,mode='translate_selection',engine,delay=400,onClose,onSave,onComplete,containerRef,guardRef,hidden=false,closed=false,presentation='card',panelTarget,onPanel,onReveal,dictionaryEngines={},onDictionarySuccess,noteRows=null,startImmediately=true,defaultServiceLabel,onViewNote,onLocate,translationRows,historyError='',onHistoryRetry}){
  const snapshot=useMemo(()=>snapshotSelection(selection),[selection.key]);
  const [state,setState]=useState(()=>({status:startImmediately?'waiting':'idle'})),[attempt,setAttempt]=useState({count:0,selection:null,previous:null}),[editing,setEditing]=useState(false),[draft,setDraft]=useState(''),[saveState,setSaveState]=useState(''),[message,setMessage]=useState(''),[draftError,setDraftError]=useState(''),[position,setPosition]=useState(null);
  const source=useMemo(()=>selectionSourceSnapshot(paperTitle,state.sourceSelection||selection),[paperTitle,selection.key,state.sourceSelection]);
  const [started,setStarted]=useState(startImmediately),[sourceOpen,setSourceOpen]=useState(false);
  const [historyReady,setHistoryReady]=useState(translationRows===undefined||mode==='dictionary');
  const [bindingError,setBindingError]=useState(null);
  useLayoutEffect(()=>setSourceOpen(false),[paperId,selection.key,mode]);
  const savedTokens=useRef(new Map()),deletedTokens=useRef(new Map()),previousNotes=useRef(noteRows);
  useEffect(()=>{
    if(Array.isArray(noteRows)&&Array.isArray(previousNotes.current)){
      for(const [token,id] of savedTokens.current){
        if(previousNotes.current.some(note=>note.id===id)&&!noteRows.some(note=>note.id===id)){
          savedTokens.current.delete(token);deletedTokens.current.set(token,id);setSaveState('deleted');
        }
      }
    }
    previousNotes.current=noteRows;
  },[noteRows]);
  const node=useRef(null),request=useRef(null),callbacks=useRef({onClose,onSave,onComplete}),saver=useRef(createSelectionNoteSaver()),saving=useRef(false),alive=useRef(true);
  const [windowModel,setWindowModel]=useState(()=>({manual:null,size:readSelectionWindowSize(),maximized:false})),[draftReady,setDraftReady]=useState(false);
  const resultDraft=useRef(null),draftWrite=useRef(Promise.resolve(true)),draftEpoch=useRef(0),draftUsed=useRef(false),editIdentity=useRef('');
  editIdentity.current=paperId+':'+selection.key+':'+mode;
  const geometry=useRef(windowModel),gesture=useRef(null),boundsRef=useRef(null),baseline=useRef(''),guard=useRef(null);
  geometry.current=windowModel;
  callbacks.current={onClose,onSave,onComplete,onDictionarySuccess};
  const dictionary=mode==='dictionary',working=['waiting','preparing','loading'].includes(state.status),text=editing?draft:state.content||'',saved=saveState==='saved';
  useEffect(()=>{
    if(historyReady||dictionary||!Array.isArray(translationRows))return;
    const held=selectionHistoryResult(translationRows,snapshot,{paperId,pdfSha});
    if(held){
      const ids=held.rows.map(row=>row.note_id);
      if(ids[0]&&ids.every(id=>id===ids[0]))savedTokens.current.set(held.token,ids[0]);
      else{const deleted=held.rows.find(row=>row.note_deleted&&row.deleted_note_id);if(deleted)deletedTokens.current.set(held.token,deleted.deleted_note_id);}
      setState(held);setStarted(false);
    }
    setHistoryReady(true);
  },[historyReady,dictionary,translationRows,snapshot,paperId,pdfSha]);
  guard.current=action=>{(async()=>{if(await draftWrite.current)action();else onReveal?.();})();};
  useLayoutEffect(()=>{if(!guardRef)return;const fn=action=>guard.current(action);guardRef.current=fn;return()=>{if(guardRef.current===fn)guardRef.current=null;};},[guardRef]);
  async function restoreEditDraft(){
    const epoch=++draftEpoch.current,identity=editIdentity.current,current=state;
    setDraftError('');setDraftReady(false);
    try{
      const original=current.rows?.find(row=>row.id&&row.batch&&(current.taskTokens||[current.token]).includes(row.batch));
      const existing=original?await api('/papers/'+paperId+'/selection-edit-draft/'+encodeURIComponent(original.id)):null;
      const key=existing?.key||await editDraftKey('selection:'+paperId+':',{mode,selection:snapshot});
      if(!alive.current||epoch!==draftEpoch.current||identity!==editIdentity.current)return;
      const store=resultDraft.current??createEditDraftStore(key);resultDraft.current=store;
      const held=await store.load();
      if(!alive.current||epoch!==draftEpoch.current||identity!==editIdentity.current)return;
      if(held&&typeof held.content==='string'&&held.state?.content){draftUsed.current=true;baseline.current=held.baseline||held.state.content;setState({...held.state,sourceSelection:held.state.sourceSelection||held.state.preview?.source||current.sourceSelection});setDraft(held.content);}
      else{baseline.current=current.content;setDraft(current.content||'');}
      setDraftReady(true);
    }catch(reason){if(alive.current&&epoch===draftEpoch.current&&identity===editIdentity.current)setDraftError(reason.message);}
  }
  function finishEditing(){draftEpoch.current++;if(draftReady)setState(value=>({...value,content:draft}));else setDraftError('');setEditing(false);}
  function editResult(){if(editing)finishEditing();else{setEditing(true);if(!draftReady){setDraft(state.content||'');void restoreEditDraft();}}}
  function editText(content){draftUsed.current=true;setDraft(content);draftWrite.current=resultDraft.current?resultDraft.current.write({content,state,baseline:baseline.current}).then(()=>{if(alive.current)setDraftError('');return true;},reason=>{if(alive.current)setDraftError(reason.message);return false;}):Promise.resolve(false);}
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  // A dismissed card must not turn a late first history read into a new run.
  // Temporary hiding, and an already-issued request's recovery, are unchanged.
  useEffect(()=>{if(closed&&!historyReady)setStarted(false);},[closed,historyReady]);
  useEffect(()=>{
    if(!historyReady)return;
    if(!started){setState(value=>value.content?value:{status:'idle'});return;}
    let active=true;
    const perform=(path,body,signal)=>api(path,body===undefined?{signal}:{...json(body),signal});
    const update=value=>{const next=!dictionary?selectionAttemptState(attempt.previous,value,snapshot):value;if(next.content)baseline.current=next.content;setState(next);};
    const complete=async result=>{
      const combined=selectionAttemptState(attempt.previous,result,snapshot);
      const savedId=(combined.taskTokens||[]).map(token=>savedTokens.current.get(token)).find(Boolean);
      if(!dictionary&&attempt.previous&&savedId)await syncSavedResult(combined,savedId);
      if(active)return callbacks.current.onComplete?.(result);
    };
    if(dictionary){
      const session=createDictionarySession({paperId,selection:snapshot,request:perform,onState:update,onComplete:result=>callbacks.current.onComplete?.(result),onSourceSuccess:value=>callbacks.current.onDictionarySuccess?.(value)});
      request.current=session;session.select(engine);return()=>session.cancel();
    }
    const job=startSelectionTranslation({paperId,selection:attempt.selection||snapshot,mode,engine:attempt.engine||engine,expectedIdentity:attempt.expectedIdentity,delay:attempt.count?0:delay,request:perform,onState:update,onComplete:complete});
    request.current=job;return()=>{active=false;job.cancel();};
  },[paperId,snapshot,mode,engine,delay,attempt,started,historyReady]);
  useEffect(()=>{
    const id=(state.taskTokens||[state.token]).map(token=>savedTokens.current.get(token)).find(Boolean);
    if(id)savedTokens.current.set(state.token,id);
    setSaveState(id?'saved':(state.taskTokens||[state.token]).some(token=>deletedTokens.current.has(token))?'deleted':'');
  },[state.token]);
  useEffect(()=>{
    const escape=event=>{if(!canHandleSelectionEscape(event,hidden,document))return;event.preventDefault();event.stopImmediatePropagation();if(gesture.current){cancelGesture();}else if(editing){finishEditing();}else guard.current(()=>callbacks.current.onClose());};
    document.addEventListener('keydown',escape,true);return()=>document.removeEventListener('keydown',escape,true);
  },[editing,draft,draftReady,hidden]);
  useLayoutEffect(()=>{
    const root=containerRef.current,scroller=root?.querySelector('.pdf-scroll');let frame=0;
    if(!scroller||!node.current)return;
    const update=()=>{
      const view=window.visualViewport,r=scroller.getBoundingClientRect(),controls=root.querySelector('.reading-controls')?.getBoundingClientRect();
      const bounds={left:Math.max(view?.offsetLeft||0,r.left),top:Math.max(view?.offsetTop||0,r.top),right:Math.min((view?.offsetLeft||0)+(view?.width||window.innerWidth),r.right),bottom:Math.min((view?.offsetTop||0)+(view?.height||window.innerHeight),r.bottom,controls?.top||r.bottom)};
      let anchor=null;
      for(const segment of [...snapshot.segments].reverse()){
        // Stored rects are in the PDF's own page coordinates; map them through the current view rotation.
        const element=scroller.querySelector(`.page[data-page-number="${Number(segment.page)}"]`);if(!element)continue;
        const rects=(segment.rects||[]).map(rect=>storedRectToPageClient(rect,element)).filter(r=>r.bottom>bounds.top&&r.top<bounds.bottom&&r.right>bounds.left&&r.left<bounds.right);
        if(rects.length){anchor={left:Math.min(...rects.map(r=>r.left)),top:Math.min(...rects.map(r=>r.top)),right:Math.max(...rects.map(r=>r.right)),bottom:Math.max(...rects.map(r=>r.bottom))};break;}
      }
      const work=root.querySelector('.reader-body')?.getBoundingClientRect()||root.getBoundingClientRect();
      const manualBounds={left:Math.max(view?.offsetLeft||0,work.left),top:Math.max(view?.offsetTop||0,work.top),right:Math.min((view?.offsetLeft||0)+(view?.width||window.innerWidth),work.right),bottom:Math.min((view?.offsetTop||0)+(view?.height||window.innerHeight),controls?.top||work.bottom,work.bottom)};
      boundsRef.current=manualBounds;
      // PD-STC-004/006: without a manual size the card is as tall as its content (header + content + border), up to 480.
      const naturalHeight=Math.min(480,(node.current.querySelector('header')?.offsetHeight||0)+(node.current.querySelector('.selection-translation-content')?.scrollHeight||0)+2);
      // Only a resize fixes the size; a moved card keeps its spot (and width) while its height still follows the content.
      const model=geometry.current,size=model.size||{width:model.manual?.width||defaultSelectionWidth(dictionary),height:naturalHeight};
      let next;
      if(presentation==='panel')next={position:'relative',left:0,top:0,width:'100%',height:'auto',maxHeight:'none'};
      else if(model.maximized){const b=windowArea(manualBounds);next={left:b.left,top:b.top,width:b.right-b.left,height:b.bottom-b.top};}
      else if(model.manual)next=fitSelectionWindow({...model.manual,...size},manualBounds);
      else next=scroller.classList.contains('selecting-text')?null:placeSelectionTranslation(anchor,bounds,{width:size.width,height:model.size?.height||naturalHeight});
      if(next&&model.size&&presentation!=='panel'&&!model.maximized&&!model.manual)next={...next,height:Math.min(model.size.height,next.maxHeight)};
      setPosition(previous=>JSON.stringify(previous)===JSON.stringify(next)?previous:next);
    };
    const schedule=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(update);};
    const observer=new ResizeObserver(schedule);observer.observe(node.current);observer.observe(scroller);
    // A result can grow after it arrives (e.g. a dictionary-audio failure notice); refit the natural height then.
    const result=node.current.querySelector('.selection-translation-result');if(result)observer.observe(result);
    for(const segment of snapshot.segments){const page=scroller.querySelector(`.page[data-page-number="${Number(segment.page)}"]`);if(page)observer.observe(page);}
    scroller.addEventListener('scroll',schedule,{passive:true});scroller.addEventListener('pointerdown',schedule);window.addEventListener('mouseup',schedule);window.addEventListener('resize',schedule);window.visualViewport?.addEventListener('resize',schedule);window.visualViewport?.addEventListener('scroll',schedule);update();
    return()=>{cancelAnimationFrame(frame);observer.disconnect();scroller.removeEventListener('scroll',schedule);scroller.removeEventListener('pointerdown',schedule);window.removeEventListener('mouseup',schedule);window.removeEventListener('resize',schedule);window.visualViewport?.removeEventListener('resize',schedule);window.visualViewport?.removeEventListener('scroll',schedule);};
  },[snapshot,containerRef,windowModel,presentation,panelTarget,hidden,state.content,state.status,editing,sourceOpen,dictionary]);
  function changeWindow(base,edge,dx,dy){
    if(!boundsRef.current)return;
    const rect=changeSelectionWindow(base,edge,dx,dy,boundsRef.current);
    const next={...geometry.current,manual:edge==='move'?rect:geometry.current.manual,size:edge==='move'?geometry.current.size:{width:rect.width,height:rect.height}};
    geometry.current=next;setWindowModel(next);
  }
  function beginGesture(event,edge='move'){
    if(event.button!==0||windowModel.maximized||presentation==='panel'||(edge==='move'&&event.target.closest('button,select,textarea,input,summary,a,.action-hint-anchor,.dictionary-menu')))return;
    event.preventDefault();event.stopPropagation();event.currentTarget.focus({preventScroll:true});
    gesture.current={id:event.pointerId,x:event.clientX,y:event.clientY,edge,base:node.current.getBoundingClientRect(),before:geometry.current};
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function cancelGesture(){if(!gesture.current)return;const before=gesture.current.before;gesture.current=null;geometry.current=before;setWindowModel(before);}
  function endGesture(event){if(gesture.current?.id!==event.pointerId)return;const edge=gesture.current.edge;gesture.current=null;if(edge!=='move')writeSelectionWindowSize(geometry.current.size);}
  const windowEvents={onPointerMove:event=>{const g=gesture.current;if(g?.id===event.pointerId)changeWindow(g.base,g.edge,event.clientX-g.x,event.clientY-g.y);},onPointerUp:endGesture,onPointerCancel:cancelGesture,onLostPointerCapture:cancelGesture};
  function windowKey(event,edge='move'){
    if(event.target!==event.currentTarget||windowModel.maximized||presentation==='panel')return;
    const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];if(!delta)return;
    event.preventDefault();event.stopPropagation();const step=event.shiftKey?30:10;
    changeWindow(node.current.getBoundingClientRect(),edge,delta[0]*step,delta[1]*step);if(edge!=='move')writeSelectionWindowSize(geometry.current.size);
  }
  function resetWindow(){gesture.current=null;writeSelectionWindowSize(null);setWindowModel({manual:null,size:null,maximized:false});}
  function toggleMaximize(){gesture.current=null;const current=geometry.current,rect=!current.maximized&&!current.size?node.current?.getBoundingClientRect():null,next={...current,...(rect?{size:{width:rect.width,height:rect.height}}:{}),maximized:!current.maximized};geometry.current=next;setWindowModel(next);}
  // Another dictionary for the same word keeps the card's position and any size the user set; an unresized card
  // refits to the new result (PD-STC-006).
  function selectDictionary(value){request.current?.select(value);}
  async function syncSavedResult(result,id){
    const tokens=result.taskTokens||[result.token],key='link:'+id+':'+tokens.join(':');
    setBindingError(null);
    try{
      const written=await saver.current.save(key,{task_tokens:tokens},body=>api('/notes/'+id+'/translation-tasks',json({...body,pdf_sha256:pdfSha},'PATCH')));
      if(alive.current&&!tokens.some(token=>deletedTokens.current.get(token)===id)){
        for(const token of tokens)savedTokens.current.set(token,written.id);
        setSaveState('saved');
      }
      return true;
    }catch(error){
      if(alive.current){
        if(error.status===404){
          for(const [token,savedId] of savedTokens.current)if(savedId===id){savedTokens.current.delete(token);deletedTokens.current.set(token,id);}
          for(const token of tokens)deletedTokens.current.set(token,id);
          setSaveState('deleted');setBindingError(null);setMessage('笔记已删除，可主动存为笔记');
        }else setBindingError({result,id,message:error.message});
      }
      return false;
    }
  }
  function retry(options={}){if(dictionary){request.current?.retry();return;}guard.current(()=>{const partial=!options.full&&state.partial&&state.pending?.length;draftEpoch.current++;draftUsed.current=false;setDraftReady(false);setEditing(false);setDraft('');setMessage('');setStarted(true);setAttempt(previous=>({count:previous.count+1,engine:partial?state.logicalEngine||engine:engine||state.logicalEngine,expectedIdentity:partial?state.requestIdentity:undefined,selection:partial?remainingSelection(snapshot,state):null,previous:partial?state:null}));});}
  async function save(){
    if(saving.current||editing&&!draftReady)return false;if(saved)return true;saving.current=true;setSaveState('saving');setMessage('');
    try{const tokens=state.taskTokens||[state.token];const deleted=deletedTokens.current.get(state.token)||deletedTokens.current.get(tokens[0]);const note={...selectionNote(state.sourceSelection||snapshot,state,dictionary?dictionaryCopyText(text):text),kind:dictionary?'vocabulary':'excerpt',task_token:tokens[0],task_tokens:tokens,...(deleted?{recreate:true,deleted_note_id:deleted}:{})};const written=await saver.current.save(tokens.join(':')+':'+(deleted||'initial'),note,value=>callbacks.current.onSave(value));if(alive.current){for(const token of tokens)savedTokens.current.set(token,written?.id);setSaveState('saved');setBindingError(null);setEditing(false);setState(value=>({...value,content:text}));if(draftUsed.current)resultDraft.current?.clear().then(()=>{draftUsed.current=false;},error=>{if(alive.current)setMessage(tr('笔记已保存，草稿暂未清理')+' · '+error.message);});}return true;}
    catch(error){if(alive.current){setSaveState('');setMessage(error.message);}return false;}finally{saving.current=false;}
  }
  const preview=state.preview,failure=state.switchError||(state.status==='error'?state:null);
  const sourceEngine=state.lookupEngine||engine;
  const resultEngine=state.content&&state.resultEngine?state.resultEngine:sourceEngine;
  const concealed=hidden||(presentation==='panel'&&!panelTarget);
  return createPortal(<section ref={node} className={'selection-translation-card'+(dictionary?' dictionary-card':'')+(presentation==='panel'?' selection-translation-panel':'')} role="dialog" aria-label={dictionary?tr('查词'):tr('选区译文')} aria-hidden={concealed||!position} style={{...position,display:concealed?'none':undefined,visibility:position?'visible':'hidden'}}>
    <header tabIndex={presentation==='card'?0:undefined} aria-label={tr('移动译文窗口')} onPointerDown={beginGesture} {...windowEvents} onKeyDown={windowKey} onDoubleClick={event=>{if(presentation==='card'&&!event.target.closest('button,summary,.action-hint-anchor,.dictionary-menu'))toggleMaximize();}}><SelectionCardHeader dictionary={dictionary} sourceEngine={resultEngine} dictionaryEngines={dictionaryEngines} service={tr(preview?.review?.service||state.provider||defaultServiceLabel||'')} presentation={presentation} maximized={windowModel.maximized} hidden={concealed} text={text} working={working} partial={state.partial} saveState={saveState} saved={saved} saveDisabled={editing&&!draftReady} onSelect={selectDictionary} onCopy={()=>navigator.clipboard.writeText(dictionary?dictionaryCopyText(text):text).then(()=>setMessage('已复制')).catch(()=>setMessage('复制失败，请手动复制。'))} onSave={()=>saved?onViewNote?.(savedTokens.current.get(state.token)):save()} onClose={()=>guard.current(onClose)} onMaximize={toggleMaximize} onReset={resetWindow} onPanel={!dictionary?onPanel:undefined} sourceOpen={sourceOpen} onSource={()=>setSourceOpen(value=>!value)}/></header>
    <div className="selection-translation-content">{dictionary&&<p className="dictionary-query"><strong>{snapshot.quote}</strong></p>}
      {sourceOpen&&<SelectionSourceDetails source={source} onLocate={onLocate} onClose={()=>setSourceOpen(false)}/>}
      {!historyReady&&historyError&&<div className="selection-translation-error"><p role="alert">{apiErrorMessage(historyError)}</p><button className="btn small" onClick={onHistoryRetry}><RefreshCw size={13}/>{tr('重新读取结果')}</button></div>}
      {historyReady&&state.status==='idle'&&<button className="btn small primary selection-idle-action" onClick={()=>setStarted(true)}><Languages size={13}/>{tr('翻译')}</button>}
      {historyReady&&working&&<div className="selection-translation-working" role="status"><LoaderCircle size={17} className="spin"/>{state.status==='loading'?tr('正在查询…'):tr('正在准备…')}{dictionary&&' · '+tr(dictionaryEngines[sourceEngine]?.name||sourceEngine||'')}{state.slow&&<span>{tr('服务响应较慢，可关闭卡片取消。')}</span>}</div>}
      {failure&&<div className="selection-translation-error"><p role="alert">{state.switchError?tr('新来源查询失败，仍显示原来源结果')+' · ':''}{apiErrorMessage(failure.error)}</p>{failure.recoverable&&<button className="btn small" onClick={()=>request.current?.read()}><RefreshCw size={13}/>{tr('重新读取结果')}</button>}<button className="btn small" onClick={retry}><RefreshCw size={13}/>{failure.recoverable?tr('重新执行（可能重复调用）'):tr('重试')}</button>{failure.recoverable&&<p>{tr('服务可能已经执行，重新执行可能产生重复调用。')}</p>}</div>}
      {state.partial&&<p className="selection-translation-partial" role="alert">{tr('译文未完整返回。')} {state.completed}/{state.total}{state.pending?.length>0&&<button onClick={retry}>{tr('重试缺失段落')}</button>}</p>}
      {state.content&&<>{!dictionary&&<div className="selection-translation-edit-action"><button disabled={saved||saveState==='saving'||working} onClick={editResult}><Pencil size={12}/>{editing?tr('完成'):tr('编辑译文')}</button></div>}{editing?<textarea disabled={saveState==='saving'||!draftReady} aria-label={tr('编辑选区译文')} className="selection-translation-editor" value={draft} onChange={e=>editText(e.target.value)}/>:<div className="selection-translation-result">{dictionary?<DictionaryResult text={state.content} word={snapshot.quote} provider={resultEngine} active={!concealed&&!working}/>:<Markdown text={state.content}/>}</div>}{!dictionary&&!editing&&<button className="btn small" disabled={saveState==='saving'||working} onClick={()=>retry({full:true})}><RefreshCw size={13}/>{tr('重新翻译')}</button>}</>}
      {draftError&&<p role="alert">{apiErrorMessage(draftError)} <button type="button" className="btn small" onClick={()=>draftReady?editText(text):restoreEditDraft()}>{tr('重试')}</button></p>}
      {bindingError&&<div role="alert"><p>{tr('笔记已保存，译文关联暂未更新')} · {apiErrorMessage(bindingError.message)}</p><button type="button" className="btn small" onClick={async()=>{if(await syncSavedResult(bindingError.result,bindingError.id))await callbacks.current.onComplete?.(bindingError.result);}}>{tr('重试')}</button></div>}
      {message&&<p role="status">{apiErrorMessage(message)}</p>}

    </div>
    {presentation==='card'&&!windowModel.maximized&&['n','ne','e','se','s','sw','w','nw'].map(edge=><div key={edge} role="button" tabIndex={0} aria-label={tr('调整译文窗口大小')+' '+edge} className={'selection-resize selection-resize-'+edge} onPointerDown={event=>beginGesture(event,edge)} {...windowEvents} onKeyDown={event=>windowKey(event,edge)}/>)}
  </section>,presentation==='panel'&&panelTarget?panelTarget:containerRef.current||document.body);
}
