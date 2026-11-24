"""PM016 integration: trusted interactions, immutable opening decisions and dry review."""

from api_contract_helpers import update_paper
import hashlib
import json
import time
from pathlib import Path
import sqlite3
import subprocess
import sys
from unittest.mock import patch
import uuid

import pymupdf as fitz
import pytest

from test_core_api import client,connect
from test_reader_details import clean_added_records
from backend import app as backend
from backend.integrations.readpaper.annotations import convert_sources

NOW=1800000000
DAY=86400


@pytest.fixture
def reading_paper():
    doc=fitz.open()
    for i in range(10):
        page=doc.new_page(height=1600 if i==0 else 800)
        page.insert_text((50,70),f'Synthetic opening source {uuid.uuid4().hex} page {i+1}')
    response=client.post('/api/import',files={'file':('opening.pdf',doc.tobytes(),'application/pdf')});doc.close()
    assert response.status_code==200,response.text
    return response.json()['paper']


def stored(p):
    with connect() as c:
        return dict(c.execute('SELECT * FROM papers WHERE id=?',(p['id'],)).fetchone())


def save(p,page=8,offset=.4,interaction='scroll',when=NOW):
    with patch.object(time,'time',return_value=when):
        return client.post(f"/api/papers/{p['id']}/reading-position",json={'page':page,'read_offset':offset,'interaction':interaction,'pdf_sha256':stored(p)['sha256'] or ''})


def source(p,record):
    sid=uuid.uuid4().hex;raw=json.dumps([{'id':sid,**record}],ensure_ascii=False)
    with connect() as c:
        c.execute('INSERT INTO readpaper_sources VALUES(?,?,?)',(sid,p['id'],raw))
    return sid,raw


@pytest.mark.parametrize('elapsed,reason,initial',[(29*DAY,'recent',8),(30*DAY,'recent',8),(30*DAY+1,'stale',1),(31*DAY,'stale',1)])
def test_open_uses_server_boundary_without_mutating_saved_resume(reading_paper,elapsed,reason,initial):
    p=reading_paper
    assert save(p,when=NOW-elapsed).status_code==200
    before=stored(p)
    with patch.object(time,'time',return_value=NOW):
        response=client.get('/api/papers/'+p['short_id'])
        data=response.json();opening=data['opening_position']
        assert opening['reason']==reason and opening['initial_page']==initial
        assert opening['server_now']==NOW and opening['resume']=={'page':8,'offset':.4}
        assert data['page']==8 and data['read_offset']==.4
        explicit=client.get('/api/papers/'+p['id'],params={'page':'3'}).json()['opening_position']
        assert explicit['reason']=='explicit_page' and explicit['initial_page']==3 and explicit['initial_offset']==0
    assert stored(p)==before


def test_fresh_default_open_metadata_and_invalid_writes_do_not_create_reading_evidence(reading_paper):
    p=reading_paper;before=stored(p)
    with patch.object(time,'time',return_value=NOW):
        first=client.get('/api/papers/'+p['id']).json()['opening_position']
        assert first['reason']=='unknown_position' and first['initial_page']==1 and first['resume'] is None
        assert update_paper(client, '/api/papers/'+p['id'], {'status':'done','remarks':'metadata only'}).status_code==200
        for field,value in [('page',8),('read_offset',.4),('last_read_at',NOW),('reading_progress',100),('read_position_known',1)]:
            assert client.patch('/api/papers/'+p['id'],json={field:value,'remarks':'must not persist'}).status_code==400
        for interaction in ['heartbeat','initialize','close','sidebar',{},None]:
            assert save(p,interaction=interaction).status_code==400
    after=stored(p)
    assert after['status']=='done' and after['remarks']=='metadata only'
    for field in ['page','read_offset','last_read_at','reading_progress','read_position_known','read_position_evidence']:
        assert after[field]==before[field]
    assert after['reading_progress']==0
    updated=save(p,page=3,offset=.5,interaction='resume')
    assert updated.status_code==200,updated.text
    row=updated.json()
    assert row['status']=='done' and row['page']==3 and row['last_read_at']==NOW
    assert row['reading_progress']==25 and row['read_position_known']==1
    assert row['read_position_evidence']=='pdf:resume' and row['updated']==after['updated']


