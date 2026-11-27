// Full metadata forms share the existing conditional paper write and private edit draft protocol.
import {useEffect,useRef,useState} from 'react';
import {createEditAutosave} from './editAutosave.js';
import {createEditDraftStore} from './editDrafts.js';
import {paperEditSnapshot,paperEditForm,paperEditPatch,planPaperEdit,paperEditSubmission,resolvePaperEdit} from './paperEditModel.js';
import {keywordsSavedForm} from './doiKeywordsModel.js';
import {takeawayValid} from './takeaway.js';

export function createPaperAutosave({paper,store,load,save,onSaved=()=>{},onConflict=()=>{},delay=450,sessionKey=''}){
  let reviewed=null,conflict=null;
  const baseline=record=>reviewed?{...record,...reviewed}:record;
  const controller=createEditAutosave({record:{...paperEditSnapshot(paper),id:paper.id},draft:paperEditForm(paperEditSnapshot(paper)),store,delay,sessionKey,
    dirty:(record,draft)=>Object.keys(paperEditPatch(record,draft)).length>0,
    values:(record,draft)=>{
      if(!takeawayValid(draft.takeaway))throw Error('阅读要点最多 1000 个字符，请缩短后保存；原内容未修改');
      planPaperEdit(baseline(record),draft,baseline(record));
      return draft;
    },
    write:async(draft,record)=>{
      const latest=await load(),base=baseline(record),plan=planPaperEdit(base,draft,latest);
      if(plan.conflicts.length){conflict={base,draft,latest,conflicts:plan.conflicts};onConflict(conflict);throw Error('资料已在其他窗口修改，请核对后继续。');}
      const result=Object.keys(plan.patch).length?await save(paperEditSubmission(plan.patch,latest)):latest;
      if(!result?.id)throw Error('保存结果暂未确认，请保留草稿后重试。');
      reviewed=null;conflict=null;onConflict(null);onSaved(result);
      return {...paperEditSnapshot(result),id:paper.id};
    }});
  return {...controller,
    resolve(choices){
      if(!conflict)return Promise.resolve(false);
      const next=resolvePaperEdit(conflict.base,conflict.draft,conflict.latest,choices);
      reviewed=next.baseline;conflict=null;onConflict(null);controller.update(next.form);return controller.sync();
    },
    clearConflict(){conflict=null;onConflict(null);},
    keywordsSaved(latest,stored,added){
      const state=controller.state(),next=keywordsSavedForm(baseline(state.record),state.draft,stored,added);
      reviewed=next.baseline;controller.update(next.form);onSaved(latest);
    },
  };
}

export function usePaperAutosave({paper,enabled=true,load,save,onSaved}){
  const [state,setState]=useState(()=>({draft:paperEditForm(paperEditSnapshot(paper)),pending:false,error:'',saving:false}));
  const [ready,setReady]=useState(false),[loadError,setLoadError]=useState(''),[retry,setRetry]=useState(0),[conflict,setConflict]=useState(null),[choices,setChoices]=useState({});
  const current=useRef(null),callbacks=useRef({load,save,onSaved});callbacks.current={load,save,onSaved};
  useEffect(()=>{
    if(!enabled){setReady(false);return;}
    let active=true;setReady(false);setLoadError('');setConflict(null);setChoices({});
    const controller=createPaperAutosave({paper,sessionKey:'paper:'+paper.id,store:createEditDraftStore('paper:'+paper.id),load:()=>callbacks.current.load(),save:value=>callbacks.current.save(value),onSaved:value=>callbacks.current.onSaved?.(value),onConflict:value=>{if(active){setConflict(value);setChoices({});}}});
    current.current=controller;const unsubscribe=controller.subscribe(next=>{if(active)setState(next);});
    controller.restore().then(()=>{if(active){setState(controller.state());setReady(true);}}).catch(reason=>{if(active)setLoadError(reason.message);});
    return()=>{active=false;unsubscribe();controller.dispose();if(current.current===controller)current.current=null;};
  },[paper.id,enabled,retry]);
  return {form:state.draft,ready,error:loadError||state.error,saving:state.saving,pending:state.pending,conflict,choices,
    update:next=>current.current?.update(next),composition:value=>current.current?.composition(value),
    leave:()=>current.current?.leave()??Promise.resolve(!enabled),
    retry:()=>ready?current.current?.sync():setRetry(value=>value+1),
    choose:(key,value)=>setChoices(old=>({...old,[key]:value})),resolve:()=>current.current?.resolve(choices),clearConflict:()=>current.current?.clearConflict(),
    keywordsSaved:(...args)=>current.current?.keywordsSaved(...args),
  };
}
