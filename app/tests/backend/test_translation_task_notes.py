from translation_contract_helpers import run_reviewed_translation
from export_contract_helpers import markdown_text
"""Task provenance, language and idempotence use only synthetic PDFs and fake APIs."""
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import AsyncMock, patch
import sqlite3
import uuid

import httpx
import pytest

from test_core_api import client, connect
from test_reader_details import paper, clean_added_records
from test_model_preview_and_write_limits import services, model_response
from backend.translation.transports import ENGINES
from backend.storage import schema as storage_schema
from api_contract_helpers import restore_backup


def execute_selection(paper, services, *, selected='Selected evidence only.', finish='stop'):
    response = client.post('/api/translation/preview', json={
        'paper_id': paper['id'], 'mode': 'translate_selection', 'selection': selected, 'page': 1,
    })
    assert response.status_code == 200, response.text
    preview = response.json()
    with patch.object(httpx, 'AsyncClient') as transport:
        session = AsyncMock()
        session.post.return_value = model_response(finish)
        transport.return_value.__aenter__.return_value = session
        response = client.post('/api/ai/run', json={'token': preview['token'], 'action': 'translate_selection'})
        assert response.status_code == 200, response.text
    return preview, response.json()


@pytest.mark.parametrize('target,label', [('en', '英语'), ('de', '德语')])
@pytest.mark.parametrize('scope', ['translate_selection', 'translate_page', 'translate_full'])
def test_model_target_matches_preview_payload_execution_and_history(paper, services, target, label, scope):
    services.update(translation_target=target, provider='compatible', base_url='https://model.example/v1')
    body = {'paper_id': paper['id'], 'mode': scope, 'page': 1, 'question': '请翻译为中文。'}
    if scope == 'translate_selection':
        body['selection'] = 'Exact selected input.'
    prepared = client.post('/api/ai/preview', json=body)
    assert prepared.status_code == 200, prepared.text
    preview = prepared.json()
    assert preview['review']['target'] == label and preview['review']['target_code'] == target
    # Page/full model tasks are reviewed as every separate request they send (PD-AI-004).
    sent = [preview['payload']] if scope == 'translate_selection' else [r['json'] for r in preview['payload']['requests']]
    assert sent and all(label in payload['messages'][0]['content'] for payload in sent)
    assert '为中文' not in str(preview['payload'])
    sections = [s['text'] for s in preview['review']['sections']]
    if scope == 'translate_selection':
        assert sections == [m['content'] for m in preview['payload']['messages']]
    else:
        assert all(payload['messages'][0]['content'] == sections[0] for payload in sent)
        assert sections[1:] == [payload['messages'][1]['content'] for payload in sent]
    with patch.object(httpx, 'AsyncClient') as transport:
        session = AsyncMock()
        session.post.return_value = model_response('stop')
        transport.return_value.__aenter__.return_value = session
        assert client.post('/api/ai/run', json={'token': preview['token']}).status_code == 403
        transport.assert_not_called()
        result = run_reviewed_translation(client, '/api/ai/run', {'token': preview['token'], **({'action':'translate_selection'} if scope=='translate_selection' else {'approval':'Send'})})
        assert result.status_code == 200, result.text
        assert [call.kwargs['json'] for call in session.post.call_args_list] == sent
    history = client.get(f"/api/papers/{paper['id']}/translations").json()
    saved = next(row for row in history if row['batch'] == preview['token'])
    assert saved['target'] == target and saved['source_provider'] == 'compatible'
    assert saved['model'] == services['model']


def test_unsupported_model_target_stops_before_execution(paper, services):
    services['translation_target'] = 'unknown'
    with patch.object(httpx, 'AsyncClient') as transport:
        response = client.post('/api/translation/preview', json={
            'paper_id': paper['id'], 'mode': 'translate_selection', 'selection': 'Selected words.', 'page': 1,
        })
        assert response.status_code == 400 and '目标语言' in response.json()['detail']
        transport.assert_not_called()