@pytest.mark.parametrize('page,offset',[(0,0),(11,0),(True,0),('2',0),(2,-.1),(2,1),(2,True),(2,'0.4')])
def test_invalid_reading_geometry_never_replaces_saved_position(reading_paper,page,offset):
    assert save(reading_paper).status_code==200
    before=stored(reading_paper)
    assert save(reading_paper,page=page,offset=offset).status_code==400
    assert stored(reading_paper)==before


@pytest.mark.parametrize('progress,known,page,offset,evidence',[
    ('missing',False,1,0,'source_progress_missing'),(None,False,1,0,'source_progress_missing'),
    (0,True,1,0,'source_percent_approximate'),(100,True,10,.999,'source_percent_approximate'),
    (50,True,5,.5,'source_percent_approximate'),('bad',False,1,0,'source_progress_invalid'),
    (True,False,1,0,'source_progress_invalid'),
])
def test_imported_read_state_never_substitutes_missing_or_zero_progress(reading_paper,progress,known,page,offset,evidence):
    p=reading_paper;record={'readingStatus':'READ','lastReadTime':'not a timestamp'}
    if progress!='missing':record['progress']=progress
    sid,raw=source(p,record)
    with connect() as c:
        convert_sources(c,backend.ctx.data)
        result=dict(c.execute('SELECT * FROM papers WHERE id=?',(p['id'],)).fetchone())
        assert c.execute('SELECT source_json FROM readpaper_sources WHERE source_id=?',(sid,)).fetchone()[0]==raw
    assert result['status']=='done' and bool(result['read_position_known']) is known
    assert result['page']==page and result['read_offset']==pytest.approx(offset)
    assert result['read_position_evidence']==evidence and result['last_read_at']==0
    assert result['reading_progress']==(progress if known else 0)
    if known:
        opening=client.get('/api/papers/'+p['id']).json()['opening_position']
        assert any('近似位置' in warning for warning in opening['warnings'])


def test_later_real_reading_is_preserved_during_conversion(reading_paper):
    p=reading_paper
    assert save(p,page=2,offset=.3).status_code==200
    source(p,{'readingStatus':'READ','lastReadTime':'2020-01-01T00:00:00Z'})
    before=stored(p)
    with connect() as c:convert_sources(c,backend.ctx.data)
    after=stored(p)
    for field in ['page','read_offset','last_read_at','reading_progress','read_position_known','read_position_evidence','status']:
        assert after[field]==before[field]


def test_legacy_default_is_not_trusted_only_because_source_has_percentage(reading_paper):
    p=reading_paper
    source(p,{'readingStatus':'READING','progress':80,'lastReadTime':'2020-01-01T00:00:00Z'})
    before=stored(p)
    with patch.object(time,'time',return_value=NOW):
        position=client.get('/api/papers/'+p['id']).json()['opening_position']
    assert position['reason']=='unknown_position' and not position['position_known']
    assert position['evidence']=='legacy_source_needs_review'
    assert stored(p)==before


def test_invalid_persisted_position_is_explained_without_clamping_into_evidence(reading_paper):
    p=reading_paper
    with connect() as c:
        c.execute('UPDATE papers SET page=99,read_offset=.4,read_position_known=1,last_read_at=? WHERE id=?',(NOW-1,p['id']))
    before=stored(p)
    with patch.object(time,'time',return_value=NOW):
        result=client.get('/api/papers/'+p['id']).json()
    assert result['page']==99 and result['opening_position']['reason']=='invalid_position'
    assert result['opening_position']['initial_page']==1 and result['opening_position']['resume'] is None
    assert not result['opening_position']['position_known'] and stored(p)==before


