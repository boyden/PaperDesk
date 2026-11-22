// AI 模型 page (PD-GEN-009): only the model connection and the local-model help. It saves only MODEL_FIELDS
// and reports whether it holds unsaved edits. PD-NET-004: the address sits under "高级". PD-AI-001 (HOF-20261121-009):
// no character limit; a model without a trusted window preset asks for its window in tokens.
// HOF-20261122-009 (PD-NET-003 模型设置精简): one form, one Save. The basic area is service, model, API key, the
// per-browser "send recent conversation" preference (HOF-20261122-003) and the custom instructions; the address, model
// ID and window sit under "高级"; billing is one line with details on demand.
// PD-NET-003: the services come from the backend (`model_services`: DeepSeek, OpenAI, Claude, Ollama, 其他服务); each
// keeps its own address, model and key; a cloud service shows its official address as a preset and a model select.
// PD-NET-003 推理强度 (HOF-20261122-018/019): a "推理强度" select next to the model lists the levels that model documents
// plus "服务默认" (nothing sent); it is saved with the one Save as the global default. A first pick of a service starts at
// its preset level; a stored service keeps its own. HOF-20261122-017: the model select always lists every offered model
// (never filtered by the current value), "自定义模型 ID…" switches to a free text field (no browser history list), and
// "刷新模型列表" asks the provider's list only on click, with the saved key, merging account models after the presets.
import React,{useState,useEffect,useLayoutEffect,useRef} from 'react';
import {LoaderCircle,RefreshCw} from 'lucide-react';
import {tr} from '../shared/i18n';
import {effortLabel} from '../shared/modelEffort.js';
import {settingsEditSubmission} from '../shared/settingsEditModel';
import {api,json} from '../shared/ui';
import {draftDirty} from './settingsPagesModel';
import {SettingsAdvanced} from './SettingsAdvanced';
import {readIncludeHistory,saveIncludeHistory} from '../shared/aiHistoryPreference.js';

export const MODEL_FIELDS=['provider','base_url','model','context_window','reasoning_effort'];
const OLLAMA_URL='http://127.0.0.1:11434/v1';

/** PD-NET-003: the draft after choosing service `id`. The service keeps its own stored address, model and key
 *  state (the saved selection from `baseline`, any other from `model_profiles`), else its preset; a typed key or
 *  clear request belongs to the service it was typed for and is dropped. */
export function modelServiceDraft(baseline,draft,id){
  const preset=draft.model_services?.[id]||{};
  const stored=id===baseline.provider?{base_url:baseline.base_url,model:baseline.model,has_key:baseline.has_key,context_window:baseline.context_window}:draft.model_profiles?.[id];
  const model=stored?.model||preset.model||'';
  // The effort: the saved one when returning to the saved service, a stored service's own ('' when it has none), else
  // the preset level of a first pick (PD-NET-003 推理强度与默认).
  const reasoning_effort=id===baseline.provider?baseline.reasoning_effort:stored?(stored.reasoning_effort||''):presetEffort(preset,model);
  return {...draft,provider:id,base_url:stored?.base_url||preset.url||'',model,context_window:id===baseline.provider?baseline.context_window:(stored?.context_window||0),reasoning_effort,has_key:!!stored?.has_key,api_key:'',clear_key:false};
}
/** PD-NET-003 推理强度: the levels a model of this service documents ([] = no control: nothing shown or sent). */
export function modelEfforts(service,model){
  return service?.efforts?.[String(model||'').trim()]||[];
}
/** The level a first pick of the service starts with for `model`, '' (service default) when the model lacks it. */
export function presetEffort(service,model){
  return service?.effort&&modelEfforts(service,model).includes(service.effort)?service.effort:'';
}
/** The draft after choosing another model of the same service: a level the new model does not document goes back to
 *  the service default rather than being sent unsupported. */
export function modelDraft(s,model){
  const service=s.model_services?.[s.provider],effort=s.reasoning_effort||'';
  return {...s,model,reasoning_effort:!effort||modelEfforts(service,model).includes(effort)?s.reasoning_effort:''};
}
/** The options of the effort select: "服务默认" (''), the model's levels, and an unknown saved value kept as is. */
export function effortOptions(service,model,current=''){
  const list=['',...modelEfforts(service,model)];
  return current&&!list.includes(current)?[...list,current]:list;
}
/** HOF-20261122-017: the model select's groups. `presets` are the service's offered models (a saved model outside them
 *  first); `account` are the models a refresh found that are not presets. `missing` are presets a refresh did not find
 *  in the account. Never filtered by the current value. */