def test_task_note_is_atomic_single_identity_and_keeps_original_task_metadata(paper, services):
    services['translation_target'] = 'en'
    preview, result = execute_selection(paper, services)
    # Later settings cannot relabel the result or the note from the completed task.
    services.update(translation_target='de', model='another-model')
    body = {'paper_id': paper['id'], 'task_token': preview['token'], 'page': 1,
            'kind': 'excerpt', 'quote': 'Selected evidence only.', 'content': result['content'],
            'rects': [[.1, .1, .2, .03]], 'segments': [{'page': 1, 'quote': 'Selected evidence only.', 'rects': [[.1, .1, .2, .03]]}]}
    with ThreadPoolExecutor(max_workers=4) as executor:
        responses = list(executor.map(lambda _: client.post('/api/notes', json=body), range(4)))
    assert all(r.status_code == 200 for r in responses), [r.text for r in responses]
    ids = {r.json()['id'] for r in responses}
    assert len(ids) == 1
    saved = client.get('/api/notes', params={'paper_id': paper['id']}).json()
    assert len(saved) == 1
    note = saved[0]
    assert note['task_token'] == preview['token'] and note['source_provider'] == 'ollama'
    assert note['translation_target'] == 'en' and note['translation_model'] == 'acceptance-test'
    assert note['segments'] == body['segments']
    assert client.get(f"/api/papers/{paper['id']}/history").json()['undo'] == 1
    repeat = client.post('/api/notes', json={**body, 'content': 'A later edited draft must not overwrite an existing saved note.'})
    assert repeat.status_code == 200 and repeat.json()['id'] == note['id']
    assert client.get('/api/notes', params={'paper_id': paper['id']}).json()[0]['content'] == result['content']
    exported = markdown_text(client.get(f"/api/papers/{paper['id']}/export/md"))
    assert '目标语言：en' in exported and 'acceptance-test' in exported


def test_deleted_task_note_is_a_tombstone_including_after_backup_restore(paper, services):
    preview, result = execute_selection(paper, services)
    body = {'paper_id': paper['id'], 'task_token': preview['token'], 'page': 1,
            'kind': 'excerpt', 'quote': 'Selected evidence only.', 'content': result['content']}
    saved = client.post('/api/notes', json=body)
    assert saved.status_code == 200
    assert client.delete('/api/notes/' + saved.json()['id']).status_code == 200
    assert client.post('/api/notes', json=body).status_code == 409
    archive = client.get('/api/backup')
    assert archive.status_code == 200
    assert client.delete('/api/papers/' + paper['id']).status_code == 200
    restored = restore_backup(client, archive.content, 'task-note.zip')
    assert restored.status_code == 200, restored.text
    assert client.post('/api/notes', json=body).status_code == 409
    assert client.get('/api/notes', params={'paper_id': paper['id']}).json() == []


def test_incomplete_unexecuted_wrong_scope_and_invalid_tokens_cannot_create_notes(paper, services):
    partial, result = execute_selection(paper, services, finish='length')
    body = {'paper_id': paper['id'], 'task_token': partial['token'], 'page': 1,
            'kind': 'excerpt', 'quote': 'Selected evidence only.', 'content': result['content']}
    created = client.post('/api/notes', json=body)
    assert created.status_code == 200, created.text
    assert client.get('/api/notes',params={'paper_id':paper['id']}).json()[0]['translation_source']['partial'] is True
    unexecuted = client.post('/api/translation/preview', json={
        'paper_id': paper['id'], 'mode': 'translate_selection', 'selection': body['quote'], 'page': 1,
    }).json()
    for invalid in [unexecuted['token'], 'random-token-that-has-not-run', '', None, ['not-a-string'], 'x'*129]:
        assert client.post('/api/notes', json={**body, 'task_token': invalid}).status_code == 400
    complete, result = execute_selection(paper, services)
    for changed in [{'quote': 'Another original'}, {'page': 2}, {'kind': 'summary'}]:
        assert client.post('/api/notes', json={**body, 'task_token': complete['token'], **changed}).status_code == 400
    other = client.post('/api/metadata', json={'title': 'Another paper ' + uuid.uuid4().hex}).json()['paper']
    assert client.post('/api/notes', json={**body, 'task_token': complete['token'], 'paper_id': other['id']}).status_code == 400
    assert len(client.get('/api/notes', params={'paper_id': paper['id']}).json()) == 1


