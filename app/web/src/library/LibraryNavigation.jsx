import React,{useState} from 'react';
import {Library,Clock3,NotebookPen,Settings,Compass,ChartBar} from 'lucide-react';
import {ActionHint} from '../shared/ActionHint';
import {tr} from '../shared/i18n';
import {libraryWorkspace} from './librarySidebarModel';
import {LanguageMenu} from '../shared/LanguageMenu.jsx';

export function LibraryNavigation({view,onNavigate,active=true}){
  const [brandFailed,setBrandFailed]=useState(false);
  // Library insights has its own rail icon, so 全部文献 is not also marked current there.
  const workspace=view==='insights'?'insights':libraryWorkspace(view);
  // Settings and discovery are plain destinations: no auxiliary menu. Entering discovery runs no search.
  const go=target=>onNavigate(target);
  // Icon names show on hover/focus below the icon (PD-LIB-005, HOF-20261120-015 r2); near the bottom edge they flip above.
  return <div className="library-navigation" aria-label={tr('工作空间')}>
    <ActionHint label="PaperDesk" placement="below"><button type="button" className="library-brand-button" aria-label="PaperDesk" onClick={()=>go('recent')}>{brandFailed?<span className="library-brand-fallback">PaperDesk</span>:<img src="/brand/paperdesk-mark.svg?v=20261117-1" width="28" height="28" alt="" onError={()=>setBrandFailed(true)}/>}</button></ActionHint>
    <nav className="library-navigation-items" aria-label={tr('工作空间')}>
      {[["library",Library,'全部文献'],['recent',Clock3,'继续阅读'],['notes',NotebookPen,'全部笔记']].map(([key,Icon,label])=><ActionHint key={key} label={tr(label)} placement="below"><button type="button" className={'library-navigation-button'+(workspace===key?' active':'')} aria-current={workspace===key?'page':undefined} aria-label={tr(label)} onClick={()=>go(key)}><Icon size={18}/></button></ActionHint>)}
      <LanguageMenu/>
      <ActionHint label={tr('文献分析')} placement="below"><button type="button" className={'library-navigation-button'+(view==='insights'?' active':'')} aria-current={view==='insights'?'page':undefined} aria-label={tr('文献分析')} onClick={()=>go('insights')}><ChartBar size={18}/></button></ActionHint>
      <ActionHint label={tr('发现文献')} placement="below"><button type="button" className={'library-navigation-button'+(view==='discover'?' active':'')} aria-current={view==='discover'?'page':undefined} aria-label={tr('发现文献')} onClick={()=>go('discover')}><Compass size={18}/></button></ActionHint>
    </nav>
    <div className="library-navigation-bottom"><ActionHint label={tr('设置')} placement="below"><button type="button" className={'library-navigation-button'+(view==='settings'?' active':'')} aria-current={view==='settings'?'page':undefined} aria-label={tr('设置')} onClick={()=>go('settings')}><Settings size={18}/></button></ActionHint></div>
  </div>;
}
