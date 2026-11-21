// Ordered author list (PD-LIB-016). One list editor used in two places:
// the table popover saves each add/rename/remove/reorder right away (one CAS write each);
// the full paper forms only change their own draft and save with the form.
import React,{forwardRef,useEffect,useId,useImperativeHandle,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {GripVertical,Pencil,Plus,X} from 'lucide-react';
import {tr} from '../shared/i18n';
import {ConflictPanel,useAnchoredPopover,popoverStyle} from './InlineEdit.jsx';
import {addAuthor,authorNames,authorSummary,moveAuthor,removeAuthor,renameAuthor} from './authorListModel.js';
import './author-list.css';

const composingKey=event=>event.nativeEvent.isComposing||event.keyCode===229;

// commit(next) resolves true when the new list is confirmed (or, in a form, accepted into the draft).
export const AuthorListEditor=forwardRef(function AuthorListEditor({names,commit,busy=false,label},ref){
  const list=authorNames(names);
  const [editing,setEditing]=useState(-1),[draft,setDraft]=useState(''),[adding,setAdding]=useState(false),[addDraft,setAddDraft]=useState('');
  const [error,setError]=useState(''),[drag,setDrag]=useState(null),[focusHandle,setFocusHandle]=useState(-1);
  const inflight=useRef(null),rows=useRef(null),addInput=useRef(null),composing=useRef(false);
  async function run(next){
    setError('');
    try{return await commit(next);}
    catch(e){setError(e.message||tr('保存失败，请重试'));return false;}
  }
  // The one pending name draft (rename or add). Enter, blur and an outside click all share this promise.
  // It reads the live values from a ref, so a blur that fires after a successful Enter finds nothing left to send.
  const live=useRef(null);live.current={editing,draft,adding,addDraft,list};
  function submitDraft(){
    if(inflight.current)return inflight.current;
    const now=live.current;let next=null;
    try{
      if(now.editing>=0){if(now.draft===now.list[now.editing]){now.editing=-1;setEditing(-1);return Promise.resolve(true);}next=renameAuthor(now.list,now.editing,now.draft);}
      else if(now.adding&&now.addDraft.trim())next=addAuthor(now.list,now.addDraft);
      else{if(now.adding){now.adding=false;setAdding(false);}return Promise.resolve(true);}
    }catch(e){setError(tr(e.message));return Promise.resolve(false);}
    const renaming=now.editing>=0;
    inflight.current=run(next).then(ok=>{
      if(ok){if(renaming){live.current.editing=-1;setEditing(-1);}else{live.current.addDraft='';setAddDraft('');}}
      return ok;
    }).finally(()=>{inflight.current=null;});
    return inflight.current;
  }
  useImperativeHandle(ref,()=>({hasDraft:()=>live.current.editing>=0||(live.current.adding&&!!live.current.addDraft.trim()),submitDraft,cancelDraft(){if(editing>=0){setEditing(-1);return true;}if(adding){setAdding(false);setAddDraft('');return true;}return false;}}));
  useEffect(()=>{if(focusHandle>=0){rows.current?.querySelectorAll('.author-handle')[focusHandle]?.focus({preventScroll:true});setFocusHandle(-1);}},[focusHandle,names]);
  useLayoutEffect(()=>{if(adding)addInput.current?.focus({preventScroll:true});},[adding]);
  const nameKeys=event=>{
    if(composingKey(event)||composing.current)return;
    if(event.key==='Enter'){event.preventDefault();submitDraft().then(ok=>{if(ok&&adding)addInput.current?.focus({preventScroll:true});});}
    else if(event.key==='Escape'){event.preventDefault();event.stopPropagation();setError('');if(editing>=0)setEditing(-1);else{setAdding(false);setAddDraft('');}}
  };
  const remove=index=>{if(!busy)run(removeAuthor(list,index));};
  // Reordering: a pointer drag on the handle (Esc cancels) or Up/Down on a focused handle.
  function startDrag(event,index){
    if(event.button!==0||busy)return;
    event.preventDefault();event.stopPropagation();
    try{event.currentTarget.setPointerCapture?.(event.pointerId);}catch{}
    setDrag({from:index,to:index});
  }
  function moveDrag(event){
    if(!drag)return;
    const items=[...(rows.current?.querySelectorAll('.author-row')||[])];
    let to=items.length-1;
    for(let i=0;i<items.length;i++){const r=items[i].getBoundingClientRect();if(event.clientY<r.top+r.height/2){to=i;break;}}
    if(to!==drag.to)setDrag({...drag,to});
  }
  function endDrag(){if(!drag)return;const {from,to}=drag;setDrag(null);if(from!==to)run(moveAuthor(list,from,to));}
  useEffect(()=>{if(!drag)return;const escape=event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();setDrag(null);}};window.addEventListener('keydown',escape,true);window.addEventListener('blur',()=>setDrag(null),{once:true});return()=>window.removeEventListener('keydown',escape,true);},[!!drag]);
  const handleKeys=(event,index)=>{
    if(event.key!=='ArrowUp'&&event.key!=='ArrowDown')return;
    event.preventDefault();event.stopPropagation();
    const to=index+(event.key==='ArrowUp'?-1:1);
    if(busy||to<0||to>=list.length)return;
    run(moveAuthor(list,index,to)).then(ok=>setFocusHandle(ok?to:index));
  };
  const shown=drag?moveAuthor(list,drag.from,drag.to).map((name,i)=>({name,index:i===drag.to?drag.from:null})):list.map((name,index)=>({name,index}));
  return <div className="author-list" aria-busy={busy} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={()=>setDrag(null)}>
    <ol ref={rows} className="author-rows" aria-label={label||tr('作者（按署名顺序）')}>
      {shown.map((item,position)=>{const index=drag?position:item.index;const moving=drag&&position===drag.to;return <li key={position} className={'author-row'+(moving?' moving':'')}>
        <button type="button" className="author-handle" aria-label={tr`调整第 ${position+1} 位作者的顺序`} title={tr('拖动或用上下键调整顺序')} disabled={busy} onPointerDown={event=>startDrag(event,position)} onKeyDown={event=>handleKeys(event,position)}><GripVertical size={14}/></button>
        <span className="author-index" aria-hidden="true">{position+1}</span>
        {editing===index&&!drag?<input className="author-name-input" autoFocus value={draft} readOnly={busy} aria-label={tr`修改第 ${position+1} 位作者`} aria-invalid={!!error} onChange={event=>{setError('');setDraft(event.target.value);}} onKeyDown={nameKeys} onBlur={()=>submitDraft()} onCompositionStart={()=>{composing.current=true;}} onCompositionEnd={()=>{composing.current=false;}}/>
          :<button type="button" className="author-name" disabled={busy} title={tr('单击修改姓名')} onClick={()=>{setError('');setAdding(false);setDraft(item.name);setEditing(index);}}>{item.name}</button>}
        <button type="button" className="author-remove" disabled={busy} aria-label={tr`移除作者 ${item.name}`} title={tr('只从本篇移除这一位')} onClick={()=>remove(index)}><X size={13}/></button>
      </li>;})}
    </ol>
    {!list.length&&!adding&&<p className="author-empty">{tr('还没有作者')}</p>}
    {adding?<input ref={addInput} className="author-name-input author-add-input" value={addDraft} readOnly={busy} placeholder={tr('输入姓名，回车添加')} aria-label={tr('添加作者')} aria-invalid={!!error} onChange={event=>{setError('');setAddDraft(event.target.value);}} onKeyDown={nameKeys} onBlur={()=>submitDraft()} onCompositionStart={()=>{composing.current=true;}} onCompositionEnd={()=>{composing.current=false;}}/>
      :<button type="button" className="author-add" disabled={busy} onClick={()=>{setEditing(-1);setError('');setAdding(true);}}><Plus size={13}/>{tr('添加作者')}</button>}
    {busy&&<span className="author-status" role="status">{tr('保存中…')}</span>}
    {error&&<span className="inline-edit-error" role="alert">{tr(error)}</span>}
  </div>;
});

