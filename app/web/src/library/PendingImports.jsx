import React,{useState} from 'react';
import {tr} from '../shared/i18n';
import {Modal} from '../shared/ui';
import {candidateByline,pendingChoices,pendingText,resolveBody,titleOptions} from './pendingImportsModel.js';
import './import-report.css';

// The library's uploads waiting for a decision (PD-LIB-001 按实际标题查重): one block per file with the same choices as
// the browser extension. `onResolve(id, body)` sends one choice and resolves to the server's answer; the list itself
// comes from the server, so it is the same after closing this dialog or reloading.
export function PendingImports({items,onResolve,onOpen,onClose}){
  const [chosen,setChosen]=useState({}),[drafts,setDrafts]=useState({}),[busy,setBusy]=useState(''),[errors,setErrors]=useState({});
  async function decide(item,action,extra){
    setBusy(item.id);setErrors(current=>({...current,[item.id]:''}));
    try{await onResolve(item.id,resolveBody(action,extra));}
    catch(error){setErrors(current=>({...current,[item.id]:error?.message||String(error)}));}
    finally{setBusy('');}
  }
  return <Modal title={tr('待确认导入')} wide onClose={onClose}>
    {!items.length?<p className="pending-imports-empty">{tr('没有待确认的导入。')}</p>:
    <ul className="pending-imports">{items.map(item=>{
      const text=pendingText(item),{target,actions}=pendingChoices(item,chosen[item.id]),off=Boolean(busy);
      const draft=drafts[item.id]??item.suggestion??'';
      const buttons={
        check:()=><button key="check" type="button" className="btn small primary" disabled={off||!draft.trim()} onClick={()=>decide(item,'check',{title:draft})}>{tr('检查')}</button>,
        replace:()=><button key="replace" type="button" className="btn small primary" disabled={off} onClick={()=>decide(item,'replace',{target})}>{tr('替换 PDF')}</button>,
        attach:()=><button key="attach" type="button" className="btn small primary" disabled={off} onClick={()=>decide(item,'attach',{target})}>{tr('添加 PDF')}</button>,
        choose:()=><button key="choose" type="button" className="btn small primary" disabled title={tr('请选择一篇文献')}>{tr('替换 PDF')}</button>,
        import:()=><button key="import" type="button" className="btn small primary" disabled={off} onClick={()=>decide(item,'import')}>{tr('作为新文献导入')}</button>,
        keep:()=><button key="keep" type="button" className="btn small" disabled={off} onClick={()=>decide(item,'keep')}>{tr(item.kind==='same_title'&&item.papers?.length?'不替换':'不导入')}</button>,
      };
      return <li key={item.id} className="pending-import" role="group" aria-label={item.filename}>
        <div className="pending-import-file" title={item.filename}>{item.filename}</div>
        <strong>{tr(text.heading)}</strong>
        <p className="pending-import-detail">{tr(text.detail)}</p>
        {text.changed&&<p className="pending-import-alert" role="alert">{tr(text.changed)}</p>}
        {errors[item.id]&&<p className="pending-import-alert" role="alert">{errors[item.id]}</p>}
        {item.kind==='title'?<>
          <label className="pending-import-field">{tr('论文标题')}<input value={draft} maxLength={600} autoComplete="off" spellCheck={false} onChange={e=>setDrafts(current=>({...current,[item.id]:e.target.value}))}/></label>
          {titleOptions(item).length>1&&<div className="pending-import-options"><span>{tr('候选标题')}</span>{titleOptions(item).map(option=><button key={option} type="button" className="link" title={option} onClick={()=>setDrafts(current=>({...current,[item.id]:option}))}>{option}</button>)}</div>}
        </>:item.papers?.length>0&&<>
          <p className="pending-import-title" title={item.title}>{item.title}</p>
          <ul className="pending-import-candidates">{item.papers.map(paper=><li key={paper.id}>
            <label>{item.papers.length>1&&<input type="radio" name={'pending-'+item.id} checked={target?.id===paper.id} disabled={off} onChange={()=>setChosen(current=>({...current,[item.id]:paper.id}))}/>}
              <span><span className="pending-import-candidate">{paper.title}</span><small>{[candidateByline(paper,tr('等')),paper.has_pdf?'':tr('无 PDF')].filter(Boolean).join(' · ')}</small></span></label>
            <button type="button" className="link" onClick={()=>onOpen(paper)}>{tr('打开')}</button>
          </li>)}</ul>
        </>}
        <div className="pending-import-actions">{actions.map(name=>buttons[name]())}</div>
      </li>;
    })}</ul>}
  </Modal>;
}
