"""Two assembled apps on two data directories keep notes and the 60-step note history apart (HOF-20261120-005 A).

The notes domain takes its data directory from the `AppContext` it is called with, so creating, editing and
undoing a note in one instance leaves the other instance's notes and history untouched. Modules still installed
through `install(app, deps)` keep one module-level map per process; this test restores those maps afterwards so
the suite's shared app keeps its own temporary library.
"""
from pathlib import Path

from fastapi.testclient import TestClient

# test_workflows points PAPERDESK_DATA at a temporary directory before the assembly is imported.
import test_workflows  # noqa: F401
from api_contract_helpers import create_note, update_note
from backend.app import create_app
from backend.context import AppContext
from backend.integrations.readpaper import report as readpaper_report
from backend.translation import jobs as translation_jobs

APP = Path(__file__).resolve().parents[1]


def state(client, pid):
    notes = sorted((n['id'], n['content'], n['tags']) for n in client.get('/api/notes', params={'paper_id': pid}).json())
    return notes, client.get('/api/papers/%s/history' % pid).json()


def test_two_app_instances_keep_notes_and_note_history_apart(tmp_path):
    shared = {module: dict(module.C) for module in (translation_jobs, readpaper_report)}
    a, b = AppContext(APP, tmp_path / 'a'), AppContext(APP, tmp_path / 'b')
    try:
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
            with a.connect() as c:
                assert c.execute('SELECT count(*) FROM notes').fetchone()[0] == 1
                assert c.execute('SELECT count(*) FROM note_history').fetchone()[0] == 2
            with b.connect() as c:
                assert [tuple(r) for r in c.execute('SELECT id,content FROM notes')] == [(kept.json()['id'], 'only in B')]
                assert c.execute('SELECT count(*) FROM note_history').fetchone()[0] == 1
    finally:
        for module, previous in shared.items():
            module.C.clear()
            module.C.update(previous)
