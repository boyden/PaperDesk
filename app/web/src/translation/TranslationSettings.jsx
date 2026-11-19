import {tr} from '../shared/i18n';
import {settingsEditSubmission} from '../shared/settingsEditModel';
import React,{useState,useEffect,useLayoutEffect,useRef,useId} from 'react';
import {BookOpen,Check,Languages,LoaderCircle} from 'lucide-react';
import {api,json} from '../shared/ui';
import {draftDirty,categoryTitle} from '../shared/settingsPagesModel';
import {getLanguage} from '../shared/i18n';
// PD-GEN-009: Translation and Dictionary are separate pages with separate forms. Each sends only its own
// fields with the values it displayed (expected_fields), so saving one never overwrites the other.
const TRANSLATION_FIELDS=['translation_provider','translation_url','selection_action','translation_target'];
const DICTIONARY_FIELDS=['dictionary_provider'];
// Options carry only the service name; the selected engine's capability is one line below the control.
export const DICTIONARY_ENGINES=[
  {id:'youdao_dict',name:'有道词典',capability:'提供音标和释义，联网查询。'},
  {id:'microsoft',name:'微软翻译',capability:'提供译文，不保证音标或词典释义，联网查询。'},
];
export function TranslationSettings({ notify, onRegisterDraft, initial=null }) {
  const translationBaseline=useRef(initial),latest=useRef({dirty:false,save:async()=>true});
  const fromSettings = s => ({ translation_provider:s.translation_provider, translation_url:s.translation_url, translation_target:s.translation_target,
    selection_action:s.selection_action||'translate',
    translation_profiles:s.translation_profiles, translation_engines:s.translation_engines, has_translation_key:s.has_translation_key, translation_key:'', clear_translation_key:false });
  // `initial` only seeds the form (used by render tests); the page itself always loads from the server.
  const [config, setConfig] = useState(() => initial ? fromSettings(initial) : null), [saving, setSaving] = useState(false), [advanced,setAdvanced]=useState(false);
  useEffect(() => { if (initial) return; api('/settings').then(s => {translationBaseline.current=s;setConfig(fromSettings(s));}).catch(e => notify(e.message)); }, []);
  async function save() {
    if (saving || !config) return false;
    setSaving(true);
    try {
      const r=await api('/settings',json(settingsEditSubmission(translationBaseline.current,config,TRANSLATION_FIELDS),'PUT'));
      translationBaseline.current=r;
      setConfig(fromSettings(r)); notify(tr("翻译设置已保存")); return true;
    } catch (e) { notify(e.message); return false; } finally { setSaving(false); }
  }
  latest.current={dirty:!!config&&draftDirty(settingsEditSubmission(translationBaseline.current,config,TRANSLATION_FIELDS)),save};
  useLayoutEffect(() => { onRegisterDraft?.('translation',{dirty:()=>latest.current.dirty,save:()=>latest.current.save()}); return () => onRegisterDraft?.('translation',null); }, [onRegisterDraft]);
  if (!config) return null;
  const engine = config.translation_engines[config.translation_provider];
  const change = (key, value) => setConfig({ ...config, [key]: value });
  const selectEngine = provider => {
    const next = config.translation_engines[provider], profile = config.translation_profiles[provider];
    const target = next.languages && !next.languages.includes(config.translation_target) ? next.languages[0] : config.translation_target;
    setConfig({ ...config, translation_provider:provider, translation_url:profile?.url || next.url || config.translation_url,
      translation_target:target, translation_key:'', has_translation_key:profile?.has_key || false, clear_translation_key:false });
  };
  return <section className="settings-card"><div className="section-heading"><Languages size={20} /><div><h3>{categoryTitle('translation',getLanguage())}</h3><p>{tr("在线翻译与本机 AI 问答分别配置。")}</p></div></div>
    <form onSubmit={e => { e.preventDefault(); save(); }}>
      <label className="field">{tr("选中长段文字后")}<select aria-label={tr("选中长段文字后")} value={config.selection_action} disabled={saving} onChange={e=>change('selection_action',e.target.value)}><option value="translate">{tr("打开翻译卡片")}</option><option value="toolbar">{tr("仅显示工具栏")}</option></select></label>
      <p className="fineprint">{tr("选中长段文字后，使用设置中的默认来源打开翻译卡片；只处理选区，译文可编辑并保存为笔记。")}</p>
      <label className="field">{tr("翻译引擎")}<select aria-label={tr("翻译引擎")} value={config.translation_provider} disabled={saving} onChange={e => selectEngine(e.target.value)}>
        {Object.entries(config.translation_engines).filter(([id,entry])=>!entry.dictionary&&(advanced||['microsoft','model','deepl',config.translation_provider].includes(id))).map(([id,entry])=><option value={id} key={id}>{tr(entry.name)}</option>)}
      </select></label>
      <label className="checkbox"><input type="checkbox" checked={advanced} onChange={e=>setAdvanced(e.target.checked)}/>{tr('显示高级翻译引擎')}</label>
      {config.translation_provider !== 'model' && <>
        <label className="field">{tr("翻译接口完整地址")}<input required readOnly={!engine.custom_url} value={config.translation_url} onChange={e => setConfig({...config, translation_url:e.target.value, translation_key:'', has_translation_key:false})} /></label>
        {engine.key_label ? <><label className="field">{tr(engine.key_label)}<input type="password" autoComplete="off" value={config.translation_key} onChange={e => setConfig({...config, translation_key:e.target.value, clear_translation_key:false})} placeholder={config.has_translation_key ? tr("此引擎已保存凭据；留空保留") : engine.required_key ? tr("填写此引擎的凭据") : tr("实例无需密钥时可留空")} /></label>
          {config.has_translation_key && <label className="checkbox"><input type="checkbox" checked={config.clear_translation_key} onChange={e => change('clear_translation_key',e.target.checked)} />{tr("清除此引擎的凭据")}</label>}
          <p className="fineprint">{tr("凭据按引擎保存在本机，切换引擎不会清除已保存的凭据。")}</p>
        </> : <p className="fineprint">{tr("此接口无需填写专用密钥。")}</p>}
        {engine.dictionary || engine.automatic_target ? <p className="fineprint">{engine.dictionary ? tr("用于中英单词与短语释义。阅读时划选文字，点击“查词”即可使用，无需切换默认翻译引擎。") : tr("此接口由有道自动判断翻译方向，不指定目标语言。")}</p> :
          <label className="field">{tr("目标语言")}<select aria-label={tr("翻译目标语言")} value={config.translation_target} onChange={e => change('translation_target',e.target.value)}>
            {[['zh',tr("中文")],['en','English'],['ja',tr("日本語")],['de','Deutsch'],['fr','Français']].filter(([id]) => !engine.languages || engine.languages.includes(id)).map(([id,name]) => <option key={id} value={id}>{name}</option>)}
          </select></label>}
        <p className="fineprint">{tr("开启后选中的长段文字会交给所选引擎翻译；点击查词或选区翻译即可直接处理。整页、全文及 AI 提问仍会先展示发送预览。服务不可用时可切换引擎或本机模型。")}</p>
      </>}
      <button className="btn primary" disabled={saving}>{saving ? <LoaderCircle size={16} className="spin" /> : <Check size={16} />}{tr("保存翻译设置")}</button>
    </form></section>;
}

