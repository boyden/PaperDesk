from translation_contract_helpers import run_reviewed_translation
from export_contract_helpers import markdown_text
"""PM012/r2: task identity, conservative upgrades and bounded offline exports."""
from concurrent.futures import ThreadPoolExecutor
import json
import sqlite3
import time
import uuid
from unittest.mock import AsyncMock, patch

import httpx
import pymupdf as fitz
import pytest

from api_contract_helpers import update_note
from test_core_api import client, connect, ctx
from test_reader_details import paper, clean_added_records
from test_model_preview_and_write_limits import services
from test_translation_task_notes import execute_selection
from backend.translation.transports import ENGINES
from backend.translation import service as history
from backend.translation import jobs as jobs


def rows(paper):
    response = client.get('/api/papers/' + paper['id'] + '/translations')
    assert response.status_code == 200, response.text
    return response.json()


def saved(paper, mode, *, page=1, partial=False, source_pages=None, original='selected-only-marker', text='保存的译文', segments=None):
    token = uuid.uuid4().hex
    with connect() as c:
        history.save_translation(c, paper['id'], page, original, text, 'microsoft', token, partial,
                                 target='en', source_quote=original if mode in {'dictionary', 'translate_selection'} else '',
                                 source_page=page, mode=mode, source_pages=source_pages or [page], source_segments=segments)
    return next(r for r in rows(paper) if r['batch'] == token)


@pytest.mark.parametrize('mode', ['dictionary', 'translate_selection', 'translate_page', 'translate_full'])
def test_foreground_api_persists_original_mode_scope_and_service(paper, services, mode):
    services.update(translation_provider='microsoft', translation_url=ENGINES['microsoft']['url'], dictionary_provider='microsoft')
    request = {'paper_id': paper['id'], 'mode': mode, 'page': 2}
    if mode in {'dictionary', 'translate_selection'}:
        request['selection'] = 'intensity'
    preview = client.post('/api/translation/preview', json=request).json()
    response = httpx.Response(200, request=httpx.Request('POST', 'https://mock.invalid'), json=[{'translations': [{'text': '强度'}]}])
    with patch.object(httpx, 'AsyncClient') as transport:
        session = AsyncMock()
        session.request.return_value = response
        transport.return_value.__aenter__.return_value = session
        result = run_reviewed_translation(client, '/api/translation/run', {'token': preview['token'], **({'action':'lookup'} if mode=='dictionary' else {'action':'translate_selection'} if mode=='translate_selection' else {'approval':'Send'})})
    assert result.status_code == 200, result.text
    assert result.json()['mode'] == mode and result.json()['batch'] == preview['token']
    actual = [r for r in rows(paper) if r['batch'] == preview['token']]
    assert all(r['mode'] == mode and r['provider_label'] == '微软翻译' for r in actual)
    assert all(r['completeness_known'] and r['classification_basis'] == 'task_snapshot' for r in actual)
    expected = list(range(1, paper['pages'] + 1)) if mode == 'translate_full' else [2]
    assert actual[0]['source_pages'] == expected
    assert actual[0]['total'] == len(actual) and actual[0]['completed'] == len(actual)
    services.update(translation_provider='model', model='changed')
    assert next(r for r in rows(paper) if r['batch'] == preview['token'])['provider_label'] == '微软翻译'


def test_model_aggregate_retains_all_source_segments_without_fake_row_page(paper, services):
    selected = [{'page': 1, 'quote': 'first evidence', 'rects': [[.1,.1,.2,.03]]},
                {'page': 3, 'quote': 'last evidence', 'rects': [[.2,.2,.2,.03]]}]
    preview = client.post('/api/translation/preview', json={'paper_id': paper['id'], 'mode': 'translate_selection',
        'page': 1, 'selection': 'first evidence\n\nlast evidence', 'segments': selected}).json()
    from test_model_preview_and_write_limits import model_response
    with patch.object(httpx, 'AsyncClient') as transport:
        session = AsyncMock(); session.post.return_value = model_response('stop')
        transport.return_value.__aenter__.return_value = session
        assert client.post('/api/ai/run', json={'token': preview['token'], 'action':'translate_selection'}).status_code == 200
    row = next(r for r in rows(paper) if r['batch'] == preview['token'])
    assert row['page'] is None and row['raw_page'] == 0
    assert row['source_pages'] == [1, 3] and row['source_segments'] == selected
    note = client.post('/api/notes', json={'paper_id': paper['id'], 'task_token': row['batch'], 'history_result_id': row['id'], 'kind': 'excerpt', 'content': row['translated']})
    assert note.status_code == 200, note.text
    actual = client.get('/api/notes', params={'paper_id': paper['id']}).json()[0]
    assert actual['segments'] == selected and actual['page'] == 1


