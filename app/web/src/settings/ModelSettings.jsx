// AI 模型 page (PD-GEN-009): only the model connection and the local-model help. It saves only MODEL_FIELDS
// and reports whether it holds unsaved edits. PD-NET-004: the address sits under "高级". PD-AI-001 (HOF-20261121-009):
// no character limit; a model without a trusted window preset asks for its window in tokens.
// HOF-20261122-003: the 对话上下文 card holds the per-browser "send recent conversation" preference (AiContextSettings).
// PD-NET-003: the services come from the backend (`model_services`: DeepSeek, OpenAI, Claude, Ollama, 其他服务); each
// keeps its own address, model and key; a cloud service shows its official address as a preset and a model select.
import React,{useState,useEffect,useLayoutEffect,useRef} from 'react';
import {LoaderCircle} from 'lucide-react';
import {tr} from '../shared/i18n';
import {settingsEditSubmission} from '../shared/settingsEditModel';
import {api,json} from '../shared/ui';
import {draftDirty} from './settingsPagesModel';
import {SettingsAdvanced} from './SettingsAdvanced';
import {readIncludeHistory,saveIncludeHistory} from '../shared/aiHistoryPreference.js';

export const MODEL_FIELDS=['provider','base_url','model','context_window'];
const OLLAMA_URL='http://127.0.0.1:11434/v1';

/** PD-NET-003: the draft after choosing service `id`. The service keeps its own stored address, model and key
 *  state (the saved selection from `baseline`, any other from `model_profiles`), else its preset; a typed key or
 *  clear request belongs to the service it was typed for and is dropped. */
export function modelServiceDraft(baseline,draft,id){
  const preset=draft.model_services?.[id]||{};
  const stored=id===baseline.provider?{base_url:baseline.base_url,model:baseline.model,has_key:baseline.has_key,context_window:baseline.context_window}:draft.model_profiles?.[id];
  return {...draft,provider:id,base_url:stored?.base_url||preset.url||'',model:stored?.model||preset.model||'',context_window:id===baseline.provider?baseline.context_window:(stored?.context_window||0),has_key:!!stored?.has_key,api_key:'',clear_key:false};
}
/** HOF-20261121-012 r2/r3: a cloud service offers its connected models; a saved model outside the list stays selectable. */
export function modelOptions(service,model){
  const list=service?.models||[],saved=String(model||'').trim();
  return saved&&!list.includes(saved)?[saved,...list]:list;
}
/** One line per model: its short name and the exact model id (e.g. "Claude Opus 5.5 · claude-opus-5-5"). */
export function modelOptionLabel(service,model){
  const name=service?.names?.[model];
  return name?name+' · '+model:model;
}
/** The key field is shown for every service that uses one, and for any service that already holds a saved key. */
export const modelKeyShown=s=>s.provider!=='ollama'||!!s.has_key;
/** PD-NET-004: what the "高级" disclosure must not hide. An empty address opens it; a compatible service's
 *  address or a non-default Ollama address is shown while collapsed. A fixed official address (DeepSeek) is a preset. */
export function modelAdvanced(s){
  const url=String(s.base_url||'').trim(),custom=[],service=s.model_services?.[s.provider];
  if(url&&!service?.fixed_url&&(s.provider!=='ollama'||url!==OLLAMA_URL))custom.push([tr('API 地址'),s.base_url]);
  return {attention:!url,custom};
}
/** PD-AI-001: the selected model's trusted window preset ({tokens,source}) or null when the user must enter one. */
export function modelWindowPreset(s){
  const service=s.model_services?.[s.provider],tokens=service?.windows?.[String(s.model||'').trim()];
  return tokens?{tokens,source:service.window_source||''}:null;
}
const windowValid=value=>Number.isInteger(value)&&value>=2048&&value<=10000000;
/** HOF-20261121-009: the window the local Ollama server reported for this saved address and model, or null. The
 *  backend asks Ollama (/api/show, model name only) when the page loads; a draft of another model shows nothing. */
