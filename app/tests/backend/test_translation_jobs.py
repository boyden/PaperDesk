"""Durability and privacy contracts for local translation, no network calls."""
import json
import threading
from unittest.mock import patch

import httpx
import pytest
from test_core_api import client, connect, ctx
from test_reader_details import paper, clean_added_records
from backend.translation import jobs as jobs
from api_contract_helpers import restore_backup


@pytest.fixture(autouse=True)
def local_model():
    settings = {'provider': 'ollama', 'base_url': 'http://localhost:11434/v1',
                'model': 'local-test', 'context_chars': 4000, 'api_key': 'never-persist-me', 'settings_revision': 'local-settings'}
    with patch.object(ctx, 'get_settings', lambda: settings):
        yield settings


@pytest.fixture(autouse=True)
def settle_fixture_jobs(clean_added_records):
    """Mock-launched jobs must explicitly end before the shared fixture deletes its papers (LIB013)."""
    yield
    with connect() as c:
        ids = [row[0] for row in c.execute("SELECT id FROM translation_jobs WHERE status IN ('running','pausing')")]
    for jid in ids:
        jobs.control_job(ctx, jid, 'cancel')


def prepared_job(paper, **body):
    # Worker lifecycle tests start from an internal durable snapshot; there is no public prepare step.
    return jobs._prepare_job(ctx, paper['id'], body, ctx.get_settings())


def resume(jid):
    with patch.object(jobs, 'launch') as launch:
        result = client.post('/api/translation-jobs/' + jid + '/resume', json={})
        assert result.status_code == 200, result.text
        assert launch.call_count == 1
    return result.json()


def test_chunking_preserves_every_character_and_page(paper):
    source = ('Long paragraph with words and numbers 123.\n\n' * 150) + '末尾不可丢失'
    with connect() as c:
        c.execute('UPDATE page_text SET text=? WHERE paper_id=? AND page=1', (source, paper['id']))
        c.execute("UPDATE page_text SET text='' WHERE paper_id=? AND page=2", (paper['id'],))
    job = prepared_job(paper, scope='full')
    assert job['status'] == 'ready' and job['completed'] == 0
    assert len(job['source_pages']) == 3 and job['source_pages'][1]['has_text'] is False
    assert job['endpoint'] == 'http://127.0.0.1:11434/v1/chat/completions'
    with connect() as c:
        pieces = c.execute('SELECT original,page FROM translation_job_units WHERE job_id=? ORDER BY seq', (job['id'],)).fetchall()
        stored = dict(c.execute('SELECT * FROM translation_jobs WHERE id=?', (job['id'],)).fetchone())
    assert ''.join(p['original'] for p in pieces if p['page'] == 1) == source
    assert all(len(p['original']) <= 2200 for p in pieces)
    assert not any(p['page'] == 2 for p in pieces)
    assert 'never-persist-me' not in json.dumps(stored)


def test_pause_commits_current_unit_and_resume_has_no_duplicates(paper):
    job = prepared_job(paper)
    resume(job['id'])
    seen = []
    def translate(job, unit):
        seen.append(unit['page'])
        if len(seen) == 1:
            assert client.post('/api/translation-jobs/' + job['id'] + '/pause', json={}).json()['status'] == 'pausing'
        return '译文 page ' + str(unit['page'])
    jobs.run_job(ctx, job['id'], translate)
    current = jobs.get_job(ctx, job['id'])
    assert current['status'] == 'paused' and current['completed'] == 1
    resume(job['id'])
    jobs.run_job(ctx, job['id'], translate)
    assert jobs.get_job(ctx, job['id'])['status'] == 'completed'
    assert seen == [1, 2, 3]
    with connect() as c:
        rows = c.execute('SELECT page FROM translations WHERE batch=? ORDER BY created', (job['id'],)).fetchall()
    assert [r['page'] for r in rows] == [1, 2, 3]


