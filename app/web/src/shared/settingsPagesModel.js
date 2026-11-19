// PD-GEN-009: settings is six sub-pages, each with a stable address. `/?view=settings` stays the
// General entry. Only the page id is ever in the address: never values, keys or draft text.
export const SETTINGS_CATEGORIES=[
  {id:'general',label:'通用'},
  {id:'model',label:'AI 模型'},
  {id:'translation',label:'翻译与查词'},
  {id:'mcp',label:'AI 连接（MCP）'},
  {id:'extension',label:'浏览器扩展'},
  {id:'data',label:'数据与备份'},
];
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
