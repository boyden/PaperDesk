from export_contract_helpers import markdown_text
from api_contract_helpers import update_paper
import json
import uuid
from unittest.mock import AsyncMock, patch

import httpx
import pymupdf
import pytest
from test_core_api import client, connect
from backend import app as module
from backend.integrations.readpaper.annotations import convert_sources
from backend.library.readpaper_sources import stable
from api_contract_helpers import restore_backup


def native_fixture():
    pdf = pymupdf.open()
    for _ in range(2):
        page = pdf.new_page(width=600, height=800)
        page.insert_text((60, 80), 'Migration ' + uuid.uuid4().hex)
    raw = pdf.tobytes()
    pdf.close()
    paper = client.post('/api/import', files={'file': ('migration.pdf', raw, 'application/pdf')}).json()['paper']
    sid = uuid.uuid4().hex
    rect = dict(x=60, y=60, width=120, height=20, pageNumber=0, rotation=0)
    source = [dict(id=sid, readingStatus='READING', progress=60, lastReadTime='2026-10-02T12:00:00Z', note=dict(
        marks=[dict(id=sid+'mark', pageNumber=1, type=0, keyContent='Cross-page quote', idea='My thought', select=dict(rectangles=[rect, {**rect, 'pageNumber':1}]), createdAt='2024-01-01T12:00:00Z'),
               dict(id=sid+'bad', pageNumber=99, type=0, keyContent='Keep fallback', select=None)],
        words=[dict(id=sid+'word', word='evidence', rectangle=[{**rect, 'pageNumber':2}], translateInfo=dict(targetContent=['证据']))],
        summary=dict(id=sid+'summary', content='Original summary')))]
    with connect() as c:
        c.execute('INSERT INTO readpaper_sources VALUES(?,?,?)', (sid, paper['id'], json.dumps(source)))
    return paper, sid


def test_convert_geometry_status_fallback_and_idempotence():
    p, sid = native_fixture()
    try:
        with connect() as c:
            result = convert_sources(c, module.ctx.data)
        notes = client.get('/api/notes', params={'paper_id':p['id']}).json()
        highlight = next(n for n in notes if n['kind']=='highlight')
        assert [s['page'] for s in highlight['segments']]==[1,2]
        assert highlight['rects'][0]==pytest.approx([.1,.075,.2,.025])
        assert highlight['quote']=='Cross-page quote' and highlight['content']=='My thought'
        assert 'My thought' in markdown_text(client.get(f"/api/papers/{p['id']}/export/md"))
        assert next(x for x in client.get('/api/library').json()['papers'] if x['id']==p['id'])['note_count']==4
        assert any(n['kind']=='vocabulary' and n['content']=='证据' and n['page']==2 for n in notes)
        assert any('迁移待校对' in n['tags'] and not n['rects'] for n in notes)
        migrated=next(x for x in client.get('/api/library').json()['papers'] if x['id']==p['id'])
        assert migrated['status']=='reading' and migrated['page']==2 and migrated['reading_progress']==60
        assert migrated['read_offset']==pytest.approx(.2)
        # A user's deletion and editing survive later migrations.
        client.delete('/api/notes/'+highlight['id'])
        update_paper(client, '/api/papers/'+p['id'], {'takeaway':'Why I read it'})
        client.post('/api/papers/'+p['id']+'/reading-position',json={'page':1,'read_offset':0,'interaction':'navigate','pdf_sha256':client.get('/api/papers/'+p['id']).json()['sha256'] or ''})
        with connect() as c:
            convert_sources(c,module.ctx.data)
        assert all(n['id']!=highlight['id'] for n in client.get('/api/notes',params={'paper_id':p['id']}).json())
        assert next(x for x in client.get('/api/library').json()['papers'] if x['id']==p['id'])['takeaway']=='Why I read it'
    finally:
        client.delete('/api/papers/'+p['id'])


def test_existing_reader_position_is_not_overwritten_and_ledger_survives_restore():
    p,sid=native_fixture()
    try:
        update_paper(client, '/api/papers/'+p['id'], {'status':'done'})
        client.post('/api/papers/'+p['id']+'/reading-position',json={'page':2,'read_offset':.4,'interaction':'navigate','pdf_sha256':client.get('/api/papers/'+p['id']).json()['sha256'] or ''})
        with connect() as c:
            convert_sources(c,module.ctx.data)
        current=next(x for x in client.get('/api/library').json()['papers'] if x['id']==p['id'])
        assert current['status']=='done' and current['read_offset']==.4
        archive=client.get('/api/backup').content
        client.delete('/api/papers/'+p['id'])
        assert restore_backup(client, archive, 'backup.zip').status_code==200
        with connect() as c:
            assert c.execute('SELECT 1 FROM readpaper_migrations WHERE source_id=?',(sid,)).fetchone()
            before=c.execute('SELECT COUNT(*) FROM notes WHERE paper_id=?',(p['id'],)).fetchone()[0]
            convert_sources(c,module.ctx.data)
            assert c.execute('SELECT COUNT(*) FROM notes WHERE paper_id=?',(p['id'],)).fetchone()[0]==before
    finally:
        client.delete('/api/papers/'+p['id'])


def test_title_only_repair_needs_send_then_review_and_does_not_overwrite():
    p=client.post('/api/metadata',json={'title':'A unique title '+uuid.uuid4().hex,'year':'2024'}).json()['paper']
    title=p['title']
    try:
        with patch('httpx.AsyncClient.get',new_callable=AsyncMock) as get:
            preview=client.post('/api/metadata-repair/preview',json={'ids':[p['id']]}).json()
            assert preview['titles']==[title] and get.await_count==0
            assert client.post('/api/metadata-repair/run',json={'token':preview['token']}).status_code==403
            assert get.await_count==0
            get.return_value=httpx.Response(200,request=httpx.Request('GET','https://api.crossref.org/works'),json={'message':{'items':[{'title':[title],'DOI':'10.1234/example','published':{'date-parts':[[2025]]},'container-title':['Journal']} ]}})
            result=client.post('/api/metadata-repair/run',json={'token':preview['token'],'approval':'Send'}).json()
            assert result['results'][0]['eligible']
            assert get.call_args.kwargs['params']['query.title']==title
            assert set(get.call_args.kwargs['params'])=={'query.title','rows','select'}
            assert client.post('/api/metadata-repair/apply',json={'token':preview['token'],'ids':[p['id']]}).json()['updated']==1
        saved=next(x for x in client.get('/api/library').json()['papers'] if x['id']==p['id'])
        assert saved['year']=='2024' and saved['doi']=='10.1234/example' and saved['journal']=='Journal'
        assert client.post('/api/metadata-repair/run',json={'token':preview['token'],'approval':'Send'}).status_code==400
    finally:
        client.delete('/api/papers/'+p['id'])


def test_repair_stale_title_is_not_applied_and_remote_translation_override_is_reviewed():
    p=client.post('/api/demo').json()['paper']
    try:
        preview=client.post('/api/translation/preview',json={'paper_id':p['id'],'page':1,'mode':'translate_selection','selection':'Only this text','translation_provider':'microsoft'}).json()
        assert preview['remote'] and preview['engine'] == 'translation'
        assert client.post('/api/translation/run',json={'token':preview['token'],'action':'translate_selected'}).status_code==403
        assert client.post('/api/translation/run',json={'token':preview['token']}).status_code==403
        assert preview['review']['sections'][0]['text']=='Only this text'
    finally:
        client.delete('/api/papers/'+p['id'])
