import React,{useRef,useState} from 'react';
import {tr} from '../shared/i18n';
import {api,json} from '../shared/ui';
import {settingsEditSubmission} from '../shared/settingsEditModel';

export function SelectionSettingsMenu({settings,onSettings,onClose,loadError,onReload,loading}){
  const [saving,setSaving]=useState(false),[error,setError]=useState(''),[advanced,setAdvanced]=useState(false),[message,setMessage]=useState('');
  const pending=useRef(false);
  async function save(patch){
    if(pending.current)return;pending.current=true;setSaving(true);setError('');setMessage('');
    try{const actual=await api('/settings',json(settingsEditSubmission(settings,{...settings,...patch},Object.keys(patch)),'PUT'));onSettings(actual);setMessage(patch.translation_provider?tr('默认翻译来源已保存')+' · '+tr(actual.translation_engines?.[actual.translation_provider]?.name||actual.translation_provider):tr('已保存'));}
    catch(e){setError(e.message);}finally{pending.current=false;setSaving(false);}
  }
  function keys(e){
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();onClose();return;}
    if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;
    const items=[...e.currentTarget.querySelectorAll('[role="menuitemradio"]:not(:disabled),[role="menuitem"]')];
    if(!items.length)return;e.preventDefault();e.stopPropagation();const i=items.indexOf(document.activeElement);
    const next=e.key==='Home'?0:e.key==='End'?items.length-1:i<0?(e.key==='ArrowDown'?0:items.length-1):(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length;items[next].focus();
  }
  return <div role="menu" aria-label={tr('翻译设置')} onKeyDown={keys} aria-busy={saving}>
    <strong>{tr('默认翻译来源')}</strong>
    {!settings?<><p role={loadError?'alert':'status'}>{loadError||tr('正在读取设置…')}</p>{loadError&&<button type="button" className="btn small" disabled={loading} onClick={onReload}>{tr('重试')}</button>}</>:Object.entries(settings.translation_engines||{}).filter(([id,source])=>!source.dictionary&&(advanced||['microsoft','model','deepl',settings.translation_provider].includes(id))).map(([id,source])=><button key={id} role="menuitemradio" aria-checked={settings.translation_provider===id} disabled={saving||source.available===false} title={source.disabled_reason||source.name} onClick={()=>{if(id!==settings.translation_provider)save({translation_provider:id});}}><span>{settings.translation_provider===id?'✓ ':''}{tr(source.name)} · {tr(source.remote===false?'本机':'联网')}</span>{source.disabled_reason&&<small>{tr(source.disabled_reason)}</small>}</button>)}
    <button role="menuitem" disabled={saving} onClick={()=>setAdvanced(v=>!v)}>{tr(advanced?'收起更多来源':'更多翻译来源')}</button>
    <strong>{tr('长选区行为')}</strong>{[['translate','打开翻译卡片'],['toolbar','仅显示操作浮条']].map(([id,label])=><button key={id} role="menuitemradio" aria-checked={settings?.selection_action===id} disabled={saving||!settings} onClick={()=>{if(id!==settings.selection_action)save({selection_action:id});}}>{settings?.selection_action===id?'✓ ':''}{tr(label)}</button>)}
    <a role="menuitem" href="/?view=settings&section=translation" target="_blank" rel="noopener noreferrer">{tr('管理翻译服务…')}</a>
    {saving&&<p role="status">{tr('保存中…')}</p>}{error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
  </div>;
}
