from datetime import datetime
import uuid
import json
import time
import sqlite3
from unittest.mock import AsyncMock, patch
from zoneinfo import ZoneInfo

import httpx
import pytest
from api_contract_helpers import create_note, update_note, update_paper
from test_core_api import client, connect
from test_reader_details import paper, clean_added_records
from backend import app as backend
from backend.notes import rules as note_rules
from backend.library.readpaper_sources import stable
from test_readpaper_report import add_source


def test_discovery_one_action_binds_only_its_query_and_keeps_validation_and_origin_guards():
    query='A synthetic query about cells'
    registered={route.path for route in backend.app.routes}
    assert not {'/api/discover/preview','/api/discover/run','/api/metadata-repair/preview','/api/metadata-repair/run'} & registered
    with patch('httpx.AsyncClient') as transport:
        assert client.get('/api/discover',params={'q':query}).status_code==404
        assert client.post('/api/discover/preview',json={'query':query}).status_code==405
        assert client.post('/api/discover/run',json={'token':'old','approval':'Send'}).status_code==405
        for bad in ['', ' ', 'x'*501, None, ['query']]:
            assert client.post('/api/discover',json={'query':bad}).status_code==400
        assert client.post('/api/discover',json={'query':query},headers={'origin':'https://untrusted.example'}).status_code==403
        transport.assert_not_called()
        session=AsyncMock()
        session.get.return_value=httpx.Response(200,request=httpx.Request('GET','https://api.crossref.org/works'),json={'message':{'items':[{'title':['Synthetic result'],'DOI':'10.0000/synthetic'}]}})
        transport.return_value.__aenter__.return_value=session
        response=client.post('/api/discover',json={'query':'  '+query+'  ','notes':'Never send private notes','title':'Not the query'})
        assert response.status_code==200 and response.json()[0]['title']=='Synthetic result'
        assert session.get.call_args.kwargs['params']=={'query.bibliographic':query,'rows':12}
        assert session.get.await_count==1


@pytest.mark.parametrize('failure', ['503', 'offline', 'malformed'])
def test_discovery_service_failures_are_not_successful_empty_results(failure):
    with patch('httpx.AsyncClient.get',new_callable=AsyncMock) as get:
        if failure=='offline':
            get.side_effect=httpx.ConnectError('offline')
        else:
            get.return_value=httpx.Response(503 if failure=='503' else 200,request=httpx.Request('GET','https://api.crossref.org/works'),json={} if failure=='malformed' else {'error':'unavailable'})
        result=client.post('/api/discover',json={'query':'synthetic'})
        assert result.status_code==502 and 'Crossref' in result.json()['detail']
        assert get.await_count==1


def _repair_papers(count=3):
    return [client.post('/api/metadata',json={'title':'Repair '+str(index)+' '+uuid.uuid4().hex,'authors':['Ada Smith','Bo Chen']}).json()['paper'] for index in range(count)]


def _repair_query(papers):
    def response(url, **kwargs):
        title=kwargs.get('params',{}).get('query.title')
        source=next(p for p in papers if p['title']==title)
        return httpx.Response(200,request=httpx.Request('GET',url),json={'message':{'items':[{
            'title':[title],'DOI':'10.1000/'+source['id'],'published':{'date-parts':[[2026]]},'container-title':['API Journal']}]}})
    with patch('httpx.AsyncClient.get',new_callable=AsyncMock,side_effect=response) as get:
        result=client.post('/api/metadata-repair/query',json={'ids':[p['id'] for p in papers]})
        assert result.status_code==200,result.text
        assert get.await_count==len(papers)
        return result.json()


