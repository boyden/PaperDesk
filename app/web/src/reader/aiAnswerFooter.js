// PD-AI-001 回答信息 (HOF-20261121-014): below each answer ONE line names the model that wrote it and the scope it was
// actually given, e.g. "DeepSeek Flash · 全文 45/45 页", with no "回答模型"/"依据范围" labels. The backend ends a new
// answer with "> 回答依据：…" (translation/assistant.py ANSWER_FOOTER); answers recorded before keep their two-line
// footer ("> 回答模型：DeepSeek · deepseek-flash" / "> 依据范围：已发送全文 45/45 页"), reformatted here when shown.
// Stored chats are never rewritten; only a footer at the very end of an answer is read.

const NEW_FOOTER=/\n\n> 回答依据：([^\n]*)\s*$/;
const OLD_FOOTER=/\n\n> (回答模型|依据范围)：([^\n]*)(?:\n>\n> 依据范围：([^\n]*))?\s*$/;

/** An old "Service · model-id" label as the answer line names a model: the configured short model name when the
 *  picker knows one for that id ("DeepSeek Flash"), else the model id itself. */
function oldModelName(label,entries){
  const at=label.indexOf(' · ');
  if(at<0)return label.trim();
  const service=label.slice(0,at).trim(),model=label.slice(at+3).trim();
  const entry=entries.find(item=>item.model===model&&item.service===service);
  // Only a service listing several models names each model ("DeepSeek Flash"); a single-model service shows just the
  // service ("Ollama"), which would hide the model. A disambiguation suffix (" · service") is not part of the name.
  const named=entry&&entries.filter(item=>item.provider===entry.provider).length>1;
  return named?String(entry.short).split(' · ')[0]:model;
}

/** {body, meta}: the answer text without its footer, and the one-line model · scope ('' when there is none). */
export function answerFooter(content='',entries=[]){
  const text=String(content||'');
  const current=text.match(NEW_FOOTER);
  if(current)return {body:text.slice(0,current.index),meta:current[1].trim()};
  const old=text.match(OLD_FOOTER);
  if(!old)return {body:text,meta:''};
  const model=old[1]==='回答模型'?oldModelName(old[2],entries):'';
  const scopeText=(old[1]==='依据范围'?old[2]:old[3]||'').trim();
  const scope=scopeText.replace(/^已发送全文\s*/,'全文 ');
  return {body:text.slice(0,old.index),meta:[model,scope].filter(Boolean).join(' · ')};
}

/** What "存为笔记" saves: the answer and its one provenance line, never the old two-line footer. */
export function answerNoteContent(content,entries=[]){
  const {body,meta}=answerFooter(content,entries);
  return meta?body+'\n\n> '+meta:body;
}
