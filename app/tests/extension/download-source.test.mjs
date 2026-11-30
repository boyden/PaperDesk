import test from 'node:test';
import assert from 'node:assert/strict';
import {candidateFromDownload,ownOrigins} from '../../extension/lib/detect.js';
import {createClient} from '../../extension/lib/paperdesk.js';
import {addCandidate,createTask,save} from '../../extension/lib/tasks.js';
const article='https://www.nature.com/articles/s41586-026-11301-0',pdf=article+'.pdf',own=ownOrigins('http://127.0.0.1:8421');
const download=extra=>candidateFromDownload({id:1,url:pdf,mime:'application/pdf',filename:'paper.pdf',...extra},own);
test('a download retains its exact browser-provided article referrer through the real FormData builder',async()=>{
 const candidate=download({referrer:article}),calls=[];assert.equal(candidate.pageUrl,article);
 const api=createClient({server:'http://127.0.0.1:18500',secret:'synthetic',fetchImpl:async(url,options)=>{calls.push({url,options});return new Response(JSON.stringify({status:'imported',paper:{id:'a'.repeat(32)}}),{status:200});}});
 await api.submit('r1.1800000000000.'+'a'.repeat(32),new TextEncoder().encode('%PDF-controlled'),'paper.pdf',candidate.pageUrl,'',[]);
 assert.equal(calls.length,1);assert.equal(calls[0].url,'http://127.0.0.1:18500/api/extension/v1/imports');assert.equal(calls[0].options.body.get('page_url'),article);
});
test('missing, origin-only, non-web, own-app and signed referrers do not become guessed article sources',()=>{
 for(const referrer of ['',undefined,'https://www.nature.com/','https://www.nature.com','javascript:alert(1)','file:///private/source',article+'?X-Amz-Signature=secret'])assert.equal(download({referrer})?.pageUrl,undefined,String(referrer));
 assert.equal(download({referrer:'http://127.0.0.1:8421/'}),null);
 assert.equal(download({referrer:'https://user:pass@www.nature.com/articles/1?token=secret&view=full#part'}).pageUrl,'https://www.nature.com/articles/1?view=full');
});
test('download referrer enriches an unsent PDF candidate without changing identity, order, folders or time',()=>{
 const old={...createTask({url:pdf,source:'response',filename:'paper.pdf',pageUrl:''},{id:'same-request',now:100}),folders:['folder']};
 const result=addCandidate([old],download({referrer:article}),{id:'ignored',now:200});
 assert.equal(result.added,null);assert.equal(result.tasks[0].pageUrl,article);assert.equal(result.tasks[0].id,old.id);assert.equal(result.tasks[0].created,100);assert.equal(result.tasks[0].updated,100);assert.deepEqual(result.tasks[0].folders,['folder']);
 const response=addCandidate(result.tasks,{url:pdf,source:'response',filename:'paper.pdf',pageUrl:pdf},{id:'ignored',activeTab:true});assert.equal(response.tasks[0].pageUrl,article);
});
test('an existing article and every sent or uncertain task remain frozen',()=>{
 const incoming=download({referrer:article});
 const original=createTask({url:pdf,source:'page',pageUrl:'https://publisher.example/actual-page'},{id:'existing',now:1});
 assert.deepEqual(addCandidate([original],incoming,{id:'ignored'}).tasks,[original]);
 for(const task of [save({...original,source:'download',pageUrl:''},[],2),{...original,source:'download',pageUrl:'',attempts:1},{...original,source:'download',pageUrl:'',reconcile:true}])assert.deepEqual(addCandidate([task],incoming,{id:'ignored'}).tasks,[task]);
});
