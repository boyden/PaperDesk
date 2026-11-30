import json
import os
import zipfile
from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from backend.app import create_app
from backend.context import AppContext
from backend.settings import edit_drafts, service
from backend.shared.errors import OperationFailed


@pytest.fixture
def instance(tmp_path):
    ctx = AppContext(Path(__file__).resolve().parents[2], tmp_path)
    ctx.initialize()
    return ctx, TestClient(create_app(ctx))


def test_private_draft_survives_reopen_and_never_changes_effective_settings(instance):
    ctx, client = instance
    before = ctx.settings_path.read_bytes() if ctx.settings_path.exists() else None
    value = {'baseline': {'translation_target': 'zh'}, 'draft': {'translation_key': 'synthetic-secret', 'translation_url': 'https://'}}
    assert client.get('/api/edit-drafts/settings-translation').json() == {'revision': None, 'value': None}
    saved = client.put('/api/edit-drafts/settings-translation', json={'value': value, 'expected_revision': None})
    assert saved.status_code == 200 and saved.headers['cache-control'] == 'no-store'
    reopened = TestClient(create_app(AppContext(ctx.root, ctx.data)))
    assert reopened.get('/api/edit-drafts/settings-translation').json()['value'] == value
    assert (ctx.settings_path.read_bytes() if ctx.settings_path.exists() else None) == before
    folder = ctx.data / 'edit-drafts'
    assert os.stat(folder).st_mode & 0o777 == 0o700
    assert all(os.stat(file).st_mode & 0o777 == 0o600 for file in folder.iterdir())
    archive, cleanup = service.backup(ctx)
    try:
        with zipfile.ZipFile(archive) as z:
            assert not any('draft' in name for name in z.namelist())
            assert b'synthetic-secret' not in z.read('settings.json')
    finally:
        cleanup()


def test_draft_cas_and_clear_cannot_erase_or_overwrite_a_newer_edit(instance):
    ctx, client = instance
    pid=client.post('/api/metadata',json={'title':'Draft owner'}).json()['paper']['id']
    url='/api/edit-drafts/note:'+pid+':one'
    first = client.put(url, json={'expected_revision': None, 'value': {'text': 'first'}}).json()
    second = client.put(url, json={'expected_revision': first['revision'], 'value': {'text': 'second'}}).json()
    assert client.put(url, json={'expected_revision': first['revision'], 'value': {'text': 'late'}}).status_code == 409
    assert client.request('DELETE', url, json={'expected_revision': first['revision']}).status_code == 409
    assert client.get(url).json() == second
    cleared = client.request('DELETE', url, json={'expected_revision': second['revision']}).json()
    assert cleared == {'value': None, 'revision': None}
    assert client.put(url, json={'expected_revision': first['revision'], 'value': {'text': 'old initial'}}).status_code == 409


def test_failed_disk_write_preserves_latest_durable_draft(instance):
    ctx, _ = instance
    first=edit_drafts.write(ctx, 'settings-model', {'value': {'text': 'first'}, 'expected_revision': None})
    with patch('backend.settings.edit_drafts.os.replace', side_effect=OSError('disk full')):
        with pytest.raises(OperationFailed):
            edit_drafts.write(ctx, 'settings-model', {'value': {'text': 'second'}, 'expected_revision': first['revision']})
    assert edit_drafts.read(ctx, 'settings-model') == first
    assert not list((ctx.data / 'edit-drafts').glob('*.tmp'))


def test_draft_input_limits_and_cross_site_access(instance):
    _, client = instance
    url = '/api/edit-drafts/settings-model'
    assert client.put(url, json={'value': {}, 'expected_revision': False}).status_code == 400
    assert client.put(url, json={'value': [], 'expected_revision': None}).status_code == 400
    assert client.put(url, json={'value': {}, 'expected_revision': None}, headers={'origin': 'https://example.org'}).status_code == 403
    assert client.get(url, headers={'sec-fetch-site': 'cross-site'}).status_code == 403
    assert client.put('/api/edit-drafts/bad%20key', json={'value': {}, 'expected_revision': None}).status_code == 400
    with patch.object(edit_drafts, 'MAX_BYTES', 16):
        assert client.put(url, json={'value': {'text': 'too much content'}, 'expected_revision': None}).status_code == 413
