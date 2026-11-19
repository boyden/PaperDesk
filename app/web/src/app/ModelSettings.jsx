// AI 模型 page (PD-GEN-009): only the model connection and the local-model help. The form and its
// save are the former "AI 与翻译" form, unchanged; it only reports whether it holds unsaved edits.
import React,{useState,useEffect,useLayoutEffect,useRef} from 'react';
import {Check,Sparkles,LoaderCircle,ShieldCheck} from 'lucide-react';
import {tr} from '../shared/i18n';
import {settingsEditSubmission} from '../shared/settingsEditModel';
import {api,json} from '../shared/ui';
import {draftDirty} from '../shared/settingsPagesModel';

export const MODEL_FIELDS=['provider','base_url','model','context_chars'];

export function ModelSettings({notify,onRegisterDraft,initial=null}){
  // `initial` only seeds the form (used by render tests); the page itself always loads from the server.
  const [s,setS]=useState(initial),[saving,setSaving]=useState(false),baseline=useRef(initial),latest=useRef({dirty:false,save:async()=>true});
  useEffect(()=>{if(initial)return;api('/settings').then(value=>{baseline.current=value;setS(value);}).catch(e=>notify(e.message));},[]);
  async function save(){
    if(saving||!s)return false;
    setSaving(true);
    try{const actual=await api('/settings',json(settingsEditSubmission(baseline.current,s,MODEL_FIELDS),'PUT'));baseline.current=actual;setS(actual);notify(tr("模型设置已保存"));return true;}
    catch(e){notify(e.message);return false;}
    finally{setSaving(false);}
  }
  latest.current={dirty:!!s&&draftDirty(settingsEditSubmission(baseline.current,s,MODEL_FIELDS)),save};
  useLayoutEffect(()=>{onRegisterDraft?.('model',{dirty:()=>latest.current.dirty,save:()=>latest.current.save()});return()=>onRegisterDraft?.('model',null);},[onRegisterDraft]);
  if(!s)return <div className="loading"><LoaderCircle className="spin"/>{tr(" 加载设置")}</div>;
  const set=(k,v)=>setS({...s,[k]:v});
  return <>
    <section className="settings-card"><div className="section-heading"><Sparkles size={20}/><div><h3>{tr("AI 模型")}</h3><p>{tr("阅读、笔记和文献管理无需模型即可使用。")}</p></div></div>
      <form onSubmit={e=>{e.preventDefault();save();}}>
        <label className="field">{tr("模型服务")}<select value={s.provider} onChange={e=>{const local=e.target.value==='ollama';setS({...s,provider:e.target.value,base_url:local?'http://127.0.0.1:11434/v1':s.provider==='ollama'?'':s.base_url,model:local?'qwen3-vl:4b':''});}}><option value="ollama">{tr("Ollama · 本地模型")}</option><option value="compatible">{tr("OpenAI 兼容服务")}</option></select></label>
        <label className="field">{tr("API 地址")}<input required value={s.base_url} onChange={e=>set('base_url',e.target.value)} placeholder={tr("https://你的模型服务/v1")}/></label>
        <div className="form-row"><label className="field">{tr("模型名称")}<input required value={s.model} onChange={e=>set('model',e.target.value)}/></label><label className="field">{tr("上下文上限（字符）")}<input type="number" min="4000" max="200000" value={s.context_chars} onChange={e=>set('context_chars',Number(e.target.value))}/></label></div>
        <label className="field">{tr("API 密钥")}<input type="password" autoComplete="off" value={s.api_key||''} onChange={e=>set('api_key',e.target.value)} placeholder={s.has_key?tr("已保存密钥；留空保留现有密钥"):tr("本地 Ollama 通常不需要密钥")}/></label>
        {s.has_key&&<label className="checkbox"><input type="checkbox" checked={s.clear_key||false} onChange={e=>set('clear_key',e.target.checked)}/>{tr(" 清除已保存的密钥")}</label>}
        <div className="info-box"><ShieldCheck size={19}/><p>{tr("整页、全文翻译和 AI 提问使用远程服务时，会展示完整请求，由你点击 ")}<strong>Send</strong>{tr(" 确认。密钥仅保存在本机后端配置中。")}</p></div>
        <button className="btn primary" disabled={saving}>{saving?<LoaderCircle className="spin" size={16}/>:<Check size={16}/>}{tr("保存模型设置")}</button>
      </form></section>
    <section className="settings-card setup-guide"><h3>{tr("第一次使用本地 AI？")}</h3><ol><li>{tr("安装并启动 Ollama。")}</li><li>{tr("在终端运行 ")}<code>ollama pull qwen3-vl:4b</code>{tr("，或选择适合你电脑的模型。")}</li><li>{tr("将模型名称填入上方设置。")}</li></ol><p className="fineprint">{tr("首次下载模型需要网络和磁盘空间。模型未启动时，网站会明确提示连接失败。")}</p></section>
  </>;
}
