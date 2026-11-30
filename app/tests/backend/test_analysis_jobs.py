"""Architecture 06 D3–D5: analysis process, asynchronous endpoints and persistent cache."""
import hashlib
import json
import sqlite3
import time
import uuid

import pymupdf as fitz
import pytest

from api_contract_helpers import analysis, figure_items
from test_core_api import client
import backend.app as server
from backend.analysis.cache import AnalysisCache
from backend.analysis.jobs import AnalysisService, rules_version

TASKS = {name: ('analysis_tasks', name, 'test-1', '{}') for name in ('pages', 'sleepy', 'brief', 'burn', 'crash', 'broken')}


def pdf_file(tmp_path, pages=2, name='sample.pdf'):
    doc = fitz.open()
    for number in range(pages):
        doc.new_page().insert_text((72, 72), 'Analysis sample %s %d' % (uuid.uuid4().hex, number))
    path = tmp_path / name
    doc.save(path)
    doc.close()
    return path, hashlib.sha256(path.read_bytes()).hexdigest()


def wait(service, kind, sha, path, priority='reading', timeout=30):
    deadline = time.monotonic() + timeout
    while True:
        state = service.request(kind, sha, path, priority)
        if state['status'] in {'complete', 'failed'}:
            return state
        assert time.monotonic() < deadline, state
        time.sleep(.05)


@pytest.fixture
def service(tmp_path):
    instance = AnalysisService(tmp_path / 'analysis-cache.sqlite3', TASKS, engine='test-engine', total_timeout=20, page_timeout=10)
    yield instance
    instance.close()


@pytest.fixture
def imported():
    doc = fitz.open()
    for number in range(3):
        doc.new_page().insert_text((72, 72), 'Async analysis %s page %d' % (uuid.uuid4().hex, number + 1))
    doc[2].insert_text((72, 120), 'References')
    doc[2].insert_text((72, 150), '[1] Smith, J. et al. An asynchronous reference title. Journal (2024).')
    response = client.post('/api/import', files={'file': ('async.pdf', doc.tobytes(), 'application/pdf')})
    doc.close()
    assert response.status_code == 200, response.text
    paper = response.json()['paper']
    yield paper
    client.delete('/api/papers/' + paper['id'])


def test_endpoints_answer_202_with_progress_then_complete(imported):
    pid = imported['id']
    first = client.get(f'/api/papers/{pid}/references')
    assert first.status_code == 202, first.text
    body = first.json()
    assert body['status'] in {'queued', 'running'} and set(body) == {'status', 'done', 'total'}
    result = analysis(client, pid, 'references')
    assert result['status'] == 'complete' and result['items'][0]['label'] == '1'
    assert result['items'][0]['local_matches'] == []
    figures = client.get(f'/api/papers/{pid}/figures')
    assert figures.status_code in {200, 202}
    assert analysis(client, pid, 'figures') == {'status': 'complete', 'items': []}


def test_reading_requests_never_start_analysis(imported):
    pid = imported['id']
    sha = imported['sha256']
    assert client.get(f'/api/papers/{pid}').status_code == 200
    assert client.get(f'/api/papers/{pid}/pdf').status_code == 200
    hidden = client.get(f'/api/papers/{pid}/figures/hidden')
    assert hidden.status_code == 200 and hidden.json() == {'count': 0, 'items': []}
    manual = client.post(f'/api/papers/{pid}/figures', json={'page': 1, 'rect': [.1, .1, .3, .2], 'kind': 'image', 'caption': 'Before analysis'})
    assert manual.status_code == 200, manual.text
    assert manual.json()['manual'] is True
    assert client.get(f"/api/papers/{pid}/figures/{manual.json()['id']}/table.csv").status_code == 404
    assert not [key for key in server.ctx.analysis.jobs if key[0] == sha]
    assert next(f for f in figure_items(client, pid) if f['id'] == manual.json()['id'])['caption'] == 'Before analysis'


def test_cache_survives_restart_and_is_keyed_by_content_not_path(service, tmp_path):
    path, sha = pdf_file(tmp_path)
    state = wait(service, 'pages', sha, path)
    assert state['status'] == 'complete' and state['result']['pages'] == 2
    service.close()
    copy = tmp_path / 'renamed.pdf'
    copy.write_bytes(path.read_bytes())
    again = AnalysisService(tmp_path / 'analysis-cache.sqlite3', TASKS, engine='test-engine')
    try:
        assert again.request('pages', sha, copy) == state
        assert again.jobs == {} and again.process is None, 'a cached result is never recomputed'
        # A different engine (PyMuPDF version) or algorithm version is a different key.
        newer = AnalysisService(tmp_path / 'analysis-cache.sqlite3', TASKS, engine='other-engine')
        assert newer.request('pages', sha, copy)['status'] == 'queued'
        newer.close()
    finally:
        again.close()