def test_query_does_not_write_and_apply_keeps_unselected_candidates_and_replays_confirmed_ids():
    papers=_repair_papers()
    try:
        baseline={p['id']:backend.ctx.paper(p['id']) for p in papers}
        result=_repair_query(papers)
        assert all(backend.ctx.paper(pid)==row for pid,row in baseline.items())
        assert result['count']==3 and len(result['results'])==3
        assert 'requests' not in backend.ctx.repair_batches[result['token']] and 'titles' not in backend.ctx.repair_batches[result['token']]
        first,second,last=[p['id'] for p in papers]
        body={'token':result['token'],'ids':[first]}
        applied=client.post('/api/metadata-repair/apply',json=body)
        assert applied.status_code==200 and applied.json()['updated_ids']==[first]
        stored=backend.ctx.paper(first)
        assert client.post('/api/metadata-repair/apply',json=body).json()==applied.json()
        assert backend.ctx.paper(first)==stored,'lost-response retry must not rewrite updated timestamp'
        assert backend.ctx.paper(second)==baseline[second] and backend.ctx.paper(last)==baseline[last]
        mixed=client.post('/api/metadata-repair/apply',json={'token':result['token'],'ids':[first,second]})
        assert mixed.status_code==200 and mixed.json()['processed_ids']==[first,second]
        assert backend.ctx.paper(first)==stored
        assert backend.ctx.paper(second)['doi']=='10.1000/'+second
        assert backend.ctx.paper(last)==baseline[last]
        assert client.post('/api/metadata-repair/apply',json={'token':result['token'],'ids':[last]}).json()['updated_ids']==[last]
        assert backend.ctx.repair_batches[result['token']]['stage']=='review'
    finally:
        for p in papers:client.delete('/api/papers/'+p['id'])


def test_failed_metadata_apply_does_not_record_confirmation_before_database_commit():
    from contextlib import contextmanager
    papers=_repair_papers(1)
    try:
        result=_repair_query(papers)
        pid=papers[0]['id'];before=backend.ctx.paper(pid)
        original=backend.ctx.connect
        @contextmanager
        def failed_commit():
            with original() as c:
                yield c
                c.rollback()
                raise sqlite3.OperationalError('synthetic commit failure')
        body={'token':result['token'],'ids':[pid]}
        with patch.object(backend.ctx,'connect',side_effect=failed_commit),pytest.raises(sqlite3.OperationalError):
            client.post('/api/metadata-repair/apply',json=body)
        assert backend.ctx.paper(pid)==before
        assert pid not in backend.ctx.repair_batches[result['token']].get('applied',{})
        assert client.post('/api/metadata-repair/apply',json=body).json()['updated_ids']==[pid]
    finally:
        for p in papers:client.delete('/api/papers/'+p['id'])


def test_metadata_apply_preserves_manual_changes_and_never_turns_a_stale_retry_into_a_write():
    papers=_repair_papers(2)
    try:
        result=_repair_query(papers)
        changed,other=[p['id'] for p in papers]
        assert update_paper(client,'/api/papers/'+changed,{'year':'2020'}).status_code==200
        body={'token':result['token'],'ids':[changed]}
        stale=client.post('/api/metadata-repair/apply',json=body)
        assert stale.json()['stale_ids']==[changed] and backend.ctx.paper(changed)['year']=='2020'
        assert update_paper(client,'/api/papers/'+changed,{'year':''}).status_code==200
        assert client.post('/api/metadata-repair/apply',json=body).json()==stale.json()
        assert backend.ctx.paper(changed)['doi']==''
        assert client.post('/api/metadata-repair/apply',json={'token':result['token'],'ids':[other]}).json()['updated_ids']==[other]
    finally:
        for p in papers:client.delete('/api/papers/'+p['id'])


def test_delete_prunes_only_its_mixed_batch_rows_results_and_confirmation_copies():
    papers=_repair_papers(2)
    try:
        result=_repair_query(papers)
        deleted,kept=[p['id'] for p in papers]
        assert client.post('/api/metadata-repair/apply',json={'token':result['token'],'ids':[deleted]}).status_code==200
        item=backend.ctx.repair_batches[result['token']]
        expiry=item['expires']
        assert client.delete('/api/papers/'+deleted).status_code==200
        assert item['expires']==expiry and [r['id'] for r in item['rows']]==[kept]
        assert [r['id'] for r in item['results']]==[kept] and deleted not in item['applied']
        dumped=json.dumps(item,ensure_ascii=False)
        assert deleted not in dumped and papers[0]['title'] not in dumped
        assert client.post('/api/metadata-repair/apply',json={'token':result['token'],'ids':[kept]}).json()['updated_ids']==[kept]
        assert client.delete('/api/papers/'+kept).status_code==200
        assert result['token'] not in backend.ctx.repair_batches
    finally:
        for p in papers:client.delete('/api/papers/'+p['id'])


