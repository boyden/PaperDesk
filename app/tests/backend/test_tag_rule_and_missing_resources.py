from request_key_helpers import request_key
"""HOF-20261120-016 r1 items 5-7 on an isolated temporary library (nothing touches app/data).

- PD-LIB-004 文献标签统一 / PD-LIB-012 / PD-MCP-004: one tag rule for the single-paper edit, the bulk add and MCP
  update_paper (trim, drop a leading #, ignore empties, case-insensitive repeats kept once with the first spelling, at
  most 30 distinct tags; over the limit is refused and nothing is written; a bulk add is all or nothing). Case-only
  duplicates stored by older versions are never merged: a save that would merge them is refused and keeps them.
- PD-FLD-004: DELETE /api/folders/{fid} for a missing folder answers 404 and changes nothing.
- PD-NTE-004: GET /api/notes?paper_id=<missing> answers 404; an existing paper without notes answers []; without
  paper_id the whole library is listed as before.
"""

from api_contract_helpers import update_paper
import json
import uuid
from pathlib import Path

import pymupdf
import pytest
from fastapi.testclient import TestClient

from backend.context import AppContext
from backend.library import rules as library_rules
from test_mcp_access import pair

APP = Path(__file__).resolve().parents[2]


def make_pdf(marker):
    doc = pymupdf.open()
    doc.new_page().insert_text((50, 70), marker + ' ' + uuid.uuid4().hex)
    raw = doc.tobytes()
    doc.close()
    return raw


@pytest.fixture
def app(tmp_path):
    from backend.app import create_app  # not at import time: importing backend.app binds its default data directory
    ctx = AppContext(APP, tmp_path / 'data')
    with TestClient(create_app(ctx)) as client:
        client.ctx = ctx
        client.access = ctx.mcp_access
        yield client


def add_paper(client, marker='Paper'):
    response = client.post('/api/import', files={'file': (marker + '.pdf', make_pdf(marker), 'application/pdf')})
    assert response.status_code == 200, response.text
    return response.json()['paper']['id']


def tags_of(client, pid):
    return client.get('/api/papers/' + pid).json()['tags']


def stored_tags(client, pid):
    with client.ctx.connect() as c:
        return json.loads(c.execute('SELECT tags FROM papers WHERE id=?', (pid,)).fetchone()[0])


def set_stored_tags(client, pid, tags):
    with client.ctx.connect() as c:
        c.execute('UPDATE papers SET tags=? WHERE id=?', (json.dumps(tags, ensure_ascii=False), pid))


def thirty(prefix='t'):
    return [f'{prefix}{i:02d}' for i in range(30)]


# The rule itself --------------------------------------------------------------------------------------------------

def test_rule_trims_drops_hash_ignores_empty_and_keeps_first_spelling():
    assert library_rules.clean_tags([' #ML ', 'ml', '##Deep', '', '  ', '#', 'deep', 'Vision']) == ['ML', 'Deep', 'Vision']
    assert library_rules.replace_tags([], thirty()) == thirty()
    with pytest.raises(library_rules.TagError):
        library_rules.replace_tags([], thirty() + ['one more'])
    assert library_rules.replace_tags([], thirty() + ['#T00', 't01 ']) == thirty(), 'case/# repeats do not count twice'
    assert library_rules.add_tags(['A', 'a'], ['#a', 'B']) == ['A', 'a', 'B'], 'stored duplicates are kept verbatim'
    for bad in ('ml', None, [1], ['ok', None]):
        with pytest.raises(library_rules.TagError):
            library_rules.clean_tags(bad)


# Single-paper edit (REST) ------------------------------------------------------------------------------------------

def test_single_edit_exactly_30_saves_and_31_is_refused_without_writing(app):
    pid = add_paper(app)
    saved = update_paper(app, '/api/papers/' + pid, {'tags': ['#' + t for t in thirty()] + ['T00', ' ']})
    assert saved.status_code == 200, saved.text
    assert saved.json()['tags'] == thirty()
    refused = update_paper(app, '/api/papers/' + pid, {'tags': thirty() + ['extra'], 'remarks': 'not saved'})
    assert refused.status_code == 400 and '30' in refused.json()['detail'] and '31' in refused.json()['detail']
    assert tags_of(app, pid) == thirty() and app.get('/api/papers/' + pid).json()['remarks'] == ''


def test_single_edit_dedupes_case_insensitively_keeping_the_first_spelling(app):
    pid = add_paper(app)
    response = update_paper(app, '/api/papers/' + pid, {'tags': ['#Transformer', 'transformer', 'TRANSFORMER', '  NLP ', '']})
    assert response.status_code == 200 and response.json()['tags'] == ['Transformer', 'NLP']


def test_legacy_case_duplicates_are_kept_and_a_merging_save_is_refused(app):
    pid = add_paper(app)
    set_stored_tags(app, pid, ['ML', 'ml', 'other'])
    # Ordinary edits of other fields and reads never touch them.
    assert update_paper(app, '/api/papers/' + pid, {'remarks': 'edited'}).status_code == 200
    assert stored_tags(app, pid) == ['ML', 'ml', 'other'] and tags_of(app, pid) == ['ML', 'ml', 'other']
    # Saving both spellings again would merge them: refused, data kept.
    refused = update_paper(app, '/api/papers/' + pid, {'tags': ['ML', 'ml', 'other', 'new']})
    assert refused.status_code == 400 and 'ML / ml' in refused.json()['detail']
    assert stored_tags(app, pid) == ['ML', 'ml', 'other']
    # Dropping one spelling on purpose is an ordinary edit.
    kept = update_paper(app, '/api/papers/' + pid, {'tags': ['ml', 'other', 'new']})
    assert kept.status_code == 200 and kept.json()['tags'] == ['ml', 'other', 'new']


