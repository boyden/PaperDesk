// In-place editors for one paper field group (PD-LIB-004/006, PD-RDR-002).
// Simple fields (title/year/source): only an input. Enter or ending the edit inside the page commits,
// Esc discards, Tab/Shift+Tab commit and move on. Window blur, scrolling and column resizing do not commit.
// Failures keep the editor and draft; conflicts show base/latest/draft.
import React,{useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Pencil,Plus,X,Columns3} from 'lucide-react';
import {tr} from '../shared/i18n';
import {PAPER_EDIT_LABELS} from '../shared/paperEditModel';
import {paperTagsPosition} from './PaperTags';
import './inline-edit.css';

// Popovers render in document.body with viewport coordinates so the table's scroll container
// and the pagination below it can neither clip nor cover them.
export function useAnchoredPopover(open,trigger,popup,deps=[]){
  const [position,setPosition]=useState(null);
  useLayoutEffect(()=>{
    if(!open){setPosition(null);return;}
    const update=()=>{if(!trigger.current||!popup.current)return;const v=window.visualViewport;setPosition(paperTagsPosition(trigger.current.getBoundingClientRect(),{left:v?.offsetLeft||0,top:v?.offsetTop||0,width:v?.width||window.innerWidth,height:v?.height||window.innerHeight},popup.current.getBoundingClientRect()));};
    update();
    window.addEventListener('resize',update);window.addEventListener('scroll',update,true);
    return()=>{window.removeEventListener('resize',update);window.removeEventListener('scroll',update,true);};
  },[open,...deps]);
  return position;
}
export const popoverStyle=position=>position?{left:position.left,top:position.top,maxHeight:position.maxHeight,visibility:'visible'}:{left:0,top:0,visibility:'hidden'};

const show=value=>Array.isArray(value)?value.join('; '):String(value??'')||tr('（空）');

// Tab from a simple field opens the next/previous simple field; other entries (authors, metrics, tags) only get focus.
function moveToTrigger(from,step){
  const triggers=[...document.querySelectorAll('[data-inline-edit-trigger]')],target=triggers[triggers.indexOf(from)+step];
  if(!target)return false;
  if(target.hasAttribute('data-inline-edit-simple'))target.click();else target.focus({preventScroll:false});
  return true;
}

export function ConflictPanel({conflicts,onLatest,onMine,busy}){
  return <div className="inline-edit-conflict" role="alert"><strong>{tr('这条文献已在别处修改')}</strong>{conflicts.map(item=><dl key={item.field}><dt>{tr(PAPER_EDIT_LABELS[item.field]||item.field)}</dt><dd><span>{tr('原值')}</span>{show(item.base)}</dd><dd><span>{tr('最新')}</span>{show(item.latest)}</dd><dd><span>{tr('我的修改')}</span>{show(item.draft)}</dd></dl>)}<div className="inline-edit-actions"><button type="button" className="btn" disabled={busy} onClick={onLatest}>{tr('采用最新值')}</button><button type="button" className="btn primary" disabled={busy} onClick={onMine}>{tr('保留我的修改')}</button></div></div>;
}

// Shared save/conflict state for an editor that commits `values` through onSave(values,{keepMine}).
function useInlineSave(onSave,onDone){
  const [saving,setSaving]=useState(false),[error,setError]=useState(''),[conflict,setConflict]=useState(null),busy=useRef(false);
  async function commit(values,keepMine=null){
    if(busy.current)return false;
    busy.current=true;setSaving(true);setError('');
    try{
      const result=await onSave(values,{keepMine});
      if(result?.status==='conflict'){setConflict(result);return false;}
      setConflict(null);onDone?.(result);return true;
    }catch(e){setError(e.message||tr('保存失败，请重试'));return false;}
    finally{busy.current=false;setSaving(false);}
  }
  return {saving,error,setError,conflict,setConflict,commit};
}

