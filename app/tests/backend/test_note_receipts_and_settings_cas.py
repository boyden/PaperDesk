"""PM-20261118-001: retry receipts, settings CAS and protected note undo.

All libraries and settings files are temporary. Providers are never contacted.
"""

from api_contract_helpers import update_paper
from concurrent.futures import ThreadPoolExecutor
import hashlib
import io
import json
from pathlib import Path
from unittest.mock import patch
import uuid
import zipfile

import pytest
from api_contract_helpers import restore_backup, update_note
from test_core_api import client, connect
from test_reader_details import paper, clean_added_records
from backend import app as backend


def draft(paper, **values):
    return {'paper_id': paper['id'], 'page': 1, 'kind': 'summary',
            'content': 'Independent synthetic note', 'creation_token': uuid.uuid4().hex, **values}


def test_lost_creation_response_and_parallel_retry_keep_one_note(paper):
    body = draft(paper)
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(lambda _: client.post('/api/notes', json=body), range(2)))
    assert [r.status_code for r in responses] == [200, 200]
    assert len({r.json()['id'] for r in responses}) == 1
    notes = client.get('/api/notes', params={'paper_id': paper['id']}).json()
    assert len(notes) == 1
    with connect() as c:
        assert c.execute('SELECT count(*) FROM note_history WHERE paper_id=?', (paper['id'],)).fetchone()[0] == 1
        assert c.execute('SELECT count(*) FROM note_creation_receipts WHERE paper_id=?', (paper['id'],)).fetchone()[0] == 1


def test_creation_receipt_cannot_overwrite_edited_note_or_resurrect_deleted_note(paper):
    body = draft(paper)
    created = client.post('/api/notes', json=body).json()['id']
    assert update_note(client, created, {'content': 'Edited after save'}).status_code == 200
    assert client.post('/api/notes', json=body).json()['id'] == created
    assert client.post('/api/notes', json={**body, 'content': 'Changed retry'}).status_code == 409
    notes = client.get('/api/notes', params={'paper_id': paper['id']}).json()
    assert len(notes) == 1 and notes[0]['content'] == 'Edited after save'
    receipt = client.delete('/api/notes/' + created).json()
    assert receipt['note_id'] == created and receipt['paper_id'] == paper['id']
    assert type(receipt['history_seq']) is int
    assert client.post('/api/notes', json=body).status_code == 409
    assert client.post('/api/papers/' + paper['id'] + '/history/undo', json={'expected_seq': receipt['history_seq']}).status_code == 200
    assert client.post('/api/notes', json=body).json()['id'] == created


@pytest.mark.parametrize('token', [None, '', 'short', True, [], 'x' * 129])
def test_normal_creation_requires_stable_valid_draft_token(paper, token):
    assert client.post('/api/notes', json=draft(paper, creation_token=token)).status_code == 400
    assert client.get('/api/notes', params={'paper_id': paper['id']}).json() == []


def test_guarded_delete_undo_refuses_later_operation_without_writes(paper):
    a = client.post('/api/notes', json=draft(paper, content='A')).json()['id']
    b = client.post('/api/notes', json=draft(paper, content='B')).json()['id']
    receipt = client.delete('/api/notes/' + a).json()
    assert update_note(client, b, {'content': 'Newer B'}).status_code == 200
    with connect() as c:
        before = [tuple(row) for row in c.execute('SELECT * FROM note_history WHERE paper_id=?', (paper['id'],))]
    assert client.post('/api/papers/' + paper['id'] + '/history/undo', json={'expected_seq': receipt['history_seq']}).status_code == 409
    assert [n['content'] for n in client.get('/api/notes', params={'paper_id': paper['id']}).json()] == ['Newer B']
    with connect() as c:
        assert before == [tuple(row) for row in c.execute('SELECT * FROM note_history WHERE paper_id=?', (paper['id'],))]


def test_paper_tag_limit_rejects_entire_update_and_counts_clean_unique_tags(paper):
    response = update_paper(client, '/api/papers/' + paper['id'], {'title': 'Must not save', 'tags': [str(n) for n in range(31)]})
    assert response.status_code == 400
    current = client.get('/api/papers/' + paper['id']).json()
    assert current['title'] == paper['title'] and current['tags'] == []
    tags = [str(n) for n in range(30)]
    response = update_paper(client, '/api/papers/' + paper['id'], {'tags': tags + [' 0 ', '', ' ']})
    assert response.status_code == 200 and response.json()['tags'] == tags


