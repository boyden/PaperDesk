import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {createSourceContext} from '../../extension/lib/source-context.js';
import {candidateFromDownload,candidateFromResponse,candidatesFromPage,ownOrigins} from '../../extension/lib/detect.js';
import {createTask,save,addCandidate} from '../../extension/lib/tasks.js';
const own=ownOrigins('http://127.0.0.1:8421'),article='https://journal.example/articles/1',pdf='https://journal.example/articles/1.pdf';
function fixture(){let time=1000;const context=createSourceContext({own:()=>own,now:()=>time});return {context,setTime:n=>{time=n;},capture:(page=article,target=pdf,tabId=1,at=1000)=>context.capture({pageUrl:page,targetUrl:target,capturedAt:at},{url:page,documentId:'doc-'+tabId,tab:{id:tabId}})};}
const request=(extra={})=>({requestId:'request-1',tabId:1,type:'main_frame',url:pdf,timeStamp:1001,initiator:new URL(article).origin,...extra});
const response=(extra={})=>({...request(),statusCode:200,responseHeaders:[{name:'content-type',value:'application/pdf'}],...extra});

test('page save and native PDF action preserve the same original page through redirects and response/download order',()=>{
 for(const order of ['response-first','download-first']){
  const f=fixture();assert.equal(f.capture(),true);f.setTime(1002);f.context.before(request());
  const final='https://cdn.example/paper-binary';f.context.redirect({...request(),redirectUrl:final});
  const headers=response({url:final}),item={url:pdf,finalUrl:final,mime:'application/pdf',filename:'article.pdf',referrer:'https://cdn.example/'};
  const fromPage=candidatesFromPage({url:article,citation:[pdf]},own)[0];let first,second;
  const fromResponse=()=>candidateFromResponse(headers,own,f.context.response(headers));
  const fromDownload=()=>candidateFromDownload(item,own,f.context.download(item));
  [first,second]=order==='response-first'?[fromResponse(),fromDownload()]:[fromDownload(),fromResponse()];
  assert.equal(fromPage.pageUrl,article);assert.equal(first.pageUrl,article);assert.equal(second.pageUrl,article);
  const initial=addCandidate([],first,{id:'stable',now:1}).tasks;
  const repeated=addCandidate(initial,second,{id:'not-used',now:2}).tasks;
  assert.equal(repeated[0].id,'stable');assert.equal(repeated[0].pageUrl,article);
 }
});

test('explicit new-tab opener and late context correlate only the same target request',()=>{
 const f=fixture();f.setTime(1005);f.context.before(request({tabId:2,timeStamp:1003}));
 assert.equal(f.context.response(response({tabId:2})), '');
 assert.equal(f.capture(),true);assert.equal(f.context.source('request-1'),null,'unrelated tab is not guessed');
 f.context.opened({id:2,openerTabId:1});assert.equal(f.context.source('request-1'),article);
 assert.equal(f.context.response(response({tabId:2})),article);
 assert.equal(f.context.response(response({requestId:'different',tabId:3})), '');
});

test('parallel different PDFs keep their own source; indistinguishable same-URL downloads remain unknown',()=>{
 const f=fixture(),other='https://other.example/paper',otherPdf='https://files.example/other.pdf';
 f.capture();f.capture(other,otherPdf,2);f.setTime(1005);
 f.context.before(request());f.context.before(request({requestId:'request-2',tabId:2,url:otherPdf}));
 assert.equal(f.context.download({url:pdf}),article);assert.equal(f.context.download({url:otherPdf}),other);
 f.capture(other,pdf,2,1004);f.context.before(request({requestId:'request-3',tabId:2,timeStamp:1005}));
 assert.equal(f.context.response(response({requestId:'request-3',tabId:2})),other);
 assert.equal(f.context.download({url:pdf,referrer:article}),'','no download ID-to-request proof means no guess between parallel origins');
});

