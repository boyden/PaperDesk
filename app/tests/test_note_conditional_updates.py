"""Raw notes PATCH contracts against a separate temporary library per test.

No request helpers are used here: malformed envelopes and stale baselines must
reach the API exactly as written, including concurrent competing submissions.
"""
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import patch
import uuid

import pymupdf
import pytest

from test_workflows import client
from backend import app as backend
from backend import reader_features as features


@pytest.fixture
def note_case(tmp_path, monkeypatch):
    monkeypatch.setattr(backend.ctx, 'db', tmp_path / 'notes-cas.sqlite3')
    backend.ctx.initialize()
    with pymupdf.open() as doc:
        for page in range(3):
            doc.new_page().insert_text((40, 60), f'Synthetic CAS {uuid.uuid4().hex} page {page+1}')
        imported = client.post('/api/import', files={'file': ('cas.pdf', doc.tobytes(), 'application/pdf')})
    assert imported.status_code == 200, imported.text
    paper = imported.json()['paper']
    created = client.post('/api/notes', json={
        'paper_id': paper['id'], 'page': 1, 'kind': 'summary', 'content': 'Original thought',
        'tags': ['baseline'], 'color': 'yellow', 'creation_token': uuid.uuid4().hex,
    })
    assert created.status_code == 200, created.text
    nid = created.json()['id']
    try:
        yield paper, nid
    finally:
        client.delete('/api/papers/' + paper['id'])


def read_note(nid):
    return next(note for note in client.get('/api/notes').json() if note['id'] == nid)


def database_snapshot():
    with backend.ctx.connect() as connection:
        names = sorted(row[0] for row in connection.execute("SELECT name FROM sqlite_master WHERE type='table'"))
        return {name: sorted(tuple(row) for row in connection.execute('SELECT * FROM "' + name.replace('"', '""') + '"')) for name in names}


def raw_edit(nid, changes, baseline):
    return client.patch('/api/notes/' + nid, json={
        **changes, 'expected_fields': {field: baseline[field] for field in changes},
    })


def test_two_writers_of_the_same_field_have_one_winner_and_one_conflict(note_case):
    paper, nid = note_case
    baseline = read_note(nid)
    with ThreadPoolExecutor(max_workers=2) as executor:
        responses = list(executor.map(lambda content: raw_edit(nid, {'content': content}, baseline), ['Writer A', 'Writer B']))
    assert sorted(response.status_code for response in responses) == [200, 409]
    assert read_note(nid)['content'] in {'Writer A', 'Writer B'}
    with backend.ctx.connect() as connection:
        assert connection.execute('SELECT count(*) FROM note_history WHERE paper_id=?', (paper['id'],)).fetchone()[0] == 2


def test_independent_fields_from_the_same_old_snapshot_merge_without_overwriting(note_case):
    _, nid = note_case
    baseline = read_note(nid)
    with ThreadPoolExecutor(max_workers=2) as executor:
        responses = list(executor.map(lambda changes: raw_edit(nid, changes, baseline),
                                      [{'content': 'New personal thought'}, {'tags': ['reviewed']}]))
    assert [response.status_code for response in responses] == [200, 200]
    note = read_note(nid)
    assert note['content'] == 'New personal thought' and note['tags'] == ['reviewed']
    # Even after both edits, an unchanged color can still use the original read.
    assert raw_edit(nid, {'color': 'blue'}, baseline).status_code == 200
    assert read_note(nid)['content'] == 'New personal thought'


def test_one_stale_field_rejects_the_entire_edit_and_all_history_writes(note_case):
    _, nid = note_case
    baseline = read_note(nid)
    assert raw_edit(nid, {'content': 'Intervening edit'}, baseline).status_code == 200
    before = database_snapshot()
    rejected = raw_edit(nid, {'content': 'Stale overwrite', 'color': 'blue', 'tags': ['stale']}, baseline)
    assert rejected.status_code == 409 and 'content' in rejected.json()['detail']
    assert database_snapshot() == before


