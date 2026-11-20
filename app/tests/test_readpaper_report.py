"""Read-only provenance reports do not run or silently repair a migration."""
import json
import sqlite3
import uuid
from unittest.mock import patch

import httpx

from api_contract_helpers import update_note
from test_workflows import client, connect
from test_reader_details import paper, clean_added_records
from backend import app as backend
from backend.integrations.readpaper import report as readpaper_report
from backend.integrations.readpaper import annotations as readpaper_annotations
from backend.integrations.readpaper.importer import stable


def add_source(paper,records,ledger=None):
    sid=uuid.uuid4().hex
    raw=' \n'+json.dumps(records,ensure_ascii=False,indent=2)+'\n '
    ledger_raw=json.dumps(ledger,ensure_ascii=False,indent=1) if ledger is not None else None
    with connect() as c:
        c.execute('INSERT INTO readpaper_sources VALUES(?,?,?)',(sid,paper['id'],raw))
        if ledger_raw is not None:
            c.execute('INSERT INTO readpaper_migrations VALUES(?,?,?)',(sid,paper['id'],ledger_raw))
    return sid,raw,ledger_raw


def native(paper,kind,key,rects=None,segments=None):
    nid=stable('native-'+kind,key)
    with connect() as c:
        c.execute('INSERT INTO notes(id,paper_id,page,kind,content,quote,rects,tags,segments) VALUES(?,?,?,?,?,?,?,?,?)',
            (nid,paper['id'],1,{'mark':'excerpt','word':'vocabulary','summary':'summary'}[kind],
             'synthetic personal text','synthetic original',json.dumps(rects or []),'[]',json.dumps(segments or [])))
    return nid


def test_report_counts_native_id_and_geometry_not_editable_tags_and_preserves_raw(paper):
    keys={name:uuid.uuid4().hex for name in ['good','pending','gone','drawing','word','summary']}
    records=[{'id':'synthetic-record','note':{'marks':[
        {'id':keys['good'],'type':0},{'id':keys['pending'],'type':0},
        {'id':keys['gone'],'type':0},{'id':keys['drawing'],'type':3}],
        'words':[{'id':keys['word']}],'summary':{'id':keys['summary'],'content':'summary'}}}]
    ledger={'entries':6,'issues':[{'id':keys['pending'],'reason':'No source rectangles'},
                               {'id':keys['drawing'],'reason':'Proprietary drawing retained in source'}]}
    sid,raw,ledger_raw=add_source(paper,records,ledger)
    good=native(paper,'mark',keys['good'],rects=[[.1,.1,.2,.03]])
    native(paper,'mark',keys['pending'])
    native(paper,'mark',keys['drawing'])
    native(paper,'word',keys['word'],segments=[{'page':2,'quote':'word','rects':[[.2,.2,.2,.03]]}])
    native(paper,'summary',keys['summary'])
    def readonly():
        c=sqlite3.connect(backend.ctx.db.as_uri()+'?mode=ro',uri=True)
        c.row_factory=sqlite3.Row
        return c
    with (patch.dict(readpaper_report.C,{'connect':readonly}),
          patch.object(readpaper_annotations,'convert_sources') as convert,
          patch.object(httpx,'AsyncClient') as remote):
        response=client.get('/api/readpaper-migration-report')
        detail=client.get('/api/readpaper-migration-report/'+sid)
        convert.assert_not_called();remote.assert_not_called()
    assert response.status_code==detail.status_code==200
    report=response.json();source=next(s for s in report['sources'] if s['source_id']==sid)
    assert source['counts']=={'retained':5,'viewable':4,'anchored':2,'pending':2,'unsupported':1,'absent_native':1}
    assert source['migration_state']=='recorded' and source['converted_entries']==6 and source['issues_count']==2
    assert '人工' in report['definitions']['anchored'] and '不包含' in report['definitions']['pending']
    assert 'source_json' not in source and 'nativeNotes' not in source
    full=detail.json()
    assert full['source_json']==raw and full['report_json']==ledger_raw and full['issues']==ledger['issues']
    assert full['source_json_bytes']==len(raw.encode('utf-8'))
    absent=next(n for n in full['nativeNotes'] if n['source_item_id']==keys['gone'])
    assert absent['native_state']=='not_present' and not absent['native_exists']
    assert absent['native_note_id']==stable('native-mark',keys['gone'])
    assert update_note(client, good, {'tags':['user-renamed']}).status_code==200
    again=next(s for s in client.get('/api/readpaper-migration-report').json()['sources'] if s['source_id']==sid)
    assert again==source
    assert client.delete('/api/notes/'+good).status_code==200
    removed=client.get('/api/readpaper-migration-report/'+sid).json()
    assert removed['counts']['retained']==5 and removed['counts']['viewable']==3
    assert removed['counts']['absent_native']==2 and removed['source_json']==raw


def test_report_distinguishes_unconverted_source_from_deleted_native_note(paper):
    key=uuid.uuid4().hex
    sid,raw,_=add_source(paper,[{'id':'record','note':{'marks':[{'id':key,'type':0}]}}])
    response=client.get('/api/readpaper-migration-report/'+sid)
    assert response.status_code==200
    source=response.json()
    assert source['migration_state']=='not_recorded' and source['converted_entries'] is None
    assert source['counts']['retained']==1 and source['counts']['absent_native']==0
    assert source['nativeNotes'][0]['native_state']=='not_converted'
    assert source['source_json']==raw and source['report_json'] is None
    with connect() as c:
        assert c.execute('SELECT COUNT(*) FROM readpaper_migrations WHERE source_id=?',(sid,)).fetchone()[0]==0
        assert not c.execute('SELECT 1 FROM notes WHERE id=?',(stable('native-mark',key),)).fetchone()


def test_report_unreadable_payload_remains_downloadable_and_missing_source_is_404(paper):
    sid,_,_=add_source(paper,[])
    raw=' { malformed original payload \n'
    with connect() as c:
        c.execute('UPDATE readpaper_sources SET source_json=? WHERE source_id=?',(raw,sid))
    listing=client.get('/api/readpaper-migration-report').json()
    source=next(s for s in listing['sources'] if s['source_id']==sid)
    assert source['migration_state']=='source_unreadable' and source['error']
    assert source['raw_counts']['annotations'] is None and source['counts']['retained'] is None
    assert listing['summary']['counts_complete'] is False
    assert listing['summary']['invalid_sources']>=1
    assert client.get('/api/readpaper-migration-report/'+sid).json()['source_json']==raw
    assert client.get('/api/readpaper-migration-report/does-not-exist').status_code==404
