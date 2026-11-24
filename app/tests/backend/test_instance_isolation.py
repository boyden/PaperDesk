"""Two assembled apps on two data directories in one process stay fully apart (HOF-20261120-005 r2, criterion 6).

Every dependency comes from the instance's `AppContext`: notes and their 60-step history, papers, settings, local
translation job threads and the MCP operation ledger. Closing one instance (lifespan exit) leaves the other working.
No module-level state is shared, so nothing here saves or restores the suite's shared app.
"""

from api_contract_helpers import update_paper
import threading
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

# test_core_api points PAPERDESK_DATA at a temporary directory before the assembly is imported.
import test_core_api  # noqa: F401
from api_contract_helpers import create_note, update_note, update_settings
from backend.app import create_app
from backend.context import AppContext
from backend.translation import jobs
from test_mcp_access import pair

APP = Path(__file__).resolve().parents[2]


def state(client, pid):
    notes = sorted((n['id'], n['content'], n['tags']) for n in client.get('/api/notes', params={'paper_id': pid}).json())
    return notes, client.get('/api/papers/%s/history' % pid).json()


def count(ctx, table):
    with ctx.connect() as c:
        return c.execute('SELECT COUNT(*) FROM ' + table).fetchone()[0]


def test_notes_and_note_history_stay_in_their_instance(tmp_path):
    a, b = AppContext(APP, tmp_path / 'a'), AppContext(APP, tmp_path / 'b')
    with TestClient(create_app(a)) as first, TestClient(create_app(b)) as second:
        pa = first.post('/api/metadata', json={'title': 'Paper in A'}).json()['paper']
        pb = second.post('/api/metadata', json={'title': 'Paper in B'}).json()['paper']
        kept = create_note(second, {'paper_id': pb['id'], 'kind': 'summary', 'page': 1, 'content': 'only in B'})
        assert kept.status_code == 200, kept.text
        before_b = state(second, pb['id'])
        assert before_b[1] == {'undo': 1, 'redo': 0}

        created = create_note(first, {'paper_id': pa['id'], 'kind': 'summary', 'page': 1, 'content': 'draft in A'})
        assert created.status_code == 200, created.text
        nid = created.json()['id']
        assert second.get('/api/papers/%s/history' % pa['id']).status_code == 404
        assert update_note(first, nid, {'content': 'edited in A', 'tags': ['a']}).status_code == 200
        assert state(first, pa['id'])[0] == [(nid, 'edited in A', ['a'])]
        assert first.get('/api/papers/%s/history' % pa['id']).json() == {'undo': 2, 'redo': 0}
        assert state(second, pb['id']) == before_b

        assert first.post('/api/papers/%s/history/undo' % pa['id']).json() == {'undo': 1, 'redo': 1}
        assert state(first, pa['id'])[0] == [(nid, 'draft in A', [])]
        # B's paper has its own stack; an undo routed to A for B's paper finds nothing there.
        assert first.post('/api/papers/%s/history/undo' % pb['id']).status_code == 409
        assert state(second, pb['id']) == before_b
        assert (count(a, 'notes'), count(a, 'note_history')) == (1, 2)
        with b.connect() as c:
            assert [tuple(r) for r in c.execute('SELECT id,content FROM notes')] == [(kept.json()['id'], 'only in B')]
        assert count(b, 'note_history') == 1