const TITLE_LINES=3;
// reveal: 'row' (title: shown while the row is hovered or focused), 'cell' (only this cell), 'always' (reader top bar).
export function InlineField({value,display,label,editLabel,onSave,onLatest,multiline=false,inputMode,reveal='cell',className='',emptyLabel,readerTitle=false,startEditing=false,onFinish}){
  // startEditing/onFinish: an editor opened from a menu (sidebar rename) instead of the pencil.
  const [editing,setEditing]=useState(startEditing),[draft,setDraft]=useState(startEditing?String(value??''):''),trigger=useRef(null),input=useRef(null),composing=useRef(false),finished=useRef(false);
  const state=useInlineSave(values=>onSave(values),()=>finish());
  const original=String(value??''),empty=!original.trim();
  function open(event){event.preventDefault();event.stopPropagation();finished.current=false;setDraft(original);state.setError('');state.setConflict(null);setEditing(true);}
  function finish(){finished.current=true;setEditing(false);onFinish?.();}
  function cancel(){finish();state.setError('');state.setConflict(null);requestAnimationFrame(()=>trigger.current?.focus({preventScroll:true}));}
  // after: 'focus' returns to the pencil, 'next'/'prev' move on, 'stay' leaves focus where the user put it.
  async function commit(after){
    if(finished.current||state.saving)return false;
    if(draft===original){finish();if(after!=='stay')afterSave(after);return true;}
    const ok=await state.commit(draft);
    if(ok&&after!=='stay')afterSave(after);
    else if(!ok&&after!=='stay')input.current?.focus({preventScroll:true});
    return ok;
  }
  function afterSave(after){requestAnimationFrame(()=>{const from=trigger.current;if(after==='focus'||!from||!moveToTrigger(from,after==='prev'?-1:1))from?.focus({preventScroll:true});});}
  useLayoutEffect(()=>{if(editing&&input.current){input.current.focus({preventScroll:true});input.current.select?.();}},[editing]);
  // The list title wraps up to three lines, then scrolls inside the box.
  useLayoutEffect(()=>{
    const node=input.current;if(!editing||!multiline||!node)return;
    const style=getComputedStyle(node),line=parseFloat(style.lineHeight)||18,extra=parseFloat(style.paddingTop)+parseFloat(style.paddingBottom)+parseFloat(style.borderTopWidth)+parseFloat(style.borderBottomWidth);
    node.style.height='auto';node.style.height=Math.min(node.scrollHeight+parseFloat(style.borderTopWidth)+parseFloat(style.borderBottomWidth),line*TITLE_LINES+extra)+'px';
  },[editing,draft,multiline]);
  function keys(event){
    event.stopPropagation();
    if(event.nativeEvent.isComposing||composing.current||event.keyCode===229)return;
    if(event.key==='Escape'){event.preventDefault();if(!state.saving)cancel();}
    else if(event.key==='Enter'){event.preventDefault();commit('focus');}
    else if(event.key==='Tab'&&!readerTitle){event.preventDefault();commit(event.shiftKey?'prev':'next');}
  }
  function blur(event){
    // Switching windows/apps, or grabbing a column edge, is not the end of the edit.
    if(typeof document!=='undefined'&&!document.hasFocus())return;
    if(event.relatedTarget?.closest?.('.col-resizer,.inline-edit-touch-cancel'))return;
    // After a failure or conflict the draft waits for Enter or the conflict choice; leaving does not resend it.
    if(state.error||state.conflict)return;
    commit('stay');
  }
  const Tag=multiline?'textarea':'input',hint=tr('Enter 保存，Esc 取消');
  if(editing)return <span className={'inline-edit editing '+className} onClick={event=>event.stopPropagation()} onPointerDown={event=>event.stopPropagation()} onDragStart={event=>{event.preventDefault();event.stopPropagation();}}>
    <span className="inline-edit-box">
      <Tag ref={input} className="inline-edit-input" aria-label={tr(editLabel)} aria-description={hint} title={hint} aria-invalid={!!state.error} aria-busy={state.saving} value={draft} inputMode={inputMode} rows={multiline?1:undefined} readOnly={state.saving} onChange={event=>{state.setError('');setDraft(multiline?event.target.value.replace(/[\r\n]+/g,' '):event.target.value);}} onKeyDown={keys} onBlur={blur} onCompositionStart={()=>{composing.current=true;}} onCompositionEnd={()=>{composing.current=false;}}/>
      <button type="button" className="inline-edit-touch-cancel" aria-label={tr('取消修改')} title={tr('取消修改')} onPointerDown={event=>event.preventDefault()} onClick={()=>{if(!state.saving)cancel();}}><X size={12}/></button>
    </span>
    {state.saving&&<span className="inline-edit-status" role="status">{tr('保存中…')}</span>}
    {state.error&&<span className="inline-edit-error" role="alert">{tr(state.error)}</span>}
    {state.conflict&&<ConflictPanel conflicts={state.conflict.conflicts} busy={state.saving} onLatest={()=>{cancel();onLatest?.(state.conflict.latest);}} onMine={()=>state.commit(draft,state.conflict.latest)}/>}
  </span>;
  return <span className={'inline-edit reveal-'+(readerTitle?'always':reveal)+' '+className}>
    {empty&&!readerTitle?null:display}
    <button ref={trigger} type="button" data-inline-edit-trigger="" data-inline-edit-simple="" className={empty&&!readerTitle?'inline-edit-add':'inline-edit-pencil'} aria-label={tr(editLabel)} title={tr(editLabel)} onClick={open}>{empty&&!readerTitle?<><Plus size={12}/>{tr(emptyLabel||'添加')}</>:<Pencil size={readerTitle?16:12}/>}</button>
  </span>;
}

