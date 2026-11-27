"""F06 explicit local action: real HTTP and real worker threads, controlled translator only."""
from concurrent.futures import ThreadPoolExecutor
import json
import threading
import time
from unittest.mock import patch

import pytest

from backend.translation import jobs
from test_core_api import client, connect, ctx
from test_reader_details import paper, clean_added_records


@pytest.fixture(autouse=True)
def local_settings():
    value = {'provider': 'ollama', 'base_url': 'http://127.0.0.1:11434/v1',
             'model': 'local-start-model', 'translation_target': 'en', 'context_window': 32768,
             'settings_revision': 'local-start-r1', 'api_key': 'synthetic-key-never-persist'}
    with patch.object(ctx, 'get_settings', lambda: value):
        yield value


def start(paper, **body):
    return client.post('/api/papers/' + paper['id'] + '/translation-jobs',
                       json={'scope': 'page', 'page': 1, 'expected_revision': 'local-start-r1', **body})


def counts():
    with connect() as c:
        return {name: c.execute('SELECT COUNT(*) FROM '+name).fetchone()[0]
                for name in ('translation_jobs', 'translation_job_units', 'translation_batches', 'translations')}


def wait_for(jid, status):
    deadline = time.monotonic() + 3
    while time.monotonic() < deadline:
        value = jobs.get_job(ctx, jid)
        if value['status'] == status:
            return value
        time.sleep(.005)
    pytest.fail('worker did not reach '+status+': '+str(value))


@pytest.mark.parametrize('scope,pages', [('page', [1]), ('full', [1, 2, 3])])
def test_one_post_prepares_runs_and_persists_without_a_second_start(paper, scope, pages):
    seen = []
    def translate(job, unit):
        seen.append((job['id'], unit['page'], unit['original']))
        return 'translated page '+str(unit['page'])
    with patch.object(jobs, 'translate_unit', translate), patch.object(jobs, 'launch', wraps=jobs.launch) as launch:
        response = start(paper, scope=scope)
        assert response.status_code == 200, response.text
        job = response.json()
        assert job['status'] == 'running' and job['mode'] == 'translate_'+scope
        complete = wait_for(job['id'], 'completed')
        assert launch.call_count == 1
    assert [row[1] for row in seen] == pages
    assert [row['page'] for row in job['source_pages']] == pages
    assert complete['completed'] == complete['total'] == len(pages)
    with connect() as c:
        actual = [dict(row) for row in c.execute('SELECT * FROM translations WHERE batch=? ORDER BY page', (job['id'],))]
        stored = dict(c.execute('SELECT * FROM translation_jobs WHERE id=?', (job['id'],)).fetchone())
    assert [row['translated'] for row in actual] == ['translated page '+str(page) for page in pages]
    assert all(row['provider'] == 'ollama:local-start-model' for row in actual)
    assert 'synthetic-key' not in json.dumps([job, stored, actual])


@pytest.mark.parametrize('body,code', [({'expected_revision': 'stale'}, 409),
                                      ({'expected_revision': None}, 400),
                                      ({'expected_revision': 5}, 400),
                                      ({'model': 'injected'}, 400),
                                      ({'scope': 'selection'}, 400),
                                      ({'scope': []}, 400),
                                      ({'page': True}, 400),
                                      ({'page': 99}, 400)])
def test_invalid_or_stale_start_has_no_task_batch_units_or_calls(paper, body, code):
    before = counts()
    with patch.object(jobs, 'translate_unit') as send, patch.object(jobs, 'launch') as launch:
        response = start(paper, **body)
        assert response.status_code == code, response.text
        send.assert_not_called(); launch.assert_not_called()
    assert counts() == before


def test_missing_revision_and_removed_preview_route_cannot_start(paper):
    before = counts()
    with patch.object(jobs, 'launch') as launch:
        assert client.post('/api/papers/'+paper['id']+'/translation-jobs', json={'scope': 'page'}).status_code == 400
        assert client.post('/api/papers/'+paper['id']+'/translation-jobs/preview', json={}).status_code in {404, 405}
        launch.assert_not_called()
    assert counts() == before


def test_blank_scope_creates_nothing(paper):
    with connect() as c:
        c.execute("UPDATE page_text SET text='' WHERE paper_id=?", (paper['id'],))
    before = counts()
    with patch.object(jobs, 'launch') as launch:
        response = start(paper, scope='full')
        assert response.status_code == 400 and 'OCR' in response.json()['detail']
        launch.assert_not_called()
    assert counts() == before


def test_two_concurrent_starts_launch_one_worker_and_leave_no_ready_orphan(paper):
    entered, release = threading.Event(), threading.Event()
    seen = []
    def blocked(job, unit):
        seen.append(unit['page']); entered.set()
        assert release.wait(5)
        return 'one controlled translation'
    before = counts()
    worker = None
    try:
        with patch.object(jobs, 'translate_unit', blocked), patch.object(jobs, 'launch', wraps=jobs.launch) as launch:
            with ThreadPoolExecutor(max_workers=2) as pool:
                responses = list(pool.map(lambda _: start(paper), range(2)))
            assert sorted(row.status_code for row in responses) == [200, 409]
            value = next(row.json() for row in responses if row.status_code == 200)
            assert entered.wait(2)
            worker = ctx.translation_jobs.threads[value['id']]
            assert launch.call_count == 1
            after = counts()
            assert after['translation_jobs'] == before['translation_jobs']+1
            assert after['translation_batches'] == before['translation_batches']+1
            assert after['translation_job_units'] == before['translation_job_units']+1
            with connect() as c:
                assert c.execute("SELECT COUNT(*) FROM translation_jobs WHERE paper_id=? AND status='ready'", (paper['id'],)).fetchone()[0] == 0
            release.set(); worker.join(3)
            assert not worker.is_alive()
            assert wait_for(value['id'], 'completed')['completed'] == 1
    finally:
        release.set()
        if worker: worker.join(3)
    assert seen == [1]