def test_background_original_full_scope_keeps_blank_and_missing_extraction_pages(paper, services):
    with connect() as c:
        c.execute('DELETE FROM page_text WHERE paper_id=? AND page=2', (paper['id'],))
    with patch.object(ctx, 'get_settings', lambda: services):
        prepared = jobs._prepare_job(ctx, paper['id'], {'scope': 'full'}, services)
    assert prepared['mode'] == 'translate_full'
    assert prepared['source_pages'][1]['has_text'] is False
    with connect() as c:
        c.execute("UPDATE translation_jobs SET status='running' WHERE id=?", (prepared['id'],))
    jobs.run_job(ctx, prepared['id'], lambda job, unit: '译文 ' + str(unit['page']))
    actual = [r for r in rows(paper) if r['batch'] == prepared['id']]
    assert all(r['mode'] == 'translate_full' and r['completeness_known'] and not r['partial'] for r in actual)
    assert actual[0]['source_pages'] == [1,2,3] and actual[0]['skipped_pages'] == [2]
    assert actual[0]['missing_pages'] == [] and actual[0]['total'] == 2


def test_history_save_is_per_result_atomic_editable_and_tombstoned(paper):
    first = saved(paper, 'translate_full', source_pages=[1,2,3])
    with connect() as c:
        second_id = uuid.uuid4().hex
        c.execute('INSERT INTO translations(id,paper_id,page,original,translated,provider,batch,created) VALUES(?,?,?,?,?,?,?,?)', (second_id,paper['id'],2,'different-source','第二段','microsoft',first['batch'],time.time()))
        c.execute('UPDATE translation_batches SET completed=2,total=2 WHERE batch=?', (first['batch'],))
    def body(rid):
        return {'paper_id':paper['id'],'task_token':first['batch'],'history_result_id':rid,'kind':'excerpt','content':'editable thought'}
    with ThreadPoolExecutor(max_workers=4) as executor:
        responses = list(executor.map(lambda _: client.post('/api/notes',json=body(first['id'])), range(4)))
    assert all(r.status_code == 200 for r in responses), [r.text for r in responses]
    nid = responses[0].json()['id']
    assert {r.json()['id'] for r in responses} == {nid}
    second = client.post('/api/notes',json=body(second_id))
    assert second.status_code == 200 and second.json()['id'] != nid
    assert update_note(client, nid, {'content':'edited original note'}).status_code == 200
    assert client.post('/api/notes',json=body(first['id'])).json() == {'id':nid,'reused':True}
    assert next(r for r in rows(paper) if r['id'] == first['id'])['note_id'] == nid
    assert client.post('/api/notes',json={**body(first['id']),'quote':'tampered'}).status_code == 400
    assert client.delete('/api/notes/'+nid).status_code == 200
    assert client.post('/api/notes',json=body(first['id'])).status_code == 409
    actual = next(r for r in rows(paper) if r['id'] == first['id'])
    assert actual['note_id'] is None and actual['note_deleted']


@pytest.mark.parametrize('page', [0, None, 999])
def test_unknown_invalid_page_is_preserved_unlocated_summary_only(paper, page):
    batch, rid = uuid.uuid4().hex, uuid.uuid4().hex
    with connect() as c:
        c.execute('INSERT INTO translations(id,paper_id,page,original,translated,provider,batch,created) VALUES(?,?,?,?,?,?,?,?)', (rid,paper['id'],page,'raw\n原文','raw\n结果','youdao_dict',batch,time.time()))
    row = next(r for r in rows(paper) if r['id'] == rid)
    assert row['mode'] == 'unknown' and row['page'] is None and row['raw_page'] == page
    assert not row['completeness_known'] and row['completed'] is None and row['total'] is None
    assert row['provider_label'] == '有道词典'  # service identity never guesses task type
    body = {'paper_id':paper['id'],'task_token':batch,'history_result_id':rid,'content':'my thought'}
    assert client.post('/api/notes',json=body).status_code == 400
    assert client.post('/api/notes',json={**body,'kind':'excerpt'}).status_code == 400
    assert client.post('/api/notes',json={**body,'kind':'vocabulary'}).status_code == 400
    response = client.post('/api/notes',json={**body,'kind':'summary'})
    assert response.status_code == 200, response.text
    note = client.get('/api/notes',params={'paper_id':paper['id']}).json()[0]
    assert note['page'] == 0 and note['rects'] == [] and note['segments'] == []
    assert note['content'] == 'my thought'
    assert note['translation_source']['completeness_known'] is False
    assert '未关联页码' in markdown_text(client.get(f"/api/papers/{paper['id']}/export/md"))
    with fitz.open(stream=client.get(f"/api/papers/{paper['id']}/export/pdf").content, filetype='pdf') as doc:
        assert not any(list(p.annots() or []) for p in doc)


