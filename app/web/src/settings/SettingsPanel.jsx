// Workspace settings (PD-GEN-009): a category list plus one routed sub-page at a time. Every control
// lives on exactly one page; each form keeps its own save. Switching page, history Back/Forward and
// leaving settings share one unsaved-draft guard (PD-GEN-004).
import React,{useState,useEffect,useLayoutEffect,useRef,useCallback} from 'react';
import {GeneralSettings} from './LanguageSettings.jsx';
import {tr,getLanguage} from '../shared/i18n';
import McpSettings from './McpSettings';
import ExtensionSettings from './ExtensionSettings';
import {TranslationSettings,DictionarySettings} from './TranslationSettings';
import {ModelSettings} from './ModelSettings';
import {DataSettings} from './DataSettings';
import {SETTINGS_CATEGORIES,settingsPath,readSettingsLocation,categoryChangeDecision,categoryTitle} from './settingsPagesModel';
import './settings-pages.css';

export function SettingsPanel({notify,reload,onRegisterLeaveGuard,MigrationReport}){
  const [category,setCategory]=useState(()=>readSettingsLocation(window.location)?.category||'general');
  const [pending,setPending]=useState(null),[saving,setSaving]=useState(false);
  const drafts=useRef(new Map()),childGuard=useRef(null),categoryRef=useRef(category),confirmRef=useRef(null);
  categoryRef.current=category;
  const registerDraft=useCallback((id,value)=>{if(value)drafts.current.set(id,value);else drafts.current.delete(id);},[]);
  const registerChildGuard=useCallback(value=>{childGuard.current=value;},[]);
  const formDirty=useCallback(()=>[...drafts.current.values()].some(draft=>draft.dirty()),[]);
  // Runs `action` now when nothing is unsaved; otherwise asks first. Returns without running it while asking.
  const guard=useCallback(action=>{
    if(formDirty()){setPending({action});return;}
    if(childGuard.current)childGuard.current(action);else action();
  },[formDirty]);
  guard.address=()=>settingsPath(categoryRef.current);
  useLayoutEffect(()=>{onRegisterLeaveGuard?.(guard);return()=>onRegisterLeaveGuard?.(null);},[onRegisterLeaveGuard,guard]);
  const go=useCallback(target=>{
    const path=settingsPath(target),same=window.location.pathname+window.location.search===path;
    window.history[same?'replaceState':'pushState'](window.history.state,'',path);
    setCategory(target);
  },[]);
  useEffect(()=>{
    const onPop=()=>{
      const next=readSettingsLocation(window.location);
      if(!next||next.category===categoryRef.current)return;
      let ran=false;
      guard(()=>{ran=true;go(next.category);});
      // Held for a decision: put the address back so it keeps describing the page that is shown.
      if(!ran)window.history.pushState(window.history.state,'',settingsPath(categoryRef.current));
    };
    window.addEventListener('popstate',onPop);
    return()=>window.removeEventListener('popstate',onPop);
  },[guard,go]);
  useEffect(()=>{
    const warn=event=>{if(formDirty()){event.preventDefault();event.returnValue='';}};
    window.addEventListener('beforeunload',warn);
    return()=>window.removeEventListener('beforeunload',warn);
  },[formDirty]);
  useEffect(()=>{if(pending)confirmRef.current?.focus();},[pending]);
  const select=target=>{if(categoryChangeDecision({current:category,target,formDirty:formDirty()})==='stay')return;guard(()=>go(target));};
  const proceed=action=>{setPending(null);if(childGuard.current)childGuard.current(action);else action();};
  async function saveAndLeave(){
    setSaving(true);
    try{for(const draft of [...drafts.current.values()])if(draft.dirty()&&!await draft.save())return;}finally{setSaving(false);}
    proceed(pending.action);
  }
  const page={
    general:<GeneralSettings/>,
    model:<ModelSettings notify={notify} onRegisterDraft={registerDraft}/>,
    translation:<TranslationSettings notify={notify} onRegisterDraft={registerDraft}/>,
    dictionary:<DictionarySettings notify={notify} onRegisterDraft={registerDraft}/>,
    mcp:<McpSettings notify={notify}/>,
    extension:<ExtensionSettings/>,
    data:<DataSettings notify={notify} reload={reload} onRegisterLeaveGuard={registerChildGuard} MigrationReport={MigrationReport}/>,
  }[category];
  return <div className="settings-frame"><div className="settings-workspace">
    <nav className="settings-nav" aria-label={tr('设置分类')}>
      <ul>{SETTINGS_CATEGORIES.map(item=><li key={item.id}><a href={settingsPath(item.id)} aria-current={category===item.id?'page':undefined} onClick={event=>{if(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||event.button!==0)return;event.preventDefault();select(item.id);}}>{categoryTitle(item.id,getLanguage())}</a></li>)}</ul>
    </nav>
    <label className="settings-nav-select">{tr('设置分类')}<select value={category} onChange={event=>select(event.target.value)}>{SETTINGS_CATEGORIES.map(item=><option key={item.id} value={item.id}>{categoryTitle(item.id,getLanguage())}</option>)}</select></label>
    <div className="settings-content">
      {pending&&<div className="settings-draft-confirm" role="alertdialog" aria-label={tr('设置有未保存的修改')}><p>{tr('有未保存的修改，离开前如何处理？')}</p><div><button type="button" className="btn small primary" ref={confirmRef} disabled={saving} onClick={saveAndLeave}>{tr('保存并离开')}</button><button type="button" className="btn small" disabled={saving} onClick={()=>proceed(pending.action)}>{tr('放弃修改')}</button><button type="button" className="btn small" disabled={saving} onClick={()=>setPending(null)}>{tr('继续编辑')}</button></div></div>}
      <div className="settings-page" key={category}>{page}</div>
    </div>
  </div></div>;
}
