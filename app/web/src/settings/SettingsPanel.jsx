// Workspace settings (PD-GEN-009): a category list plus one routed sub-page at a time. Every control
// lives on exactly one page. Ordinary forms synchronize valid edits and retain incomplete drafts automatically.
// Explicit data operations keep their own lifecycle guard (PD-GEN-004).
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
  const childGuard=useRef(null),categoryRef=useRef(category);
  categoryRef.current=category;
  const registerChildGuard=useCallback(value=>{childGuard.current=value;},[]);
  // Ordinary edits retain/sync themselves. Only explicit long data operations own a leave guard.
  const guard=useCallback(action=>{if(childGuard.current)childGuard.current(action);else action();},[]);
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
  const select=target=>{if(categoryChangeDecision({current:category,target})==='stay')return;guard(()=>go(target));};
  const page={
    general:<GeneralSettings onOpenFeatureTree={()=>guard(()=>window.location.assign('/feature-tree?node=ROOT'))}/>,
    model:<ModelSettings notify={notify}/>,
    translation:<TranslationSettings notify={notify}/>,
    dictionary:<DictionarySettings notify={notify}/>,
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
      <div className="settings-page" key={category}>{page}</div>
    </div>
  </div></div>;
}
