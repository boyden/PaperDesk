import {tr} from '../shared/i18n';
// PD-AI-001 回答信息 (HOF-20261121-014): below each answer ONE line names the model that wrote it and the scope it was
// actually given, e.g. "DeepSeek Flash · 全文 45/45 页", with no "回答模型"/"依据范围" labels. The backend ends a new
// answer with "> 回答依据：…" (translation/assistant.py ANSWER_FOOTER); answers recorded before keep their two-line
// footer ("> 回答模型：DeepSeek · deepseek-flash" / "> 依据范围：已发送全文 45/45 页"), reformatted here when shown.
// Stored chats are never rewritten; only a footer at the very end of an answer is read.
//
// Compacted answers (PD-AI-001 压缩结果显示, HOF-20261122-006): the line before the footer is the compaction details,
// "> 压缩详情：…" (translation/compaction.py note), or in answers recorded before, the long "> 上下文已自动压缩：…". Both
// leave the shown body and are offered on demand (`details`, the 详情 disclosure); the always-visible line keeps the
// model and an honest coverage marker ("摘要覆盖 45/45 页", "较早对话已摘要", "摘要可能不完整"): an old footer's
// "（分段压缩）" scope is shown in that same form. Page citations the details call unverifiable are marked where they
// are cited ("（不可验证）"). One display path for both forms.

const NEW_FOOTER=/\n\n> 回答依据：([^\n]*)\s*$/;
const OLD_FOOTER=/\n\n> (回答模型|依据范围)：([^\n]*)(?:\n>\n> 依据范围：([^\n]*))?\s*$/;
const NOTE=/\n\n> (?:压缩详情|上下文已自动压缩)：([^\n]*)\s*$/;
const INCOMPLETE='摘要可能不完整';
const UNVERIFIABLE=/回答中的第 ([^页]+?) 页不在摘要的页码标记中/;
const CITATION=/(\[?)第\s*(\d{1,4})\s*(?:[–\-~至到]\s*(\d{1,4})\s*)?页(\]?)/g;

/** The pages of "3–5、9". */
function pageList(text){
  const pages=new Set();
  for(const part of String(text||'').split('、')){
    const [a,b]=part.split('–').map(Number);
    if(!Number.isInteger(a))continue;
    const end=Number.isInteger(b)&&b>=a&&b-a<=50?b:a;
    for(let n=a;n<=end;n++)pages.add(n);
  }
  return pages;
}

/** An answer footer scope from before HOF-20261122-006 in its current form: "全文 6/6 页（分段压缩）" → "摘要覆盖 6/6 页". */
function currentScope(meta){
  return meta
    .replace(/(^|· )(?:全文|已发送) ([^·]*?)（分段压缩）/,'$1摘要覆盖 $2')
    .replace(/(^|· )(第 [^（·]+ 页)（([^（）]*?)，分段压缩）/,'$1$2（摘要覆盖 $3）')
    .replace(/(^|· )选区（([^（）]*?)，分段压缩）/,'$1选区摘要（$2）')
    .replace(' · 较早对话已压缩',' · 较早对话已摘要');
}

/** The body with each citation of an unverifiable page marked where it is cited. */
export function markUnverifiable(body,pages){
  if(!pages.size)return body;
  return body.replace(CITATION,(match,open,a,b,close)=>{
    const start=Number(a),end=b?Number(b):start,cited=[];
    for(let n=start;n<=end&&n-start<=50;n++)cited.push(n);
    return cited.some(n=>pages.has(n))?match+'（'+tr('不可验证')+'）':match;
  });
}

/** {body, details, incomplete, unverifiable} of an answer body that may end with a compaction details line. */
function compactionDetails(text){
  const note=text.match(NOTE);
  if(!note)return {body:text,details:'',incomplete:false,unverifiable:new Set()};
  const details=note[1].trim(),unverifiable=details.match(UNVERIFIABLE);
  return {body:text.slice(0,note.index),details,incomplete:details.includes('可能不完整'),unverifiable:pageList(unverifiable&&unverifiable[1])};
}

/** The footer line with the incomplete marker kept in it, before a web search count. */
function withIncomplete(meta,incomplete){
  if(!incomplete||meta.includes(INCOMPLETE))return meta;
  const at=meta.indexOf(' · 联网搜索');
  return at<0?meta+' · '+INCOMPLETE:meta.slice(0,at)+' · '+INCOMPLETE+meta.slice(at);
}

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

/** {body, meta, details}: the answer text without its footer (and compaction details, unverifiable citations
 *  marked), the one-line model · scope ('' when there is none) and the compaction details shown on demand ('' if none). */
export function answerFooter(content='',entries=[]){
  const text=String(content||'');
  const current=text.match(NEW_FOOTER);
  if(current)return compacted(text.slice(0,current.index),current[1].trim());
  const old=text.match(OLD_FOOTER);
  if(!old)return {body:text,meta:'',details:''};
  const model=old[1]==='回答模型'?oldModelName(old[2],entries):'';
  const scopeText=(old[1]==='依据范围'?old[2]:old[3]||'').trim();
  const scope=scopeText.replace(/^已发送全文\s*/,'全文 ');
  return compacted(text.slice(0,old.index),[model,scope].filter(Boolean).join(' · '));
}

function compacted(before,meta){
  const found=compactionDetails(before);
  return {body:markUnverifiable(found.body,found.unverifiable),meta:withIncomplete(currentScope(meta),found.incomplete),details:found.details};
}

/** What "存为笔记" saves: the answer (unverifiable citations marked, web sources kept) and its one provenance line
 *  with the coverage and incomplete markers; never the old two-line footer or the long compaction details. */
export function answerNoteContent(content,entries=[]){
  const {body,meta}=answerFooter(content,entries);
  return meta?body+'\n\n> '+meta:body;
}
