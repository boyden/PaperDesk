// PD-RDR-002 folder row (HOF-20261120-008 r2): the summary always shows 文件夹, even without memberships. Clicking it
// opens a multi-select of every folder; 完成 writes the whole set once with the memberships it read (409 when they
// changed elsewhere), 取消 or Esc writes nothing. PDF, notes and other fields are never touched.
import React,{useEffect,useId,useRef,useState} from 'react';
import {Plus} from 'lucide-react';
import {FolderMemberships} from '../library/FolderTree';
import {tr} from '../shared/i18n';
import {api} from '../shared/ui';
import {tabbables,trapTabIndex} from '../shared/focusModel.js';
import {folderTreeOrder,readerFolderRow,saveReaderFolders} from './readerDetailsModel.js';

// Static pieces, exported for rendering tests.
export function FolderRowValue({items,expanded=false,controls,onOpen,trigger}){
  const common={ref:trigger,type:'button','aria-haspopup':'dialog','aria-expanded':expanded,'aria-controls':expanded?controls:undefined,onClick:onOpen};
  if(!items.length)return <button {...common} className="reader-folder-add" aria-label={tr('添加到文件夹…')}><Plus size={12} aria-hidden="true"/>{tr('添加')}</button>;
  return <button {...common} className="reader-folder-names" aria-label={tr('修改文件夹')+'：'+items.map(item=>item.path).join('、')}>{items.map((item,index)=><span key={item.id} title={item.path}>{index?'、':''}{item.name}</span>)}</button>;
}

export function ReaderFolderRow({paper,folders,onUpdate,notify,onLatest}){
  const [open,setOpen]=useState(false),[phase,setPhase]=useState('idle'),[held,setHeld]=useState([]),[chosen,setChosen]=useState([]);
  const [list,setList]=useState([]),[error,setError]=useState(''),[failed,setFailed]=useState(false);
  const trigger=useRef(null),dialog=useRef(null),id=useId();
  const items=readerFolderRow(paper.folder_ids,folders,tr('文件夹信息暂不可用'));
  // Opening reads the latest memberships and folders; a failed read is a retryable state, never "no folders".
  async function load(){
    setPhase('loading');setError('');setFailed(false);
    try{
      const [latest,library]=await Promise.all([api(`/papers/${paper.id}`),api('/library')]);
      const ids=latest.folder_ids||[];
      setHeld(ids);setChosen(ids);setList(library.folders||[]);onLatest?.(latest);setPhase('ready');
    }catch(failure){setError(failure?.message||tr('读取失败，请重试'));setPhase('loadError');}
  }
  function start(){if(open)return;setOpen(true);load();}
  function close(){setOpen(false);setPhase('idle');setError('');setFailed(false);requestAnimationFrame(()=>trigger.current?.focus({preventScroll:true}));}
  async function done(){
    if(phase!=='ready')return;
    setPhase('saving');setError('');
    const result=await saveReaderFolders({held,chosen,save:onUpdate,load:()=>api(`/papers/${paper.id}`)});
    if(result.ok){
      close();
      if(!result.unchanged)notify(chosen.length?tr('文件夹已更新'):tr('已移出，文献现在在未分类'));
      return;
    }
    if(result.conflict){
      // Another entry changed the memberships: show the current ones for the user to check again.
      if(result.latest){const ids=result.latest.folder_ids||[];setHeld(ids);setChosen(ids);onLatest?.(result.latest);}
      setError(tr('文献归属已变化，已刷新，请重试'));setFailed(false);
    }else{setError(result.error?.message||tr('保存失败，请重试'));setFailed(true);}
    setPhase('ready');
  }
  // Focus moves into the control once it can be used; the first checkbox, or 完成 when there are no folders.
  useEffect(()=>{
    if(!open||!dialog.current)return;
    if(phase==='ready'&&!dialog.current.contains(document.activeElement))(dialog.current.querySelector('input[type=checkbox]')||dialog.current.querySelector('.btn.primary'))?.focus({preventScroll:true});
    if(phase==='loadError')dialog.current.querySelector('.btn.primary')?.focus({preventScroll:true});
  },[open,phase]);
  function keys(event){
    if(event.nativeEvent.isComposing)return;
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();if(phase!=='saving')close();return;}
    if(event.key==='Tab'){
      const nodes=tabbables(dialog.current),next=trapTabIndex(nodes.length,nodes.indexOf(document.activeElement),event.shiftKey);
      if(next>=0){event.preventDefault();nodes[next].focus();}
    }
  }
  const saving=phase==='saving';
  return <>
    <FolderRowValue items={items} expanded={open} controls={id} onOpen={start} trigger={trigger}/>
    {open&&<div ref={dialog} id={id} className="reader-folder-picker" role="dialog" aria-label={tr('修改文件夹')} aria-busy={phase==='loading'||saving||undefined} onKeyDown={keys}>
      {phase==='loading'&&<p className="reader-folder-status" role="status">{tr('正在读取文件夹…')}</p>}
      {phase==='loadError'&&<p className="reader-folder-error" role="alert">{error}</p>}
      {(phase==='ready'||saving)&&<fieldset disabled={saving} className="reader-folder-choices"><FolderMemberships folders={folderTreeOrder(list)} value={{folder_ids:chosen}} onChange={setChosen}/></fieldset>}
      {(phase==='ready'||saving)&&error&&<p className="reader-folder-error" role="alert">{error}</p>}
      <div className="reader-folder-actions">
        {phase==='loadError'
          ?<button type="button" className="btn small primary" onClick={load}>{tr('重试')}</button>
          :<button type="button" className="btn small primary" disabled={phase!=='ready'} aria-busy={saving||undefined} onClick={done}>{saving?tr('保存中…'):failed?tr('重试'):tr('完成')}</button>}
        <button type="button" className="btn small" disabled={saving} onClick={close}>{tr('取消')}</button>
      </div>
    </div>}
  </>;
}
