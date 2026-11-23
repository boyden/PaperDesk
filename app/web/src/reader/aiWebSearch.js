// 联网搜索 / Web search in the AI input footer (user decision 2026-11-22), next to the history toggle. Off by default and
// remembered per browser. It is usable only when the chosen model has web tools (the backend marks each picker entry
// `web_search` from its capability table, transports.WEB_SEARCH_MODELS, and gives `web_search_reason` otherwise: not
// supported, or "未确认此模型支持联网搜索" for an account model whose capability is not confirmed, HOF-20261123-002);
// a figure question never uses it, and translations never send it.
// When it is on and usable, the question's preview carries `web: true` and the backend records it; the run sends exactly
// that preview. Off, the request body is the same as before (no `web` field).

export const WEB_SEARCH_KEY='paperdesk.ai.webSearch';

export function readWebSearch(storage){try{return storage.getItem(WEB_SEARCH_KEY)==='1';}catch{return false;}}
export function saveWebSearch(storage,on){try{storage.setItem(WEB_SEARCH_KEY,on?'1':'0');}catch{}}

/** {available, reason} of the toggle for the current model entry and question. */
export function webSearchState(entry,{figure=false}={}){
  if(!entry)return {available:false,reason:'当前模型不支持联网搜索'};
  if(!entry.web_search)return {available:false,reason:entry.web_search_reason||'当前模型不支持联网搜索'};
  if(figure)return {available:false,reason:'图表提问不使用联网搜索'};
  return {available:true,reason:''};
}

/** The request field of an ordinary question: `{web:true}` only when the toggle is on and usable, else nothing. */
export function webSearchField(on,state){
  return on&&state?.available?{web:true}:{};
}
