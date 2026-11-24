export function hasReadableReview(preview){
  const sections=preview?.review?.sections;
  return preview?.review?.complete===true&&Array.isArray(sections)&&sections.length>0&&sections.every(section=>typeof section.text==='string'&&(!section.images||(Array.isArray(section.images)&&section.images.every(image=>/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(image?.src||'')))))&&sections.some(section=>section.text.trim()||section.images?.length);
}

// The backend remains the authority for the immutable token and one-use Send
// approval for page/document translations. AI questions use runAskedQuestion instead.
export async function runReviewedRequest(preview,send,{approval='',signal}={}){
  if(!preview?.token||!['ai','translation'].includes(preview.engine)||(preview.engine==='ai'&&!preview.mode?.startsWith('translate'))||!hasReadableReview(preview))throw new Error('请重新打开此操作，查看完整内容后再试。');
  if(preview.remote&&!['Send','I approve submission'].includes(approval))throw new Error('请先查看要发送的内容，再点击 Send。');
  return send(preview.engine==='translation'?'/translation/run':'/ai/run',{token:preview.token,approval:preview.remote?approval:''},signal);
}

// HOF-20261124-001 r2 (PD-AI-001/003, PD-NET-001): every AI question's explicit send (button or Enter). The backend
// planned it from the same body (scope, model, budget) and marked it `direct`; this sends that planned token once
// with the question's own action, never a second Send approval, including image questions.
// HOF-20261122-003: `runId` lets the reader show the run's phase (整理上下文 k/n) and cancel it.
export async function runAskedQuestion(preview,send,{signal,runId}={}){
  if(!preview?.token||preview.engine!=='ai'||preview.direct!==true)throw new Error('请重新发送这个问题。');
  return send('/ai/run',{token:preview.token,action:'ask',...(runId?{run_id:runId}:{})},signal);
}

// The selection toolbar's 查词 click is the lookup action. It is separate from
// the confirmation flow for sending a page/document translation.
export async function runDictionaryLookup(preview,send,{signal}={}){
  const query=preview?.review?.query?.trim();
  if(!preview?.token||preview.engine!=='translation'||preview.mode!=='dictionary'||preview.review?.kind!=='dictionary'||!hasReadableReview(preview)||!query||query.length>200||query.split(/\s+/).length>8){
    throw new Error('请重新选择一个单词或短语。');
  }
  return send('/translation/run',{token:preview.token,action:'lookup'},signal);
}

// This is the explicit selection-click action, bound to the locally prepared
// immutable task. Full-page/document translations still use reviewed Send.
export async function runSelectionTranslation(preview,send,{signal}={}){
  if(!preview?.token||!['ai','translation'].includes(preview.engine)||preview.mode!=='translate_selection'||!hasReadableReview(preview)||!preview.source?.quote?.trim()){
    throw new Error('请重新选择要翻译的文字。');
  }
  return send(preview.engine==='translation'?'/translation/run':'/ai/run',{token:preview.token,action:'translate_selection'},signal);
}

// Dictionary audio as the backend writes it (transports.merriam_webster_audio_url / youdao_audio_url / bing_audio_url):
// Merriam-Webster's official files, Youdao's UK (type=1) / US (type=2) dictvoice address and Bing Dictionary's mediamp3
// path (the page's own UK / US link, placed by the backend on the 英 / 美 line). The page's CSP media-src allows only
// these, and nothing else in a result is ever played.
const MW_AUDIO=/^https:\/\/media\.merriam-webster\.com\/audio\/prons\/en\/us\/mp3\/(?:bix|gg|number|[A-Za-z])\/[A-Za-z0-9_-]+\.mp3$/;
const YOUDAO_AUDIO=/^https:\/\/dict\.youdao\.com\/dictvoice\?audio=[A-Za-z0-9%._~-]+&type=([12])$/;
const BING_AUDIO=/^https:\/\/cn\.bing\.com\/dict\/mediamp3\?blob=audio%2F[a-z]+%2F[0-9a-f]{2}%2F[0-9a-f]{2}%2F[0-9A-Fa-f]{32}\.mp3$/;
export function dictionaryAudioSource(url){
  const value=String(url||'');
  return MW_AUDIO.test(value)?'merriam_webster':YOUDAO_AUDIO.test(value)?'youdao':BING_AUDIO.test(value)?'bing_dict':'';
}
const SLASH_LINE=/^(英|美|音标)\s*\/([^\n]+?)\/(?:\s+(\S+))?$/,MW_LINE=/^(韦氏)(?:\s+([^\\\n]+?))?\s*\\([^\n\\]+)\\((?:\s+\S+)*)$/;
const YOUDAO_TYPE={'英':'1','美':'2'};
const mwNotation=variants=>'\\'+variants.map((v,i)=>(i?v.sep+' ':'')+v.text).join('')+'\\';