def test_legacy_suspect_is_reviewed_not_reset_and_dry_script_is_read_only(reading_paper,tmp_path):
    p=reading_paper;sid,raw=source(p,{'readingStatus':'READ','progress':0,'lastReadTime':'2020-01-01T00:00:00Z'})
    with connect() as c:
        c.execute('UPDATE papers SET status=?,page=10,read_offset=0,reading_progress=100,last_read_at=?,read_position_known=NULL WHERE id=?',('done',NOW-1,p['id']))
    before=stored(p)
    with patch.object(time,'time',return_value=NOW):
        opened=client.get('/api/papers/'+p['id']).json()['opening_position']
    assert opened['reason']=='unknown_position' and not opened['position_known']
    assert opened['evidence']=='legacy_derived_needs_review' and any('待核对' in w for w in opened['warnings'])
    assert stored(p)==before
    database=tmp_path/'copied.sqlite3'
    with connect() as c,sqlite3.connect(database) as copied:c.backup(copied)
    fingerprint=hashlib.sha256(database.read_bytes()).hexdigest();output=tmp_path/'impact.json'
    script=Path(__file__).resolve().parents[2]/'scripts/maintenance/check_positions.py'
    completed=subprocess.run([sys.executable,str(script),'--database',str(database),'--output',str(output)],capture_output=True,text=True,timeout=20)
    assert completed.returncode==0,completed.stderr
    report=json.loads(output.read_text());item=next(i for i in report['items'] if i['paper_id']==p['id'])
    assert report['applied'] is False and report['connection_changes']==0
    assert item['assessment']['evidence']=='legacy_derived_needs_review'
    assert item['source']['progress_present'] and item['source']['progress']==0
    assert hashlib.sha256(database.read_bytes()).hexdigest()==fingerprint
    assert save(p,page=10,offset=0).status_code==200
    with patch.object(time,'time',return_value=NOW):
        corrected=client.get('/api/papers/'+p['id']).json()['opening_position']
    assert corrected['reason']=='recent' and corrected['initial_page']==10


def test_corrected_legacy_position_opens_at_top_without_warning_and_leaves_review(tmp_path):
    """A paper whose legacy derived last-page position was reset by the authorized correction (ENG-20261119-002;
    the live library holds 7 such rows) opens at page 1 top without a resume prompt or warning, and the read-only
    impact review no longer lists it as needing review. Moved from the deleted one-off tool's test, same assertions."""
    from backend.reading import rules as reading_rules
    from backend.reading import service as reading_service
    from backend.reading.opening_position import opening_position
    database=tmp_path/'library.sqlite3'
    with sqlite3.connect(database) as c:
        c.executescript('''
            CREATE TABLE papers(id TEXT PRIMARY KEY, short_id TEXT, title TEXT, filename TEXT, pages INTEGER,
              status TEXT, page INTEGER DEFAULT 1, read_offset REAL DEFAULT 0, reading_progress REAL DEFAULT 0,
              last_read_at REAL DEFAULT 0, read_position_known INTEGER DEFAULT NULL,
              read_position_evidence TEXT DEFAULT '', updated REAL);
            CREATE TABLE readpaper_sources(source_id TEXT PRIMARY KEY, paper_id TEXT NOT NULL REFERENCES papers(id),
              source_json TEXT NOT NULL);''')
        # The corrected values: page 1, offset 0, progress 0, known 0, corrected evidence; status and last_read_at kept.
        c.execute('INSERT INTO papers VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',
                  ('aaaa','aaa','Synthetic aaaa','aaaa.pdf',12,'done',1,0.0,0.0,1700000000.0,0,reading_rules.CORRECTED_EVIDENCE,1700000001.0))
        record={'readingStatus':'READ','progress':None,'lastReadTime':'2023-11-14T22:13:20Z'}
        c.execute('INSERT INTO readpaper_sources VALUES(?,?,?)',('s-aaaa','aaaa',json.dumps([record])))
    with sqlite3.connect(database) as c:
        c.row_factory=sqlite3.Row
        fixed=dict(c.execute("SELECT * FROM papers WHERE id='aaaa'").fetchone())
        records,error=reading_service.source_records(c,'aaaa')
        assessment=reading_rules.position_evidence(fixed,records,error)
        review={i['paper_id']:i['action'] for i in reading_service.impact_review(c)['items']}
    assert assessment=={'known':False,'evidence':'legacy_derived_corrected','warnings':[]}
    opened=opening_position(fixed,server_now=time.time(),position_known=assessment['known'])
    assert (opened['initial_page'],opened['initial_offset'],opened['resume'],opened['reason'])==(1,0,None,'unknown_position')
    assert review['aaaa']=='no_recorded_position'
