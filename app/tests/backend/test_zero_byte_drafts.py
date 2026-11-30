"""A18: only content-free, managed draft residues can be discarded."""
import hashlib
import json
import os
import subprocess
import sys
import uuid
from pathlib import Path

import pytest
import pymupdf
from fastapi.testclient import TestClient

from backend.app import create_app
from backend.context import AppContext
from backend.library import pdf_import
from backend.notes import service as notes
from backend.settings import edit_drafts
from backend.shared.errors import OperationFailed


@pytest.fixture
def example(tmp_path):
    app_root = Path(sys.modules[AppContext.__module__].__file__).resolve().parents[1]
    ctx = AppContext(app_root, tmp_path / 'library')
    ctx.initialize()
    papers, originals = [], []
    for label in ('A', 'B'):
        document = pymupdf.open()
        document.new_page().insert_text((40, 70), 'A18 self-authored synthetic ' + label)
        raw = document.tobytes()
        document.close()
        original = tmp_path / ('user-original-' + label + '.pdf')
        original.write_bytes(raw)
        originals.append(original)
        papers.append(pdf_import.ingest(ctx, raw, label + '.pdf', source=('local', ''))['paper'])
    a, b = papers
    notes.create_note(ctx, {'paper_id': b['id'], 'kind': 'summary', 'page': 1,
                            'content': 'Retained B note and its real source.',
                            'creation_token': uuid.uuid4().hex})
    # Use the same current note-new key shape as QA's actual failing sample.
    a_key = 'note-new:' + a['id'] + ':' + uuid.uuid4().hex
    b_key = 'paper:' + b['id']
    a_draft = edit_drafts.write(ctx, a_key, {'expected_revision': None, 'value': {}})
    b_draft = edit_drafts.write(ctx, b_key, {'expected_revision': None,
                                          'value': {'draft': {'title': 'B unsaved full input'}}})
    folder = ctx.data / 'edit-drafts'
    a_path = folder / (hashlib.sha256(a_key.encode()).hexdigest() + '.json')
    b_path = folder / (hashlib.sha256(b_key.encode()).hexdigest() + '.json')
    unknown_empty = folder / 'user-not-a-draft.json'
    unknown_empty.write_bytes(b'')
    unknown_nonempty = folder / 'unknown-material.json'
    unknown_nonempty.write_text(json.dumps({'revision': uuid.uuid4().hex,
                                            'value': {'text': 'Unknown retained material'}}))
    preserved = {p: p.read_bytes() for p in (b_path, *originals, ctx.files / b['filename'],
                                            unknown_empty, unknown_nonempty)}
    yield ctx, a, b, a_key, a_draft, a_path, b_key, b_draft, preserved
    ctx.analysis.close()


def owned_rows(ctx, pid):
    with ctx.connect() as c:
        out = {}
        for name, in c.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall():
            columns = {r[1] for r in c.execute('PRAGMA table_info("' + name + '")')}
            column = 'id' if name == 'papers' else 'paper_id' if 'paper_id' in columns else None
            if column:
                out[name] = [tuple(r) for r in c.execute('SELECT * FROM "' + name + '" WHERE ' + column + '=?', (pid,))]
        return out


@pytest.mark.parametrize('zero', [False, True], ids=['normal-empty-value', 'historical-zero-bytes'])
def test_delete_empty_draft_keeps_other_inputs_unknown_files_and_original(example, zero):
    ctx, a, b, key, draft, path, bkey, bdraft, preserved = example
    before = owned_rows(ctx, b['id'])
    if zero:
        path.write_bytes(b'')
    response = TestClient(create_app(ctx), raise_server_exceptions=False).delete('/api/papers/' + a['id'])
    assert response.status_code == 200, response.text
    assert not path.exists()
    assert owned_rows(ctx, b['id']) == before
    assert edit_drafts.read(ctx, bkey) == bdraft
    assert all(p.read_bytes() == value for p, value in preserved.items())
    assert TestClient(create_app(ctx)).delete('/api/papers/' + a['id']).status_code == 404
    assert TestClient(create_app(ctx)).put('/api/edit-drafts/' + key,
        json={'expected_revision': draft['revision'], 'value': {'draft': {'text': 'late'}}}).status_code == 404
    with ctx.connect() as c:
        assert list(c.execute('PRAGMA foreign_key_check')) == []