// Full paper forms: the list edits the form draft only; the form's own Save/Cancel decide.
export function AuthorFormField({value,onChange,disabled}){
  return <div className="field author-form-field"><span>{tr('作者')}</span><AuthorListEditor names={value} busy={disabled} label={tr('作者（按署名顺序）')} commit={next=>{onChange(next);return true;}}/></div>;
}

// Table cell: first two authors and +N; the pencil or +N opens the list popover anchored to the cell.
// Measures the cell and its font so the table summary fits (PD-LIB-016 r31). Before the first measure (and in
// server rendering) it shows up to five names; the cell's CSS ellipsis is the last resort.
let textCanvas=null;
function textWidth(font,text){
  if(typeof document==='undefined')return 0;
  textCanvas=textCanvas||document.createElement('canvas');
  const context=textCanvas.getContext?.('2d');if(!context)return text.length*7;
  context.font=font;return context.measureText(text).width;
}
function useAuthorSummary(cell,names,reserved){
  const [box,setBox]=useState(null);
  useLayoutEffect(()=>{
    const node=cell.current;if(!node||typeof window==='undefined')return;
    const read=()=>{const width=node.clientWidth,font=getComputedStyle(node).font;setBox(current=>current&&current.width===width&&current.font===font?current:{width,font});};
    read();
    if(typeof ResizeObserver==='undefined')return;
    const observer=new ResizeObserver(read);observer.observe(node);
    return()=>observer.disconnect();
  },[]);
  return authorSummary(names,box&&box.width>0?{width:box.width,measure:text=>textWidth(box.font,text),reserved}:{});
}
const PENCIL_SPACE=4+24;

