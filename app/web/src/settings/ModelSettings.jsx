// AI 模型 page (PD-GEN-009): only the model connection and the local-model help. It saves only MODEL_FIELDS
// and reports whether it holds unsaved edits. PD-NET-004: address and context limit sit under "高级".
// PD-NET-003: the services come from the backend (`model_services`); each keeps its own address, model and key.
import React,{useState,useEffect,useLayoutEffect,useRef} from 'react';
import {Sparkles,LoaderCircle,ShieldCheck} from 'lucide-react';
import {tr} from '../shared/i18n';
import {settingsEditSubmission} from '../shared/settingsEditModel';
import {api,json} from '../shared/ui';
import {draftDirty} from './settingsPagesModel';
import {SettingsAdvanced} from './SettingsAdvanced';

export const MODEL_FIELDS=['provider','base_url','model','context_chars'];
const OLLAMA_URL='http://127.0.0.1:11434/v1',DEFAULT_CONTEXT=24000;

/** PD-NET-003: the draft after choosing service `id`. The service keeps its own stored address, model and key
 *  state (the saved selection from `baseline`, any other from `model_profiles`), else its preset; a typed key or
 *  clear request belongs to the service it was typed for and is dropped. */
export function modelServiceDraft(baseline,draft,id){
  const preset=draft.model_services?.[id]||{};
  const stored=id===baseline.provider?{base_url:baseline.base_url,model:baseline.model,has_key:baseline.has_key}:draft.model_profiles?.[id];
  return {...draft,provider:id,base_url:stored?.base_url||preset.url||'',model:stored?.model||preset.model||'',has_key:!!stored?.has_key,api_key:'',clear_key:false};
}
/** The key field is shown for every service that uses one, and for any service that already holds a saved key. */
export const modelKeyShown=s=>s.provider!=='ollama'||!!s.has_key;
/** PD-NET-004: what the "高级" disclosure must not hide. Empty address or an out-of-range limit opens it;
 *  a compatible service's address, a non-default Ollama address or a changed limit is shown while collapsed.
 *  A fixed official address (DeepSeek) is a preset, not a custom value. */
export function modelAdvanced(s){
  const context=Number(s.context_chars),url=String(s.base_url||'').trim(),custom=[],service=s.model_services?.[s.provider];
  if(url&&!service?.fixed_url&&(s.provider!=='ollama'||url!==OLLAMA_URL))custom.push([tr('API 地址'),s.base_url]);
  if(context!==DEFAULT_CONTEXT)custom.push([tr('上下文上限（字符）'),s.context_chars]);
  return {attention:!url||!Number.isFinite(context)||context<4000||context>200000,custom};
}
/** The one next step shown under the model; empty when nothing needs doing (PD-GEN-009). */
export function modelNextStep(s){
  if(!String(s.base_url||'').trim())return tr('下一步：在“高级”中填写模型服务的 API 地址。');
  if(s.provider==='ollama')return tr('下一步：确认 Ollama 已运行并已下载此模型，见下方“第一次使用本地 AI？”。');
  if(!s.has_key&&!String(s.api_key||'').trim())return tr('下一步：填写 API 密钥后保存。');
  if(s.clear_key)return tr('保存后将清除此服务已保存的密钥。');
  return '';
}