export function modelGroups(service,model,refreshed=null){
  const presets=modelOptions(service,model),found=refreshed?.models||[];
  const account=found.filter(m=>!m.preset&&!presets.includes(m.id)).map(m=>m.id);
  const missing=refreshed?found.filter(m=>m.preset&&!m.account).map(m=>m.id):[];
  return {presets,account,missing,names:Object.fromEntries(found.filter(m=>!m.preset).map(m=>[m.id,m.name]))};
}
export const CUSTOM_MODEL='\u0000custom';
/** HOF-20261121-012 r2/r3: a cloud service offers its connected models; a saved model outside the list stays selectable. */
export function modelOptions(service,model){
  const list=service?.models||[],saved=String(model||'').trim();
  return saved&&!list.includes(saved)?[saved,...list]:list;
}
/** HOF-20261122-009: one short name per model (e.g. "Claude Opus 5.5"); the exact model id is under "高级". */
export function modelOptionLabel(service,model){
  return service?.names?.[model]||model;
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
  if(!modelWindowPreset(s)&&!windowValid(Number(s.context_window))&&!detectedWindow(s,status))return tr('下一步：在“高级”中填写此模型的模型窗口（token）后保存。');
  if(s.provider==='ollama')return tr('下一步：确认 Ollama 已运行并已下载此模型，见下方“第一次使用本地 AI？”。');
  if(!s.has_key&&!String(s.api_key||'').trim())return tr('下一步：填写 API 密钥后保存。');
  if(s.clear_key)return tr('保存后将清除此服务已保存的密钥。');
  if(s.has_key&&String(s.api_key||'').trim())return tr('保存后将替换此服务已保存的密钥。');
  return '';
}

/** PD-AI-001 自定义指令: the user's standing instructions for the reading assistant, appended after its default system
 *  prompt on every question (a server setting, at most 2000 characters; empty adds nothing). HOF-20261122-009: edited in
 *  the model form under its one Save, collapsed unless it holds unsaved text. */
export const AI_INSTRUCTIONS_MAX=2000;
/** The server fields this page saves: the model connection plus the custom instructions, in one PUT (one transaction). */
export const AI_FORM_FIELDS=[...MODEL_FIELDS,'ai_instructions'];
const instructions=v=>String(v??'').trim();
/** The PUT body for the server part of this page: only user edits, the instructions compared as the server stores them
 *  (trimmed), with the exact values the form displayed (expected_fields) and the settings revision for a key change. */
export function aiSettingsSubmission(baseline,draft){
  const base={...baseline,ai_instructions:instructions(baseline.ai_instructions)};
  const patch=settingsEditSubmission(base,{...draft,ai_instructions:instructions(draft.ai_instructions)},AI_FORM_FIELDS);
  // The backend requires expected_fields on every write: {} when only the key is replaced or cleared.
  if('expected_revision' in patch&&!patch.expected_fields)patch.expected_fields={};
  return patch;
}
const onOff=on=>on?tr('附带最近对话'):tr('不附带对话');
/** HOF-20261122-009: the result line of the one Save, which writes the server settings first and then this browser's
 *  history preference. `server`: 'saved' | 'failed' | 'unchanged'; `history`: the same or 'skipped' (not written
 *  because the server part failed); `error`: the server's message;
 *  `historyActual`: the preference the reader will really use. A server failure stops before the browser is written,
 *  so "browser saved, server not" cannot happen; every failure says what was and was not saved. */
export function aiSaveResult({server,history,error='',historyActual}){
  if(server==='failed')return {ok:false,text:history==='unchanged'?tr`未保存：${error}`:tr`未保存：${error}。对话上下文偏好也未保存，当前仍为：${onOff(historyActual)}。`};
  if(history==='failed')return {ok:false,text:server==='saved'?tr`模型设置已保存；对话上下文偏好未保存（浏览器不允许保存），当前仍为：${onOff(historyActual)}。`:tr`对话上下文偏好未保存（浏览器不允许保存），当前仍为：${onOff(historyActual)}。`};
  return {ok:true,text:tr('AI 设置已保存')};
}

