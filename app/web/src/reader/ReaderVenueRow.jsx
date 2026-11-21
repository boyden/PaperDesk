// PD-RDR-002 发表载体 row (HOF-20261121-003 r1): always present in the summary. Empty shows ＋添加; a value is a button
// that opens the same inline editor (pencil on hover and keyboard focus). Enter or 保存 writes only journal with the
// value it started from (409 when it changed elsewhere: the latest is read, the draft kept); Esc or 取消 writes nothing.
// A venue saved here is manual, so later imports keep it (PD-REF-003). A venue recognised in a replacing PDF while a
// manual one was kept is offered as "识别到：X · 使用 · 忽略".
import React,{useEffect,useRef,useState} from 'react';
import {Pencil,Plus} from 'lucide-react';
import {tr} from '../shared/i18n';
import {api} from '../shared/ui';
import {adoptVenueCandidatePatch,dismissVenueCandidatePatch,saveReaderVenue,venueCandidate,venuePatch} from './readerDetailsModel.js';

// Static pieces, exported for rendering tests.
export function VenueRowValue({value,onEdit,trigger}){
  const text=String(value??'').trim();
  if(!text)return <button ref={trigger} type="button" className="reader-venue-add" aria-label={tr('添加发表载体')} onClick={onEdit}><Plus size={12} aria-hidden="true"/>{tr('添加')}</button>;
  return <button ref={trigger} type="button" className="reader-venue-value" aria-label={tr('修改发表载体')+'：'+text} title={tr('修改发表载体')} onClick={onEdit}><span>{text}</span><Pencil size={12} aria-hidden="true" className="reader-venue-pencil"/></button>;
}

export function VenueCandidate({candidate,busy,onUse,onDismiss}){
  if(!candidate)return null;
  return <span className="reader-venue-candidate" role="group" aria-label={tr('识别到的发表载体')}>
    <span>{tr`识别到：${candidate}`}</span><span aria-hidden="true"> · </span>
    <button type="button" disabled={busy} aria-label={tr('使用识别到的发表载体')+'：'+candidate} onClick={onUse}>{tr('使用')}</button><span aria-hidden="true"> · </span>
    <button type="button" disabled={busy} aria-label={tr('忽略识别到的发表载体')} onClick={onDismiss}>{tr('忽略')}</button>
  </span>;
}

export function ReaderVenueRow({paper,onUpdate,notify,onLatest}){
  const [editing,setEditing]=useState(false),[draft,setDraft]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const trigger=useRef(null),input=useRef(null),base=useRef(''),busyRef=useRef(false);
  const value=paper?.journal||'',candidate=venueCandidate(paper);
  useEffect(()=>{if(editing)input.current?.focus({preventScroll:true});},[editing]);
  function start(){if(busyRef.current)return;base.current=value;setDraft(value);setError('');setEditing(true);}
  function close(){setEditing(false);setError('');requestAnimationFrame(()=>trigger.current?.focus({preventScroll:true}));}
  async function write(patch,{after,message}){
    if(busyRef.current)return;
    busyRef.current=true;setBusy(true);setError('');
    const result=await saveReaderVenue({patch,save:onUpdate,load:()=>api(`/papers/${paper.id}`)});
    busyRef.current=false;setBusy(false);
    if(result.ok){
      if(result.saved?.id)onLatest?.(result.saved);
      after?.();
      if(!result.unchanged&&message)notify?.(message);
      return;
    }
    if(result.conflict){
      if(result.latest){onLatest?.(result.latest);base.current=result.latest.journal||'';}
      setError(tr('发表载体已在别处修改，已刷新；再次保存会使用你的输入'));
    }else setError(result.error?.message||tr('保存失败，请重试'));
  }
  const save=()=>write(venuePatch(base.current,draft),{after:close,message:tr('发表载体已更新')});
  function keys(event){
    if(event.nativeEvent.isComposing)return;
    if(event.key==='Enter'){event.preventDefault();save();}
    else if(event.key==='Escape'){event.preventDefault();event.stopPropagation();if(!busyRef.current)close();}
  }
  if(editing)return <span className="reader-venue-editor">
    <input ref={input} value={draft} maxLength={500} disabled={busy} aria-label={tr('发表载体')} aria-invalid={error?true:undefined} onChange={e=>{setDraft(e.target.value);setError('');}} onKeyDown={keys}/>
    <span className="reader-venue-actions"><button type="button" className="btn small primary" disabled={busy} aria-busy={busy||undefined} onClick={save}>{tr(busy?'保存中…':'保存')}</button><button type="button" className="btn small" disabled={busy} onClick={close}>{tr('取消')}</button></span>
    {error&&<span className="reader-venue-error" role="alert">{error}</span>}
  </span>;
  return <span className="reader-venue">
    <VenueRowValue value={value} onEdit={start} trigger={trigger}/>
    <VenueCandidate candidate={candidate} busy={busy} onUse={()=>write(adoptVenueCandidatePatch(paper),{message:tr('发表载体已更新')})} onDismiss={()=>write(dismissVenueCandidatePatch(paper),{})}/>
    {error&&<span className="reader-venue-error" role="alert">{error}</span>}
  </span>;
}
