export function snapshotSelection(selection){
  const copy=JSON.parse(JSON.stringify(selection||{}));
  const quote=String(copy.quote||'').trim(),page=Number(copy.page)||copy.segments?.[0]?.page||1;
  const segments=copy.segments?.length?copy.segments:[{page,quote,rects:copy.rects||[]}];
  return {key:String(copy.key||JSON.stringify({quote,page,segments})),quote,page,rects:copy.rects||segments[0]?.rects||[],segments};
}
function check(signal){if(signal?.aborted){const error=new Error('Aborted');error.name='AbortError';throw error;}}

// No global fetch: requests are injected so the complete pipeline is testable offline.
export async function runSelectionTranslation(paperId,selection,request,{signal}={}){
  const snapshot=snapshotSelection(selection);
  const characters=Math.max(snapshot.quote.length,snapshot.segments.reduce((n,s)=>n+String(s.quote||'').length,0));
  if(!snapshot.quote)throw new Error('请先选择要翻译的文字。');
  if(characters>20000)throw new Error('这次选区超过 2 万字，请缩小范围后再翻译。');
  check(signal);
  const preview=await request('/translation/preview',{paper_id:paperId,page:snapshot.page,selection:snapshot.quote,segments:snapshot.segments,mode:'translate_selection',question:'完整翻译所选文字，保留公式、数字和引用标号。',automatic_selection:true},signal);
  check(signal);
  if(!preview?.token)throw new Error('翻译暂时无法开始，请重试。');
  if(preview.selection_action!==true)throw new Error('请在阅读设置中启用自动翻译，或使用工具栏手动翻译。');
  if(preview.engine!=='translation'&&preview.remote!==false)throw new Error('自动翻译仅使用公开翻译引擎或本机模型，请调整翻译设置。');
  const response=await request(preview.engine==='translation'?'/translation/run':'/ai/run',{token:preview.token,action:'translate_selection'},signal);check(signal);
  const rows=await request(`/papers/${paperId}/translations`,undefined,signal);check(signal);
  const saved=(Array.isArray(rows)?rows:[]).filter(row=>row.batch===preview.token).sort((a,b)=>(a.created||0)-(b.created||0));
  const content=saved.map(row=>String(row.translated||'').trim()).filter(Boolean).join('\n\n');
  if(!content)throw new Error('暂时没有收到译文，请重试。');
  const expected=preview.engine==='translation'?(preview.payload?.requests?.length||response.total||saved.length):1;
  const completed=Math.min(Number.isFinite(response.completed)?response.completed:saved.length,saved.length),total=Math.max(Number.isFinite(response.total)?response.total:expected,expected);
  const partial=Boolean(response.partial)||completed<total||saved.length<expected;
  return {token:preview.token,content,rows:saved,partial,completed,total,provider:preview.review?.service||saved[0]?.provider||'本机模型',response};
}

export function startSelectionTranslation({paperId,selection,request,onState,onComplete,delay=400,schedule=setTimeout,cancelSchedule=clearTimeout}){
  const snapshot=snapshotSelection(selection),controller=new AbortController();let active=true;
  onState({status:'waiting',key:snapshot.key});
  const timer=schedule(async()=>{
    if(!active)return;onState({status:'loading',key:snapshot.key});
    try{
      const result=await runSelectionTranslation(paperId,snapshot,request,{signal:controller.signal});
      if(!active)return;onState({status:result.partial?'partial':'success',key:snapshot.key,...result});
      try{Promise.resolve(onComplete?.(result)).catch(()=>{});}catch{}
    }catch(error){if(active&&error.name!=='AbortError')onState({status:'error',key:snapshot.key,error:error.message||'翻译失败，请重试。'});}
  },delay);
  return {cancel(){active=false;cancelSchedule(timer);controller.abort();}};
}

export function selectionNote(selection,result,content=result?.content){
  if(result?.partial)throw new Error('译文尚未完整返回，请重试完成后再加入笔记。');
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

function overlap(a,b){return b&&a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;}
export function placeSelectionTranslation(anchor,bounds,size={},toolbar){
  const margin=12,width=Math.max(160,Math.min(390,bounds.right-bounds.left-2*margin));
  const height=Math.min(size.height||320,480,Math.max(100,bounds.bottom-bounds.top-2*margin));
  const clampX=x=>Math.max(bounds.left+margin,Math.min(x,bounds.right-width-margin));
  const clampY=y=>Math.max(bounds.top+margin,Math.min(y,bounds.bottom-height-margin));
  const obstacle=toolbar?{left:toolbar.left-8,right:toolbar.right+8,top:toolbar.top-8,bottom:toolbar.bottom+8}:null;
  const candidates=anchor?[[anchor.right+12,anchor.top],[anchor.left-width-12,anchor.top],[anchor.left,anchor.bottom+16],[bounds.right-width-margin,bounds.bottom-height-margin]]:[[bounds.right-width-margin,bounds.bottom-height-margin]];
  for(const [x,y] of candidates){
    const left=clampX(x),top=clampY(y),rect={left,top,right:left+width,bottom:top+height};
    if(!overlap(rect,obstacle))return {left,top,width,maxHeight:Math.min(480,bounds.bottom-top-margin)};
  }
  const above=Math.max(0,(obstacle?.top||bounds.top)-bounds.top-margin),below=Math.max(0,bounds.bottom-(obstacle?.bottom||bounds.top)-margin);
  const useBelow=below>=above,available=Math.max(0,useBelow?below:above);
  return {left:clampX(bounds.right-width-margin),top:useBelow?(obstacle?.bottom||bounds.top)+1:bounds.top+margin,width,maxHeight:available};
}