def test_partial_saves_excerpt_without_rewriting_user_content(paper):
    row = saved(paper, 'translate_page', partial=True)
    body = {'paper_id':paper['id'],'task_token':row['batch'],'history_result_id':row['id'],'content':'saved incomplete','kind':'excerpt'}
    response = client.post('/api/notes',json=body)
    assert response.status_code == 200, response.text
    note=client.get('/api/notes',params={'paper_id':paper['id']}).json()[0]
    assert note['kind']=='excerpt' and note['content']=='saved incomplete'
    assert note['translation_source']['partial'] is True


def test_history_reopens_live_selection_note_and_keeps_deleted_tombstone(paper, services):
    preview, result = execute_selection(paper, services)
    live = client.post('/api/notes',json={'paper_id':paper['id'],'task_token':preview['token'],
        'kind':'excerpt','page':1,'quote':'Selected evidence only.','content':result['content']})
    assert live.status_code == 200,live.text
    row = next(r for r in rows(paper) if r['batch'] == preview['token'])
    body={'paper_id':paper['id'],'task_token':row['batch'],'history_result_id':row['id'],'kind':'excerpt','content':'different draft'}
    repeat=client.post('/api/notes',json=body)
    assert repeat.status_code==200 and repeat.json()=={'id':live.json()['id'],'reused':True}
    assert client.delete('/api/notes/'+live.json()['id']).status_code==200
    assert client.post('/api/notes',json=body).status_code==409


@pytest.mark.parametrize('mode', ['dictionary', 'translate_selection', 'translate_page', 'translate_full', 'unknown'])
def test_export_scope_identity_partial_and_source_page_boundaries(paper, mode):
    row = saved(paper,mode,page=2,source_pages=[2] if mode != 'translate_full' else [1,2,3],partial=True)
    response = client.get(f"/api/papers/{paper['id']}/bilingual",params={'batch':row['batch']})
    assert response.status_code == 200, response.text[:300]
    assert mode in response.headers['content-disposition'] and '-partial.pdf' in response.headers['content-disposition']
    with fitz.open(stream=response.content,filetype='pdf') as doc:
        text = ''.join(p.get_text() for p in doc)
        assert '保存的译文' in text and '部分结果' in text and row['batch'][:12] in text
        if mode in {'dictionary','translate_selection'}:
            assert '非整页译文' in text and 'selected-only-marker' in text
            assert 'Reader details' not in text
        else:
            assert 'Reader details' in text
            assert len(doc.get_toc()) == (3 if mode == 'translate_full' else 1)
            if mode != 'translate_full':
                assert all('原文 · 第 2 页' in p.get_text() for p in doc)
            else:
                assert '本页尚无此批次译文' in text
        for p in doc:
            for block in p.get_text('blocks'):
                assert block[0] >= 0 and block[2] <= p.rect.width+1
                assert block[1] >= 0 and block[3] <= p.rect.height+1


def test_cross_paper_batch_never_falls_back(paper):
    row = saved(paper,'translate_page')
    with connect() as c:
        other = dict(c.execute('SELECT * FROM papers WHERE id=?',(paper['id'],)).fetchone())
        other['id'] = uuid.uuid4().hex; other['sha256'] = None; other['filename'] = ''
        c.execute('INSERT INTO papers('+','.join(other)+') VALUES('+','.join('?' for _ in other)+')',list(other.values()))
    assert client.get(f"/api/papers/{other['id']}/bilingual",params={'batch':row['batch']}).status_code == 400
    assert client.get(f"/api/papers/{paper['id']}/bilingual",params={'batch':'missing'}).status_code == 404
    assert client.post('/api/notes',json={'paper_id':other['id'],'task_token':row['batch'],'history_result_id':row['id'],'kind':'excerpt'}).status_code == 400