def test_restart_keeps_legacy_duplicates(app, tmp_path):
    pid = add_paper(app)
    set_stored_tags(app, pid, ['ML', 'ml'])
    AppContext(APP, app.ctx.data).initialize()
    assert stored_tags(app, pid) == ['ML', 'ml']


# Bulk add -----------------------------------------------------------------------------------------------------------

def bulk(client, ids, tags):
    return client.post('/api/papers/bulk-update', json={'ids': ids, 'values': {'add_tags': tags}})


def test_bulk_uses_the_same_rule_and_reaches_exactly_30(app):
    a, b = add_paper(app, 'A'), add_paper(app, 'B')
    set_stored_tags(app, a, thirty()[:29])
    response = bulk(app, [a, b], ['#T00', 'new', 'NEW', ''])
    assert response.status_code == 200, response.text
    assert stored_tags(app, a) == thirty()[:29] + ['new'] and stored_tags(app, b) == ['T00', 'new']


def test_bulk_over_the_limit_refuses_the_whole_batch(app):
    a, b, c = add_paper(app, 'A'), add_paper(app, 'B'), add_paper(app, 'C')
    set_stored_tags(app, a, thirty())
    set_stored_tags(app, b, ['keep'])
    before = {pid: app.get('/api/papers/' + pid).json() for pid in (a, b, c)}
    response = app.post('/api/papers/bulk-update', json={'ids': [b, a, c], 'values': {'add_tags': ['extra'], 'status': 'done'}})
    assert response.status_code == 400 and '1 篇' in response.json()['detail'] and '均未修改' in response.json()['detail']
    for pid in (a, b, c):
        after = app.get('/api/papers/' + pid).json()
        assert after['tags'] == before[pid]['tags'] and after['status'] == before[pid]['status'] and after['updated'] == before[pid]['updated']
    # A tag the full paper already holds (any case) is not new, so the batch goes through.
    assert bulk(app, [a, b], ['#T05']).status_code == 200
    assert stored_tags(app, a) == thirty() and stored_tags(app, b) == ['keep', 'T05']


def test_bulk_add_keeps_legacy_duplicates_verbatim(app):
    pid = add_paper(app)
    set_stored_tags(app, pid, ['ML', 'ml'])
    assert bulk(app, [pid], ['Ml', 'vision']).status_code == 200
    assert stored_tags(app, pid) == ['ML', 'ml', 'vision']


# MCP update_paper -----------------------------------------------------------------------------------------------------

def test_mcp_update_paper_uses_the_same_rule(app):
    _, auth = pair(app, 'organize')
    pid = add_paper(app)

    def update(tags, request_id):
        request_id=request_key(request_id)
        current = app.get('/api/papers/' + pid).json()
        return app.post('/api/mcp/tools/update_paper', headers=auth, json={
            'request_id': request_id, 'paper_id': pid, 'patch': {'tags': tags}, 'expected_fields': {'tags': current['tags']}}).json()

    refused = update(thirty() + ['extra'], 'mcp-tags-over-01')
    assert refused.get('error') and stored_tags(app, pid) == []
    saved = update(['#Graph', 'graph', ' GNN '], 'mcp-tags-ok-0001')
    assert not saved.get('error'), saved
    assert stored_tags(app, pid) == ['Graph', 'GNN']


# PD-FLD-004 / PD-NTE-004 -----------------------------------------------------------------------------------------------

def test_deleting_a_missing_folder_is_404_and_changes_nothing(app):
    pid = add_paper(app)
    kept = app.post('/api/folders', json={'name': 'Kept'}).json()['id']
    gone = app.post('/api/folders', json={'name': 'Gone'}).json()['id']
    assert update_paper(app, '/api/papers/' + pid, {'folder_ids': [kept, gone]}).status_code == 200
    assert app.delete('/api/folders/' + gone).status_code == 200
    tree = app.get('/api/library').json()
    for fid in (gone, uuid.uuid4().hex):
        response = app.delete('/api/folders/' + fid)
        assert response.status_code == 404 and response.json() == {'detail': '文件夹不存在或已删除'}
    assert app.get('/api/library').json()['folders'] == tree['folders']
    assert app.get('/api/papers/' + pid).json()['folder_ids'] == [kept]


def test_notes_of_a_missing_paper_are_404_and_an_empty_paper_is_an_empty_list(app):
    empty, other = add_paper(app, 'Empty'), add_paper(app, 'Other')
    note = app.post('/api/notes', json={'paper_id': other, 'kind': 'summary', 'page': 1, 'content': 'n', 'creation_token': 'b' * 32})
    assert note.status_code == 200, note.text
    assert app.get('/api/notes', params={'paper_id': empty}).json() == []
    missing = app.get('/api/notes', params={'paper_id': uuid.uuid4().hex})
    assert missing.status_code == 404 and missing.json() == {'detail': '文献不存在'}
    assert app.delete('/api/papers/' + other).status_code == 200
    assert app.get('/api/notes', params={'paper_id': other}).status_code == 404
    assert app.get('/api/notes').status_code == 200 and app.get('/api/notes').json() == []
    again = app.post('/api/notes', json={'paper_id': empty, 'kind': 'summary', 'page': 1, 'content': 'm', 'creation_token': 'c' * 32})
    assert again.status_code == 200
    assert [n['id'] for n in app.get('/api/notes').json()] == [again.json()['id']]