@pytest.mark.parametrize('body', [
    {'content': 'Must not save'},
    {'content': 'Must not save', 'expected_fields': None},
    {'content': 'Must not save', 'expected_fields': []},
    {'content': 'Must not save', 'expected_fields': {}},
    {'content': 'Must not save', 'expected_fields': {'tags': ['baseline']}},
    {'content': 'Must not save', 'expected_fields': {'content': 'Original thought', 'color': 'yellow'}},
])
def test_missing_or_inexact_comparison_fields_reject_with_zero_writes(note_case, body):
    _, nid = note_case
    before = database_snapshot()
    response = client.patch('/api/notes/' + nid, json=body)
    assert response.status_code == 400 and '编辑基线' in response.json()['detail']
    assert database_snapshot() == before


@pytest.mark.parametrize('field,bad', [
    ('content', None), ('content', 1), ('content', []),
    ('color', None), ('color', 1), ('color', {}),
    ('page', True), ('page', 1.0), ('page', '1'),
    ('tags', None), ('tags', 'baseline'), ('tags', {}),
])
def test_expected_values_have_canonical_field_types_before_comparison(note_case, field, bad):
    _, nid = note_case
    values = {'content': 'New thought', 'tags': ['new'], 'color': 'blue', 'page': 2}
    before = database_snapshot()
    response = client.patch('/api/notes/' + nid, json={field: values[field], 'expected_fields': {field: bad}})
    assert response.status_code == 400 and '编辑基线' in response.json()['detail']
    assert database_snapshot() == before


@pytest.mark.parametrize('field,value', [
    ('quote', 'Forged original'), ('rects', [[.1, .2, .3, .4]]),
    ('segments', [{'page': 2, 'quote': 'Forged original', 'rects': []}]),
    ('geometry', {'type': 'text', 'points': [[.1, .2]]}), ('kind', 'excerpt'),
    ('paper_id', 'another-paper'), ('created', 0), ('updated', 0),
    ('task_token', 'another-task'), ('source_provider', 'another-provider'),
    ('translation_target', 'en'), ('translation_model', 'another-model'),
    ('creation_token', 'another-creation-token'), ('unknown', 'value'),
])
def test_source_identity_and_unknown_fields_cannot_be_changed_even_with_valid_edit_baseline(note_case, field, value):
    _, nid = note_case
    before = database_snapshot()
    response = client.patch('/api/notes/' + nid, json={
        'content': 'Must not save', field: value, 'expected_fields': {'content': read_note(nid)['content']},
    })
    assert response.status_code == 400 and '只能修改' in response.json()['detail']
    assert database_snapshot() == before


@pytest.mark.parametrize('body', [{}, {'expected_fields': {}}])
def test_empty_submission_is_zero_write_including_timestamps_and_history(note_case, body):
    _, nid = note_case
    before = database_snapshot()
    assert client.patch('/api/notes/' + nid, json=body).status_code == 200
    assert database_snapshot() == before


@pytest.mark.parametrize('field', ['content', 'tags', 'color', 'page'])
def test_echoing_a_current_value_is_accepted_without_changing_note_data(note_case, field):
    _, nid = note_case
    before = read_note(nid)
    assert raw_edit(nid, {field: before[field]}, before).status_code == 200
    after = read_note(nid)
    assert {key: value for key, value in after.items() if key != 'updated'} == {
        key: value for key, value in before.items() if key != 'updated'
    }


@pytest.mark.parametrize('field,bad', [
    ('tags', None), ('tags', 'tag'), ('tags', {}), ('tags', ['valid', 42]),
    ('content', None), ('content', []), ('color', []), ('color', {}), ('color', 'not-a-color'),
    ('page', False), ('page', True), ('page', 1.0), ('page', '1'), ('page', 0), ('page', 4),
])
def test_invalid_draft_fields_reject_the_whole_edit_after_valid_cas(note_case, field, bad):
    _, nid = note_case
    baseline = read_note(nid)
    changes = {'content': 'Must not partially save', field: bad}
    before = database_snapshot()
    response = raw_edit(nid, changes, baseline)
    assert response.status_code == 400
    assert database_snapshot() == before


def test_a_history_write_failure_rolls_back_the_note_update_as_well(note_case):
    _, nid = note_case
    baseline = read_note(nid)
    before = database_snapshot()
    with patch.object(features, 'record', side_effect=OSError('Synthetic history disk failure')):
        with pytest.raises(OSError, match='Synthetic history disk failure'):
            raw_edit(nid, {'content': 'Must roll back', 'tags': ['failed-write']}, baseline)
    assert database_snapshot() == before
