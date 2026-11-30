import {hasReadableReview,runReviewedRequest,runDictionaryLookup,runSelectionTranslation} from '../shared/requestPreviewActions.js';
// PD-STC-003: the text a selection translation sends. Same rule as backend selection_send_text:
// trim the ends, turn each real line break (LF/CRLF/CR) and the whitespace touching it into one space.
export function selectionSendText(text){
  return String(text??'').replace(/[^\S\r\n]*(?:\r\n|\r|\n)(?:[^\S\r\n]*(?:\r\n|\r|\n))*[^\S\r\n]*/g,' ').trim();
}
export function snapshotSelection(selection){
  const copy=JSON.parse(JSON.stringify(selection||{}));
  const quote=String(copy.quote||'').trim(),page=Number.isSafeInteger(copy.page)&&copy.page>0?copy.page:copy.segments?.find(segment=>Number.isSafeInteger(segment.page)&&segment.page>0)?.page??null;
  const segments=copy.segments?.length?copy.segments:[{page,quote,rects:copy.rects||[]}];
  return {key:String(copy.key||JSON.stringify({quote,page,segments})),quote,page,rects:copy.rects||segments[0]?.rects||[],segments};
}
function sameSourceRect(a,b){
  if(!Array.isArray(a)||!Array.isArray(b)||a.length!==4||b.length!==4||!a.every(Number.isFinite)||!b.every(Number.isFinite)||a[2]<=0||a[3]<=0||b[2]<=0||b[3]<=0)return false;
  if(a.every((value,index)=>Math.abs(value-b[index])<0.000001))return true;
  // PDF.js remeasures text when scaled: the same selected line can acquire a
  // slightly different extent. Its start must stay within a tenth of the thin
  // edge, and 95% of the combined text area must coincide. An adjacent word or
  // line does not become the same source just because its text is identical.
  const thickness=Math.min(a[2],a[3],b[2],b[3]);
  if(Math.abs(a[0]-b[0])>thickness*.1||Math.abs(a[1]-b[1])>thickness*.1)return false;
  const width=Math.max(0,Math.min(a[0]+a[2],b[0]+b[2])-Math.max(a[0],b[0]));
  const height=Math.max(0,Math.min(a[1]+a[3],b[1]+b[3])-Math.max(a[1],b[1]));
  const overlap=width*height,union=a[2]*a[3]+b[2]*b[3]-overlap;
  return overlap>=union*.95;
}
// Reopening a selection reads the existing history, not a new preview or an
// unopened editing draft. Geometry distinguishes identical text on the page.
export function selectionHistoryResult(rows,selection,{paperId,pdfSha}={}){
  const snapshot=snapshotSelection(selection);
  const sameRects=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length>0&&a.length===b.length&&a.every((rect,index)=>sameSourceRect(rect,b[index]));
  const sameAnchor=parts=>parts.length===snapshot.segments.length&&parts.every((part,index)=>part&&part.page===snapshot.segments[index].page&&String(part.quote||'').trim()===String(snapshot.segments[index].quote||'').trim()&&sameRects(part.rects,snapshot.segments[index].rects));
  const batches=new Map();
  for(const row of Array.isArray(rows)?rows:[]){
    if(!row.batch||row.mode!=='translate_selection'||row.old_file||!pdfSha||row.anchor_sha!==pdfSha||(row.paper_id&&row.paper_id!==paperId))continue;
    if(!Array.isArray(row.source_segments)||!row.source_segments.length||!sameAnchor(row.source_segments))continue;
    const batch=batches.get(row.batch)||[];batch.push(row);batches.set(row.batch,batch);
  }
  const candidates=[...batches.values()].filter(batch=>batch.some(row=>String(row.translated||'').trim()));
  candidates.sort((a,b)=>Math.max(...b.map(row=>Number(row.created)||0))-Math.max(...a.map(row=>Number(row.created)||0)));
  const saved=candidates[0];if(!saved)return null;
  saved.sort((a,b)=>(a.created||0)-(b.created||0));
  const first=saved[0],partial=saved.some(row=>row.partial),content=saved.map(row=>String(row.translated||'').trim()).filter(Boolean).join('\n\n');
  return {status:partial?'partial':'success',token:first.batch,taskTokens:[first.batch],rows:saved,content,partial,
    sourceSelection:snapshotSelection({...snapshot,page:first.source_segments[0].page,segments:first.source_segments,rects:first.source_segments[0].rects}),
    completed:first.completed,total:first.total,pending:[],provider:first.provider_label||first.source_provider||first.provider,
    logicalEngine:first.model?'model':first.source_provider||first.provider};
}
function check(signal){if(signal?.aborted){const error=new Error('Aborted');error.name='AbortError';throw error;}}
export function selectionRequestIdentity(preview){
  return JSON.stringify([preview.engine,preview.review?.service,preview.review?.host,preview.review?.target,preview.payload?.model||'']);
}

