export function hasReadableReview(preview){
  const sections=preview?.review?.sections;
  return preview?.review?.complete===true&&Array.isArray(sections)&&sections.length>0&&sections.every(section=>typeof section.text==='string'&&(!section.images||(Array.isArray(section.images)&&section.images.every(image=>/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(image?.src||'')))))&&sections.some(section=>section.text.trim()||section.images?.length);
}

// The backend remains the authority for the immutable token and one-use Send
// approval. This UI boundary also refuses to submit a missing/hidden review.
export async function runReviewedRequest(preview,send,{approval='',signal}={}){
  if(!preview?.token||!['ai','translation'].includes(preview.engine)||!hasReadableReview(preview))throw new Error('请重新打开此操作，查看完整内容后再试。');
  if(preview.remote&&!['Send','I approve submission'].includes(approval))throw new Error('请先查看要发送的内容，再点击 Send。');
  return send(preview.engine==='translation'?'/translation/run':'/ai/run',{token:preview.token,approval:preview.remote?approval:''},signal);
}

// HOF-20261121-013 (PD-AI-001, PD-NET-001): an ordinary AI question's one explicit send (button or Enter). The backend
// planned it from the same body (scope, model, budget) and marked it `direct`; this sends that planned token once
// with the question's own action, never a Send approval. A figure question is not direct and keeps its reviewed Send.
// HOF-20261122-003: `runId` lets the reader show the run's phase (整理上下文 k/n) and cancel it.
export async function runAskedQuestion(preview,send,{signal,runId}={}){
  if(!preview?.token||preview.engine!=='ai'||preview.direct!==true)throw new Error('请重新发送这个问题。');
  return send('/ai/run',{token:preview.token,action:'ask',...(runId?{run_id:runId}:{})},signal);
}

// The selection toolbar's 查词 click is the lookup action. It is separate from
// the confirmation flow for sending a full translation or AI request.
export async function runDictionaryLookup(preview,send,{signal}={}){
  const query=preview?.review?.query?.trim();
  if(!preview?.token||preview.engine!=='translation'||preview.mode!=='dictionary'||preview.review?.kind!=='dictionary'||!hasReadableReview(preview)||!query||query.length>200||query.split(/\s+/).length>8){
    throw new Error('请重新选择一个单词或短语。');
  }
  return send('/translation/run',{token:preview.token,action:'lookup'},signal);
}

// This is the explicit selection-click action, bound to the locally prepared
// immutable task. Full-page/document and AI chat still use reviewed Send.
export async function runSelectionTranslation(preview,send,{signal}={}){
  if(!preview?.token||!['ai','translation'].includes(preview.engine)||preview.mode!=='translate_selection'||!hasReadableReview(preview)||!preview.source?.quote?.trim()){
    throw new Error('请重新选择要翻译的文字。');
  }
  return send(preview.engine==='translation'?'/translation/run':'/ai/run',{token:preview.token,action:'translate_selection'},signal);
}

// Merriam-Webster audio as the backend writes it (transports.merriam_webster_audio_url); the page's CSP media-src
// allows only this host, and nothing else in a result is ever played.
export const MW_AUDIO_URL=/^https:\/\/media\.merriam-webster\.com\/audio\/prons\/en\/us\/mp3\/(?:bix|gg|number|[A-Za-z])\/[A-Za-z0-9_-]+\.mp3$/;
const PHONETIC_LINE=/^(?:(英|美|音标)\s*\/([^\n]+)\/|(韦氏)\s*\\([^\n\\]+)\\(?:\s+(\S+))?)$/;

// One pronunciation paragraph: 英/美/音标 lines carry IPA between slashes; 韦氏 lines carry Merriam-Webster's own
// notation between backslashes (never IPA) and, optionally, that pronunciation's official audio URL.
export function dictionaryPhonetic(line=''){
  const match=PHONETIC_LINE.exec(String(line).trim());
  if(!match||match[5]&&!MW_AUDIO_URL.test(match[5]))return null;
  return match[1]?{label:match[1],notation:'/'+match[2]+'/',audio:''}:{label:match[3],notation:'\\'+match[4]+'\\',audio:match[5]||''};
}

// Copied text keeps the pronunciation but not the audio address.
export function dictionaryCopyText(text=''){
  return String(text).split(/(\n\s*\n)/).map(part=>{const phonetic=dictionaryPhonetic(part);return phonetic?.audio?phonetic.label+' '+phonetic.notation:part;}).join('');
}

export function dictionarySections(text=''){
  const paragraphs=String(text).split(/\n\s*\n/).map(value=>value.trim()).filter(Boolean);
  const phonetic=value=>Boolean(dictionaryPhonetic(value));
  const form=value=>value.startsWith('词形变化：\n');
  return {pronunciation:paragraphs.filter(phonetic),meanings:paragraphs.filter(value=>!phonetic(value)&&!form(value)),wordForms:paragraphs.filter(form).flatMap(value=>value.slice('词形变化：\n'.length).split('\n').filter(Boolean))};
}