def test_failure_retry_keeps_completed_units(paper):
    job = prepared_job(paper)
    resume(job['id'])
    def failure(job, unit):
        if unit['page'] == 2:
            raise ValueError('local test failure')
        return 'first page translation'
    jobs.run_job(ctx, job['id'], failure)
    value = jobs.get_job(ctx, job['id'])
    assert value['status'] == 'error' and value['completed'] == 1
    assert value['current_page'] == 2 and 'local test failure' in value['error']
    resume(job['id'])
    seen = []
    jobs.run_job(ctx, job['id'], lambda j, u: seen.append(u['page']) or 'retry translation')
    assert seen == [2, 3] and jobs.get_job(ctx, job['id'])['completed'] == 3


def test_an_unreachable_or_slow_local_ollama_is_reported_by_its_category(paper):
    # HOF-20261122-012 (PD-NET-003): a job always targets local Ollama; the message follows the real error.
    for error, expected in ((httpx.ConnectError('refused'), '无法连接本机 Ollama。'), (httpx.ReadTimeout('slow'), '本机 Ollama 响应超时')):
        job = prepared_job(paper)
        resume(job['id'])
        def failure(job, unit, error=error):
            raise error
        jobs.run_job(ctx, job['id'], failure)
        value = jobs.get_job(ctx, job['id'])
        assert value['status'] == 'error' and value['error'].startswith(expected) and value['error'].endswith('已完成内容保留。')


def test_restart_pauses_pending_work_without_erasing_results(paper):
    job = prepared_job(paper)
    resume(job['id'])
    def first(job, unit):
        client.post('/api/translation-jobs/' + job['id'] + '/pause', json={})
        return 'persisted'
    jobs.run_job(ctx, job['id'], first)
    with connect() as c:
        c.execute("UPDATE translation_jobs SET status='running' WHERE id=?", (job['id'],))
        c.execute("UPDATE translation_job_units SET status='running' WHERE job_id=? AND seq=1", (job['id'],))
        jobs.migrate(c)
    current = jobs.get_job(ctx, job['id'])
    assert current['status'] == 'paused' and current['completed'] == 1
    assert current['units'][1]['status'] == 'pending'


def test_backup_restore_retains_completed_units_and_pauses_snapshot(paper, tmp_path):
    job = prepared_job(paper)
    resume(job['id'])
    def first(job, unit):
        client.post('/api/translation-jobs/' + job['id'] + '/pause', json={})
        return 'backed up translation'
    jobs.run_job(ctx, job['id'], first)
    resume(job['id'])  # Snapshot during a running task; no worker was launched by this helper.
    backup = client.get('/api/backup')
    assert backup.status_code == 200
    # A fresh isolated destination exercises relocation without deleting or
    # clearing the source library through a business operation.
    from backend.app import create_app
    from backend.context import AppContext
    from fastapi.testclient import TestClient
    restored = AppContext(ctx.root, tmp_path / 'restored-library')
    restored.initialize()
    destination = TestClient(create_app(restored))
    result = restore_backup(destination, backup.content, 'jobs-backup.zip')
    assert result.status_code == 200, result.text
    current = jobs.get_job(restored, job['id'])
    assert current['status'] == 'paused' and current['completed'] == 1
    with patch.object(jobs, 'launch'):
        jobs.control_job(restored, job['id'], 'resume')
    seen = []
    jobs.run_job(restored, job['id'], lambda j, u: seen.append(u['page']) or 'restored next translation')
    assert seen == [2, 3]
    with restored.connect() as c:
        rows = c.execute('SELECT translated FROM translations WHERE batch=? ORDER BY created', (job['id'],)).fetchall()
    assert len(rows) == 3 and rows[0]['translated'] == 'backed up translation'


