import test from 'node:test';
import assert from 'node:assert/strict';
import {controlledDownload,downloadFilename,exportFiles} from '../../web/src/shared/controlledDownload.js';

function browser(response){
  const events=[],timers=[],saved=[];
  const environment={location:{origin:'http://127.0.0.1:8421'},document:{body:{appendChild(node){events.push('append');}},createElement(tag){assert.equal(tag,'a');return {click(){saved.push({href:this.href,filename:this.download});},remove(){events.push('remove');}};}},
    URL:{createObjectURL(blob){events.push(['create',blob.size]);return 'blob:synthetic';},revokeObjectURL(url){events.push(['revoke',url]);}},
    setTimeout(fn,delay){assert.equal(delay,1000);timers.push(fn);},async fetch(url,options){events.push(['fetch',url,options]);return typeof response==='function'?response():response;}};
  return {environment,events,timers,saved};
}

test('only validated same-origin bytes become a Blob download with a sanitized real filename and released URL',async()=>{
  const b=browser(new Response('PK synthetic ZIP',{headers:{'content-type':'application/zip','content-disposition':"attachment; filename*=UTF-8''%E7%AC%94%E8%AE%B0.zip"}}));
  const result=await controlledDownload('/api/papers/abc/export/md',exportFiles.md,b.environment);
  assert.equal(result.filename,'笔记.zip');assert.equal(result.bytes,16);assert.equal(result.mime,'application/zip');
  assert.deepEqual(b.saved,[{href:'blob:synthetic',filename:'笔记.zip'}]);
  const request=b.events[0];assert.equal(request[1],'http://127.0.0.1:8421/api/papers/abc/export/md');
  assert.equal(request[2].credentials,'same-origin');assert.equal(request[2].redirect,'error');assert.equal(request[2].headers.Accept,'application/zip');
  assert.equal(b.timers.length,1);b.timers[0]();assert.deepEqual(b.events.at(-1),['revoke','blob:synthetic']);
});

test('HTTP JSON errors, wrong MIME, empty bodies and network failures save nothing and preserve the current page model',async()=>{
  for(const response of [
    new Response(JSON.stringify({detail:'同源校验拒绝'}),{status:403,headers:{'content-type':'application/json'}}),
    new Response('{"detail":"not a document"}',{headers:{'content-type':'application/json'}}),
    new Response('wrong file',{headers:{'content-type':'text/html'}}),
    new Response('',{headers:{'content-type':'application/zip'}}),
    ()=>{throw new TypeError('Failed to fetch');},
  ]){
    const b=browser(response),reader={url:'/p/abc',page:17,offset:.6,draft:'未保存的笔记'},before=structuredClone(reader);
    await assert.rejects(controlledDownload('/api/papers/abc/export/md',exportFiles.md,b.environment));
    assert.deepEqual(reader,before);assert.deepEqual(b.saved,[]);assert.equal(b.events.length,1);assert.deepEqual(b.timers,[]);
  }
});

test('foreign URLs, non-API paths and redirected responses are rejected without document navigation',async()=>{
  for(const href of ['https://elsewhere.invalid/api/file','/settings','file:///etc/passwd']){
    const b=browser(null);await assert.rejects(controlledDownload(href,exportFiles.bib,b.environment),/下载地址无效/);assert.deepEqual(b.events,[]);
  }
  const response=new Response('data',{headers:{'content-type':'text/plain'}});Object.defineProperty(response,'redirected',{value:true});
  const b=browser(response);await assert.rejects(controlledDownload('/api/export/bibtex',exportFiles.bib,b.environment));assert.deepEqual(b.saved,[]);
});

test('aborted responses never start a save and filenames cannot create paths or control characters',async()=>{
  const controller=new AbortController();controller.abort();
  const b=browser(new Response('bytes',{headers:{'content-type':'text/plain'}}));
  await assert.rejects(controlledDownload('/api/export/bibtex',{...exportFiles.bib,signal:controller.signal},b.environment),{name:'AbortError'});assert.deepEqual(b.saved,[]);
  assert.equal(downloadFilename('attachment; filename="../../refs.bib"','fallback.bib'),'refs.bib');
  assert.equal(downloadFilename("attachment; filename*=UTF-8''..%2F%00refs.bib",'fallback.bib'),'refs.bib');
  assert.equal(downloadFilename("attachment; filename*=UTF-8''%broken; filename=okay.bib",'fallback.bib'),'okay.bib');
});
