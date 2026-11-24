"""Architecture 06 D2: opening one paper only reads that paper's notes and folder memberships."""

from api_contract_helpers import update_paper
import uuid
from unittest.mock import patch

import pymupdf
import pytest
from api_contract_helpers import create_note
from test_core_api import client
from test_reader_details import clean_added_records  # noqa: F401  (autouse cleanup fixture)
from backend import app as backend
from backend.library import folders as library_folders
from backend.notes import rules as note_rules
from backend.library.records import library_rows


def imported(label):
    doc = pymupdf.open()
    doc.new_page().insert_text((50, 70), f'Opening scope {label} {uuid.uuid4().hex}')
    response = client.post('/api/import', files={'file': (f'{label}.pdf', doc.tobytes(), 'application/pdf')})
    doc.close()
    assert response.status_code == 200, response.text
    return response.json()['paper']


def folder(name):
    response = client.post('/api/folders', json={'name': name + uuid.uuid4().hex[:6]})
    assert response.status_code == 200, response.text
    return response.json()['id']


@pytest.fixture
def library():
    papers = [imported(label) for label in ('alpha', 'beta', 'gamma')]
    for index, paper in enumerate(papers):
        for n in range(index + 2):
            assert create_note(client, {'paper_id': paper['id'], 'page': 1, 'kind': 'excerpt', 'quote': f'q{n}', 'content': f'thought {n}'}).status_code == 200
        # A plain highlight without a personal thought is not counted as a note (existing semantics).
        assert create_note(client, {'paper_id': paper['id'], 'page': 1, 'kind': 'highlight', 'quote': 'plain', 'content': ''}).status_code == 200
    folders = [folder(name) for name in ('z-last', 'b-middle', 'm-first')]
    assert update_paper(client, f"/api/papers/{papers[0]['id']}", {'folder_ids': folders}).status_code == 200
    assert update_paper(client, f"/api/papers/{papers[1]['id']}", {'folder_ids': folders[1:]}).status_code == 200
    return papers, folders


def test_single_paper_counts_and_folders_match_the_library_listing(library):
    papers, folders = library
    listed = {row['id']: row for row in client.get('/api/library').json()['papers']}
    for paper in papers:
        single = client.get('/api/papers/' + paper['id']).json()
        assert single['note_count'] == listed[paper['id']]['note_count']
        assert single['folder_ids'] == listed[paper['id']]['folder_ids']
    assert [listed[p['id']]['note_count'] for p in papers] == [2, 3, 4]
    single = client.get('/api/papers/' + papers[0]['id']).json()
    assert single['folder_ids'] == folders, 'membership order must stay in insertion order'
    assert client.get('/api/papers/' + papers[0]['short_id']).json()['note_count'] == 2


def test_opening_one_paper_only_evaluates_its_own_notes(library):
    papers, _ = library
    target = papers[0]
    with backend.ctx.connect() as c:
        own = c.execute('SELECT COUNT(*) FROM notes WHERE paper_id=?', (target['id'],)).fetchone()[0]
        everything = c.execute('SELECT COUNT(*) FROM notes').fetchone()[0]
    assert everything > own
    calls = []
    original = note_rules.organized_note

    def counting(kind, content, quote):
        calls.append(kind)
        return original(kind, content, quote)
    with patch.object(note_rules, 'organized_note', counting):
        assert client.get('/api/papers/' + target['id']).status_code == 200
    assert len(calls) == own


def test_notes_paper_index_exists_and_is_used():
    with backend.ctx.connect() as c:
        assert c.execute("SELECT 1 FROM sqlite_master WHERE type='index' AND name='notes_paper'").fetchone()
        plan = ' '.join(row[3] for row in c.execute(
            'EXPLAIN QUERY PLAN SELECT COUNT(*) FROM notes n WHERE n.paper_id=? AND organized_note(n.kind,n.content,n.quote)=1', ('x',)))
    assert 'notes_paper' in plan


def test_membership_lookup_for_one_paper_does_not_scan_the_whole_table(library):
    papers, _ = library
    statements = []
    with backend.ctx.connect() as c:
        c.set_trace_callback(statements.append)
        library_folders.memberships(c, library_rows(c, papers[0]['id']))
    membership = [sql for sql in statements if 'paper_folders' in sql]
    assert membership and all('WHERE paper_id IN' in sql for sql in membership)