def test_live_worker_duplicate_resume_pause_and_cancel_preserve_completed(paper):
    job = prepared_job(paper)
    started, release = threading.Event(), threading.Event()
    seen = []
    def blocked(job, unit):
        seen.append(unit['page'])
        started.set()
        assert release.wait(3)
        return 'only one request'
    with patch.object(jobs, 'translate_unit', blocked), patch.object(jobs, 'launch', wraps=jobs.launch) as launch:
        first = client.post('/api/translation-jobs/' + job['id'] + '/resume', json={})
        assert first.status_code == 200 and started.wait(2)
        worker = ctx.translation_jobs.threads[job['id']]
        again = client.post('/api/translation-jobs/' + job['id'] + '/resume', json={})
        assert again.status_code == 200 and launch.call_count == 1
        assert client.post('/api/translation-jobs/' + job['id'] + '/pause', json={}).json()['status'] == 'pausing'
        assert client.post('/api/translation-jobs/' + job['id'] + '/resume', json={}).status_code == 409
        release.set()
        worker.join(3)
        assert not worker.is_alive()
    assert seen == [1] and jobs.get_job(ctx, job['id'])['status'] == 'paused'
    client.post('/api/translation-jobs/' + job['id'] + '/cancel', json={})
    cancelled = jobs.get_job(ctx, job['id'])
    assert cancelled['status'] == 'cancelled' and cancelled['completed'] == 1
    with connect() as c:
        assert c.execute('SELECT COUNT(*) FROM translations WHERE batch=?', (job['id'],)).fetchone()[0] == 1


@pytest.mark.parametrize('url', ['https://example.com/v1', 'http://127.0.0.1.evil.test/v1',
                              'http://user:password@localhost:11434/v1', 'http://localhost/v1?key=secret',
                              'file:///tmp/model', 'http://localhost/v1#fragment'])
def test_start_rejects_nonlocal_or_credential_urls(paper, local_model, url):
    local_model['base_url'] = url
    result = client.post('/api/papers/' + paper['id'] + '/translation-jobs', json={'expected_revision': 'local-settings'})
    assert result.status_code == 400


def test_restored_endpoint_is_revalidated_before_request(paper):
    job = prepared_job(paper)
    with connect() as c:
        c.execute("UPDATE translation_jobs SET endpoint='https://example.com/v1/chat/completions' WHERE id=?", (job['id'],))
    with patch.object(jobs, 'translate_unit') as remote:
        assert client.post('/api/translation-jobs/' + job['id'] + '/resume', json={}).status_code == 400
        with connect() as c:
            c.execute("UPDATE translation_jobs SET status='running' WHERE id=?", (job['id'],))
        jobs.run_job(ctx, job['id'])
        remote.assert_not_called()
    assert jobs.get_job(ctx, job['id'])['status'] == 'error'


def test_cancel_and_deleted_paper_during_request(paper):
    job = prepared_job(paper)
    resume(job['id'])
    def cancelled(job, unit):
        client.post('/api/translation-jobs/' + job['id'] + '/cancel', json={})
        return 'must not commit cancelled request'
    jobs.run_job(ctx, job['id'], cancelled)
    assert jobs.get_job(ctx, job['id'])['status'] == 'cancelled'
    assert jobs.get_job(ctx, job['id'])['completed'] == 0
    assert client.post('/api/translation-jobs/' + job['id'] + '/resume', json={}).status_code == 400
    other = prepared_job(paper)
    resume(other['id'])
    def deleted(job, unit):
        assert client.delete('/api/papers/' + paper['id']).status_code == 409
        return 'retained until task finishes'
    jobs.run_job(ctx, other['id'], deleted)
    assert jobs.get_job(ctx, other['id'])['status'] == 'completed'
    assert client.delete('/api/papers/' + paper['id']).status_code == 200
    assert client.get('/api/translation-jobs/' + other['id']).status_code == 404