def test_timeout_marks_retryable_failure_and_explicit_request_retries(tmp_path):
    path, sha = pdf_file(tmp_path)
    service = AnalysisService(tmp_path / 'cache.sqlite3', TASKS, engine='e', total_timeout=3, page_timeout=1)
    try:
        failed = wait(service, 'sleepy', sha, path)
        assert failed == {'status': 'failed', 'retryable': True, 'error': failed['error']}
        assert '超时' in failed['error']
        assert service.request('sleepy', sha, path) == failed, 'an ordinary poll does not restart a failed job'
        # The analysis process was replaced; other work continues.
        assert wait(service, 'pages', sha, path)['status'] == 'complete'
        assert service.request('sleepy', sha, path, 'explicit')['status'] == 'queued'
    finally:
        service.close()


def test_crash_and_task_error_do_not_stop_the_scheduler(service, tmp_path):
    path, sha = pdf_file(tmp_path)
    crashed = wait(service, 'crash', sha, path)
    assert crashed['status'] == 'failed' and crashed['retryable'] is True and '退出' in crashed['error']
    broken = wait(service, 'broken', sha, path)
    assert broken['status'] == 'failed' and broken['retryable'] is False and 'unreadable layout' in broken['error']
    assert wait(service, 'pages', sha, path)['status'] == 'complete'


def test_changed_pdf_bytes_are_never_published(service, tmp_path):
    path, sha = pdf_file(tmp_path)
    other, _ = pdf_file(tmp_path, pages=3, name='other.pdf')
    state = wait(service, 'pages', sha, other)
    assert state['status'] == 'failed' and state['retryable'] is True
    assert service.cache.get(service.key('pages', sha)) is None


def test_explicit_request_runs_first_then_most_recent_reading_request(service, tmp_path):
    blocker, blocker_sha = pdf_file(tmp_path, name='blocker.pdf')
    files = {name: pdf_file(tmp_path, name=name + '.pdf') for name in ('older', 'newer', 'clicked')}
    assert service.request('brief', blocker_sha, blocker)['status'] == 'queued'
    deadline = time.monotonic() + 20
    while service.request('brief', blocker_sha, blocker)['status'] != 'running':
        assert time.monotonic() < deadline
        time.sleep(.02)
    service.request('pages', files['older'][1], files['older'][0])
    time.sleep(.01)
    service.request('pages', files['newer'][1], files['newer'][0])
    service.request('pages', files['clicked'][1], files['clicked'][0], 'explicit')
    assert service.request('brief', blocker_sha, blocker)['status'] == 'running', 'all three queued behind one task'
    # Read the cache directly: polling would itself make a paper the most recent request.
    finished = {}
    while len(finished) < 3:
        assert time.monotonic() < deadline + 20
        for name, (path, sha) in files.items():
            result = service.cache.get(service.key('pages', sha))
            if result:
                finished[name] = result['finished']
        time.sleep(.05)
    assert finished['clicked'] < finished['newer'] < finished['older'], finished


def test_cpu_bound_analysis_does_not_slow_api_requests(imported, tmp_path, service):
    path, sha = pdf_file(tmp_path)
    service.request('burn', sha, path)
    deadline = time.monotonic() + 20
    while service.request('burn', sha, path)['status'] != 'running':
        assert time.monotonic() < deadline
        time.sleep(.02)
    time.sleep(.2)
    durations = []
    for _ in range(5):
        started = time.monotonic()
        assert client.get('/api/papers/' + imported['id']).status_code == 200
        durations.append(time.monotonic() - started)
    assert service.request('burn', sha, path)['status'] == 'running', 'measured while the analysis was busy'
    assert max(durations) < .25, durations