@pytest.mark.parametrize('mixed', [False,True])
def test_delete_during_query_drops_late_candidates_without_reintroducing_removed_text(mixed):
    papers=_repair_papers(2 if mixed else 1)
    deleted=papers[0]
    def response(url, **kwargs):
        title=kwargs.get('params',{}).get('query.title')
        source=next(p for p in papers if p['title']==title)
        if source['id']==deleted['id']:
            assert client.delete('/api/papers/'+source['id']).status_code==200
        return httpx.Response(200,request=httpx.Request('GET',url),json={'message':{'items':[{
            'title':[title],'DOI':'10.1000/'+source['id'],'published':{'date-parts':[[2026]]},'container-title':['API Journal']}]}})
    try:
        with patch('httpx.AsyncClient.get',new_callable=AsyncMock,side_effect=response):
            result=client.post('/api/metadata-repair/query',json={'ids':[p['id'] for p in papers]})
        if mixed:
            assert result.status_code==200,result.text
            assert [r['id'] for r in result.json()['results']]==[papers[1]['id']]
            assert deleted['id'] not in json.dumps(result.json()) and deleted['title'] not in json.dumps(result.json())
        else:
            assert result.status_code==400 and '查询对象已删除' in result.json()['detail']
        assert deleted['id'] not in json.dumps(backend.ctx.repair_batches)
    finally:
        for p in papers:client.delete('/api/papers/'+p['id'])


@pytest.mark.parametrize('delete_during_query', [False,True])
def test_same_title_different_doi_query_details_are_owned_by_paper_id(delete_during_query):
    from urllib.parse import unquote
    from backend.library import metadata_repair
    title='Same title '+uuid.uuid4().hex
    papers=[client.post('/api/metadata',json={'title':title,'doi':'10.1000/'+uuid.uuid4().hex,'authors':['Ada Smith','Bo Chen']}).json()['paper'] for _ in range(2)]
    removed,kept=papers
    def response(url, **kwargs):
        doi=unquote(url.split('/works/',1)[1]);source=next(p for p in papers if p['doi']==doi)
        if delete_during_query and source['id']==removed['id']:
            assert client.delete('/api/papers/'+removed['id']).status_code==200
        return httpx.Response(200,request=httpx.Request('GET',url),json={'message':{
            'title':[title],'DOI':doi,'published':{'date-parts':[[2026]]},'container-title':['API Journal']}})
    try:
        with patch('httpx.AsyncClient.get',new_callable=AsyncMock,side_effect=response):
            result=client.post('/api/metadata-repair/query',json={'ids':[p['id'] for p in papers]})
        assert result.status_code==200,result.text
        data=result.json()
        if not delete_during_query:
            assert {r['paper_id'] for r in data['requests']}=={p['id'] for p in papers}
            assert client.delete('/api/papers/'+removed['id']).status_code==200
            data=metadata_repair._query_details(data['token'],backend.ctx.repair_batches[data['token']])
        assert [r['paper_id'] for r in data['requests']]==[kept['id']]
        assert data['requests'][0]['query']==kept['doi']
        assert removed['doi'] not in json.dumps(data) and removed['id'] not in json.dumps(data)
        assert client.post('/api/metadata-repair/apply',json={'token':data['token'],'ids':[kept['id']]}).json()['updated_ids']==[kept['id']]
    finally:
        for p in papers:client.delete('/api/papers/'+p['id'])