def test_real_new_process_startup_cleans_zero_managed_residue_and_preserves_unknowns(example):
    ctx, a, b, key, draft, path, bkey, bdraft, preserved = example
    path.write_bytes(b'')
    before = owned_rows(ctx, b['id'])
    code = '''
import json,sys
from pathlib import Path
from backend.context import AppContext
from backend.app import create_app
from backend.settings import edit_drafts
from fastapi.testclient import TestClient
ctx=AppContext(Path(sys.argv[1]),Path(sys.argv[2]))
with TestClient(create_app(ctx)) as client:
    assert client.get('/api/health').status_code==200
    assert client.get('/api/papers/'+sys.argv[3]).status_code==200
    assert client.get('/api/edit-drafts/'+sys.argv[4]).status_code==200
    print(json.dumps({'started':True,'migration':ctx.draft_migration}))
'''
    env = {**os.environ, 'PYTHONPATH': str(ctx.root), 'PAPERDESK_DATA': str(ctx.data.parent / 'unused-default')}
    process = subprocess.run([sys.executable, '-B', '-c', code, str(ctx.root), str(ctx.data), b['id'], bkey],
                             capture_output=True, text=True, env=env, timeout=30)
    assert process.returncode == 0, process.stdout + process.stderr
    assert '"started": true' in process.stdout
    assert not path.exists()
    assert ctx.paper(a['id'])['id'] == a['id']
    assert owned_rows(ctx, b['id']) == before
    assert edit_drafts.read(ctx, bkey) == bdraft
    assert all(p.read_bytes() == value for p, value in preserved.items())


def test_rejected_delete_keeps_zero_residue_until_the_transaction_commits(example):
    ctx, a, b, _, _, path, _, _, preserved = example
    path.write_bytes(b'')
    before = owned_rows(ctx, b['id'])
    with ctx.connect() as c:
        c.execute("CREATE TRIGGER reject_target_delete BEFORE DELETE ON papers "
                  "BEGIN SELECT RAISE(ABORT,'controlled delete failure'); END")
    client = TestClient(create_app(ctx), raise_server_exceptions=False)
    assert client.delete('/api/papers/' + a['id']).status_code == 500
    assert path.exists() and path.read_bytes() == b''
    assert ctx.paper(a['id'])['id'] == a['id']
    assert owned_rows(ctx, b['id']) == before
    assert all(p.read_bytes() == value for p, value in preserved.items())
    with ctx.connect() as c:
        assert not c.execute("SELECT 1 FROM retention_files WHERE kind='deleted_content'").fetchone()
        c.execute('DROP TRIGGER reject_target_delete')
    assert client.delete('/api/papers/' + a['id']).status_code == 200
    assert not path.exists()


def test_known_key_read_and_retry_treat_zero_residue_as_empty_without_bypassing_cas(example):
    ctx, _, _, key, old, path, bkey, bdraft, preserved = example
    path.write_bytes(b'')
    client = TestClient(create_app(ctx), raise_server_exceptions=False)
    assert client.get('/api/edit-drafts/' + key).json() == {'revision': None, 'value': None}
    assert not path.exists()
    assert client.put('/api/edit-drafts/' + key, json={'expected_revision': old['revision'],
        'value': {'draft': {'text': 'stale'}}}).status_code == 409
    result = client.put('/api/edit-drafts/' + key, json={'expected_revision': None,
        'value': {'draft': {'text': 'current explicit new input'}}})
    assert result.status_code == 200
    assert len(result.json()['revision']) == 32 and result.json()['revision'] != old['revision']
    assert client.get('/api/edit-drafts/' + key).json() == result.json()
    assert edit_drafts.read(ctx, bkey) == bdraft
    assert all(p.read_bytes() == value for p, value in preserved.items())


@pytest.mark.parametrize('raw', [b' ', b'{'], ids=['whitespace-is-not-zero', 'nonempty-corrupt'])
def test_nonempty_corruption_is_not_swallowed_or_removed(example, raw):
    ctx, _, _, key, _, path, _, _, preserved = example
    path.write_bytes(raw)
    with pytest.raises(OperationFailed):
        edit_drafts.read(ctx, key)
    # PM023/GEN004: preserve the damaged input and report it as unconverted,
    # while allowing the rest of the library to open and operate independently.
    assert edit_drafts.migrate(ctx)['damaged'] == 1
    assert path.read_bytes() == raw
    assert all(p.read_bytes() == value for p, value in preserved.items())


def test_zero_symlink_and_outside_original_are_preserved(example, tmp_path):
    ctx, _, _, key, _, path, _, _, preserved = example
    outside = tmp_path / 'external-empty-original'
    outside.write_bytes(b'')
    path.unlink()
    path.symlink_to(outside)
    edit_drafts.migrate(ctx)
    assert path.is_symlink() and outside.exists() and outside.read_bytes() == b''
    with pytest.raises(OperationFailed):
        edit_drafts.read(ctx, key)
    assert all(p.read_bytes() == value for p, value in preserved.items())
