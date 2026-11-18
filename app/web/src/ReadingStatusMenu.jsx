import React,{useRef,useState} from 'react';
import {ChevronDown,LoaderCircle} from 'lucide-react';
import {tr} from './i18n';
import './reading-status-menu.css';

const statuses=[['unread','未读'],['reading','阅读中'],['done','已读']];

export function createReadingStatusSaver(){
  let pending=null;
  return {get busy(){return Boolean(pending);},save(status,write){
    if(pending)return pending;
    pending=Promise.resolve().then(()=>write(status)).finally(()=>{pending=null;});
    return pending;
  }};
}

export function ReadingStatusMenu({paper,onChange,notify,disabled=false,compact=false}){
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const saver=useRef(createReadingStatusSaver());
  async function change(event){
    event.stopPropagation();const status=event.target.value;
    if(disabled||!onChange||saver.current.busy||status===paper.status)return;
    setBusy(true);setError('');
    try{await saver.current.save(status,value=>onChange(value));}
    catch(e){const message=e?.message||tr('保存失败，请重试');setError(message);notify?.(message);}
    finally{setBusy(false);}
  }
  // The parent supplies the last confirmed paper. Keeping this select controlled
  // avoids displaying an optimistic status that the backend has not saved.
  return <span className={'reading-status-control'+(compact?' reading-status-compact':'')+' '+paper.status} onPointerDown={e=>e.stopPropagation()} onMouseDown={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()} onDragStart={e=>{e.preventDefault();e.stopPropagation();}} onKeyDown={e=>e.stopPropagation()}>
    <select value={paper.status} disabled={disabled||busy||!onChange} aria-label={tr('阅读状态')+' · '+paper.title} aria-busy={busy} title={tr('阅读状态')} onChange={change}>
      {statuses.map(([id,label])=><option key={id} value={id}>{tr(label)}</option>)}
    </select>{busy?<LoaderCircle className="spin" size={11} aria-hidden="true"/>:<ChevronDown size={11} aria-hidden="true"/>}
    {error&&<span className="reading-status-error" role="alert">{error}</span>}
  </span>;
}
