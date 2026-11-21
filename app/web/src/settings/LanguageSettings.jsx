// The only interface-language control (PD-GEN-002): settings > General. It saves immediately and
// independently; it never submits other unsaved settings or changes the translation target.
import React,{useId,useState} from 'react';
import {Globe} from 'lucide-react';
import {tr,setLanguage,useLanguage} from '../shared/i18n';

export function GeneralSettings(){
  const language=useLanguage(),id=useId(),[notice,setNotice]=useState('');
  function choose(value){const result=setLanguage(value);setNotice(result.stored?'':'本次已切换；浏览器未允许保存，下次打开可能恢复默认语言。');}
  return <section className="settings-card settings-general" aria-labelledby={id}>
    <div className="section-heading"><Globe size={20}/><div><h3 id={id}>{tr('通用')}</h3></div></div>
    <label className="field">{tr('界面语言')}<select value={language} onChange={event=>choose(event.target.value)}><option value="en">English</option><option value="zh">简体中文</option></select></label>
    {notice&&<p className="fineprint" role="status">{tr(notice)}</p>}
  </section>;
}
