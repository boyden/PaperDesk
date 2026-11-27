import {tr} from '../shared/i18n';

// Settings reports local configuration, not the outcome of a recent provider probe. A transient request failure must
// never remove a configured service. Dictionary-only or unsupported-scope/target entries stay in settings.
export function translationEngineName(settings,id){
  if(id==='microsoft')return tr('微软翻译');
  if(id==='model')return [settings?.model_services?.[settings?.provider]?.name||settings?.provider,settings?.model].filter(Boolean).join(' · ')||tr('模型尚未配置');
  return tr(settings?.translation_engines?.[id]?.name||'服务尚未配置');
}
export function translationServiceName(settings,id){
  if(id==='microsoft')return tr('微软');
  return id==='model'?(settings?.model_services?.[settings?.provider]?.name||settings?.provider||tr('模型尚未配置')):translationEngineName(settings,id);
}
export function translationEngineItems(settings,scope='page'){
  return Object.entries(settings?.translation_engines||{}).filter(([,value])=>!value.dictionary&&value.available!==false&&(!value.scopes||value.scopes.includes(scope))&&(!value.languages||value.languages.includes(settings?.translation_target))).map(([id])=>({id,name:translationEngineName(settings,id),available:true,reason:''}));
}
export function translationTargetName(settings,provider=settings?.translation_provider){
  if(settings?.translation_engines?.[provider]?.automatic_target)return tr('自动判断');
  const target=settings?.translation_target||'';
  return ({zh:tr('中文'),'zh-hans':tr('简体中文'),'zh-cn':tr('简体中文'),'zh-hant':tr('繁体中文'),en:tr('英语'),ja:tr('日语'),ko:tr('韩语'),de:tr('德语'),fr:tr('法语'),es:tr('西班牙语'),it:tr('意大利语'),pt:tr('葡萄牙语'),ru:tr('俄语'),ar:tr('阿拉伯语')})[target.toLowerCase()]||target||tr('目标语言未设置');
}