// Preparing is local. Selection and dictionary clicks execute their own snapshot;
// page/full-document and AI chat retain their complete preview and Send flow.
export async function prepareSelectionRequest(paperId,selection,request,{signal,mode='translate_selection',engine}={}){
  const snapshot=snapshotSelection(selection);
  const sent=mode==='translate_selection'?selectionSendText(snapshot.quote):snapshot.quote;
  const characters=mode==='translate_selection'?Math.max(Array.from(sent).length,snapshot.segments.reduce((n,s)=>n+Array.from(selectionSendText(s.quote)).length,0)):Math.max(Array.from(snapshot.quote).length,snapshot.segments.reduce((n,s)=>n+Array.from(String(s.quote||'')).length,0));
  if(!sent)throw new Error('请先选择要翻译的文字。');
  if(!snapshot.page)throw new Error('来源页码未知，请重新选择PDF原文。');
  if(characters>20000)throw new Error('这次选区超过 2 万字，请缩小范围后再翻译。');
  check(signal);
  const preview=await request('/translation/preview',{...(engine?{translation_provider:engine}:{}),paper_id:paperId,page:snapshot.page,selection:snapshot.quote,segments:snapshot.segments,mode,question:mode==='dictionary'?'查询单词或短语释义':'完整翻译所选文字，保留公式、数字和引用标号。'},signal);
  check(signal);
  if(!preview?.token||!hasReadableReview(preview))throw new Error('翻译暂时无法开始，请重试。');
  return {...preview,mode,source:snapshot};
}
export async function runSelectionRequest(paperId,preview,request,{signal,approval='',execution}={}){
  check(signal);
  const response=execution??await (preview.mode==='dictionary'?runDictionaryLookup(preview,request,{signal}):preview.mode==='translate_selection'?runSelectionTranslation(preview,request,{signal}):runReviewedRequest(preview,request,{signal,approval}));check(signal);
  let rows;
  try{rows=await request(`/papers/${paperId}/translations`,undefined,signal);check(signal);}catch(error){error.execution=response;throw error;}
  const saved=(Array.isArray(rows)?rows:[]).filter(row=>row.batch===preview.token).sort((a,b)=>(a.created||0)-(b.created||0));
  const content=saved.map(row=>String(row.translated||'').trim()).filter(Boolean).join('\n\n');
  if(!content)throw new Error('暂时没有收到译文，请重试。');
  const expected=preview.engine==='translation'?(preview.payload?.requests?.length||response.total||saved.length):1;
  const completed=Math.min(Number.isFinite(response.completed)?response.completed:saved.length,saved.length),total=Math.max(Number.isFinite(response.total)?response.total:expected,expected);
  const partial=Boolean(response.partial)||saved.some(row=>row.partial)||completed<total||saved.length<expected;
  const pending=preview.engine==='translation'?preview.review.sections.slice(saved.length).map((section,index)=>({page:preview.payload?.requests?.[index+saved.length]?.page||preview.pages?.[index+saved.length]||1,quote:section.text})):partial&&preview.source?preview.source.segments.map(segment=>({page:segment.page,quote:segment.quote})):[];
  return {token:preview.token,taskTokens:[preview.token],content,rows:saved,partial,completed,total,pending,provider:preview.review?.service||saved[0]?.provider||'本机模型',logicalEngine:preview.engine==='ai'?'model':saved[0]?.source_provider||saved[0]?.provider,requestIdentity:selectionRequestIdentity(preview),preview,response};
}
export function startSelectionTranslation({paperId,selection,mode='translate_selection',engine,expectedIdentity,request,onState,onComplete,delay=400,schedule=setTimeout,cancelSchedule=clearTimeout}){
  const snapshot=snapshotSelection(selection);let controller=new AbortController(),active=true,preview=null,sending=false,timeout,slow,execution,recovering=false;
  const state=value=>{if(active)onState({key:snapshot.key,...value});};
  const stopTimers=()=>{cancelSchedule(timeout);cancelSchedule(slow);};
  const deadline=()=>{stopTimers();timeout=schedule(()=>{state({status:'error',error:sending?'执行状态未知，服务可能已经接受请求。请先重新读取结果。':'准备超时，请重试。',recoverable:sending,uncertain:sending});controller.abort();},60000);};
  const fail=error=>{stopTimers();if(error.execution!==undefined)execution=error.execution;if(error.name!=='AbortError')state({status:'error',preview,error:error.message||'翻译失败，请重试。',recoverable:execution!==undefined||sending,uncertain:execution===undefined&&sending});};
  const send=async(approval='')=>{
    if(!active||!preview||sending)return;
    sending=true;state({status:'loading',preview});deadline();
    slow=schedule(()=>state({status:'loading',preview,slow:true}),15000);
    try{
      const result=await runSelectionRequest(paperId,preview,request,{signal:controller.signal,approval});stopTimers();
      if(!active)return;state({status:result.partial?'partial':'success',...result});
      try{Promise.resolve(onComplete?.(result)).catch(()=>{});}catch{}
    }catch(error){fail(error);}
  };
  const read=async()=>{
    if(!active||!preview||recovering)return;recovering=true;controller=new AbortController();state({status:'loading',preview});deadline();
    try{const result=await runSelectionRequest(paperId,preview,request,{signal:controller.signal,execution:execution??{}});stopTimers();if(active){state({status:result.partial?'partial':'success',...result});try{Promise.resolve(onComplete?.(result)).catch(()=>{});}catch{}}}
    catch(error){fail(error);}finally{recovering=false;}
  };
  state({status:'waiting'});
  const timer=schedule(async()=>{
    if(!active)return;state({status:'preparing'});deadline();
    try{
      preview=await prepareSelectionRequest(paperId,snapshot,request,{signal:controller.signal,mode,engine});stopTimers();
      if(!active)return;
      if(expectedIdentity&&selectionRequestIdentity(preview)!==expectedIdentity)throw new Error('翻译设置发生变化，已保留部分结果。请重新选择整个选区后再翻译。');
      await send();
    }catch(error){fail(error);}
  },delay);
  return {send,read,cancel(){active=false;cancelSchedule(timer);stopTimers();controller.abort();}};
}

