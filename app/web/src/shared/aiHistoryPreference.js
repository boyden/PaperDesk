// PD-AI-001 对话上下文 (HOF-20261122-003): whether an ordinary AI question also sends the paper's recent conversation.
// Per browser (localStorage, the same key the reader used before), on unless the reader turned it off (the user's
// decision of 2026-11-21: follow-ups keep context). The reader reads it at each send; it is changed only in
// Settings → AI 模型, never by a control in the input box. A saved choice is kept as it is.
export const INCLUDE_HISTORY_KEY='paperdesk.ai.includeHistory';

export function readIncludeHistory(storage){try{return storage.getItem(INCLUDE_HISTORY_KEY)!=='0';}catch{return true;}}
export function saveIncludeHistory(storage,on){try{storage.setItem(INCLUDE_HISTORY_KEY,on?'1':'0');return true;}catch{return false;}}