test('HTML-reader document inherits the original PDF action, without changing the source to the reader or file server',()=>{
 const f=fixture(),reader='https://journal.example/reader/1',actual='https://files.example/current.pdf';
 f.capture(article,reader);f.setTime(1002);f.context.before(request({url:reader}));
 f.context.ready({url:reader,documentId:'reader-doc',tab:{id:1}});
 const headers=response({requestId:'embedded',type:'sub_frame',url:actual,parentDocumentId:'reader-doc'});
 assert.equal(f.context.response(headers),article);
 assert.equal(f.context.download({url:actual}),article);
});

test('a pinned parent document can prove a reader source; a later tab URL is never consulted',()=>{
 const f=fixture(),reader='https://repository.example/reader/3',headers=response({type:'sub_frame',parentDocumentId:'exact-parent'});
 assert.equal(f.context.response(headers),'');
 assert.equal(f.context.documentSource(headers,reader),reader);
 assert.equal(f.context.response(headers),reader);
});

test('real root, reader and direct PDF pages are valid sources; secrets and unrelated messages are rejected',()=>{
 for(const page of ['https://repository.example/', 'https://repository.example/reader/9', pdf]){
  const f=fixture();assert.equal(f.capture(page),true);f.setTime(1002);assert.equal(f.context.response(response()),page);
 }
 const f=fixture();assert.equal(f.context.response(response({initiator:undefined})),pdf);
 assert.equal(candidateFromDownload({url:pdf,mime:'application/pdf',referrer:pdf},own).pageUrl,pdf);
 assert.equal(f.context.download({url:pdf,referrer:'https://journal.example/'}),'','Origin-only referrer alone does not prove root was the visited page');
 assert.equal(f.context.capture({pageUrl:article,targetUrl:pdf,capturedAt:1000},{url:'https://unrelated.example/',tab:{id:1}}),false);
 assert.equal(f.context.capture({pageUrl:article+'?X-Amz-Signature=secret',targetUrl:pdf,capturedAt:1000},{url:article+'?X-Amz-Signature=secret',tab:{id:1}}),false);
 assert.equal(f.context.capture({pageUrl:'http://127.0.0.1:8421/',targetUrl:pdf,capturedAt:1000},{url:'http://127.0.0.1:8421/',tab:{id:1}}),false);
});

test('after Save, retry and a later page check cannot change the request source or folders',()=>{
 const initial={...createTask({url:pdf,source:'response',pageUrl:pdf,browserRequestId:'original'},{id:'same',now:1}),folders:['keep']};
 const later={url:pdf,source:'page',pageUrl:article,title:'Article title'};
 const unsent=addCandidate([initial],later,{activeTab:true}).tasks[0];
 assert.equal(unsent.pageUrl,pdf,'a direct PDF source is not demoted by its URL form');
 const queued=save(initial,['keep'],2),changed=addCandidate([queued],later,{activeTab:true}).tasks[0];
 assert.deepEqual(changed,queued);assert.equal(changed.pageUrl,pdf);assert.deepEqual(changed.folders,['keep']);
});

test('stale or closed action contexts do not become a navigation history',()=>{
 const f=fixture();f.capture();f.setTime(40_000);
 assert.equal(f.context.download({url:pdf}), '');
 f.capture(article,pdf,1,40_000);f.context.closed(1);assert.equal(f.context.download({url:pdf}), '');
});