export function remainingSelection(selection,result){
  if(!result?.partial||!result.pending?.length)throw new Error('没有可重试的缺失段落。');
  const original=snapshotSelection(selection);
  const segments=result.pending.map(part=>({...part,rects:original.segments.filter(segment=>segment.page===part.page).flatMap(segment=>segment.rects||[])}));
  return snapshotSelection({key:original.key,page:segments[0].page,quote:segments.map(part=>part.quote).join('\n\n'),segments});
}
export function combineSelectionResults(previous,next,selection){
  if(!previous)return next;
  const rows=[...previous.rows.filter(row=>!row.partial||!next.rows.some(replacement=>replacement.page===row.page&&replacement.original===row.original)),...next.rows],total=previous.total;
  const completed=Math.min(total,previous.completed+next.completed);
  if(selection){const segments=snapshotSelection(selection).segments;const order=row=>{const index=segments.findIndex(s=>s.page===row.page&&String(s.quote).includes(String(row.original||'')));return [index<0?segments.length:index,index<0?0:segments[index].quote.indexOf(row.original)];};rows.sort((a,b)=>{const x=order(a),y=order(b);return x[0]-y[0]||x[1]-y[1];});}
  const taskTokens=[...new Set([...(previous.taskTokens||previous.rows.map(row=>row.batch)),...(next.taskTokens||next.rows.map(row=>row.batch))].filter(Boolean))];
  return {...next,rows,taskTokens,content:rows.map(row=>row.translated.trim()).filter(Boolean).join('\n\n'),completed,total,partial:completed<total||next.partial};
}

export function selectionAttemptState(previous,next,selection){
  if(!previous)return next;
  if(next.content)return {...next,...combineSelectionResults(previous,next,selection)};
  return {...previous,...next,content:previous.content,provider:previous.provider,preview:previous.preview,requestIdentity:previous.requestIdentity,partial:true};
}

export function selectionNote(selection,result,content=result?.content){
  if(!String(content||'').trim())throw new Error('译文不能为空。');
  const snapshot=snapshotSelection(selection);
  return {page:snapshot.page,kind:'excerpt',quote:snapshot.quote,segments:snapshot.segments,rects:snapshot.rects,content:String(content).trim()};
}

export function createSelectionNoteSaver(){
  const pending=new Map();
  return {save(key,note,save){
    if(pending.has(key))return pending.get(key);
    const promise=Promise.resolve().then(()=>save(note)).catch(error=>{pending.delete(key);throw error;});
    pending.set(key,promise);return promise;
  }};
}

