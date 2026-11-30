// Two-step backup restore on the Data management page (PD-DAT-002/004/005/006): choose a ZIP, the server checks it
// and returns a preview without changing anything, then apply or cancel. Pure state and wording; RestoreBackup.jsx
// renders it. Counts come from the server's preview/report; nothing here guesses them.
import {tr,getLanguage} from '../shared/i18n';
import {effortLabel} from '../shared/modelEffort.js';

export const RESTORE_IDLE=Object.freeze({phase:'idle',name:'',preview:null,report:null,error:''});

/** phase: idle → checking → preview → applying → done; a refused check returns to idle with its error, a changed
 * library returns to preview with the refreshed preview, a failed apply returns to idle with the server's error. */
export function restoreReducer(state,action){
  switch(action.type){
    case 'choose':return {...RESTORE_IDLE,phase:'checking',name:action.name};
    case 'previewed':return {...state,phase:'preview',preview:action.preview,error:''};
    case 'apply':return state.phase==='preview'&&state.preview?.space?.enough!==false?{...state,phase:'applying',error:''}:state;
    case 'changed':return {...state,phase:'preview',preview:action.preview,error:action.message};
    case 'applied':return {...RESTORE_IDLE,phase:'done',report:action.report};
    case 'failed':return {...RESTORE_IDLE,error:action.message};
    case 'cancel':return RESTORE_IDLE;
    default:return state;
  }
}

export const restoreBusy=state=>state.phase==='checking'||state.phase==='applying';

const SETTING_SERVICES={deepseek:'DeepSeek',openai:'OpenAI',claude:'Claude',ollama:'本机 Ollama',compatible:'其他服务',
  microsoft:'微软翻译',youdao_dict:'有道词典',youdao:'有道句子翻译',tencent:'腾讯翻译',google_web:'Google 网页翻译',
  caiyun:'彩云小译',model:'当前 AI 服务',libretranslate:'LibreTranslate API',deepl:'DeepL 官方 API',
  free_dictionary:'Free Dictionary',merriam_webster:'韦氏词典',bing_dict:'必应词典',google:'Google Cloud 官方 API'};
const PROFILE_LABELS={base_url:'模型地址',model:'模型',context_window:'上下文窗口',reasoning_effort:'推理强度'};
const canonical=value=>value&&typeof value==='object'&&!Array.isArray(value)?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):Array.isArray(value)?value.map(canonical):value;
export const restoreSettingsDiffer=row=>JSON.stringify(canonical(row.current))!==JSON.stringify(canonical(row.incoming));

/** Human-readable settings comparisons; original values stay in the server preview/choices. */
export function restoreSettingValue(field,value){
  if(value===null||value===undefined||value===''||value&&typeof value==='object'&&!Object.keys(value).length)return tr('未设置');
  if(['provider','translation_provider','dictionary_provider'].includes(field))return tr(SETTING_SERVICES[value]||value);
  if(field==='translation_target'){
    try{return new Intl.DisplayNames([getLanguage()==='en'?'en':'zh'],{type:'language'}).of(value)||value;}catch{return String(value);}
  }
  if(field==='selection_action')return tr({translate:'打开翻译卡片',toolbar:'仅显示工具栏'}[value]||value);
  if(field==='reasoning_effort')return effortLabel(value);
  if(field==='context_window'&&value===0)return tr('服务默认');
  if(field==='model_profiles')return Object.entries(value).map(([provider,profile])=>[
    tr(SETTING_SERVICES[provider]||provider),
    ...Object.entries(profile).map(([key,item])=>tr(PROFILE_LABELS[key]||key)+'：'+restoreSettingValue(key,item)),
  ].join('\n')).join('\n\n');
  return typeof value==='boolean'?tr(value?'是':'否'):String(value);
}

export function formatBytes(bytes){
  const n=Number(bytes)||0;
  if(n<1024*1024)return Math.max(1,Math.round(n/1024))+' KB';
  if(n<1024**3)return (n/1024/1024).toFixed(1)+' MB';
  return (n/1024**3).toFixed(2)+' GB';
}

/** The preview's (or report's) counts as short lines, one per kind of content; empty kinds are left out. */
export function restoreSummaryLines(summary){
  if(!summary)return [];
  const {papers,notes,attachments,translations,chats,folders,pdfs}=summary,lines=[];
  lines.push(tr`文献：新增 ${papers.new}，已有 ${papers.existing}，信息不同（保留本机）${papers.conflicts}，无法合并 ${papers.unresolved}`);
  lines.push(tr`笔记：新增 ${notes.new}，已有 ${notes.existing}，冲突（另存副本）${notes.conflicts}`);
  if(attachments.new||attachments.existing||attachments.conflicts)lines.push(tr`附件：新增 ${attachments.new}，已有 ${attachments.existing}，冲突（另存副本）${attachments.conflicts}`);
  if(translations.new||chats.new||folders.new)lines.push(tr`译文新增 ${translations.new}，对话新增 ${chats.new}，文件夹新增 ${folders.new}`);
  if(pdfs.new)lines.push(tr`PDF 新增 ${pdfs.new} 个，约 ${formatBytes(pdfs.bytes)}`);
  return lines;
}

/** Consequences the user confirms with apply (PD-DAT-006 undo history; PD-DAT-002 space). */
export function restoreWarnings(preview){
  const out=[];
  if(!preview)return out;
  if(preview.summary.history_reset)out.push(tr`${preview.summary.history_reset} 篇已有文献的笔记会变化，这些文献的撤销/重做记录将清空`);
  if(preview.space&&!preview.space.enough)out.push(tr`磁盘空间不足：需要约 ${formatBytes(preview.space.needed)}，可用 ${formatBytes(preview.space.free)}`);
  return out;
}

const REASONS={new:'新增',pdf:'已有（PDF 相同）',id:'已有（同一条目）',doi:'已有（DOI 相同）',replaced:'已有（本机替换过 PDF）',
  id_taken:'无法合并：本机已有同一编号但 PDF 不同的文献',file_taken:'无法合并：本机已有同名但内容不同的 PDF 文件'};
const FIELDS={title:'标题',authors:'作者',year:'年份',journal:'期刊',doi:'DOI',abstract:'摘要',tags:'标签',importance:'重要度',
  remarks:'备注',takeaway:'要点',keywords:'关键词',affiliations:'机构'};

export const paperReason=code=>tr(REASONS[code]||code);

/** Papers the restore does something to (or cannot), each with its reason and note counts; unchanged papers are left out. */
export function restoreItems(preview){
  return (preview?.items||[]).filter(i=>i.status!=='existing'||i.fields.length||i.notes.new||i.notes.conflicts).map(i=>{
    const parts=[paperReason(i.reason)];
    if(i.notes.new||i.notes.conflicts)parts.push(tr`笔记新增 ${i.notes.new}，冲突 ${i.notes.conflicts}`);
    if(i.status==='unresolved'&&i.notes.skipped)parts.push(tr`${i.notes.skipped} 条笔记未合并`);
    if(i.fields.length)parts.push(tr`信息不同，保留本机：${i.fields.map(f=>tr(FIELDS[f]||f)).join('、')}`);
    return {id:i.backup_id,title:i.title,status:i.status,detail:parts.join(' · ')};
  });
}

export function reportHeadline(report){
  if(!report)return '';
  const when=new Date(report.created*1000).toLocaleString();
  return report.status==='completed'?tr`上次恢复完成：${when}`:tr`上次恢复失败：${when}`;
}