def test_same_title_unresolved_author_notice_stays_with_its_real_paper():
    from backend.library import metadata_repair
    title='Same author notice title '+uuid.uuid4().hex
    missing=client.post('/api/metadata',json={'title':title}).json()['paper']
    known=client.post('/api/metadata',json={'title':title,'doi':'10.1000/'+uuid.uuid4().hex,'authors':['Ada Smith','Bo Chen']}).json()['paper']
    def response(url, **kwargs):
        message={'items':[]} if 'params' in kwargs else {'title':[title],'DOI':known['doi'],'published':{'date-parts':[[2026]]},'container-title':['API Journal']}
        return httpx.Response(200,request=httpx.Request('GET',url),json={'message':message})
    try:
        with patch('httpx.AsyncClient.get',new_callable=AsyncMock,side_effect=response):
            result=client.post('/api/metadata-repair/query',json={'ids':[missing['id'],known['id']]})
        assert result.status_code==200,result.text
        data=result.json();assert data['unresolved_authors']==[{'paper_id':missing['id'],'title':title}]
        assert client.delete('/api/papers/'+missing['id']).status_code==200
        retained=metadata_repair._query_details(data['token'],backend.ctx.repair_batches[data['token']])
        assert retained['unresolved_authors']==[] and retained['titles']==[title]
        assert all(row['paper_id']==known['id'] for row in retained['requests'])
        assert client.post('/api/metadata-repair/apply',json={'token':data['token'],'ids':[known['id']]}).json()['updated_ids']==[known['id']]
    finally:
        for paper in [missing,known]:client.delete('/api/papers/'+paper['id'])


def test_metrics_use_seven_local_calendar_days_and_do_not_count_copied_highlights(paper):
    zone=ZoneInfo('America/New_York')
    now=datetime(2026,11,17,1,0,tzinfo=zone).timestamp()
    start=datetime(2026,11,11,tzinfo=zone).timestamp()
    with patch.object(time,'time',return_value=now):
        before=client.get('/api/value-metrics?tz=America%2FNew_York').json()['new_notes_7d']
        entries=[('summary','first day','',start,'[]'),('excerpt','now','',now,'[]'),
                 ('summary','too old','',start-1,'[]'),('summary','future','',now+1,'[]'),
                 ('highlight','  Original\n text  ','Original text',now,'[]'),
                 ('highlight','Personal explanation','Original text',now,'[]'),
                 ('vocabulary','Imported meaning','word',now,'["ReadPaper"]')]
        with connect() as c:
            imported_key=uuid.uuid4().hex
            c.execute('INSERT INTO readpaper_sources VALUES(?,?,?)',(uuid.uuid4().hex,paper['id'],json.dumps([
                {'id':'record','note':{'words':[{'id':imported_key}]}}])))
            c.executemany('INSERT INTO notes(id,paper_id,kind,content,quote,created,updated,tags) VALUES(?,?,?,?,?,?,?,?)',[(stable('native-word',imported_key) if kind=='vocabulary' else uuid.uuid4().hex,paper['id'],kind,content,quote,created,created,tags) for kind,content,quote,created,tags in entries])
        metrics=client.get('/api/value-metrics?tz=America%2FNew_York').json()
        assert metrics['period_start']==start
        assert metrics['new_notes_7d']-before==3
        assert set(metrics)=={'new_notes_7d','timezone','period_start'}
        assert client.get('/api/value-metrics?tz=Unknown%2FNowhere').status_code==400


def test_imported_identity_exclusion_survives_tag_deletion_but_manual_same_paper_counts(paper):
    now=datetime(2026,11,17,12,tzinfo=ZoneInfo('America/New_York')).timestamp()
    keys={kind:uuid.uuid4().hex for kind in ['mark','word','summary']}
    source=[{'id':'record','note':{'marks':[{'id':keys['mark'],'type':0}],
        'words':[{'id':keys['word']}],'summary':{'id':keys['summary'],'content':'imported summary'}}}]
    sid,_,_=add_source(paper,source,{'entries':3,'issues':[]})
    with patch.object(time,'time',return_value=now):
        before=client.get('/api/value-metrics').json()['new_notes_7d']
        with connect() as c:
            for kind,key in keys.items():
                native_kind={'mark':'excerpt','word':'vocabulary','summary':'summary'}[kind]
                c.execute('INSERT INTO notes(id,paper_id,kind,content,quote,tags,created,updated) VALUES(?,?,?,?,?,?,?,?)',
                    (stable('native-'+kind,key),paper['id'],native_kind,'imported personal text','original','["ReadPaper"]',now,now))
        assert client.get('/api/value-metrics').json()['new_notes_7d']==before
        for kind,key in keys.items():
            assert update_note(client, stable('native-'+kind,key), {'tags':[],'content':'edited imported thought'}).status_code==200
        assert client.get('/api/value-metrics').json()['new_notes_7d']==before
        manual=create_note(client, {'paper_id':paper['id'],'kind':'summary','content':'new manual thought','tags':['ReadPaper']})
        assert manual.status_code==200
        assert client.get('/api/value-metrics').json()['new_notes_7d']==before+1
        # Migration diagnostics have one dedicated API, not duplicate metric fields.
        report=client.get('/api/readpaper-migration-report').json()
        row=next(s for s in report['sources'] if s['source_id']==sid)
        assert row['counts']['retained']==2 and row['counts']['viewable']==2


