from datetime import datetime
import uuid
import json
import time
import sqlite3
from unittest.mock import AsyncMock, patch
from zoneinfo import ZoneInfo

import httpx
import pytest
from api_contract_helpers import create_note, update_note
from test_workflows import client, connect
from test_reader_details import paper, clean_added_records
from backend import app as backend
from backend import reader_features as features
from backend.integrations.readpaper.importer import stable
from test_readpaper_report import add_source


def test_discovery_previews_exact_query_and_does_not_send_without_approval():
    query='A synthetic query about cells'
    with patch('httpx.AsyncClient') as transport:
        assert client.get('/api/discover',params={'q':query}).status_code==403
        preview=client.post('/api/discover/preview',json={'query':query}).json()
        assert preview['query']==query
        assert client.post('/api/discover/run',json={'token':preview['token']}).status_code==403
        transport.assert_not_called()
        session=AsyncMock()
        session.get.return_value=httpx.Response(200,request=httpx.Request('GET','https://api.crossref.org/works'),json={'message':{'items':[{'title':['Synthetic result'],'DOI':'10.0000/synthetic'}]}})
        transport.return_value.__aenter__.return_value=session
        response=client.post('/api/discover/run',json={'token':preview['token'],'approval':'Send','query':'Do not send this replacement'})
        assert response.status_code==200 and response.json()[0]['title']=='Synthetic result'
        assert session.get.call_args.kwargs['params']['query.bibliographic']==query
        assert client.post('/api/discover/run',json={'token':preview['token'],'approval':'Send'}).status_code==400
        assert session.get.await_count==1
    assert client.post('/api/discover/preview',json={'query':'x'*501}).status_code==400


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
        c.create_function('organized_note',3,features.organized_note,deterministic=True)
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