function overlapArea(a,b){return b?Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)):0;}
export function placeSelectionTranslation(anchor,bounds,size={},toolbar){
  if(!anchor||!bounds)return null;
  const coordinates=rect=>['left','top','right','bottom'].every(key=>Number.isFinite(rect[key]));
  if(!coordinates(bounds)||!coordinates(anchor)||bounds.right<=bounds.left||bounds.bottom<=bounds.top||anchor.right<anchor.left||anchor.bottom<anchor.top)return null;
  if(anchor.right<=bounds.left||anchor.left>=bounds.right||anchor.bottom<=bounds.top||anchor.top>=bounds.bottom)return null;
  // Coordinates are CSS pixels in the visible PDF/visual-viewport intersection.
  // Retain the ordinary 12px inset, reducing it only for a smaller viewport.
  const gap=12,margin=Math.min(12,(bounds.right-bounds.left)/4,(bounds.bottom-bounds.top)/4);
  const area={left:bounds.left+margin,top:bounds.top+margin,right:bounds.right-margin,bottom:bounds.bottom-margin};
  const availableWidth=area.right-area.left,availableHeight=area.bottom-area.top;
  const requestedWidth=Number.isFinite(size.width)&&size.width>0?size.width:360;
  const requestedHeight=Number.isFinite(size.height)&&size.height>0?size.height:320;
  // A card shorter than 180 px (its content height) needs only its own height in a slot; a taller one may shrink
  // to 180 above the selection before trying below.
  const minWidth=Math.min(280,availableWidth),minHeight=Math.min(180,availableHeight,requestedHeight);
  // Explicit sizes may be remembered manual preferences. Natural card sizes are
  // capped by the caller; a constrained placement never changes that preference.
  const width=Math.max(minWidth,Math.min(requestedWidth,availableWidth));
  const height=Math.max(minHeight,Math.min(requestedHeight,availableHeight));
  const visible={left:Math.max(bounds.left,anchor.left),top:Math.max(bounds.top,anchor.top),right:Math.min(bounds.right,anchor.right),bottom:Math.min(bounds.bottom,anchor.bottom)};
  const obstacle=toolbar&&coordinates(toolbar)?{left:toolbar.left-8,top:toolbar.top-8,right:toolbar.right+8,bottom:toolbar.bottom+8}:null;
  const clampX=x=>Math.max(area.left,Math.min(x,area.right-width));
  const clampY=(y,h)=>Math.max(area.top,Math.min(y,area.bottom-h));
  const candidate=(left,top,h)=>{
    const rect={left,top,right:left+width,bottom:top+h};
    return {left,top,width,maxHeight:h,obstruction:overlapArea(rect,obstacle),overlap:overlapArea(rect,visible)};
  };
  const upperSpace=visible.top-gap-area.top,lowerSpace=area.bottom-visible.bottom-gap;
  const upperHeight=Math.min(height,upperSpace),lowerHeight=Math.min(height,lowerSpace);
  const right=visible.right+gap,left=visible.left-gap-width;
  const positions=[];
  // PD-STC-004: above-right, above-left (shrink above before trying below),
  // then below-right and below-left. Do not clamp a failed diagonal onto text.
  if(upperHeight>=minHeight){positions.push([right,visible.top-gap-upperHeight,upperHeight],[left,visible.top-gap-upperHeight,upperHeight]);}
  if(lowerHeight>=minHeight){positions.push([right,visible.bottom+gap,lowerHeight],[left,visible.bottom+gap,lowerHeight]);}
  for(const [x,y,h] of positions){
    if(x<area.left||x+width>area.right||y<area.top||y+h>area.bottom)continue;
    const value=candidate(x,y,h);
    if(!value.overlap&&!value.obstruction){const {overlap,obstruction,...placed}=value;return placed;}
  }
  // All four diagonal positions failed. Search within the visible PDF bounds,
  // including shortened vertical slots, and minimize covered selection/control.
  const heights=new Set([height,minHeight]);
  for(const h of [upperHeight,lowerHeight,obstacle?.top-area.top,area.bottom-(obstacle?.bottom??area.bottom)]){
    if(Number.isFinite(h)&&h>=minHeight)heights.add(Math.min(height,h));
  }
  const xs=[right,left,visible.left,area.left,area.right-width];
  const options=[];
  for(const h of heights){
    const ys=[visible.top-gap-h,visible.bottom+gap,visible.top,area.top,area.bottom-h];
    if(obstacle)ys.push(obstacle.top-h,obstacle.bottom);
    for(const x of xs)for(const y of ys)options.push(candidate(clampX(x),clampY(y,h),h));
  }
  options.sort((a,b)=>a.obstruction-b.obstruction||a.overlap-b.overlap||b.maxHeight-a.maxHeight);
  const {overlap,obstruction,...placed}=options[0];return placed;
}
