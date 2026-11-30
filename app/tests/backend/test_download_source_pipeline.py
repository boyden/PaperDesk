"""Browser detection -> actual FormData fields -> real local import route -> PDF-bound source, no publisher traffic."""
import json
import subprocess
from pathlib import Path
from test_browser_extension import pair, ext, pdf
from test_paper_sources import make_client, source, rows

APP=Path(__file__).resolve().parents[2]


def test_download_source_form_reaches_current_pdf_binding_and_same_request_replays(tmp_path):
    script="""
import {candidateFromDownload,ownOrigins} from './extension/lib/detect.js';
import {createClient} from './extension/lib/paperdesk.js';
const article='https://www.nature.com/articles/s41586-026-11301-0';
const candidate=candidateFromDownload({id:1,url:article+'.pdf',mime:'application/pdf',filename:'paper.pdf',referrer:article},ownOrigins('http://127.0.0.1:8421'));
let fields;const api=createClient({server:'http://127.0.0.1:18500',fetchImpl:async(url,options)=>{fields=Object.fromEntries([...options.body].filter(([key])=>key!=='file'));return new Response(JSON.stringify({status:'imported'}),{status:200});}});
await api.submit(`r1.${Date.now()-1000}.`+'a'.repeat(32),new TextEncoder().encode('%PDF-fixture'),'paper.pdf',candidate.pageUrl,'',[]);
console.log(JSON.stringify(fields));
"""
    result=subprocess.run(['node','--input-type=module','-e',script],cwd=APP,check=True,text=True,capture_output=True)
    fields=json.loads(result.stdout)
    assert fields['page_url']=='https://www.nature.com/articles/s41586-026-11301-0'
    raw=pdf('Controlled download source pipeline')
    with make_client(tmp_path/'data') as client:
        secret=pair(client)['secret']
        def submit():return client.post('/api/extension/v1/imports',data=fields,files={'file':('paper.pdf',raw,'application/pdf')},headers=ext(secret))
        first=submit();assert first.status_code==200,first.text
        pid=first.json()['paper']['id']
        assert source(client,pid)=={'kind':'web','url':fields['page_url']}
        assert rows(client,pid)==[('web',fields['page_url'],1)]
        repeat=submit();assert repeat.json()['replayed'] and repeat.json()['paper']['id']==pid
        with client.ctx.connect() as c:
            assert c.execute('SELECT COUNT(*) FROM papers').fetchone()[0]==1


def test_captured_origin_survives_slow_restart_and_redirect_through_form_to_current_pdf(tmp_path):
    script="""
import {createSourceContext} from './extension/lib/source-context.js';
import {candidateFromDownload,candidatesFromPage,ownOrigins} from './extension/lib/detect.js';
import {createClient} from './extension/lib/paperdesk.js';
const own=ownOrigins('http://127.0.0.1:8421'),initial='https://publisher.example/download/paper.pdf',final='https://files.example/blob.pdf';
const pages=['https://publisher.example/articles/one','https://repository.example/reader/one','https://repository.example/','https://publisher.example/open.pdf'];
const results=[];
for(const [index,page] of pages.entries()){
 const start=Date.now()-90_000;
 const first=createSourceContext({own:()=>own,now:()=>start+2});
 if(!first.capture({pageUrl:page,targetUrl:initial,capturedAt:start},{url:page,documentId:'document-'+index,tab:{id:index}}))throw new Error('capture failed');
 first.before({requestId:'download-'+index,tabId:index,type:'main_frame',url:initial,timeStamp:start+1});
 const restarted=createSourceContext({own:()=>own,now:()=>Date.now()});restarted.restore(JSON.parse(JSON.stringify(first.snapshot())));
 restarted.redirect({requestId:'download-'+index,url:initial,redirectUrl:final});
 const download={id:index,url:initial,finalUrl:final,mime:'application/pdf',filename:'paper.pdf',referrer:'https://files.example/'};
 const candidate=candidateFromDownload(download,own,restarted.download(download));
 const checked=candidatesFromPage({url:page,citation:[initial]},own)[0];
 if(candidate.pageUrl!==checked.pageUrl)throw new Error('same-page entries diverged');
 let fields;const api=createClient({server:'http://127.0.0.1:18500',fetchImpl:async(url,options)=>{fields=Object.fromEntries([...options.body].filter(([key])=>key!=='file'));return new Response(JSON.stringify({status:'imported'}),{status:200});}});
 await api.submit('r1.'+(Date.now()-1000)+'.'+crypto.randomUUID().replaceAll('-',''),new TextEncoder().encode('%PDF-fixture'),'paper.pdf',candidate.pageUrl);
 results.push({page,fields});
}
console.log(JSON.stringify(results));
"""
    result = subprocess.run(['node', '--input-type=module', '-e', script], cwd=APP, check=True, text=True, capture_output=True)
    for index, item in enumerate(json.loads(result.stdout)):
        fields = item['fields']
        assert fields['page_url'] == item['page']
        assert 'source_url' not in fields and 'article_url' not in fields
        with make_client(tmp_path / ('origin-' + str(index))) as client:
            secret = pair(client)['secret']
            raw = pdf('Captured origin pipeline ' + str(index))
            def send():
                return client.post('/api/extension/v1/imports', data=fields,
                                   files={'file': ('paper.pdf', raw, 'application/pdf')}, headers=ext(secret))
            saved = send()
            assert saved.status_code == 200, saved.text
            pid = saved.json()['paper']['id']
            assert source(client, pid) == {'kind': 'web', 'url': item['page']}
            assert rows(client, pid) == [('web', item['page'], 1)]
            repeated = send()
            assert repeated.json()['replayed'] and repeated.json()['paper']['id'] == pid
            assert source(client, pid) == {'kind': 'web', 'url': item['page']}