export function ModelSettings({notify,onRegisterDraft,initial=null}){
  // `initial` only seeds the form (used by render tests); the page itself always loads from the server.
  const [s,setS]=useState(initial),[saving,setSaving]=useState(false),[advancedOpen,setAdvancedOpen]=useState(false),baseline=useRef(initial),latest=useRef({dirty:false,save:async()=>true});
  useEffect(()=>{if(initial)return;api('/settings').then(value=>{baseline.current=value;setS(value);}).catch(e=>notify(e.message));},[]);
  async function save(){
    if(saving||!s)return false;
    setSaving(true);
    try{const actual=await api('/settings',json(settingsEditSubmission(baseline.current,s,MODEL_FIELDS),'PUT'));baseline.current=actual;setS(actual);notify(tr("模型设置已保存"));return true;}
    catch(e){setAdvancedOpen(true);notify(e.message);return false;}
    finally{setSaving(false);}
  }
  latest.current={dirty:!!s&&draftDirty(settingsEditSubmission(baseline.current,s,MODEL_FIELDS)),save};
  useLayoutEffect(()=>{onRegisterDraft?.('model',{dirty:()=>latest.current.dirty,save:()=>latest.current.save()});return()=>onRegisterDraft?.('model',null);},[onRegisterDraft]);
  if(!s)return <div className="loading"><LoaderCircle className="spin"/>{tr(" 加载设置")}</div>;
  const set=(k,v)=>setS({...s,[k]:v}),advanced=modelAdvanced(s),services=s.model_services||{},service=services[s.provider]||{};
  const keyState=s.has_key?tr('已保存 API 密钥'):tr('尚未保存 API 密钥');
  return <>
    <section className="settings-card"><div className="section-heading"><Sparkles size={20}/><div><h3>{tr("AI 模型")}</h3><p>{tr("阅读、笔记和文献管理无需模型即可使用。")}</p></div></div>
      <form onSubmit={e=>{e.preventDefault();save();}} onInvalidCapture={()=>setAdvancedOpen(true)}>
        <label className="field">{tr("模型服务")}<select value={s.provider} onChange={e=>setS(modelServiceDraft(baseline.current,s,e.target.value))}>{Object.entries(services).map(([id,value])=><option key={id} value={id}>{tr(value.name)}</option>)}{!services[s.provider]&&<option value={s.provider}>{s.provider}</option>}</select></label>
        {service.fixed_url&&<p className="settings-next">{tr("远程服务，按 API 用量计费；使用官方接口地址，仅接入文本能力。")}</p>}
        <label className="field">{tr("模型名称")}<input required value={s.model} list={service.models?'model-service-models':undefined} onChange={e=>set('model',e.target.value)}/></label>
        {service.models&&<datalist id="model-service-models">{service.models.map(name=><option key={name} value={name}/>)}</datalist>}
        {modelKeyShown(s)&&<>
          <label className="field">{tr("API 密钥")}<input type="password" autoComplete="off" value={s.api_key||''} onChange={e=>set('api_key',e.target.value)} placeholder={s.has_key?tr("留空保留现有密钥"):s.provider==='ollama'?tr("本地 Ollama 通常不需要密钥"):tr("粘贴 API 密钥")}/></label>
          <p className="settings-key-state" data-configured={s.has_key?'true':'false'}>{keyState}</p>
          {s.has_key&&<label className="checkbox"><input type="checkbox" checked={s.clear_key||false} onChange={e=>set('clear_key',e.target.checked)}/>{tr(" 清除已保存的密钥")}</label>}
        </>}
        {modelNextStep(s)&&<p className="settings-next">{modelNextStep(s)}</p>}
        <SettingsAdvanced open={advancedOpen} attention={advanced.attention} custom={advanced.custom} onToggle={setAdvancedOpen}>
          <label className="field">{tr("API 地址")}<input required value={s.base_url} readOnly={!!service.fixed_url} onChange={e=>set('base_url',e.target.value)} placeholder={tr("https://你的模型服务/v1")}/></label>
          <label className="field">{tr("上下文上限（字符）")}<input type="number" min="4000" max="200000" value={s.context_chars} onChange={e=>set('context_chars',Number(e.target.value))}/></label>
        </SettingsAdvanced>
        <div className="info-box"><ShieldCheck size={19}/><p>{tr("整页、全文翻译和 AI 提问使用远程服务时，会展示完整请求，由你点击 ")}<strong>Send</strong>{tr(" 确认。密钥仅保存在本机后端配置中。")}</p></div>
        <button className="btn primary" disabled={saving}>{saving&&<LoaderCircle size={16} className="spin"/>}{tr('保存')}</button>
      </form></section>
    {/* Local-model install steps are on demand (PD-GEN-009 r6, HOF-20261120-015); the next step above points here. */}
    <details className="settings-card setup-guide settings-help"><summary>{tr("第一次使用本地 AI？")}</summary><ol><li>{tr("安装并启动 Ollama。")}</li><li>{tr("在终端运行 ")}<code>ollama pull qwen3-vl:4b</code>{tr("，或选择适合你电脑的模型。")}</li><li>{tr("将模型名称填入上方设置。")}</li></ol><p className="fineprint">{tr("首次下载模型需要网络和磁盘空间。模型未启动时，网站会明确提示连接失败。")}</p></details>
  </>;
}