// IF, quartile and metric year are one manual record and are saved together.
export function MetricsEditor({paper,field,onSave,onLatest}){
  const [open,setOpen]=useState(false),[draft,setDraft]=useState({}),trigger=useRef(null),popup=useRef(null),id=useId();
  const position=useAnchoredPopover(open,trigger,popup);
  useEffect(()=>{if(open&&position)popup.current?.querySelector(field==='quartile'?'input[name="quartile"]':'input[name="impact_factor"]')?.focus({preventScroll:true});},[open,!!position]);
  const state=useInlineSave(values=>onSave(values),()=>close());
  function start(event){event.stopPropagation();setDraft({impact_factor:String(paper.impact_factor??''),quartile:String(paper.quartile??''),metric_year:String(paper.metric_year??'')});state.setError('');state.setConflict(null);setOpen(true);}
  function close(){setOpen(false);requestAnimationFrame(()=>trigger.current?.focus({preventScroll:true}));}
  const value=String(paper[field]??'');
  const keys=event=>{event.stopPropagation();if(event.nativeEvent.isComposing)return;if(event.key==='Escape'){event.preventDefault();close();}else if(event.key==='Enter'){event.preventDefault();state.commit(draft);}};
  const input=(key,label,props)=><label key={key}>{tr(label)}<input name={key} value={draft[key]??''} disabled={state.saving} onChange={event=>setDraft(current=>({...current,[key]:event.target.value}))} {...props}/></label>;
  return <span className="inline-edit metrics reveal-cell">
    {value&&<span className="inline-edit-text" title={paper.metric_year?tr`${paper.metric_year} 年数据，手工记录`:''}>{value}</span>}
    <button ref={trigger} type="button" data-inline-edit-trigger="" className={value?'inline-edit-pencil':'inline-edit-add'} aria-haspopup="dialog" aria-expanded={open} aria-controls={open?id:undefined} aria-label={tr(field==='quartile'?'修改分区':'修改影响因子')} title={tr(field==='quartile'?'修改分区':'修改影响因子')} onClick={start}>{value?<Pencil size={12}/>:<><Plus size={12}/>{tr('添加')}</>}</button>
    {open&&createPortal(<section id={id} ref={popup} className="inline-edit-popover" style={popoverStyle(position)} role="dialog" aria-label={tr('期刊指标')} onKeyDown={keys} onClick={event=>event.stopPropagation()} onPointerDown={event=>event.stopPropagation()} onDragStart={event=>{event.preventDefault();event.stopPropagation();}}>
      <div className="inline-edit-grid">{input('impact_factor','影响因子',{inputMode:'decimal'})}{input('quartile','分区')}{input('metric_year','指标年份',{inputMode:'numeric'})}</div>
      <div className="inline-edit-actions"><button type="button" className="btn" disabled={state.saving} onClick={close}>{tr('取消')}</button><button type="button" className="btn primary" disabled={state.saving} onClick={()=>state.commit(draft)}>{state.saving?tr('保存中…'):tr('保存')}</button></div>
      {state.error&&<span className="inline-edit-error" role="alert">{tr(state.error)}</span>}
      {state.conflict&&<ConflictPanel conflicts={state.conflict.conflicts} busy={state.saving} onLatest={()=>{close();onLatest?.(state.conflict.latest);}} onMine={()=>state.commit(draft,state.conflict.latest)}/>}
    </section>,document.body)}
  </span>;
}