@pytest.fixture
def settings_file(tmp_path, monkeypatch):
    path = tmp_path / 'settings.json'
    monkeypatch.setattr(backend.ctx, 'settings_path', path)
    return path


def save_settings(values, baseline=None, **extra):
    baseline = baseline or client.get('/api/settings').json()
    return client.put('/api/settings', json={**values, 'expected_fields': {key: baseline[key] for key in values}, **extra})


def test_stale_settings_cannot_revert_other_entry_but_independent_dirty_field_merges(settings_file):
    settings_file.write_text('{"provider": "ollama"}')  # an existing local-Ollama user: "current AI service" is available
    old = client.get('/api/settings').json()
    assert save_settings({'translation_provider': 'model'}, old).status_code == 200
    before = settings_file.read_bytes()
    stale = save_settings({'translation_provider': old['translation_provider'], 'translation_target': 'en'}, old)
    assert stale.status_code == 409 and settings_file.read_bytes() == before
    result = save_settings({'translation_target': 'en'}, old)
    assert result.status_code == 200
    assert result.json()['translation_provider'] == 'model' and result.json()['translation_target'] == 'en'


def test_settings_same_field_race_is_atomic(settings_file):
    old = client.get('/api/settings').json()
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(lambda value: save_settings({'translation_target': value}, old), ['en', 'ja']))
    assert sorted(r.status_code for r in responses) == [200, 409]
    assert not settings_file.with_suffix('.tmp').exists()


def test_credential_revision_and_empty_fields_do_not_clear_keys(settings_file):
    old = client.get('/api/settings').json()
    payload = {'api_key': 'synthetic-secret', 'expected_fields': {}, 'expected_revision': old['settings_revision']}
    first = client.put('/api/settings', json=payload)
    assert first.status_code == 200 and first.json()['has_key']
    assert 'synthetic-secret' not in first.text
    assert client.put('/api/settings', json={**payload, 'api_key': 'stale-secret'}).status_code == 409
    assert save_settings({'translation_target': 'en'}, api_key='').status_code == 200
    assert client.get('/api/settings').json()['has_key']
    current = client.get('/api/settings').json()
    assert client.put('/api/settings', json={'clear_key': True, 'expected_fields': {}, 'expected_revision': current['settings_revision']}).json()['has_key'] is False


@pytest.mark.parametrize('payload', [
    {'translation_target': 'en'},
    {'translation_target': 'en', 'expected_fields': {}},
    {'translation_target': 'en', 'expected_fields': {'translation_target': 'zh', 'model': 'old'}},
    {'api_key': 'secret', 'expected_fields': {}},
])
def test_settings_rejects_missing_or_mismatched_comparison_fields(settings_file, payload):
    assert client.put('/api/settings', json=payload).status_code == 400
    assert not settings_file.exists()


def test_empty_settings_submission_is_zero_write(settings_file):
    assert client.put('/api/settings', json={}).status_code == 200
    assert not settings_file.exists()


def test_settings_disk_failure_preserves_previous_file_and_removes_temporary_file(settings_file):
    assert save_settings({'translation_target': 'en'}).status_code == 200
    previous = settings_file.read_bytes()
    with patch.object(Path, 'replace', side_effect=OSError('Synthetic disk failure')):
        response = save_settings({'translation_target': 'ja'})
    assert response.status_code == 500
    assert settings_file.read_bytes() == previous
    assert not settings_file.with_suffix('.tmp').exists()


@pytest.mark.parametrize('case', ['resource', 'expanded_total', 'entry_count', 'duplicate'])
def test_restore_keeps_archive_bomb_budgets(paper, case):
    backup = client.get('/api/backup').content
    with zipfile.ZipFile(io.BytesIO(backup)) as z:
        infos = z.infolist()
    if case == 'resource':
        item = zipfile.ZipInfo('pdfs/oversized.pdf'); item.file_size = 512 * 1024**2 + 1; infos.append(item)
    elif case == 'expanded_total':
        next(i for i in infos if i.filename == 'library.sqlite3').file_size = 20 * 1024**3 + 1
    elif case == 'entry_count':
        infos = [zipfile.ZipInfo('entry-' + str(n)) for n in range(50001)]
    else:
        infos.append(infos[0])
    with patch('zipfile.ZipFile.infolist', return_value=infos):
        result = restore_backup(client, backup, 'bad.zip')
    assert result.status_code == 400
    assert client.get('/api/papers/' + paper['id']).status_code == 200
