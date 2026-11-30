// Passive PDF-action context only. No page scan, fetch, import or navigation interception.
// Installed dynamically only on the sites Chrome already granted to this extension.
(()=>{
 if(globalThis.__paperdeskSourceCapture)return;
 globalThis.__paperdeskSourceCapture=true;
 // The worker retains this only when the document is the exact destination of
 // an already observed PDF action (for example a publisher's HTML reader).
 chrome.runtime.sendMessage({type:'sourceDocument'}).catch(()=>{});
 function capture(event){
  if(!event.isTrusted||event.type==='keydown'&&event.key!=='Enter')return;
  const path=event.composedPath?.()||[];
  const node=path.find(n=>n?.matches?.('a[href],button,input[type="button"],input[type="submit"]'))||event.target?.closest?.('a[href],button,input[type="button"],input[type="submit"]');
  if(!node)return;
  const href=node.href||'',label=[node.textContent,node.getAttribute('aria-label'),node.getAttribute('title'),node.value].filter(Boolean).join(' ');
  if(!/\.pdf(?:$|[?#])|\/(?:pdf|pdfdirect)\/|\/pdfft|showpdf/i.test(href)&&!(/\bpdf\b/i.test(label)||node.getAttribute('type')==='application/pdf'))return;
  chrome.runtime.sendMessage({type:'sourceLaunch',pageUrl:location.href,targetUrl:/^https?:/i.test(href)?href:'',capturedAt:Date.now()}).catch(()=>{});
 }
 document.addEventListener('click',capture,true);
 document.addEventListener('auxclick',capture,true);
 document.addEventListener('keydown',capture,true);
})();