def test_translation_batch_upgrade_keeps_existing_rows_without_inventing_metadata():
    with sqlite3.connect(':memory:') as c:
        c.execute('CREATE TABLE papers(id TEXT PRIMARY KEY)')
        c.execute('CREATE TABLE notes(id TEXT PRIMARY KEY)')
        c.execute('CREATE TABLE translation_batches(batch TEXT PRIMARY KEY,paper_id TEXT,partial INTEGER,completed INTEGER,total INTEGER)')
        c.execute('INSERT INTO papers VALUES(?)', ('paper',))
        c.execute('INSERT INTO translation_batches VALUES(?,?,?,?,?)', ('old-batch', 'paper', 0, 1, 1))
        storage_schema.migrate(c)
        storage_schema.migrate(c)
        row = c.execute('SELECT batch,paper_id,partial,completed,total,provider,target,model,source_quote,source_page,mode FROM translation_batches').fetchone()
        assert row == ('old-batch', 'paper', 0, 1, 1, '', '', '', '', 0, '')


def test_completed_retry_chain_covers_original_selection_and_has_one_deleted_identity(paper, services):
    services.update(translation_provider='microsoft', translation_url=ENGINES['microsoft']['url'], translation_target='en')
    original, missing = 'A' * 3500 + 'B' * 500, 'B' * 500
    original_segments = [{'page': 1, 'quote': original, 'rects': [[.1, .1, .2, .03]]}]

    def prepared(text, parts):
        value = client.post('/api/translation/preview', json={
            'paper_id': paper['id'], 'mode': 'translate_selection', 'selection': text, 'page': 1, 'segments': parts,
        })
        assert value.status_code == 200, value.text
        return value.json()

    first = prepared(original, original_segments)
    with patch.object(httpx, 'AsyncClient') as transport:
        session = AsyncMock()
        session.request.side_effect = [
            httpx.Response(200, request=httpx.Request('POST', first['endpoint']), json=[{'translations': [{'text': 'First complete chunk.'}]}]),
            httpx.Response(429, request=httpx.Request('POST', first['endpoint'])),
        ]
        transport.return_value.__aenter__.return_value = session
        partial = client.post('/api/translation/run', json={'token': first['token'], 'action': 'translate_selection'})
        assert partial.status_code == 200 and partial.json()['partial'] is True
    body = {'paper_id': paper['id'], 'task_tokens': [first['token']], 'page': 1, 'kind': 'excerpt',
            'quote': original, 'content': 'Edited complete translation.', 'segments': original_segments,
            'rects': original_segments[0]['rects']}
    first_saved = client.post('/api/notes', json=body)
    assert first_saved.status_code == 200, first_saved.text
    retry = prepared(missing, [{'page': 1, 'quote': missing, 'rects': original_segments[0]['rects']}])
    with patch.object(httpx, 'AsyncClient') as transport:
        session = AsyncMock()
        session.request.return_value = httpx.Response(200, request=httpx.Request('POST', retry['endpoint']), json=[{'translations': [{'text': 'Missing complete chunk.'}]}])
        transport.return_value.__aenter__.return_value = session
        assert client.post('/api/translation/run', json={'token': retry['token'], 'action': 'translate_selection'}).json()['partial'] is False
    chain = {**body, 'task_tokens': [first['token'], retry['token']], 'task_token': retry['token']}
    assert client.post('/api/notes', json={**chain, 'rects': [[.2, .2, .2, .03]]}).status_code == 400
    result = client.post('/api/notes', json=chain)
    assert result.status_code == 200, result.text
    note_id = result.json()['id']
    assert client.post('/api/notes', json=chain).json()['id'] == note_id
    assert client.post('/api/notes', json={**body, 'task_tokens': [retry['token']]}).json()['id'] == note_id
    saved = client.get('/api/notes', params={'paper_id': paper['id']}).json()
    assert len(saved) == 1 and saved[0]['quote'] == original and saved[0]['translation_target'] == 'en'
    assert client.delete('/api/notes/' + note_id).status_code == 200
    assert client.post('/api/notes', json=chain).status_code == 409
    assert client.post('/api/notes', json={**body, 'task_tokens': [retry['token']]}).status_code == 409