def test_model_call_has_no_credentials_redirects_or_proxy_and_rejects_truncation():
    class Response:
        def raise_for_status(self): pass
        def json(self): return {'choices': [{'message': {'content': 'partial'}, 'finish_reason': 'length'}]}
    with patch.object(jobs.httpx, 'Client') as client_mock:
        session = client_mock.return_value.__enter__.return_value
        session.post.return_value = Response()
        with pytest.raises(ValueError, match='长度上限'):
            jobs.translate_unit({'endpoint': 'http://127.0.0.1:11434/v1/chat/completions', 'model': 'test', 'target': '简体中文'}, {'original': 'Example'})
        assert client_mock.call_args.kwargs['trust_env'] is False
        assert client_mock.call_args.kwargs['follow_redirects'] is False
        assert 'headers' not in session.post.call_args.kwargs


@pytest.mark.parametrize('late_error', [False, True])
def test_cancel_is_terminal_when_real_worker_returns_late_success_or_error(paper, late_error):
    job = prepared_job(paper)
    started, release = threading.Event(), threading.Event()
    seen = []

    def translator(_job, unit):
        seen.append(unit['page'])
        if unit['page'] == 1:
            return 'already committed first page'
        started.set()
        assert release.wait(5)
        if late_error:
            raise ValueError('late model failure after cancel')
        return 'late result must be discarded'

    with patch.object(jobs, 'translate_unit', translator), patch.object(jobs, 'launch', wraps=jobs.launch) as launch:
        result = client.post('/api/translation-jobs/' + job['id'] + '/resume', json={})
        assert result.status_code == 200 and started.wait(3)
        worker = ctx.translation_jobs.threads[job['id']]
        try:
            assert jobs.get_job(ctx, job['id'])['completed'] == 1
            assert client.post('/api/translation-jobs/' + job['id'] + '/resume', json={}).status_code == 200
            assert launch.call_count == 1
            cancelled = client.post('/api/translation-jobs/' + job['id'] + '/cancel', json={}).json()
            assert cancelled['status'] == 'cancelled' and cancelled['completed'] == 1
            assert all(unit['status'] != 'running' for unit in cancelled['units'])
            assert client.post('/api/translation-jobs/' + job['id'] + '/resume', json={}).status_code == 400
            assert client.post('/api/translation-jobs/' + job['id'] + '/cancel', json={}).json()['status'] == 'cancelled'
        finally:
            release.set()
            worker.join(5)
    assert not worker.is_alive() and job['id'] not in ctx.translation_jobs.threads
    value = jobs.get_job(ctx, job['id'])
    assert value['status'] == 'cancelled' and value['completed'] == 1 and value['error'] == ''
    assert [unit['status'] for unit in value['units']] == ['completed', 'pending', 'pending']
    with connect() as c:
        assert [r[0] for r in c.execute('SELECT translated FROM translations WHERE batch=?', (job['id'],))] == ['already committed first page']
        batch = c.execute('SELECT partial,completed,total FROM translation_batches WHERE batch=?', (job['id'],)).fetchone()
        assert tuple(batch) == (1, 1, 3)
    assert seen == [1, 2]


@pytest.mark.parametrize('last_unit', [False, True])
@pytest.mark.parametrize('late_error', [False, True])
def test_pause_allows_current_unit_to_settle_then_real_worker_cleans_up(paper, last_unit, late_error):
    job = prepared_job(paper, scope='page' if last_unit else 'full', page=1)
    started, release = threading.Event(), threading.Event()

    def translator(_job, _unit):
        started.set()
        assert release.wait(5)
        if late_error:
            raise ValueError('current unit failed while pausing')
        return 'current unit finished while pausing'

    with patch.object(jobs, 'translate_unit', translator):
        assert client.post('/api/translation-jobs/' + job['id'] + '/resume', json={}).status_code == 200
        assert started.wait(3)
        worker = ctx.translation_jobs.threads[job['id']]
        try:
            assert client.post('/api/translation-jobs/' + job['id'] + '/pause', json={}).json()['status'] == 'pausing'
            assert client.post('/api/translation-jobs/' + job['id'] + '/resume', json={}).status_code == 409
        finally:
            release.set()
            worker.join(5)
    assert not worker.is_alive() and job['id'] not in ctx.translation_jobs.threads
    value = jobs.get_job(ctx, job['id'])
    expected = 'error' if late_error else 'completed' if last_unit else 'paused'
    assert value['status'] == expected and value['completed'] == (0 if late_error else 1)
    assert all(unit['status'] != 'running' for unit in value['units'])
    with connect() as c:
        assert c.execute('SELECT COUNT(*) FROM translations WHERE batch=?', (job['id'],)).fetchone()[0] == value['completed']
        batch = c.execute('SELECT completed,total FROM translation_batches WHERE batch=?', (job['id'],)).fetchone()
        assert tuple(batch) == (value['completed'], value['total'])
    if late_error:
        resume(job['id'])
        seen = []
        jobs.run_job(ctx, job['id'], lambda _job, unit: seen.append(unit['page']) or 'explicit retry')
        assert jobs.get_job(ctx, job['id'])['status'] == 'completed'
        assert seen == ([1] if last_unit else [1, 2, 3])


