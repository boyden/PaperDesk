"""A19: known task failures keep their MCP identity in replies and persisted status."""
import json
import threading
import time
import uuid
from pathlib import Path

import pymupdf
import pytest

from backend.context import AppContext
from backend.integrations.mcp import access
from backend.integrations.mcp.reads import ReadError
from backend.library import pdf_import, records
from backend.notes import service as notes
from backend.settings import service as settings
from backend.shared.errors import NotFound
from backend.shared.export import Export


def request_key():
    return 'r1.' + str(int(time.time() * 1000)) + '.' + uuid.uuid4().hex


@pytest.fixture
def fixture(tmp_path):
    ctx = AppContext(Path(__file__).resolve().parents[2], tmp_path / 'library')
    ctx.initialize()
    papers = []
    for label in ('A', 'B'):
        document = pymupdf.open()
        page = document.new_page()
        page.insert_text((50, 70), 'A19 task error sample ' + label)
        raw = document.tobytes()
        document.close()
        (tmp_path / (label + '-original.pdf')).write_bytes(raw)
        paper = pdf_import.ingest(ctx, raw, label + '.pdf', [], None, source=('local', ''))['paper']
        papers.append(paper)
        notes.create_note(ctx, {'paper_id': paper['id'], 'kind': 'summary', 'page': 1,
            'content': 'Keep note ' + label, 'creation_token': uuid.uuid4().hex})
    mcp = access.build(ctx, lambda body: settings.save_settings(ctx, body))
    connection = {'id': 'synthetic-task-errors', 'scope_revision': 'synthetic-1',
        'scopes': ['read', 'organize'], 'import_roots': [], 'allow_translation': False}
    runtime = {'tools': ['export', 'get_operation', 'cancel_operation']}
    mcp.tasks.connection = lambda _: connection
    try:
        yield ctx, mcp, connection, runtime, papers
    finally:
        mcp.tasks.pool.shutdown(wait=True)


def hold_export(mcp, monkeypatch):
    entered, release = threading.Event(), threading.Event()
    original = mcp.tasks.export_function

    def held(kind, ids, batch, figure):
        result = original(kind, ids, batch, figure)
        data = result.data()
        entered.set()
        assert release.wait(5), 'release held self-authored export'
        return Export(result.filename, result.media_type, content=data, details=result.details)

    monkeypatch.setattr(mcp.tasks, 'export_function', held)
    return entered, release


def start_export(mcp, connection, runtime, paper):
    args = {'request_id': request_key(), 'kind': 'original_pdf', 'paper_ids': [paper['id']]}
    started = mcp.tasks.call('export', args, connection, runtime)
    assert started['ok'], started
    return args, started


def settled(mcp, started):
    result = mcp.tasks.wait(started)
    event = mcp.tasks.events.get(started['operation_id'])
    if event:
        assert event.wait(5)
    return mcp.tasks.view(started['operation_id'])


def assert_persistent_error(ctx, mcp, connection, runtime, result, code, status='failed'):
    assert result['ok'] is False and result['status'] == status and result['data'] is None, result
    assert result['error']['code'] == code
    with ctx.connect() as c:
        row = c.execute('SELECT status,error_json FROM mcp_tasks WHERE operation_id=?', (result['operation_id'],)).fetchone()
        stored = json.loads(row['error_json'])
    assert row['status'] == status and stored['code'] == code
    assert stored['message'] == result['error']['message'] and stored['retryable'] == result['error']['retryable']
    lookup = mcp.writes.call('get_operation', {'operation_id': result['operation_id']}, connection, runtime)
    assert lookup['ok'] is True and lookup['data']['status'] == status
    assert lookup['data']['error'] == stored and lookup['data']['committed'] is False
    return stored