def test_source_record_index_identity_excludes_items_without_own_ids(paper):
    record_id=uuid.uuid4().hex
    now=datetime(2026,11,17,12,tzinfo=ZoneInfo('America/New_York')).timestamp()
    with patch.object(time,'time',return_value=now):
        before=client.get('/api/value-metrics').json()['new_notes_7d']
        add_source(paper,[{'id':record_id,'note':{'marks':[{'type':0}],
            'words':[{'word':'fallback'}],'summary':{'content':'summary without own id'}}}])
        with connect() as c:
            for kind,native_kind in [('mark','excerpt'),('word','vocabulary'),('summary','summary')]:
                nid=stable('native-'+kind,f'{record_id}/{kind}/0')
                c.execute('INSERT INTO notes(id,paper_id,kind,content,tags,created,updated) VALUES(?,?,?,?,?,?,?)',
                    (nid,paper['id'],native_kind,'imported without labels','[]',now,now))
        assert client.get('/api/value-metrics').json()['new_notes_7d']==before


@pytest.mark.parametrize('raw',['{ broken',json.dumps({'not':'records'}),
    json.dumps([{'note':{'words':[{'word':'identity missing'}]}}]),
    json.dumps([{'id':'record','note':{'marks':'invalid list'}}])])
def test_uncertain_source_fails_optional_overview_without_writing(paper,raw):
    sid,_,_=add_source(paper,[])
    with connect() as c:
        c.execute('UPDATE readpaper_sources SET source_json=? WHERE source_id=?',(raw,sid))
        before=[tuple(r) for r in c.execute('SELECT * FROM readpaper_sources')]
    def readonly():
        c=sqlite3.connect(backend.ctx.db.as_uri()+'?mode=ro',uri=True);c.row_factory=sqlite3.Row
        c.create_function('organized_note',3,note_rules.organized_note,deterministic=True)
        return c
    with patch.object(backend.ctx, 'connect',side_effect=readonly),patch.object(httpx,'AsyncClient') as transport:
        response=client.get('/api/value-metrics')
        assert response.status_code==503 and '无法确认' in response.json()['detail']
        assert 'new_notes_7d' not in response.json()
        transport.assert_not_called()
    with connect() as c:
        assert [tuple(r) for r in c.execute('SELECT * FROM readpaper_sources')]==before
        assert not c.execute('SELECT 1 FROM readpaper_migrations WHERE source_id=?',(sid,)).fetchone()


def test_explicit_bulk_selection_can_cover_a_1184_paper_library_atomically():
    ids=[uuid.uuid4().hex for _ in range(1184)]
    try:
        with connect() as c:
            c.executemany('INSERT INTO papers(id,title,created,updated) VALUES(?,?,?,?)',[(pid,'Synthetic bulk row',1,1) for pid in ids])
        response=client.post('/api/papers/bulk-update',json={'ids':ids,'values':{'status':'done'}})
        assert response.status_code==200 and response.json()['updated']==1184
        failed=client.post('/api/papers/bulk-update',json={'ids':[ids[0],'missing-paper'],'values':{'status':'unread'}})
        assert failed.status_code==404
        with connect() as c:
            assert c.execute('SELECT status,reading_progress FROM papers WHERE id=?',(ids[0],)).fetchone()[:]==('done',0)
    finally:
        with connect() as c:
            c.executemany('DELETE FROM papers WHERE id=?',[(pid,) for pid in ids])
