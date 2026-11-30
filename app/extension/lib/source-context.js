// Only pending PDF gestures and their browser requests, not a browsing history.
// A source is the captured launching document; URL shape and entry type never rank it.
import {isWebUrl,isOwnUrl,normalizeUrl,knownPageUrl,downloadReferrer} from './detect.js';
const WINDOW_MS=30_000,MAX_PENDING=64;
const PDF_HINT=/(?:\.pdf(?:$|[?#])|\/(?:pdf|pdfdirect)\/|\/pdfft|showpdf)/i;
export function createSourceContext({own=()=>new Set(),now=()=>Date.now()}={}){
 const launches=[],requests=new Map(),openers=new Map(),documents=new Map();
 const valid=value=>knownPageUrl(value,own());
 function prune(){const cutoff=now()-WINDOW_MS;
  for(let i=launches.length-1;i>=0;i--)if(launches[i].at<cutoff)launches.splice(i,1);
  // A slow response is still the same active request; only terminal routing expires.
  for(const [id,r] of requests)if(Number.isFinite(r.endedAt)&&r.endedAt<cutoff)requests.delete(id);
  for(const [id,r] of openers)if(r.at<cutoff)openers.delete(id);
  while(launches.length>MAX_PENDING)launches.shift();
  while(requests.size>MAX_PENDING)requests.delete(requests.keys().next().value);
  while(openers.size>MAX_PENDING)openers.delete(openers.keys().next().value);
  while(documents.size>MAX_PENDING)documents.delete(documents.keys().next().value);
 }
 const sameTab=(launch,tab)=>launch.tabId===tab||openers.get(tab)?.parent===launch.tabId;
 function matches(r){return launches.filter(l=>(!l.requestId||l.requestId===r.id)&&sameTab(l,r.tabId)&&l.at<=r.at&&(l.target?r.urls.has(l.target):r.initiator===new URL(l.pageUrl).origin));}
 function unique(values){const found=new Set(values.filter(Boolean));return found.size===1?[...found][0]:'';}
 function bind(r){
  const found=matches(r),pages=new Set(found.map(l=>l.pageUrl));
  const document=documents.get(r.parentDocumentId)||documents.get(r.documentId);
  if(!found.length&&document?.tabId===r.tabId)pages.add(document.pageUrl);
  if(r.documentPage)pages.add(r.documentPage);
  if(r.pageUrl)pages.add(r.pageUrl);
  r.proven=pages.size>0;
  if(pages.size>1)r.ambiguous=true;
  if(r.proven)r.pageUrl=r.ambiguous?'':unique([...pages]);
  if(r.pageUrl)for(const launch of found)launch.requestId=r.id;
  return r.pageUrl;
 }
 function capture(body,sender){
  prune();
  const page=valid(body?.pageUrl),senderPage=valid(sender?.url||sender?.tab?.url);
  const tabId=sender?.tab?.id,at=Number(body?.capturedAt);
  if(!Number.isInteger(tabId)||tabId<0||!page||page!==senderPage||!Number.isFinite(at)||at>now()||at<now()-WINDOW_MS)return false;
  const target=body.targetUrl?normalizeUrl(body.targetUrl):'';
  if(target&&(!isWebUrl(target)||isOwnUrl(target,own())))return false;
  // Identical event delivery is harmless; the original capture time never renews.
  if(!launches.some(l=>l.tabId===tabId&&l.at===at&&l.target===target))launches.push({tabId,pageUrl:page,target,at});
  for(const r of requests.values())bind(r);
  return true;
 }
 function before(details,knownPdf=false){
  prune();if(!details?.requestId||!(details.tabId>=0)||!isWebUrl(details.url)||isOwnUrl(details.url,own()))return;
  const url=normalizeUrl(details.url),at=Number.isFinite(details.timeStamp)?details.timeStamp:now();
  let r=requests.get(details.requestId);
  if(!r){r={id:details.requestId,urls:new Set([url]),tabId:details.tabId,at,pageUrl:'',initiator:details.initiator,documentId:details.documentId,parentDocumentId:details.parentDocumentId};
   if(!knownPdf&&!PDF_HINT.test(url)&&!matches(r).length&&!launches.some(l=>l.target===url)&&!documents.has(r.parentDocumentId)&&!documents.has(r.documentId))return;
   requests.set(details.requestId,r);
  }else r.urls.add(url);
  bind(r);
 }
 function redirect(details){
  const r=requests.get(details?.requestId);if(!r)return;
  for(const value of [details.url,details.redirectUrl])if(isWebUrl(value))r.urls.add(normalizeUrl(value));
  bind(r);
 }
 function ready(sender){
  prune();if(!sender?.documentId||!(sender?.tab?.id>=0)||!isWebUrl(sender.url))return;
  const url=normalizeUrl(sender.url),tabId=sender.tab.id;
  for(const [id,d] of documents)if(d.tabId===tabId&&d.frameId===(sender.frameId??0)&&id!==sender.documentId)documents.delete(id);
  let related=[...requests.values()].filter(r=>r.tabId===tabId&&r.urls.has(url));
  const active=related.filter(r=>!Number.isFinite(r.endedAt));if(active.length)related=active;
  const pages=related.map(bind);
  if(pages.some(page=>!page))return;
  const pending=launches.filter(l=>!l.requestId&&sameTab(l,tabId)&&l.target===url);
  pages.push(...pending.map(l=>l.pageUrl));
  const pageUrl=unique(pages);
  if(pageUrl){documents.set(sender.documentId,{tabId,frameId:sender.frameId??0,receiverUrl:url,pageUrl,at:now()});for(const launch of pending)launch.requestId='document:'+sender.documentId;}
 }
 function documentSource(details,pageUrl){
  before(details,true);const r=requests.get(details.requestId),page=valid(pageUrl);
  if(!r||!page)return '';
  r.documentPage=page;return bind(r);
 }
 function response(details){
  before(details,true);const r=requests.get(details?.requestId);
  if(r&&bind(r))return r.pageUrl;
  // A navigation with no launching document is the direct PDF page itself.
  return !r?.proven&&details?.type==='main_frame'&&!details.initiator?valid(details.url):'';
 }
 function downloadRequests(item){
  prune();const urls=new Set([item?.url,item?.finalUrl].filter(isWebUrl).map(normalizeUrl));
  return {urls,related:[...requests.values()].filter(r=>[...urls].some(url=>r.urls.has(url)))};
 }
 // Pin only one already-observed browser request, even when its source proof is late.
 function downloadRequest(item){const {related}=downloadRequests(item);return related.length===1?related[0].id:'';}
 function download(item){
  const {urls,related}=downloadRequests(item);
  const pages=related.map(bind);
  if(related.length){const page=unique(pages);return page&&pages.every(Boolean)?page:'';}
  const matching=launches.filter(l=>l.target&&urls.has(l.target));
  if(matching.length)return unique(matching.map(l=>l.pageUrl));
  return downloadReferrer(item,own());
 }
 function opened(tab){prune();if(Number.isInteger(tab?.id)&&Number.isInteger(tab?.openerTabId)){openers.set(tab.id,{parent:tab.openerTabId,at:now()});for(const r of requests.values())if(r.tabId===tab.id)bind(r);}}
 function closed(id){openers.delete(id);for(const [tab,r] of openers)if(r.parent===id)openers.delete(tab);
  for(let i=launches.length-1;i>=0;i--)if(launches[i].tabId===id)launches.splice(i,1);
  for(const [key,r] of requests)if(r.tabId===id)requests.delete(key);
  for(const [key,r] of documents)if(r.tabId===id)documents.delete(key);
 }
 function navigated(tabId,url){for(const [id,d] of documents)if(d.tabId===tabId&&d.receiverUrl!==normalizeUrl(url))documents.delete(id);}
 function source(id){prune();const r=requests.get(id);if(r)bind(r);return r?.proven?r.pageUrl:null;}
 function drop(id){
  const r=requests.get(id);requests.delete(id);if(r?.parentDocumentId)documents.delete(r.parentDocumentId);
  for(let i=launches.length-1;i>=0;i--)if(launches[i].requestId===id)launches.splice(i,1);
 }
 function ended(details,error=false){const r=requests.get(details?.requestId);if(!r)return;if(error)drop(details.requestId);else r.endedAt??=now();}
 function freeze(task){
  if(task?.browserRequestId)drop(task.browserRequestId);
  const url=normalizeUrl(task?.url);
  for(const [id,r] of requests)if(r.urls.has(url)&&(!task.pageUrl||r.pageUrl===task.pageUrl))drop(id);
  for(let i=launches.length-1;i>=0;i--)if(launches[i].target===url&&(!task.pageUrl||launches[i].pageUrl===task.pageUrl))launches.splice(i,1);
 }
 function snapshot(){prune();return {launches:[...launches],requests:[...requests.values()].map(r=>({...r,urls:[...r.urls]})),documents:[...documents],openers:[...openers]};}
 function restore(value){
  if(!value||!Array.isArray(value.launches)||!Array.isArray(value.requests)||!Array.isArray(value.documents)||!Array.isArray(value.openers))return;
  for(const l of value.launches.slice(-MAX_PENDING))if(l&&Number.isInteger(l.tabId)&&valid(l.pageUrl)&&Number.isFinite(l.at)&&(!l.target||isWebUrl(l.target)))launches.push({...l,pageUrl:valid(l.pageUrl)});
  for(const r of value.requests.slice(-MAX_PENDING))if(r&&typeof r.id==='string'&&Number.isInteger(r.tabId)&&Number.isFinite(r.at)&&Array.isArray(r.urls)&&r.urls.every(isWebUrl)&&(!r.pageUrl||valid(r.pageUrl)))requests.set(r.id,{...r,pageUrl:valid(r.pageUrl),urls:new Set(r.urls)});
  for(const entry of value.documents.slice(-MAX_PENDING)){if(!Array.isArray(entry)||entry.length!==2)continue;const [id,d]=entry;if(d&&typeof id==='string'&&Number.isInteger(d.tabId)&&valid(d.pageUrl))documents.set(id,{...d,pageUrl:valid(d.pageUrl)});}
  for(const entry of value.openers.slice(-MAX_PENDING)){if(!Array.isArray(entry)||entry.length!==2)continue;const [id,o]=entry;if(o&&Number.isInteger(id)&&Number.isInteger(o.parent)&&Number.isFinite(o.at))openers.set(id,o);}
  prune();
 }
 return {capture,before,redirect,ready,documentSource,response,download,downloadRequest,opened,closed,navigated,source,drop,freeze,ended,snapshot,restore};
}
