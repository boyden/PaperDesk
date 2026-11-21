// PD-NET-004: technical fields sit behind an on-demand "高级" disclosure and stay editable. A field that
// needs attention (empty required value, out-of-range number) keeps the disclosure open; a non-default
// custom value stays visible in the collapsed summary, so nothing configured is hidden silently.
import React,{useEffect} from 'react';
import {tr} from '../shared/i18n';

/** `attention`: forced open. `custom`: [[label, value]] shown in the summary while collapsed. */
export function SettingsAdvanced({open,attention=false,custom=[],onToggle,children}){
  const shown=open||attention;
  // Latch open once attention was needed, so fixing the field while typing does not collapse it under the cursor.
  useEffect(()=>{if(attention&&!open)onToggle(true);},[attention,open]);
  return <details className="settings-advanced" open={shown} onToggle={e=>onToggle(e.currentTarget.open)}>
    <summary onClick={e=>{if(attention)e.preventDefault();}}>{tr('高级')}
      {!shown&&custom.length>0&&<span className="settings-advanced-custom">{custom.map(([label,value])=><span key={label}>{label} <code>{String(value)}</code></span>)}</span>}
    </summary>
    {children}
  </details>;
}