test('passive page hook observes trusted PDF actions only and never prevents navigation or fetches',async()=>{
 const calls=[],listeners=new Map();const sandbox={chrome:{runtime:{sendMessage:body=>{calls.push(body);return Promise.resolve();}}},document:{addEventListener:(name,fn)=>listeners.set(name,fn)},location:{href:article},Date:{now:()=>1000}};
 vm.runInNewContext(await readFile(new URL('../../extension/source-capture.js',import.meta.url),'utf8'),sandbox);
 assert.deepEqual(calls.map(body=>body.type),['sourceDocument']);
 const node={href:pdf,textContent:'Download PDF',getAttribute:()=>null,matches:()=>true};
 const event={isTrusted:true,type:'click',composedPath:()=>[node],preventDefault:()=>assert.fail('must not hijack the page')};
 listeners.get('click')({...event,isTrusted:false});assert.equal(calls.length,1);
 listeners.get('click')(event);assert.equal(calls.length,2);assert.equal(calls[1].pageUrl,article);assert.equal(calls[1].targetUrl,pdf);
 node.href='https://journal.example/about';node.textContent='About';listeners.get('click')(event);assert.equal(calls.length,2);
 assert.equal('fetch' in sandbox,false);assert.deepEqual([...listeners.keys()],['click','auxclick','keydown']);
});

test('a slow in-flight PDF retains the captured source beyond the gesture window and a worker rebuild',()=>{
 const f=fixture();f.capture();f.context.before(request());
 f.setTime(90_000);const stored=JSON.parse(JSON.stringify(f.context.snapshot()));
 const rebuilt=createSourceContext({own:()=>own,now:()=>90_000});rebuilt.restore(stored);
 const final='https://files.example/slow-download.pdf';rebuilt.redirect({...request(),redirectUrl:final});
 const headers=response({url:final,timeStamp:90_001});
 assert.equal(rebuilt.response(headers),article);
 assert.equal(rebuilt.download({url:pdf,finalUrl:final,referrer:'https://files.example/'}),article);
});

test('terminal contexts have a fixed short window; errors and Save/cancel drop only their own routing state',()=>{
 const f=fixture();f.capture();f.context.before(request());f.setTime(2000);f.context.ended(request());
 f.setTime(31_999);assert.equal(f.context.download({url:pdf}),article);
 f.context.ended(request());f.setTime(32_001);assert.equal(f.context.download({url:pdf}),'','polling or repeated completion did not renew the deadline');
 const g=fixture();g.capture();g.context.before(request());g.context.freeze({browserRequestId:'request-1',url:pdf,pageUrl:article});
 assert.equal(g.context.snapshot().requests.length,0);assert.equal(g.context.snapshot().launches.length,0);
 const h=fixture();h.capture();h.context.before(request());h.context.ended(request(),true);assert.equal(h.context.snapshot().requests.length,0);
});

test('leaving a derived reader drops its context without dropping another document or active request',()=>{
 const f=fixture(),reader='https://journal.example/reader/1';f.capture(article,reader);f.context.before(request({url:reader}));
 f.context.ready({url:reader,documentId:'reader-doc',frameId:0,tab:{id:1}});
 assert.equal(f.context.snapshot().documents.length,1);
 f.context.navigated(1,reader+'#figure-2');assert.equal(f.context.snapshot().documents.length,1);
 f.context.navigated(1,'https://unrelated.example/');assert.equal(f.context.snapshot().documents.length,0);
 assert.equal(f.context.source('request-1'),article,'the original in-flight request already owns its snapshot');
});


test('A10 download routing pins only the unique observed request and follows its redirect aliases',()=>{
 const f=fixture();f.context.before(request());
 assert.equal(f.context.downloadRequest({url:pdf}),'request-1','unproven source still owns its unique request');
 const final='https://files.example/A10-final.pdf';f.context.redirect({...request(),redirectUrl:final});
 assert.equal(f.context.downloadRequest({url:pdf,finalUrl:final}),'request-1');
 f.context.before(request({requestId:'competing-request',tabId:2}));
 assert.equal(f.context.downloadRequest({url:pdf,finalUrl:final}),'','two matching requests are not distinguishable');
 f.context.ended({requestId:'competing-request'},true);
 assert.equal(f.context.downloadRequest({finalUrl:final}),'request-1');
 f.context.freeze({browserRequestId:'request-1',url:final,pageUrl:''});
 assert.equal(f.context.downloadRequest({url:pdf}),'','Save/cancel releases the association');
});