def test_active_legacy_worker_blocks_new_create_before_any_persistent_write(paper):
    prepared = jobs._prepare_job(ctx, paper['id'], {'scope': 'page'}, ctx.get_settings())
    with patch.object(jobs, 'launch'):
        jobs.control_job(ctx, prepared['id'], 'resume')
    before = counts()
    with patch.object(jobs, 'launch') as launch:
        response = start(paper)
        assert response.status_code == 409
        launch.assert_not_called()
    assert counts() == before
    jobs.control_job(ctx, prepared['id'], 'cancel')


def test_immediate_model_failure_is_durable_error_and_explicit_resume_keeps_same_id(paper):
    with patch.object(jobs, 'translate_unit', side_effect=ValueError('controlled model stopped')):
        response = start(paper)
        assert response.status_code == 200
        value = wait_for(response.json()['id'], 'error')
    assert value['completed'] == 0 and 'controlled model stopped' in value['error']
    with patch.object(jobs, 'translate_unit', return_value='recovered translation'):
        response = client.post('/api/translation-jobs/'+value['id']+'/resume', json={})
        assert response.status_code == 200 and response.json()['id'] == value['id']
        complete = wait_for(value['id'], 'completed')
    assert complete['completed'] == 1


def test_thread_start_failure_does_not_leave_running_task_or_registry_entry(paper):
    before = counts()
    with patch.object(threading.Thread, 'start', side_effect=RuntimeError('controlled thread start failure')):
        # Patching Thread.start also blocks TestClient's portal; this one failure probe calls domain orchestration.
        with pytest.raises(RuntimeError, match='controlled thread start failure'):
            jobs.start_job(ctx, paper['id'], {'scope': 'page', 'expected_revision': 'local-start-r1'})
    assert counts()['translation_jobs'] == before['translation_jobs']+1
    with connect() as c:
        record = dict(c.execute('SELECT * FROM translation_jobs WHERE paper_id=? ORDER BY created DESC', (paper['id'],)).fetchone())
    assert record['status'] == 'error'
    assert record['id'] not in ctx.translation_jobs.threads


def test_pause_resume_and_restart_keep_completed_source_without_implicit_new_request(paper):
    entered, release = threading.Event(), threading.Event()
    seen = []
    def blocked(job, unit):
        seen.append(unit['page']); entered.set()
        assert release.wait(5)
        return 'first persisted translation'
    worker = None
    try:
        with patch.object(jobs, 'translate_unit', blocked):
            value = start(paper, scope='full').json(); assert entered.wait(2)
            worker = ctx.translation_jobs.threads[value['id']]
            assert client.post('/api/translation-jobs/'+value['id']+'/pause', json={}).json()['status'] == 'pausing'
            release.set(); worker.join(3)
            paused = wait_for(value['id'], 'paused')
            assert paused['completed'] == 1 and seen == [1]
        # Durable crash checkpoint: migration pauses it without launching or losing page1.
        with patch.object(jobs, 'launch') as launch, connect() as c:
            c.execute("UPDATE translation_jobs SET status='running' WHERE id=?", (value['id'],))
            c.execute("UPDATE translation_job_units SET status='running' WHERE job_id=? AND seq=1", (value['id'],))
            jobs.migrate(c)
            launch.assert_not_called()
        with patch.object(jobs, 'translate_unit') as send:
            assert client.get('/api/translation-jobs/'+value['id']).json()['status'] == 'paused'
            assert client.get('/api/papers/'+paper['id']+'/translation-jobs').status_code == 200
            send.assert_not_called()
        with patch.object(jobs, 'translate_unit', side_effect=lambda job, unit: seen.append(unit['page']) or 'remaining translation'):
            assert client.post('/api/translation-jobs/'+value['id']+'/resume', json={}).status_code == 200
            assert wait_for(value['id'], 'completed')['completed'] == 3
        assert seen == [1, 2, 3]
        with connect() as c:
            rows = c.execute('SELECT translated FROM translations WHERE batch=? ORDER BY page', (value['id'],)).fetchall()
        assert len(rows) == 3 and rows[0]['translated'] == 'first persisted translation'
    finally:
        release.set()
        if worker: worker.join(3)


def test_in_flight_worker_keeps_the_clicked_model_endpoint_target_and_sources(paper, local_settings):
    entered, release = threading.Event(), threading.Event()
    snapshots = []
    def blocked(job, unit):
        snapshots.append((job['model'], job['endpoint'], job['target'], unit['page']))
        entered.set(); assert release.wait(5)
        return 'snapshot translation'
    worker = None
    try:
        with patch.object(jobs, 'translate_unit', blocked):
            value = start(paper, scope='full').json(); assert entered.wait(2)
            worker = ctx.translation_jobs.threads[value['id']]
            local_settings.update(model='later-model', base_url='https://must-not-be-called.invalid/v1', translation_target='ja', settings_revision='later')
            release.set(); worker.join(3)
            assert wait_for(value['id'], 'completed')['completed'] == 3
        assert len(snapshots) == 3
        assert all(row[:3] == ('local-start-model', 'http://127.0.0.1:11434/v1/chat/completions', value['target']) for row in snapshots)
        assert [row[3] for row in snapshots] == [1,2,3]
    finally:
        release.set()
        if worker: worker.join(3)
