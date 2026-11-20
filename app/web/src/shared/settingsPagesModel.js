// PD-GEN-009: settings is seven sub-pages, each with a stable address. `/?view=settings` stays the
// General entry. Only the page id is ever in the address: never values, keys or draft text.
// `en` is the English name: '翻译' alone already means the verb "Translate" elsewhere in the UI.
export const SETTINGS_CATEGORIES=[
  {id:'general',label:'通用',en:'General'},
  {id:'translation',label:'翻译',en:'Translation'},
  {id:'dictionary',label:'词典',en:'Dictionary'},
  {id:'model',label:'AI 模型',en:'AI model'},
  {id:'mcp',label:'AI 连接（MCP）',en:'AI connections (MCP)'},
  {id:'extension',label:'浏览器扩展',en:'Browser extension'},
  {id:'data',label:'数据与备份',en:'Data & backup'},
];
/** The one name a category has: in the navigation, the narrow-screen select and as its page heading. */
export function categoryTitle(id,language){
  const item=SETTINGS_CATEGORIES.find(category=>category.id===id);
  return item?(language==='en'?item.en:item.label):'';
}
const IDS=SETTINGS_CATEGORIES.map(category=>category.id);

export function settingsPath(category){
  return category==='general'||!IDS.includes(category)?'/?view=settings':'/?view=settings&section='+category;
}

/** null when the address is not a settings address; unknown or missing sections fall back to General. */
export function readSettingsLocation(location){
  if(location.pathname!=='/'&&location.pathname!=='/index.html')return null;
  const params=new URLSearchParams(location.search);
  if(params.get('view')!=='settings')return null;
  const section=params.get('section');
  return {category:IDS.includes(section)?section:'general'};
}

/** What switching sub-pages does: nothing, go on, or ask first because a form holds unsaved edits. */
export function categoryChangeDecision({current,target,formDirty}){
  if(target===current||!IDS.includes(target))return 'stay';
  return formDirty?'confirm':'navigate';
}

/** A form is dirty when saving it would send something (a changed field, or a typed/cleared key). */
export function draftDirty(submission){return Object.keys(submission).length>0;}