def test_upgrade_copy_preserves_count_ids_bytes_ownership_and_is_one_time(paper):
    known = saved(paper,'translate_selection')
    with connect() as source, sqlite3.connect(':memory:') as copy:
        source.backup(copy); copy.row_factory = sqlite3.Row
        values = [('legacyword',1,'youdao_dict'),('legacyzero',0,'ollama'),('legacybad',999,'microsoft')]
        for token,page,provider in values:
            copy.execute('INSERT INTO translations(id,paper_id,page,original,translated,provider,batch,created) VALUES(?,?,?,?,?,?,?,?)',(uuid.uuid4().hex,paper['id'],page,' e\u0301\n原文\x00 ',' 结果🧪\n',provider,token,time.time()))
        # Old 1/1 defaults provide no integrity evidence.
        copy.execute('INSERT INTO translation_batches(batch,paper_id) VALUES(?,?)',('legacyword',paper['id']))
        copy.commit()
        before = history.preservation(copy)
        report = history.upgrade_copy(copy)
        assert report['before'] == report['after'] == before
        records = {r['batch']:r for r in report['batches']}
        assert records[known['batch']]['mode'] == 'translate_selection'
        assert all(records[token]['mode'] == 'unknown' for token,_,_ in values)
        assert records['legacybad']['raw_pages'] == [999] and records['legacybad']['source_pages'] == []
        assert copy.execute("SELECT completeness_known FROM translation_batches WHERE batch='legacyword'").fetchone()[0] == 0
        count = copy.execute('SELECT COUNT(*) FROM translation_batches').fetchone()[0]
        assert history.upgrade_copy(copy)['already_upgraded']
        assert copy.execute('SELECT COUNT(*) FROM translation_batches').fetchone()[0] == count
        assert history.preservation(copy) == before


def test_upgrade_rolls_back_when_preservation_check_fails(paper):
    row = saved(paper,'translate_selection')
    with connect() as source, sqlite3.connect(':memory:') as copy:
        source.backup(copy); copy.row_factory = sqlite3.Row
        copy.execute('''CREATE TRIGGER tamper_upgrade AFTER UPDATE ON translation_batches BEGIN
            UPDATE translations SET original='corrupted' WHERE batch=NEW.batch; END''')
        copy.commit(); before = history.preservation(copy)
        with pytest.raises(RuntimeError,match='保全检查失败'):
            history.upgrade_copy(copy)
        assert history.preservation(copy) == before
        assert copy.execute("SELECT COUNT(*) FROM translation_history_upgrades WHERE version='pm012-r2'").fetchone()[0] == 0


def test_full_export_keeps_real_blank_requested_page_without_render_failure():
    doc = fitz.open()
    doc.new_page().insert_text((50,70),'Requested original page one')
    doc.new_page()
    doc.new_page().insert_text((50,70),'Requested original page three')
    response = client.post('/api/import', files={'file':('blank-page.pdf',doc.tobytes(),'application/pdf')})
    doc.close()
    p = response.json()['paper']
    row = saved(p,'translate_full',source_pages=[1,2,3],partial=True)
    with connect() as c:
        c.execute('UPDATE translation_batches SET skipped_pages=? WHERE batch=?',('[2]',row['batch']))
    exported = client.get(f"/api/papers/{p['id']}/bilingual",params={'batch':row['batch']})
    assert exported.status_code == 200, exported.text[:200]
    with fitz.open(stream=exported.content,filetype='pdf') as check:
        assert len(check.get_toc()) == 3
        assert '本页无可提取文字' in ''.join(pg.get_text() for pg in check)


def test_upgrade_uses_explicit_old_job_scope_but_never_source_pages_alone(paper):
    with connect() as source, sqlite3.connect(':memory:') as copy:
        source.backup(copy); copy.row_factory=sqlite3.Row
        copy.execute("ALTER TABLE translation_jobs ADD COLUMN scope TEXT DEFAULT ''")
        for token,scope in [('reliablejob','page'),('unconfirmedjob','')]:
            copy.execute('INSERT INTO translation_jobs VALUES(?,?,?,?,?,?,?,?,?,?,?)',
                         (token,paper['id'],'completed','model','http://127.0.0.1/v1/chat/completions','en','[{"page":2}]',1,1,'',scope))
            copy.execute('INSERT INTO translations(id,paper_id,page,original,translated,provider,batch,created) VALUES(?,?,?,?,?,?,?,?)',
                         (uuid.uuid4().hex,paper['id'],2,'Original','Result','ollama:model',token,1))
        copy.commit()
        report=history.upgrade_copy(copy)
        classified={r['batch']:r['mode'] for r in report['batches']}
        assert classified['reliablejob']=='translate_page'
        assert classified['unconfirmedjob']=='unknown'