@pytest.mark.parametrize('late_error', [False, True])
def test_cancelled_real_worker_blocks_delete_until_late_result_is_discarded(paper, late_error):
    job = prepared_job(paper)
    started, release = threading.Event(), threading.Event()

    def translator(_job, _unit):
        started.set()
        assert release.wait(5)
        if late_error:
            raise ValueError('late failure for deleted paper')
        return 'late success for deleted paper'

    with patch.object(jobs, 'translate_unit', translator):
        assert client.post('/api/translation-jobs/' + job['id'] + '/resume', json={}).status_code == 200
        assert started.wait(3)
        worker = ctx.translation_jobs.threads[job['id']]
        try:
            assert client.delete('/api/papers/' + paper['id']).status_code == 409
            assert client.post('/api/translation-jobs/' + job['id'] + '/cancel', json={}).status_code == 200
            assert client.delete('/api/papers/' + paper['id']).status_code == 409
        finally:
            release.set()
            worker.join(5)
    assert not worker.is_alive() and job['id'] not in ctx.translation_jobs.threads
    assert jobs.get_job(ctx, job['id'])['completed'] == 0
    assert client.delete('/api/papers/' + paper['id']).status_code == 200
    assert client.get('/api/translation-jobs/' + job['id']).status_code == 404
    with connect() as c:
        for table, key in [('translations', 'batch'), ('translation_batches', 'batch'), ('translation_job_units', 'job_id')]:
            assert c.execute('SELECT COUNT(*) FROM ' + table + ' WHERE ' + key + '=?', (job['id'],)).fetchone()[0] == 0


def test_settling_translation_unit_is_atomic_with_batch_and_job_state(paper):
    job = prepared_job(paper)
    resume(job['id'])
    real_connect = ctx.connect
    fail = [True]

    class FailBatchWrite:
        def __init__(self, connection):
            self.connection = connection
        def __enter__(self):
            self.connection.__enter__()
            return self
        def __exit__(self, *error):
            return self.connection.__exit__(*error)
        def execute(self, sql, parameters=()):
            if fail[0] and sql.startswith('UPDATE translation_batches SET partial='):
                fail[0] = False
                raise RuntimeError('synthetic failure between unit completion and batch update')
            return self.connection.execute(sql, parameters)

    with patch.object(ctx, 'connect', lambda: FailBatchWrite(real_connect())):
        jobs.run_job(ctx, job['id'], lambda _job, _unit: 'must roll back with unit and coverage')
    assert fail == [False]
    value = jobs.get_job(ctx, job['id'])
    assert value['status'] == 'error' and value['completed'] == 0
    assert all(unit['status'] == 'pending' for unit in value['units'])
    with connect() as c:
        assert c.execute('SELECT COUNT(*) FROM translations WHERE batch=?', (job['id'],)).fetchone()[0] == 0
        batch = c.execute('SELECT partial,completed,total FROM translation_batches WHERE batch=?', (job['id'],)).fetchone()
        assert tuple(batch) == (1, 0, 3)