def test_papers_settings_jobs_and_mcp_ledger_stay_in_their_instance_and_closing_one_keeps_the_other(tmp_path):
    a, b = AppContext(APP, tmp_path / 'a'), AppContext(APP, tmp_path / 'b')
    started, release = threading.Event(), threading.Event()
    second_app = TestClient(create_app(b))
    second = second_app.__enter__()
    try:
        with TestClient(create_app(a)) as first:
            # Papers: create and edit in A; B never sees them.
            made = first.post('/api/metadata', json={'title': 'Only A'}).json()['paper']
            assert update_paper(first, '/api/papers/' + made['id'], {'title': 'Only A, edited'}).status_code == 200
            assert first.get('/api/papers/' + made['id']).json()['title'] == 'Only A, edited'
            assert second.get('/api/papers/' + made['id']).status_code == 404
            assert second.get('/api/library').json()['papers'] == []
            assert [p['title'] for p in first.get('/api/library').json()['papers']] == ['Only A, edited']

            # Settings: each instance saves and reads its own file.
            assert update_settings(first, {'provider': 'ollama', 'model': 'model-a'}).status_code == 200
            assert update_settings(second, {'provider': 'ollama', 'model': 'model-b'}).status_code == 200
            assert (first.get('/api/settings').json()['model'], second.get('/api/settings').json()['model']) == ('model-a', 'model-b')

            # MCP operation ledger: a write in A is recorded only in A.
            first.access, second.access = a.mcp_access, b.mcp_access
            assert a.mcp_access is not b.mcp_access
            _, auth = pair(first, 'organize')
            folder = first.post('/api/mcp/tools/create_folder', headers=auth, json={'request_id': 'isolation-folder-1', 'name': 'MCP in A'}).json()
            assert folder['ok'] is True, folder
            assert (count(a, 'mcp_operations'), count(b, 'mcp_operations')) == (1, 0)
            assert not b.mcp_access.path.exists()
            assert 'MCP in A' in [f['name'] for f in first.get('/api/library').json()['folders']]
            assert second.get('/api/library').json()['folders'] == []

            # Local translation jobs: A's live worker is invisible to B, which may start its own meanwhile.
            demo_a, demo_b = first.post('/api/demo').json()['paper'], second.post('/api/demo').json()['paper']
            job_a = first.post('/api/papers/%s/translation-jobs/preview' % demo_a['id'], json={'scope': 'page', 'page': 1}).json()
            job_b = second.post('/api/papers/%s/translation-jobs/preview' % demo_b['id'], json={'scope': 'page', 'page': 1}).json()
            assert second.get('/api/translation-jobs/' + job_a['id']).status_code == 404

            def translate(job, unit):
                if job['id'] == job_a['id']:
                    started.set()
                    assert release.wait(5)
                return 'translated ' + job['model']
            # run_job picks its translator when it starts, so both workers keep the stub after the patch ends.
            with patch.object(jobs, 'translate_unit', translate):
                assert first.post('/api/translation-jobs/%s/resume' % job_a['id'], json={}).json()['status'] == 'running'
                assert started.wait(5)
                worker_a = a.translation_jobs.threads[job_a['id']]
                assert b.translation_jobs.threads == {}
                # Before stage E one process-wide registry made this a 409 "another job is running".
                resumed = second.post('/api/translation-jobs/%s/resume' % job_b['id'], json={})
                assert resumed.status_code == 200 and resumed.json()['status'] == 'running', resumed.text
                worker_b = b.translation_jobs.threads.get(job_b['id'])
                if worker_b:
                    worker_b.join(5)
            assert job_b['id'] not in a.translation_jobs.threads
            assert second.get('/api/translation-jobs/' + job_b['id']).json()['status'] == 'completed'
            assert first.get('/api/translation-jobs/' + job_a['id']).json()['status'] == 'running'
        # Instance A is closed (lifespan exit) while its worker is still blocked; B keeps working.
        assert worker_a.is_alive()
        assert second.get('/api/translation-jobs/' + job_b['id']).json()['completed'] == 1
        with b.connect() as c:
            assert c.execute('SELECT translated FROM translations WHERE batch=?', (job_b['id'],)).fetchone()[0] == 'translated model-b'
        assert update_settings(second, {'model': 'model-b2'}).status_code == 200
        later = create_note(second, {'paper_id': demo_b['id'], 'kind': 'summary', 'page': 1, 'content': 'after A closed'})
        assert later.status_code == 200, later.text
        release.set()
        worker_a.join(5)
        assert not worker_a.is_alive() and a.translation_jobs.threads == {}
        assert count(a, 'translations') == 1 and count(b, 'translations') == 1
    finally:
        release.set()
        second_app.__exit__(None, None, None)