export function detectedWindow(s,status){
  return status?.source==='ollama'&&status.tokens&&status.provider===s.provider&&status.model===String(s.model||'').trim()&&status.base_url===s.base_url?status:null;
}
/** The one next step shown under the model; empty when nothing needs doing (PD-GEN-009). */
export function modelNextStep(s,status=null){
  if(!String(s.base_url||'').trim())return tr('下一步：在“高级”中填写模型服务的 API 地址。');
  if(!modelWindowPreset(s)&&!windowValid(Number(s.context_window))&&!detectedWindow(s,status))return tr('下一步：填写此模型的模型窗口（token）后保存。');
  if(s.provider==='ollama')return tr('下一步：确认 Ollama 已运行并已下载此模型，见下方“第一次使用本地 AI？”。');
  if(!s.has_key&&!String(s.api_key||'').trim())return tr('下一步：填写 API 密钥后保存。');
  if(s.clear_key)return tr('保存后将清除此服务已保存的密钥。');
  return '';
}

/** HOF-20261122-003 (PD-AI-001 对话上下文): whether questions send the paper's recent conversation. The same per-browser
 *  preference the reader reads at each send (shared/aiHistoryPreference.js): unset is on, a saved choice is kept; a
 *  change applies at once and is not part of the model form's Save. Also says what automatic compaction costs. */
/** PD-AI-001 自定义指令: the user's standing instructions for the reading assistant, appended after its default system
 *  prompt on every question (saved with the settings, at most 2000 characters; empty adds nothing). */
export const AI_INSTRUCTIONS_MAX=2000;
export function AiInstructionsSettings({notify}){
  const [saved,setSaved]=useState(null),[draft,setDraft]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
  useEffect(()=>{let live=true;api('/settings').then(s=>{if(!live)return;const value=s.ai_instructions||'';setSaved(value);setDraft(value);}).catch(e=>live&&setError(e.message||tr('读取设置失败')));return()=>{live=false;};},[]);
  const dirty=saved!==null&&draft.trim()!==saved;
  async function save(){
    if(!dirty||busy)return;setBusy(true);setError('');
    try{const s=await api('/settings',json({ai_instructions:draft,expected_fields:{ai_instructions:saved}},'PUT'));const value=s.ai_instructions||'';setSaved(value);setDraft(value);notify?.(tr('自定义指令已保存'));}
    catch(e){setError(e.message||tr('保存失败'));}
    finally{setBusy(false);}
  }
  return <section className="settings-card settings-ai-instructions"><div className="section-heading"><div><h3>{tr('自定义指令')}</h3></div></div>
    <label className="field settings-ai-instructions-field">
      <textarea value={draft} maxLength={AI_INSTRUCTIONS_MAX} rows={3} disabled={saved===null} aria-label={tr('自定义指令')} placeholder={tr('例如：我的方向是计算病理；回答简短，跳过基础概念。')} onChange={e=>setDraft(e.target.value)}/>
    </label>
    <p className="fineprint settings-ai-instructions-note"><span>{tr('附加在 AI 阅读助手的默认说明之后，用于所有论文；不改变引用页码、资料不当作指令等规则。')}</span><span className="settings-ai-instructions-count">{draft.length}/{AI_INSTRUCTIONS_MAX}</span></p>
    {error&&<p className="fineprint text-danger" role="alert">{error}</p>}
    <button type="button" className="btn primary" disabled={!dirty||busy} onClick={save}>{busy&&<LoaderCircle size={16} className="spin"/>}{busy?tr('保存中…'):tr('保存')}</button>
  </section>;
}

