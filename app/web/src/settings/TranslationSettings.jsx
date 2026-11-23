import {tr} from '../shared/i18n';
import {settingsEditSubmission} from '../shared/settingsEditModel';
import React,{useState,useEffect,useLayoutEffect,useRef,useId} from 'react';
import {LoaderCircle} from 'lucide-react';
import {api,json} from '../shared/ui';
import {draftDirty,categoryTitle} from './settingsPagesModel';
import {getLanguage} from '../shared/i18n';
import {SettingsAdvanced} from './SettingsAdvanced';
// PD-GEN-009: Translation and Dictionary are separate pages with separate forms. Each sends only its own
// fields with the values it displayed (expected_fields), so saving one never overwrites the other.
const TRANSLATION_FIELDS=['translation_provider','translation_url','selection_action','translation_target'];
const DICTIONARY_FIELDS=['dictionary_provider'];
// Options carry only the service name; the selected engine's capability is one line below the control.
export const DICTIONARY_ENGINES=[
  {id:'youdao_dict',name:'有道词典',capability:'提供音标和释义，联网查询。'},
  {id:'microsoft',name:'微软翻译',capability:'提供译文，不保证音标或词典释义，联网查询。'},
  {id:'free_dictionary',name:'Free Dictionary',capability:'英英释义、音标和例句，免费无需密钥，联网查询。'},
  {id:'merriam_webster',name:'韦氏词典',capability:'韦氏英英释义、音标和词形变化；需要在下方填写免费申请的 API 密钥，联网查询。'},
  {id:'bing_dict',name:'必应词典',capability:'英汉释义、英美音标和原声；解析必应网页，非官方，可能失效，联网查询。'},
];
/** PD-NET-004: what the "高级" disclosure must not hide: an empty required address opens it; a custom address is shown. */
export function translationAdvanced(config){
  const engine=config.translation_engines[config.translation_provider]||{};
  if(config.translation_provider==='model')return {attention:false,custom:[]};
  return {attention:!String(config.translation_url||'').trim(),custom:config.translation_url&&config.translation_url!==engine.url?[[tr('翻译接口完整地址'),config.translation_url]]:[]};
}
/** The one next step shown under the chosen service. */
export function translationNextStep(config){
  const engine=config.translation_engines[config.translation_provider]||{};
  if(config.translation_provider==='model')return tr('使用“AI 模型”页配置的服务翻译；在该页更换服务或模型。');
  if(!String(config.translation_url||'').trim())return tr('下一步：在“高级”中填写翻译接口地址。');
  if(engine.required_key&&!config.has_translation_key&&!String(config.translation_key||'').trim())return tr('下一步：填写此服务的凭据后保存。');
  return tr('整页和全文翻译会先展示发送预览。');
}
export function TranslationSettings({ notify, onRegisterDraft, initial=null }) {
  const translationBaseline=useRef(initial),latest=useRef({dirty:false,save:async()=>true});
  const fromSettings = s => ({ translation_provider:s.translation_provider, translation_url:s.translation_url, translation_target:s.translation_target,
    selection_action:s.selection_action||'translate',
    translation_profiles:s.translation_profiles, translation_engines:s.translation_engines, has_translation_key:s.has_translation_key, translation_key:'', clear_translation_key:false });
  // `initial` only seeds the form (used by render tests); the page itself always loads from the server.
  const [config, setConfig] = useState(() => initial ? fromSettings(initial) : null), [saving, setSaving] = useState(false), [advancedOpen,setAdvancedOpen]=useState(false);
  useEffect(() => { if (initial) return; api('/settings').then(s => {translationBaseline.current=s;setConfig(fromSettings(s));}).catch(e => notify(e.message)); }, []);
  async function save() {
    if (saving || !config) return false;
    setSaving(true);
    try {
      const r=await api('/settings',json(settingsEditSubmission(translationBaseline.current,config,TRANSLATION_FIELDS),'PUT'));
      translationBaseline.current=r;
      setConfig(fromSettings(r)); notify(tr("翻译设置已保存")); return true;
    } catch (e) { setAdvancedOpen(true); notify(e.message); return false; } finally { setSaving(false); }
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
  const attention=translationAdvanced(config);
  return <section className="settings-card"><div className="section-heading"><div><h3>{categoryTitle('translation',getLanguage())}</h3></div></div>
    <form onSubmit={e => { e.preventDefault(); save(); }} onInvalidCapture={()=>setAdvancedOpen(true)}>
      <label className="field">{tr("翻译引擎")}<select aria-label={tr("翻译引擎")} value={config.translation_provider} disabled={saving} onChange={e => selectEngine(e.target.value)}>
        {Object.entries(config.translation_engines).filter(([,entry])=>!entry.dictionary).map(([id,entry])=><option value={id} key={id}>{tr(entry.name)}</option>)}
      </select></label>
      <p className="settings-next">{translationNextStep(config)}</p>
      {config.translation_provider !== 'model' && <>
        {engine.dictionary || engine.automatic_target ? <p className="fineprint">{engine.dictionary ? tr("用于中英单词与短语释义。阅读时划选文字，点击“查词”即可使用，无需切换默认翻译引擎。") : tr("此接口由有道自动判断翻译方向，不指定目标语言。")}</p> :
          <label className="field">{tr("目标语言")}<select aria-label={tr("翻译目标语言")} value={config.translation_target} onChange={e => change('translation_target',e.target.value)}>
            {[['zh',tr("中文")],['en','English'],['ja',tr("日本語")],['de','Deutsch'],['fr','Français']].filter(([id]) => !engine.languages || engine.languages.includes(id)).map(([id,name]) => <option key={id} value={id}>{name}</option>)}
          </select></label>}
        {engine.key_label ? <><label className="field">{tr(engine.key_label)}<input type="password" autoComplete="off" value={config.translation_key} onChange={e => setConfig({...config, translation_key:e.target.value, clear_translation_key:false})} placeholder={config.has_translation_key ? tr("此引擎已保存凭据；留空保留") : engine.required_key ? tr("填写此引擎的凭据") : tr("实例无需密钥时可留空")} /></label>
          {config.has_translation_key && <label className="checkbox"><input type="checkbox" checked={config.clear_translation_key} onChange={e => change('clear_translation_key',e.target.checked)} />{tr("清除此引擎的凭据")}</label>}
          <p className="fineprint">{tr("凭据按引擎保存在本机，切换引擎不会清除已保存的凭据。")}</p>
        </> : null}
      </>}
      <label className="field">{tr("选中长段文字后")}<select aria-label={tr("选中长段文字后")} value={config.selection_action} disabled={saving} onChange={e=>change('selection_action',e.target.value)}><option value="translate">{tr("打开翻译卡片")}</option><option value="toolbar">{tr("仅显示工具栏")}</option></select></label>
      <SettingsAdvanced open={advancedOpen} attention={attention.attention} custom={attention.custom} onToggle={setAdvancedOpen}>
        {config.translation_provider !== 'model' && <label className="field">{tr("翻译接口完整地址")}<input required readOnly={!engine.custom_url} value={config.translation_url} onChange={e => setConfig({...config, translation_url:e.target.value, translation_key:'', has_translation_key:false})} /></label>}
      </SettingsAdvanced>
      <button className="btn primary" disabled={saving}>{saving&&<LoaderCircle size={16} className="spin"/>}{tr('保存')}</button>
    </form></section>;
}

/** Dictionary page: only the default lookup engine, saved by its own form. */
export function DictionarySettings({notify,onRegisterDraft,initial=null}){
  const baseline=useRef(initial),latest=useRef({dirty:false,save:async()=>true});
  const fromSettings=s=>({dictionary_provider:s.dictionary_provider||'youdao_dict',dictionary_key:'',clear_dictionary_key:false,
    has_dictionary_key:!!s.translation_profiles?.merriam_webster?.has_key});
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
  return <section className="settings-card"><div className="section-heading"><div><h3>{categoryTitle('dictionary',getLanguage())}</h3></div></div>
    <form onSubmit={e=>{e.preventDefault();save();}}>
      <label className="field">{tr('查词引擎')}<select className="select-fit" aria-label={tr('查词引擎')} aria-describedby={capabilityId} value={config.dictionary_provider} disabled={saving} onChange={e=>setConfig({...config,dictionary_provider:e.target.value})}>{DICTIONARY_ENGINES.map(engine=><option key={engine.id} value={engine.id}>{tr(engine.name)}</option>)}</select></label>
      {capability&&<p id={capabilityId} className="fineprint">{tr(capability)}</p>}
      {config.dictionary_provider==='merriam_webster'&&<>
        <label className="field">{tr('韦氏词典 API 密钥')}<input type="password" autoComplete="off" value={config.dictionary_key} onChange={e=>setConfig({...config,dictionary_key:e.target.value,clear_dictionary_key:false})} placeholder={config.has_dictionary_key?tr('已保存密钥；留空保留'):tr('在 dictionaryapi.com 免费申请 Collegiate Dictionary 密钥')}/></label>
        {config.has_dictionary_key&&<label className="checkbox"><input type="checkbox" checked={config.clear_dictionary_key} onChange={e=>setConfig({...config,clear_dictionary_key:e.target.checked})}/>{tr('清除已保存的密钥')}</label>}
      </>}
      <button className="btn primary" disabled={saving}>{saving&&<LoaderCircle size={16} className="spin"/>}{tr('保存')}</button>
    </form>
    {/* How lookup is used is on demand, after the control (PD-GEN-009 r6, HOF-20261120-015). */}
    <details className="settings-help"><summary>{tr('如何查词')}</summary><p>{tr('阅读时划选单词或短语，点“查词”使用这里的默认引擎；查词卡片顶栏也可临时换一个。')}</p></details>
  </section>;
}