@pytest.mark.parametrize('provider', ['microsoft', 'youdao_dict'])
def test_dictionary_task_note_keeps_query_service_and_actual_target(paper, services, provider):
    services.update(dictionary_provider=provider, translation_target='de')
    preview = client.post('/api/translation/preview', json={
        'paper_id': paper['id'], 'mode': 'dictionary', 'selection': 'evidence', 'page': 1,
    }).json()
    response = ([{'translations': [{'text': 'Beleg'}]}] if provider == 'microsoft' else
                {'ec': {'word': [{'trs': [{'pos': 'n.', 'tran': '证据'}]}]}})
    with patch.object(httpx, 'AsyncClient') as transport:
        session = AsyncMock()
        session.request.return_value = httpx.Response(200, request=httpx.Request('GET', preview['endpoint']), json=response)
        transport.return_value.__aenter__.return_value = session
        result = client.post('/api/translation/run', json={'token': preview['token'], 'action': 'lookup'})
        assert result.status_code == 200, result.text
    saved = client.post('/api/notes', json={'paper_id': paper['id'], 'task_token': preview['token'],
        'page': 1, 'kind': 'vocabulary', 'quote': 'evidence', 'content': 'Edited definition.'})
    assert saved.status_code == 200, saved.text
    note = client.get('/api/notes', params={'paper_id': paper['id']}).json()[0]
    assert note['source_provider'] == provider and note['translation_target'] == ('de' if provider == 'microsoft' else 'auto')


def test_full_model_retry_can_replace_a_truncated_task_without_losing_identity(paper, services):
    first, partial = execute_selection(paper, services, finish='length')
    complete, result = execute_selection(paper, services)
    body = {'paper_id': paper['id'], 'task_tokens': [first['token'], complete['token']], 'page': 1,
            'kind': 'excerpt', 'quote': 'Selected evidence only.', 'content': result['content']}
    saved = client.post('/api/notes', json=body)
    assert saved.status_code == 200, saved.text
    assert client.post('/api/notes', json=body).json()['id'] == saved.json()['id']
    rows = client.get('/api/notes', params={'paper_id': paper['id']}).json()
    assert len(rows) == 1 and rows[0]['task_token'] == first['token'] and rows[0]['content'] == result['content']
    assert partial['partial'] is True


def test_unrelated_truncated_task_cannot_be_bound_into_another_completed_note(paper, services):
    first, result = execute_selection(paper, services)
    unrelated, _ = execute_selection(paper, services, selected='A completely different selection.', finish='length')
    body = {'paper_id': paper['id'], 'task_tokens': [first['token'], unrelated['token']], 'page': 1,
            'kind': 'excerpt', 'quote': 'Selected evidence only.', 'content': result['content']}
    assert client.post('/api/notes', json=body).status_code == 400
    assert client.get('/api/notes', params={'paper_id': paper['id']}).json() == []


def test_multiline_selection_translation_saves_original_and_appears_in_notes(paper, services):
    services.update(translation_provider='microsoft', translation_url=ENGINES['microsoft']['url'], translation_target='zh')
    original = 'High resolution technologies reveal\nwidespread heterogeneity.'
    segments = [{'page': 1, 'quote': original, 'rects': [[.1, .1, .2, .03]]}]
    preview = client.post('/api/translation/preview', json={
        'paper_id': paper['id'], 'mode': 'translate_selection', 'selection': original, 'page': 1, 'segments': segments,
    })
    assert preview.status_code == 200, preview.text
    token = preview.json()['token']
    with patch.object(httpx, 'AsyncClient') as transport:
        session = AsyncMock()
        session.request.return_value = httpx.Response(200, request=httpx.Request('POST', 'https://mock.invalid/'), json=[{'translations': [{'text': '模拟译文'}]}])
        transport.return_value.__aenter__.return_value = session
        translated = client.post('/api/translation/run', json={'token': token, 'action': 'translate_selection'})
        assert translated.status_code == 200, translated.text
    body = {'paper_id': paper['id'], 'task_token': token, 'task_tokens': [token], 'page': 1, 'kind': 'excerpt',
            'quote': original, 'content': '模拟译文', 'segments': segments, 'rects': segments[0]['rects']}
    saved = client.post('/api/notes', json=body)
    assert saved.status_code == 200, saved.text
    notes = client.get('/api/notes', params={'paper_id': paper['id']}).json()
    note = next(n for n in notes if n['id'] == saved.json()['id'])
    assert note['quote'] == original and note['segments'] == segments
    assert client.post('/api/notes', json=body).json()['id'] == note['id']