export function AiContextSettings({notify,storage=globalThis.localStorage}){
  const [on,setOn]=useState(()=>readIncludeHistory(storage));
  function change(next){
    if(!saveIncludeHistory(storage,next)){notify?.(tr('浏览器不允许保存此设置'));return;}
    setOn(next);notify?.(next?tr('之后的提问会附带最近的对话'):tr('之后的提问不再附带此前的对话'));
  }
  return <section className="settings-card settings-ai-context"><div className="section-heading"><div><h3>{tr('对话上下文')}</h3></div></div>
    <label className="checkbox"><input type="checkbox" checked={on} onChange={e=>change(e.target.checked)}/>{tr(' 提问时附带本篇最近的对话（最多 6 条）')}</label>
    <p className="fineprint">{tr('只保存在当前浏览器，立即生效；关闭后只发送论文内容和本次问题。')}</p>
    <p className="fineprint">{tr('内容超过模型窗口约 90% 时自动压缩：先由当前模型摘要较早的对话，仍放不下时把论文分段摘要后再回答。每段多 1 次请求（每个问题最多 16 次整理请求加 1 次回答），远程服务按用量计费；摘要可能遗漏细节，回答会注明。')}</p>
  </section>;
}

export function ModelSettings({notify,onRegisterDraft,initial=null,initialWindow=null}){
  // `initial`/`initialWindow` only seed the form (used by render tests); the page itself always loads from the server.
  const [s,setS]=useState(initial),[saving,setSaving]=useState(false),[advancedOpen,setAdvancedOpen]=useState(false),[windowStatus,setWindowStatus]=useState(initialWindow),baseline=useRef(initial),latest=useRef({dirty:false,save:async()=>true});
  // The saved model's window and its source; for local Ollama the backend reads it from the local server.
  const loadWindow=value=>{if(!modelWindowPreset(value))api('/ai/model-window').then(setWindowStatus).catch(()=>setWindowStatus(null));};
  useEffect(()=>{if(initial)return;api('/settings').then(value=>{baseline.current=value;setS(value);loadWindow(value);}).catch(e=>notify(e.message));},[]);
  async function save(){
    if(saving||!s)return false;
    setSaving(true);
    try{const actual=await api('/settings',json(settingsEditSubmission(baseline.current,s,MODEL_FIELDS),'PUT'));baseline.current=actual;setS(actual);loadWindow(actual);notify(tr("模型设置已保存"));return true;}
    catch(e){setAdvancedOpen(true);notify(e.message);return false;}
    finally{setSaving(false);}
  }
  latest.current={dirty:!!s&&draftDirty(settingsEditSubmission(baseline.current,s,MODEL_FIELDS)),save};
  useLayoutEffect(()=>{onRegisterDraft?.('model',{dirty:()=>latest.current.dirty,save:()=>latest.current.save()});return()=>onRegisterDraft?.('model',null);},[onRegisterDraft]);
  if(!s)return <div className="loading"><LoaderCircle className="spin"/>{tr(" 加载设置")}</div>;
  const set=(k,v)=>setS({...s,[k]:v}),advanced=modelAdvanced(s),services=s.model_services||{},service=services[s.provider]||{},windowPreset=modelWindowPreset(s),detected=detectedWindow(s,windowStatus);
  const keyState=s.has_key?tr('已保存 API 密钥'):tr('尚未保存 API 密钥');
  return <>
    <section className="settings-card"><div className="section-heading"><div><h3>{tr("AI 模型")}</h3></div></div>
      <form onSubmit={e=>{e.preventDefault();save();}} onInvalidCapture={()=>setAdvancedOpen(true)}>
        <label className="field">{tr("模型服务")}<select value={s.provider} onChange={e=>setS(modelServiceDraft(baseline.current,s,e.target.value))}>{Object.entries(services).map(([id,value])=><option key={id} value={id}>{tr(value.name)}</option>)}{!services[s.provider]&&<option value={s.provider}>{s.provider}</option>}</select></label>
        {service.fixed_url&&<p className="settings-next">{service.text_only?tr("远程服务，按 API 用量计费；使用官方接口地址，仅接入文本能力。"):tr("远程服务，按 API 用量计费；使用官方接口地址。")}</p>}
        {service.models?<label className="field">{tr("模型")}<select value={s.model} onChange={e=>set('model',e.target.value)}>{modelOptions(service,s.model).map(name=><option key={name} value={name}>{modelOptionLabel(service,name)}</option>)}</select></label>
          :<label className="field">{tr("模型名称")}<input required value={s.model} onChange={e=>set('model',e.target.value)}/></label>}
        {modelKeyShown(s)&&<>
          <label className="field">{tr("API 密钥")}<input type="password" autoComplete="off" value={s.api_key||''} onChange={e=>set('api_key',e.target.value)} placeholder={s.has_key?tr("留空保留现有密钥"):s.provider==='ollama'?tr("本地 Ollama 通常不需要密钥"):tr("粘贴 API 密钥")}/></label>
          <p className="settings-key-state" data-configured={s.has_key?'true':'false'}>{keyState}</p>
          {s.has_key&&<label className="checkbox"><input type="checkbox" checked={s.clear_key||false} onChange={e=>set('clear_key',e.target.checked)}/>{tr(" 清除已保存的密钥")}</label>}
        </>}
        {windowPreset?<p className="fineprint settings-model-window">{tr`模型窗口：${windowPreset.tokens.toLocaleString('en-US')} token（${tr(windowPreset.source)}）`}</p>
          :<>{detected&&<p className="fineprint settings-model-window">{tr`模型窗口：${detected.tokens.toLocaleString('en-US')} token（${tr(detected.label)}）`}</p>}
            <label className="field">{detected?tr("模型窗口（token，可选覆盖）"):tr("模型窗口（token）")}<input type="number" min="2048" max="10000000" step="1" value={s.context_window||''} placeholder={detected?tr("留空使用检测到的窗口"):undefined} onChange={e=>set('context_window',e.target.value===''?0:Number(e.target.value))} aria-describedby="model-window-help"/><span id="model-window-help" className="fineprint">{detected?tr("提问时向 Ollama 明确设置所需上下文（num_ctx），不超过此窗口；填写后以填写值为准。"):tr("此模型没有可信的窗口预设，请填写服务实际可用的上下文 token 数；提问时按它估算能否发送全文。")}</span></label></>}
        {modelNextStep(s,windowStatus)&&<p className="settings-next">{modelNextStep(s,windowStatus)}</p>}
        <SettingsAdvanced open={advancedOpen} attention={advanced.attention} custom={advanced.custom} onToggle={setAdvancedOpen}>
          <label className="field">{tr("API 地址")}<input required value={s.base_url} readOnly={!!service.fixed_url} onChange={e=>set('base_url',e.target.value)} placeholder={tr("https://你的模型服务/v1")}/></label>
        </SettingsAdvanced>
        {/* QA A26: the privacy note is one line of small text; the next step and the key state above stay. */}
        <p className="fineprint settings-model-privacy">{tr("AI 提问点发送或按 Enter 即发出，远程服务按用量计费；密钥只保存在本机。")}</p>
        <p className="fineprint settings-model-privacy">{tr("联网搜索（DeepSeek、Claude）会使回答更慢；Claude 的搜索按次计费，DeepSeek 只按模型用量计费。")}</p>
        <button className="btn primary" disabled={saving}>{saving&&<LoaderCircle size={16} className="spin"/>}{tr('保存')}</button>
      </form></section>
    <AiContextSettings notify={notify}/>
    <AiInstructionsSettings notify={notify}/>
    {/* Local-model install steps are on demand (PD-GEN-009 r6, HOF-20261120-015); the next step above points here. */}
    <details className="settings-card setup-guide settings-help"><summary>{tr("第一次使用本地 AI？")}</summary><ol><li>{tr("安装并启动 Ollama。")}</li><li>{tr("在终端运行 ")}<code>ollama pull qwen3-vl:4b</code>{tr("，或选择适合你电脑的模型。")}</li><li>{tr("将模型名称填入上方设置。")}</li></ol><p className="fineprint">{tr("首次下载模型需要网络和磁盘空间。模型未启动时，网站会明确提示连接失败。")}</p></details>
  </>;
}