// Add/remove this paper's tags in place. Enter adds and saves one tag and keeps the input; Esc only closes.
export function TagManager({paper,allTags=[],onChange}){
  const [open,setOpen]=useState(false),[text,setText]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const trigger=useRef(null),popup=useRef(null),input=useRef(null),id=useId(),listId=useId();
  const tags=Array.isArray(paper.tags)?paper.tags:[];
  const position=useAnchoredPopover(open,trigger,popup,[tags.length]);
  function close(){setOpen(false);setError('');requestAnimationFrame(()=>trigger.current?.focus({preventScroll:true}));}
  async function change(request){
    if(busy)return;setBusy(true);setError('');
    try{await onChange(request);if(request.add!=null)setText('');}
    catch(e){setError(e.message||tr('保存失败，请重试'));}
    finally{setBusy(false);input.current?.focus({preventScroll:true});}
  }
  // The popover stays visibility:hidden until positioned; focus only once it is visible.
  const placed=!!position;
  useEffect(()=>{if(open&&placed)input.current?.focus({preventScroll:true});},[open,placed]);
  useEffect(()=>{
    if(!open)return;
    const outside=event=>{if(!trigger.current?.contains(event.target)&&!popup.current?.contains(event.target)&&!text.trim())close();};
    document.addEventListener('pointerdown',outside,true);
    return()=>document.removeEventListener('pointerdown',outside,true);
  },[open,text]);
  const suggestions=allTags.filter(tag=>!tags.includes(tag));
  return <>
    <button ref={trigger} type="button" data-inline-edit-trigger="" className="inline-edit-add tag-manage" aria-haspopup="dialog" aria-expanded={open} aria-controls={open?id:undefined} aria-label={tr('管理标签')} title={tr('管理标签')} onClick={event=>{event.stopPropagation();open?close():setOpen(true);}}><Plus size={13}/>{!tags.length&&tr('添加')}</button>
    {open&&createPortal(<section id={id} ref={popup} className="paper-tags-popup tag-manager" role="dialog" aria-modal="false" aria-label={tr('管理标签')} data-paper-tags-open="true" style={popoverStyle(position)} onPointerDown={event=>event.stopPropagation()} onClick={event=>event.stopPropagation()} onDragStart={event=>{event.preventDefault();event.stopPropagation();}} onKeyDown={event=>{if(event.key==='Escape'&&!event.nativeEvent.isComposing){event.preventDefault();event.stopPropagation();close();}}}>
      <header><strong>{tr('本篇标签')} <small>{tags.length}/30</small></strong><button type="button" className="icon-btn" aria-label={tr('关闭标签管理')} onClick={close}><X size={15}/></button></header>
      <div className="tag-manager-list">{tags.length?tags.map(tag=><span key={tag} className="tag removable">{tag}<button type="button" disabled={busy} aria-label={tr`移除标签 ${tag}`} title={tr('只从本篇移除')} onClick={()=>change({remove:tag})}><X size={12}/></button></span>):<span className="pt-empty">{tr('还没有标签')}</span>}</div>
      <input ref={input} className="tag-manager-input" list={listId} value={text} readOnly={busy} aria-busy={busy} placeholder={tr('输入标签，回车添加')} aria-label={tr('添加标签')} aria-invalid={!!error} onChange={event=>setText(event.target.value)} onKeyDown={event=>{if(event.key==='Enter'&&!event.nativeEvent.isComposing&&event.keyCode!==229){event.preventDefault();if(text.trim())change({add:text.trim()});}}}/>
      <datalist id={listId}>{suggestions.map(tag=><option key={tag} value={tag}/>)}</datalist>
      {error&&<span className="inline-edit-error" role="alert">{tr(error)}</span>}
    </section>,document.body)}
  </>;
}