export function ModelSettings({notify,onRegisterDraft,initial=null,initialWindow=null,storage=globalThis.localStorage}){
  // `initial`/`initialWindow` only seed the form (used by render tests); the page itself always loads from the server.
  const [s,setS]=useState(initial),[saving,setSaving]=useState(false),[advancedOpen,setAdvancedOpen]=useState(false),[windowStatus,setWindowStatus]=useState(initialWindow),baseline=useRef(initial),latest=useRef({dirty:false,save:async()=>true});
  // HOF-20261122-003: the per-browser history preference (the reader reads it at each send). Saved value and draft;
  // the draft takes effect only when the one Save stores it.
  const [historySaved,setHistorySaved]=useState(()=>readIncludeHistory(storage)),[history,setHistory]=useState(historySaved);
  const [result,setResult]=useState(null),[instructionsOpen,setInstructionsOpen]=useState(false);
  // HOF-20261122-017: per service, the last refreshed account list ({models}) or its state ({busy}/{error}); in memory only.
  const [lists,setLists]=useState({}),[customModel,setCustomModel]=useState(false);
  // The saved model's window and its source; for local Ollama the backend reads it from the local server.
  const loadWindow=value=>{if(!modelWindowPreset(value))api('/ai/model-window').then(setWindowStatus).catch(()=>setWindowStatus(null));};
  useEffect(()=>{if(initial)return;api('/settings').then(value=>{baseline.current=value;setS(value);loadWindow(value);}).catch(e=>notify(e.message));},[]);
  async function save(){
    if(saving||!s)return false;
    const patch=aiSettingsSubmission(baseline.current,s),historyChanged=history!==historySaved;
    if(!draftDirty(patch)&&!historyChanged)return true;
    setSaving(true);setResult(null);
    let server='unchanged',historyState='unchanged',error='',historyActual=historySaved;
    try{
      if(draftDirty(patch)){
        try{const actual=await api('/settings',json(patch,'PUT'));baseline.current=actual;setS(actual);loadWindow(actual);server='saved';}
        catch(e){server='failed';error=e.message||tr('保存失败');setAdvancedOpen(true);}
      }
      if(historyChanged&&server==='failed')historyState='skipped';
      else if(historyChanged){
        const stored=saveIncludeHistory(storage,history);
        historyActual=readIncludeHistory(storage);
        historyState=stored&&historyActual===history?'saved':'failed';
        setHistorySaved(historyActual);
      }
      const outcome=aiSaveResult({server,history:historyState,error,historyActual});
      // Success is a short notice; a failure stays under the Save button until the next edit.
      if(outcome.ok)notify(outcome.text);else setResult(outcome);
      return outcome.ok;
    }finally{setSaving(false);}
  }
  const dirty=!!s&&(draftDirty(aiSettingsSubmission(baseline.current,s))||history!==historySaved);
  latest.current={dirty,save};
  useLayoutEffect(()=>{onRegisterDraft?.('model',{dirty:()=>latest.current.dirty,save:()=>latest.current.save()});return()=>onRegisterDraft?.('model',null);},[onRegisterDraft]);
  if(!s)return <div className="loading"><LoaderCircle className="spin"/>{tr(" 加载设置")}</div>;
  const edit=next=>{setResult(null);setS(next);},set=(k,v)=>edit({...s,[k]:v});
  // 刷新模型列表: one request with the key saved for this service, only on this click; a failure keeps the list and value.
  async function refreshModels(){
    const provider=s.provider;
    if(!s.has_key){setLists(v=>({...v,[provider]:{...v[provider],busy:false,error:tr('请先填写并保存 API 密钥，再刷新模型列表。')}}));return;}
    setLists(v=>({...v,[provider]:{...v[provider],busy:true,error:''}}));
    try{const data=await api('/ai/models/refresh',json({provider},'POST'));setLists(v=>({...v,[provider]:{models:data.models,count:data.account_count,busy:false,error:''}}));}
    catch(e){setLists(v=>({...v,[provider]:{...v[provider],busy:false,error:e.message||tr('刷新失败')}}));}
  }
  const advanced=modelAdvanced(s),services=s.model_services||{},service=services[s.provider]||{},windowPreset=modelWindowPreset(s),detected=detectedWindow(s,windowStatus),next=modelNextStep(s,windowStatus);
  const instructionsDraft=s.ai_instructions??'',instructionsSaved=instructions(baseline.current?.ai_instructions);
  const instructionsDirty=instructions(instructionsDraft)!==instructionsSaved;
  return <>
    <section className="settings-card"><div className="section-heading"><div><h3>{tr("AI 模型")}</h3></div></div>
      <form onSubmit={e=>{e.preventDefault();save();}} onInvalidCapture={()=>setAdvancedOpen(true)}>
        <label className="field">{tr("模型服务")}<select value={s.provider} onChange={e=>{setCustomModel(false);edit(modelServiceDraft(baseline.current,s,e.target.value));}}>{Object.entries(services).map(([id,value])=><option key={id} value={id}>{tr(value.name)}</option>)}{!services[s.provider]&&<option value={s.provider}>{s.provider}</option>}</select></label>
        {service.models&&!customModel?(()=>{const list=lists[s.provider],groups=modelGroups(service,s.model,list?.models?list:null);
          return <div className="field settings-model-field"><label htmlFor="settings-model-select">{tr("模型")}</label>
            <div className="settings-model-row"><select id="settings-model-select" value={s.model} onChange={e=>e.target.value===CUSTOM_MODEL?setCustomModel(true):edit(modelDraft(s,e.target.value))}>
              <optgroup label={tr('常用模型')}>{groups.presets.map(name=><option key={name} value={name}>{modelOptionLabel(service,name)+(groups.missing.includes(name)?tr('（账户未列出）'):'')}</option>)}</optgroup>
              {groups.account.length>0&&<optgroup label={tr('账户中的其他模型')}>{groups.account.map(name=><option key={name} value={name}>{groups.names[name]&&groups.names[name]!==name?groups.names[name]+' ('+name+')':name}</option>)}</optgroup>}
              <option value={CUSTOM_MODEL}>{tr('自定义模型 ID…')}</option></select>
              {service.list_models&&<button type="button" className="btn small" disabled={!!list?.busy} onClick={refreshModels}>{list?.busy?<LoaderCircle size={14} className="spin"/>:<RefreshCw size={14}/>}{tr('刷新模型列表')}</button>}</div>
            {list?.error?<p className="fineprint text-danger" role="alert">{list.error}</p>:list?.models&&<p className="fineprint" role="status">{list.count?tr`已读取账户中的 ${list.count} 个模型`:tr('账户没有返回模型，列表未改变。')}</p>}
          </div>;})()
          :<label className="field">{tr("模型名称")}<input required autoComplete="off" spellCheck={false} value={s.model} onChange={e=>edit(modelDraft(s,e.target.value))}/>
            {service.models&&<button type="button" className="settings-model-back" onClick={()=>setCustomModel(false)}>{tr('从列表选择')}</button>}</label>}
        {(modelEfforts(service,s.model).length>0||!!s.reasoning_effort)&&<label className="field">{tr("推理强度")}<select value={s.reasoning_effort||''} onChange={e=>set('reasoning_effort',e.target.value)}>{effortOptions(service,s.model,s.reasoning_effort).map(effort=><option key={effort||'default'} value={effort}>{effort?effortLabel(effort):tr('服务默认')}</option>)}</select></label>}
        {modelKeyShown(s)&&<>
          <label className="field">{tr("API 密钥")}<input type="password" autoComplete="off" value={s.api_key||''} disabled={!!s.clear_key} onChange={e=>set('api_key',e.target.value)} placeholder={s.has_key?tr("输入新密钥以替换"):s.provider==='ollama'?tr("本地 Ollama 通常不需要密钥"):tr("粘贴 API 密钥")}/></label>
          {/* The saved-key state appears once: here, with its clear option; a missing key is the next step below. */}
          {s.has_key&&<p className="settings-key-state" data-configured="true"><span>{tr('已保存 API 密钥')}</span><label className="checkbox"><input type="checkbox" checked={s.clear_key||false} onChange={e=>edit({...s,clear_key:e.target.checked,api_key:''})}/>{tr(" 清除")}</label></p>}
        </>}
        {next&&<p className="settings-next">{next}</p>}
        <div className="settings-ai-context">
          <label className="checkbox"><input type="checkbox" checked={history} onChange={e=>{setResult(null);setHistory(e.target.checked);}}/>{tr(' 提问时附带本篇最近的对话（最多 6 条）')}</label>
          <p className="fineprint">{tr('只保存在当前浏览器；关闭后只发送论文内容和本次问题。')}</p>
        </div>
        <details className="settings-help settings-ai-instructions" open={instructionsOpen||instructionsDirty} onToggle={e=>setInstructionsOpen(e.currentTarget.open)}>
          <summary>{tr('自定义指令')}{instructionsSaved&&<span className="settings-ai-instructions-state">{tr(' · 已设置')}</span>}</summary>
          <label className="field settings-ai-instructions-field">
            <textarea value={instructionsDraft} maxLength={AI_INSTRUCTIONS_MAX} rows={3} aria-label={tr('自定义指令')} placeholder={tr('例如：我的方向是计算病理；回答简短，跳过基础概念。')} onChange={e=>set('ai_instructions',e.target.value)}/>
          </label>
          <p className="fineprint settings-ai-instructions-note"><span>{tr('附加在 AI 阅读助手的默认说明之后，用于所有论文；不改变引用页码、资料不当作指令等规则。')}</span><span className="settings-ai-instructions-count">{instructionsDraft.length}/{AI_INSTRUCTIONS_MAX}</span></p>
        </details>
        <SettingsAdvanced open={advancedOpen} attention={advanced.attention} custom={advanced.custom} onToggle={setAdvancedOpen}>
          <label className="field">{tr("API 地址")}<input required value={s.base_url} readOnly={!!service.fixed_url} onChange={e=>set('base_url',e.target.value)} placeholder={tr("https://你的模型服务/v1")}/></label>
          {service.models&&<p className="fineprint settings-model-id">{tr('模型 ID')} <code>{s.model}</code>{service.text_only&&<span>{tr('（仅接入文本能力）')}</span>}</p>}
          {windowPreset?<p className="fineprint settings-model-window">{tr`模型窗口：${windowPreset.tokens.toLocaleString('en-US')} token（${tr(windowPreset.source)}）`}</p>
            :<>{detected&&<p className="fineprint settings-model-window">{tr`模型窗口：${detected.tokens.toLocaleString('en-US')} token（${tr(detected.label)}）`}</p>}
              <label className="field">{detected?tr("模型窗口（token，可选覆盖）"):tr("模型窗口（token）")}<input type="number" min="2048" max="10000000" step="1" value={s.context_window||''} placeholder={detected?tr("留空使用检测到的窗口"):undefined} onChange={e=>set('context_window',e.target.value===''?0:Number(e.target.value))} aria-describedby="model-window-help"/><span id="model-window-help" className="fineprint">{detected?tr("提问时向 Ollama 明确设置所需上下文（num_ctx），不超过此窗口；填写后以填写值为准。"):tr("此模型没有可信的窗口预设，请填写服务实际可用的上下文 token 数；提问时按它估算能否发送全文。")}</span></label></>}
        </SettingsAdvanced>
        {/* Billing, web search and compaction costs: one short line, the details on demand (no fixed price rules). */}
        <details className="settings-cost"><summary>{tr('远程服务按用量计费，联网搜索和自动压缩可能产生额外费用')}</summary>
          <ul>
            <li>{tr('AI 提问点发送或按 Enter 即发出；密钥只保存在本机，不会显示或导出。')}</li>
            <li>{tr('联网搜索会使回答更慢，部分服务另按搜索次数计费；价格以服务商当前说明为准。')}</li>
            <li>{tr('内容超过模型窗口时会先由当前模型摘要较早的对话或论文分段，每个问题最多多出 16 次请求；摘要可能遗漏细节，回答会注明。')}</li>
          </ul>
        </details>
        <div className="settings-save-row">
          <button className="btn primary" disabled={saving}>{saving&&<LoaderCircle size={16} className="spin"/>}{tr('保存')}</button>
          {result&&<p className="fineprint settings-save-result text-danger" role="alert">{result.text}</p>}
        </div>
      </form></section>
    {/* Local-model install steps are on demand (PD-GEN-009 r6, HOF-20261120-015); the next step above points here. */}
    <details className="settings-card setup-guide settings-help"><summary>{tr("第一次使用本地 AI？")}</summary><ol><li>{tr("安装并启动 Ollama。")}</li><li>{tr("在终端运行 ")}<code>ollama pull qwen3-vl:4b</code>{tr("，或选择适合你电脑的模型。")}</li><li>{tr("将模型名称填入上方设置。")}</li></ol><p className="fineprint">{tr("首次下载模型需要网络和磁盘空间。模型未启动时，网站会明确提示连接失败。")}</p></details>
  </>;
}