def test_damaged_cache_entry_is_removed_and_recomputed(service, tmp_path):
    path, sha = pdf_file(tmp_path)
    assert wait(service, 'pages', sha, path)['status'] == 'complete'
    with sqlite3.connect(service.cache.path) as c:
        c.execute('UPDATE results SET checksum=?', ('0' * 64,))
    assert service.request('pages', sha, path)['status'] == 'queued'
    with sqlite3.connect(service.cache.path) as c:
        assert c.execute('SELECT count(*) FROM results WHERE checksum=?', ('0'*64,)).fetchone()[0] == 0
        assert not c.execute("SELECT 1 FROM sqlite_master WHERE name='quarantine'").fetchone()
    assert wait(service, 'pages', sha, path)['status'] == 'complete'


def test_unreadable_cache_file_is_removed_and_rebuilt(tmp_path):
    path = tmp_path / 'analysis-cache.sqlite3'
    path.write_bytes(b'not a database' * 100)
    cache = AnalysisCache(path)
    key = ('a' * 64, 'figures', 'v', 'e', '{}')
    assert cache.get(key) is None
    cache.put(key, [{'page': 1}])
    assert cache.get(key) == [{'page': 1}]
    assert not list(tmp_path.glob('analysis-cache.sqlite3.corrupt-*'))


def test_cache_evicts_least_recently_read_results_over_the_budget(tmp_path):
    cache = AnalysisCache(tmp_path / 'cache.sqlite3')
    payload = [hashlib.sha256(str(i).encode()).hexdigest() for i in range(40)]
    keys = [(str(i) * 64, 'figures', 'v', 'e', '{}') for i in range(3)]
    cache.put(keys[0], payload)
    with sqlite3.connect(cache.path) as c:
        c.execute('UPDATE results SET accessed=accessed-1000')
        size = c.execute('SELECT bytes FROM results').fetchone()[0]
    cache.limit = size * 2 + 10  # Room for two of the three results.
    cache.put(keys[1], payload)
    cache.put(keys[2], payload)
    assert cache.get(keys[0]) is None
    assert cache.get(keys[1]) == payload and cache.get(keys[2]) == payload


def test_automatic_ids_keep_the_pre_cache_formula_so_corrections_still_match(imported):
    from backend.analysis.figures import automatic_id
    item = {'page': 2, 'kind': 'image', 'rect': [0.1, 0.123457, 0.5, 0.25]}
    legacy = 'auto_' + hashlib.sha256(json.dumps([imported['id'], 2, 'image', [0.1, 0.123457, 0.5, 0.25]], separators=(',', ':')).encode()).hexdigest()[:24]
    assert automatic_id(imported['id'], item) == legacy


def test_prioritize_validates_kind_and_retries_failed_analysis(imported, monkeypatch):
    pid = imported['id']
    assert client.post(f'/api/papers/{pid}/analysis/prioritize', json={'kind': 'notes'}).status_code == 400
    assert client.post('/api/papers/' + uuid.uuid4().hex + '/analysis/prioritize', json={'kind': 'figures'}).status_code == 404
    monkeypatch.setattr(server.ctx.analysis, 'total_timeout', 0.0)
    deadline = time.monotonic() + 20
    while True:
        response = client.get(f'/api/papers/{pid}/figures')
        if response.status_code == 200:
            break
        assert time.monotonic() < deadline
        time.sleep(.05)
    assert response.json()['status'] == 'failed' and response.json()['retryable'] is True
    monkeypatch.setattr(server.ctx.analysis, 'total_timeout', 120.0)
    retry = client.post(f'/api/papers/{pid}/analysis/prioritize', json={'kind': 'figures'})
    assert retry.status_code == 202 and retry.json()['status'] in {'queued', 'running'}
    assert figure_items(client, pid) == []
    assert client.post(f'/api/papers/{pid}/analysis/prioritize', json={'kind': 'figures'}).json() == {'status': 'complete'}


def test_deleting_a_paper_drops_its_cached_analysis(imported):
    pid, sha = imported['id'], imported['sha256']
    analysis(client, pid, 'references')
    key = server.ctx.analysis.key('references', sha)
    assert server.ctx.analysis.cache.get(key) is not None
    assert client.delete('/api/papers/' + pid).status_code == 200
    assert server.ctx.analysis.cache.get(key) is None


def test_rules_version_is_a_fingerprint_of_the_rule_files_not_a_hand_written_name():
    figures = rules_version('backend.analysis.figures', 'backend.reading.pdf')
    assert figures == rules_version('backend.analysis.figures', 'backend.reading.pdf')
    assert figures != rules_version('backend.analysis.references', 'backend.reading.pdf')
    assert len(figures) == 16 and int(figures, 16) >= 0