export const OPTIONAL_COLUMNS=[['authors','作者'],['year','年份'],['journal','发表载体'],['status','阅读状态'],['date','日期'],['tags','标签'],['quartile','分区'],['impact','IF'],['importance','重要度']];

export function readColumnPreference(storage){
  try{const value=JSON.parse(storage?.getItem('paperdesk.library.columns')||'{}');return value&&typeof value==='object'&&!Array.isArray(value)?Object.fromEntries(Object.entries(value).filter(([key,shown])=>OPTIONAL_COLUMNS.some(([id])=>id===key)&&typeof shown==='boolean')):{};}
  catch{return {};}
}

export function writeColumnPreference(storage,value){try{storage?.setItem('paperdesk.library.columns',JSON.stringify(value));}catch{}}

// Explicit choice wins; without one, empty metric columns stay hidden and the rest are shown.
export function visibleColumns(preference,{quartileHasData,impactHasData}){
  const automatic={quartile:quartileHasData,impact:impactHasData};
  return Object.fromEntries(OPTIONAL_COLUMNS.map(([id])=>[id,id in preference?preference[id]:(id in automatic?automatic[id]:true)]));
}

// Checkboxes show what is actually on screen (a column the adaptive layout hid is unchecked),
// so checking it pins the column visible instead of silently turning it off.
export function ColumnMenu({visible,onToggle,onResetWidths,isShown}){
  const [open,setOpen]=useState(false),[checked,setChecked]=useState({}),menu=useRef(null),trigger=useRef(null),list=useRef(null),id=useId();
  useLayoutEffect(()=>{
    if(!open)return;
    const next=Object.fromEntries(OPTIONAL_COLUMNS.map(([key])=>[key,isShown?isShown(key):!!visible[key]]));
    setChecked(current=>JSON.stringify(current)===JSON.stringify(next)?current:next);
  });
  const position=useAnchoredPopover(open,trigger,list);
  useEffect(()=>{if(!open)return;const outside=event=>{if(!menu.current?.contains(event.target)&&!list.current?.contains(event.target))setOpen(false);};const escape=event=>{if(event.key==='Escape'){event.stopPropagation();setOpen(false);trigger.current?.focus({preventScroll:true});}};document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',escape,true);return()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',escape,true);};},[open]);
  return <span className="column-menu" ref={menu}><button ref={trigger} type="button" className="icon-btn" aria-haspopup="true" aria-expanded={open} aria-controls={open?id:undefined} aria-label={tr('显示列')} title={tr('显示列')} onClick={()=>setOpen(value=>!value)}><Columns3 size={15}/></button>{open&&createPortal(<div id={id} ref={list} className="column-menu-list" style={popoverStyle(position)} role="group" aria-label={tr('显示列')}>{OPTIONAL_COLUMNS.map(([key,label])=><label key={key}><input type="checkbox" aria-label={tr(label)} checked={!!(key in checked?checked[key]:visible[key])} onChange={event=>onToggle(key,event.target.checked)}/>{tr(label)}</label>)}<button type="button" className="column-menu-reset" disabled={!onResetWidths} onClick={()=>{onResetWidths?.();setOpen(false);trigger.current?.focus({preventScroll:true});}}>{tr('重置列宽')}</button></div>,document.body)}</span>;
}