// Read-only table cell (no save handler): the same summary; the full ordered list is in the tooltip.
export function AuthorSummary({authors}){
  const cell=useRef(null),names=authorNames(authors),summary=useAuthorSummary(cell,names,0),all=names.join('; ');
  return <span ref={cell} className="author-cell author-cell-readonly" title={all}>
    {names.length>0&&<span className="author-summary">{summary.shown.join('; ')}</span>}
    {summary.more>0&&<span className="author-more" aria-label={tr`共 ${summary.total} 位作者`}>+{summary.more}</span>}
  </span>;
}

export function AuthorCell({paper,onSave,onLatest}){
  const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[conflict,setConflict]=useState(null);
  const trigger=useRef(null),popup=useRef(null),editor=useRef(null),cell=useRef(null),id=useId();
  const names=authorNames(paper.authors),summary=useAuthorSummary(cell,names,PENCIL_SPACE);
  const position=useAnchoredPopover(open,trigger,popup,[names.length,!!conflict]);
  function close(){setOpen(false);setConflict(null);requestAnimationFrame(()=>trigger.current?.focus({preventScroll:true}));}
  async function commit(next,keepMine=null){
    if(busy)return false;
    setBusy(true);
    try{
      const result=await onSave({authors:next},{keepMine});
      if(result?.status==='conflict'){setConflict({...result,next});return false;}
      setConflict(null);return true;
    }finally{setBusy(false);}
  }
  useEffect(()=>{
    if(!open)return;
    const outside=async event=>{
      if(trigger.current?.contains(event.target)||popup.current?.contains(event.target))return;
      if(editor.current?.hasDraft()){if(await editor.current.submitDraft())close();}
      else close();
    };
    document.addEventListener('pointerdown',outside,true);
    return()=>document.removeEventListener('pointerdown',outside,true);
  },[open]);
  const placed=!!position;
  useEffect(()=>{if(open&&placed)popup.current?.querySelector(names.length?'.author-name':'.author-add')?.focus({preventScroll:true});},[open,placed]);
  const label=names.length?tr('修改作者'):tr('添加作者');
  return <span ref={cell} className="inline-edit author-cell reveal-cell">
    {names.length>0&&<span className="inline-edit-text author-summary" title={names.join('; ')}>{summary.shown.join('; ')}</span>}
    {summary.more>0&&<button type="button" className="author-more" aria-label={tr`查看全部 ${summary.total} 位作者`} onClick={event=>{event.stopPropagation();setOpen(true);}}>+{summary.more}</button>}
    <button ref={trigger} type="button" data-inline-edit-trigger="" className={names.length?'inline-edit-pencil':'inline-edit-add'} aria-haspopup="dialog" aria-expanded={open} aria-controls={open?id:undefined} aria-label={label} title={label} onClick={event=>{event.stopPropagation();open?close():setOpen(true);}}>{names.length?<Pencil size={12}/>:<><Plus size={12}/>{tr('添加作者')}</>}</button>
    {open&&createPortal(<section id={id} ref={popup} className="inline-edit-popover author-popover" role="dialog" aria-label={tr('作者列表')} style={popoverStyle(position)} onClick={event=>event.stopPropagation()} onPointerDown={event=>event.stopPropagation()} onDragStart={event=>{event.preventDefault();event.stopPropagation();}}
      onKeyDown={event=>{if(event.key==='Escape'&&!composingKey(event)){event.preventDefault();event.stopPropagation();if(!editor.current?.cancelDraft())close();}}}>
      <header><strong>{tr('作者')} <small>{names.length}</small></strong><button type="button" className="icon-btn" aria-label={tr('关闭作者列表')} onClick={close}><X size={15}/></button></header>
      <AuthorListEditor ref={editor} names={names} busy={busy} commit={next=>commit(next)}/>
      {conflict&&<ConflictPanel conflicts={conflict.conflicts} busy={busy} onLatest={()=>{setConflict(null);onLatest?.(conflict.latest);}} onMine={()=>commit(conflict.next,conflict.latest)}/>}
    </section>,document.body)}
  </span>;
}