// One pronunciation paragraph. 英/美/音标 lines carry IPA between slashes and, for Youdao's or Bing's UK/US, that
// accent's audio (Youdao's type must match the line; a Bing link sits only on a 英 or 美 line).
// 韦氏 lines carry one Merriam-Webster pronunciation group between backslashes (never IPA), optionally named by part
// of speech, then one audio token per variant in order (its URL, or "-" for none); a variant never gets another's
// audio, and a group whose tokens do not match its variants plays nothing. Old history lines (one variant, at most one
// URL) read the same way. `text` is the line without audio, for copies and notes.
export function dictionaryPhonetic(line=''){
  const value=String(line).trim(),slash=SLASH_LINE.exec(value);
  if(slash){
    const [,label,ipa,audio='']=slash,type=YOUDAO_AUDIO.exec(audio)?.[1];
    if(audio&&!(type?type===YOUDAO_TYPE[label]:BING_AUDIO.test(audio)&&(label==='英'||label==='美')))return null;
    const notation='/'+ipa+'/';
    return {label,pos:'',notation,text:label+' '+notation,variants:[{text:ipa,sep:'',audio}]};
  }
  const mw=MW_LINE.exec(value);if(!mw)return null;
  const [,label,pos='',inner,rest]=mw,tokens=rest.trim()?rest.trim().split(/\s+/):[];
  if(tokens.some(token=>token!=='-'&&dictionaryAudioSource(token)!=='merriam_webster'))return null;
  const pieces=inner.trim().split(/([,;]) /),variants=[];
  for(let i=0;i<pieces.length;i+=2)variants.push({text:pieces[i].trim(),sep:i?pieces[i-1]:'',audio:''});
  if(tokens.length===variants.length)variants.forEach((variant,i)=>{variant.audio=tokens[i]==='-'?'':tokens[i];});
  const notation='\\'+inner.trim()+'\\';
  return {label,pos:pos.trim(),notation,text:label+' '+(pos.trim()?pos.trim()+' ':'')+notation,variants};
}

// Pronunciation groups for display. A history line written before groups existed (one Merriam-Webster variant per
// line, no part of speech) that is only a fragment such as `ˈnyü-` joins the line before it, so it is never shown as
// a complete pronunciation; nothing stored is rewritten.
export function dictionaryPronunciations(paragraphs=[]){
  const groups=[];
  for(const paragraph of paragraphs){
    const line=dictionaryPhonetic(paragraph);if(!line)continue;
    const previous=groups.at(-1),fragment=line.label==='韦氏'&&!line.pos&&line.variants.length===1&&/^-|-$/.test(line.variants[0].text);
    if(fragment&&previous?.label==='韦氏'&&!previous.pos){
      const variants=[...previous.variants,{...line.variants[0],sep:','}],notation=mwNotation(variants);
      groups[groups.length-1]={...previous,variants,notation,text:previous.label+' '+notation};
    }else groups.push(line);
  }
  return groups;
}

// Copied text keeps the pronunciation but not the audio address.
export function dictionaryCopyText(text=''){
  return String(text).split(/(\n\s*\n)/).map(part=>dictionaryPhonetic(part)?.text??part).join('');
}

export function dictionarySections(text=''){
  const paragraphs=String(text).split(/\n\s*\n/).map(value=>value.trim()).filter(Boolean);
  const phonetic=value=>Boolean(dictionaryPhonetic(value));
  const form=value=>value.startsWith('词形变化：\n');
  return {pronunciation:paragraphs.filter(phonetic),meanings:paragraphs.filter(value=>!phonetic(value)&&!form(value)),wordForms:paragraphs.filter(form).flatMap(value=>value.slice('词形变化：\n'.length).split('\n').filter(Boolean))};
}