/** Dictionary page: only the default lookup engine, saved by its own form. */
export function DictionarySettings({notify,onRegisterDraft,initial=null}){
  const baseline=useRef(initial),latest=useRef({dirty:false,save:async()=>true});
  const fromSettings=s=>({dictionary_provider:s.dictionary_provider||'microsoft'});
  const [config,setConfig]=useState(()=>initial?fromSettings(initial):null),[saving,setSaving]=useState(false);
  useEffect(()=>{if(initial)return;api('/settings').then(s=>{baseline.current=s;setConfig(fromSettings(s));}).catch(e=>notify(e.message));},[]);
  async function save(){
    if(saving||!config)return false;
    setSaving(true);
    try{
      const r=await api('/settings',json(settingsEditSubmission(baseline.current,config,DICTIONARY_FIELDS),'PUT'));
      baseline.current=r;setConfig(fromSettings(r));notify(tr('词典设置已保存'));return true;
    }catch(e){notify(e.message);return false;}finally{setSaving(false);}
  }
  latest.current={dirty:!!config&&draftDirty(settingsEditSubmission(baseline.current,config,DICTIONARY_FIELDS)),save};
  useLayoutEffect(()=>{onRegisterDraft?.('dictionary',{dirty:()=>latest.current.dirty,save:()=>latest.current.save()});return()=>onRegisterDraft?.('dictionary',null);},[onRegisterDraft]);
  const capabilityId=useId();
  if(!config)return null;
  const capability=DICTIONARY_ENGINES.find(engine=>engine.id===config.dictionary_provider)?.capability;
  return <section className="settings-card"><div className="section-heading"><BookOpen size={20}/><div><h3>{categoryTitle('dictionary',getLanguage())}</h3><p>{tr('阅读时划选单词或短语，点“查词”使用这里的默认引擎；查词卡片顶栏也可临时换一个。')}</p></div></div>
    <form onSubmit={e=>{e.preventDefault();save();}}>
      <label className="field">{tr('查词引擎')}<select className="select-fit" aria-label={tr('查词引擎')} aria-describedby={capabilityId} value={config.dictionary_provider} disabled={saving} onChange={e=>setConfig({...config,dictionary_provider:e.target.value})}>{DICTIONARY_ENGINES.map(engine=><option key={engine.id} value={engine.id}>{tr(engine.name)}</option>)}</select></label>
      {capability&&<p id={capabilityId} className="fineprint">{tr(capability)}</p>}
      <button className="btn primary" disabled={saving}>{saving?<LoaderCircle size={16} className="spin"/>:<Check size={16}/>}{tr('保存词典设置')}</button>
    </form></section>;
}