def test_deleted_export_target_keeps_known_error_and_other_artifact(fixture, monkeypatch, tmp_path):
    ctx, mcp, connection, runtime, (a, b) = fixture
    _, b_started = start_export(mcp, connection, runtime, b)
    b_done = settled(mcp, b_started)
    assert b_done['status'] == 'succeeded'
    artifact = b_done['data']['artifact']
    b_pdf = (ctx.files / b['filename']).read_bytes()
    with ctx.connect() as c:
        b_before = [tuple(row) for row in c.execute('SELECT * FROM notes WHERE paper_id=?', (b['id'],))]
        artifact_before = tuple(c.execute('SELECT * FROM mcp_artifacts WHERE artifact_id=?', (artifact['artifact_id'],)).fetchone())
    entered, release = hold_export(mcp, monkeypatch)
    args, started = start_export(mcp, connection, runtime, a)
    try:
        assert entered.wait(5)
        assert records.delete_paper(ctx, a['id']) == {'ok': True}
    finally:
        release.set()
    result = settled(mcp, started)
    stored = assert_persistent_error(ctx, mcp, connection, runtime, result, 'NOT_FOUND')
    assert stored['retryable'] is False and stored['details'] == {'object': 'paper', 'paper_id': a['id']}
    for request in (args, {**args, 'request_id': request_key()}):
        replay = mcp.tasks.call('export', request, connection, runtime)
        assert replay['error']['code'] == 'NOT_FOUND' and replay['error']['retryable'] is False
    with ctx.connect() as c:
        assert [tuple(row) for row in c.execute('SELECT * FROM notes WHERE paper_id=?', (b['id'],))] == b_before
        assert tuple(c.execute('SELECT * FROM mcp_artifacts WHERE artifact_id=?', (artifact['artifact_id'],)).fetchone()) == artifact_before
        assert not c.execute('SELECT * FROM mcp_artifacts WHERE operation_id=?', (started['operation_id'],)).fetchall()
        assert not c.execute('SELECT * FROM papers WHERE id=?', (a['id'],)).fetchall()
        assert not c.execute('PRAGMA foreign_key_check').fetchall()
    assert (ctx.files / b['filename']).read_bytes() == b_pdf == (tmp_path / 'B-original.pdf').read_bytes()
    assert mcp.tasks.read_artifact(artifact['uri'], connection, runtime)['ok']
    assert (tmp_path / 'A-original.pdf').read_bytes()
    assert not (ctx.files / a['filename']).exists()


@pytest.mark.parametrize('cause,code,status,retryable', [
    (ReadError('CANCELLED', 'Cancelled before artifact registration.'), 'CANCELLED', 'cancelled', False),
    (NotFound('Target disappeared before artifact registration.'), 'NOT_FOUND', 'failed', False),
    (RuntimeError('/private/sensitive-path secret-test-value'), 'INTERNAL_ERROR', 'failed', True),
])
def test_guarded_task_maps_known_causes_but_scrubs_unexpected_errors(fixture, monkeypatch, cause, code, status, retryable):
    ctx, mcp, connection, runtime, (a, _) = fixture
    entered, release = hold_export(mcp, monkeypatch)
    original_papers = mcp.tasks.papers

    def failure_after_read(c, ids):
        if entered.is_set():
            raise cause
        return original_papers(c, ids)

    monkeypatch.setattr(mcp.tasks, 'papers', failure_after_read)
    _, started = start_export(mcp, connection, runtime, a)
    try:
        assert entered.wait(5)
    finally:
        release.set()
    result = settled(mcp, started)
    stored = assert_persistent_error(ctx, mcp, connection, runtime, result, code, status)
    assert stored['retryable'] is retryable
    assert 'secret-test-value' not in json.dumps(result)
    assert ctx.paper(a['id'])['id'] == a['id']
    with ctx.connect() as c:
        assert c.execute('SELECT count(*) FROM mcp_artifacts').fetchone()[0] == 0


def test_normal_export_cancellation_remains_cancelled_without_artifact(fixture, monkeypatch):
    ctx, mcp, connection, runtime, (a, _) = fixture
    entered, release = hold_export(mcp, monkeypatch)
    _, started = start_export(mcp, connection, runtime, a)
    try:
        assert entered.wait(5)
        cancelled = mcp.tasks.call('cancel_operation', {'operation_id': started['operation_id']}, connection, runtime)
        assert cancelled['ok'] and cancelled['data']['operation_status'] == 'cancelling'
    finally:
        release.set()
    result = settled(mcp, started)
    stored = assert_persistent_error(ctx, mcp, connection, runtime, result, 'CANCELLED', 'cancelled')
    assert stored['retryable'] is False
    with ctx.connect() as c:
        assert c.execute('SELECT count(*) FROM mcp_artifacts').fetchone()[0] == 0
