"""Synthetic PD-REF-004/B28/B09 metadata and atomic reorder contracts."""
import hashlib
from urllib.parse import quote
import uuid

import pymupdf
import pytest
from test_core_api import client, connect
from test_reader_details import paper, clean_added_records
from api_contract_helpers import restore_backup


def note(paper, **values):
    result = client.post('/api/notes', json={'paper_id': paper['id'], 'page': 1, 'kind': 'summary',
        'content': 'Free note', 'creation_token': uuid.uuid4().hex, **values})
    assert result.status_code == 200, result.text
    return result.json()['id']


def history_rows(paper):
    with connect() as c:
        return [tuple(row) for row in c.execute('SELECT * FROM note_history WHERE paper_id=? ORDER BY seq', (paper['id'],))]


def test_rename_retains_attachment_identity_bytes_ownership_and_added_time(paper):
    content = b'Synthetic attachment bytes\x00\xff'
    aid = client.post('/api/papers/' + paper['id'] + '/attachments', files={'file': ('before.bin', content)}).json()['id']
    with connect() as c:
        before = dict(c.execute('SELECT * FROM attachments WHERE id=?', (aid,)).fetchone())
    response = client.patch('/api/attachments/' + aid, json={'name': '  新名称.bin  ', 'expected_name': 'before.bin'})
    assert response.status_code == 200, response.text
    assert response.json()['name'] == '新名称.bin'
    with connect() as c:
        after = dict(c.execute('SELECT * FROM attachments WHERE id=?', (aid,)).fetchone())
    assert {k: v for k, v in before.items() if k != 'name'} == {k: v for k, v in after.items() if k != 'name'}
    downloaded = client.get('/api/attachments/' + aid)
    assert downloaded.content == content
    assert quote('新名称.bin', safe='') in downloaded.headers['content-disposition']
    assert hashlib.sha256(downloaded.content).digest() == hashlib.sha256(content).digest()
    backup = client.get('/api/backup').content
    client.delete('/api/papers/' + paper['id'])
    assert restore_backup(client, backup, 'backup.zip').status_code == 200
    assert client.get('/api/papers/' + paper['id'] + '/attachments').json()[0]['name'] == '新名称.bin'
    assert client.get('/api/attachments/' + aid).content == content


@pytest.mark.parametrize('name', ['', '  ', '../file', 'a/b', 'a\\b', 'bad\x00name', 'bad\nname', 'x' * 201])
def test_bad_attachment_name_does_not_modify_old_name(paper, name):
    aid = client.post('/api/papers/' + paper['id'] + '/attachments', files={'file': ('old.txt', b'bytes')}).json()['id']
    assert client.patch('/api/attachments/' + aid, json={'name': name, 'expected_name': 'old.txt'}).status_code == 400
    assert client.get('/api/papers/' + paper['id'] + '/attachments').json()[0]['name'] == 'old.txt'


def test_attachment_same_names_do_not_overwrite_and_sort_is_stable(paper):
    a = client.post('/api/papers/' + paper['id'] + '/attachments', files={'file': ('same.txt', b'a')}).json()['id']
    b = client.post('/api/papers/' + paper['id'] + '/attachments', files={'file': ('other.txt', b'b')}).json()['id']
    c_id = client.post('/api/papers/' + paper['id'] + '/attachments', files={'file': ('new.txt', b'c')}).json()['id']
    with connect() as c:
        c.execute('UPDATE attachments SET created=5 WHERE id IN (?,?)', (a, b))
        c.execute('UPDATE attachments SET created=6 WHERE id=?', (c_id,))
    assert client.patch('/api/attachments/' + b, json={'name': 'same.txt', 'expected_name': 'other.txt'}).json()['duplicate_name'] is True
    assert client.get('/api/attachments/' + a).content == b'a'
    assert client.get('/api/attachments/' + b).content == b'b'
    rows = client.get('/api/papers/' + paper['id'] + '/attachments').json()
    assert [r['id'] for r in rows] == [c_id] + sorted([a, b])
    assert client.patch('/api/attachments/' + b, json={'name': 'stale.txt', 'expected_name': 'other.txt'}).status_code == 409
    client.delete('/api/attachments/' + b)
    assert client.patch('/api/attachments/' + b, json={'name': 'stale.txt', 'expected_name': 'same.txt'}).status_code == 404


def test_free_note_cross_page_move_and_sort_have_one_undo_record(paper):
    a = note(paper, page=1)
    b = note(paper, page=2, content='target')
    before = history_rows(paper)
    result = client.post('/api/papers/' + paper['id'] + '/reorder', json={'ids': [b, a], 'target_page': 2, 'moving_id': a})
    assert result.status_code == 200, result.text
    with connect() as c:
        moved = dict(c.execute('SELECT * FROM notes WHERE id=?', (a,)).fetchone())
        assert moved['page'] == 2 and moved['sort_order'] == 2
    assert len(history_rows(paper)) == len(before) + 1
    assert client.post('/api/papers/' + paper['id'] + '/history/undo', json={}).status_code == 200
    with connect() as c:
        assert c.execute('SELECT page FROM notes WHERE id=?', (a,)).fetchone()[0] == 1


@pytest.mark.parametrize('source', [
    {'quote': 'Anchored quote'}, {'rects': [[.1, .1, .2, .03]]},
    {'segments': [{'page': 1, 'quote': 'A', 'rects': []}]},
    {'kind': 'drawing', 'geometry': {'type': 'rect', 'points': [[.1, .1], [.2, .2]]}},
])
def test_anchored_note_cannot_cross_page_and_failure_has_zero_history(paper, source):
    a = note(paper, **source)
    before = history_rows(paper)
    result = client.post('/api/papers/' + paper['id'] + '/reorder', json={'ids': [a], 'target_page': 2, 'moving_id': a})
    assert result.status_code == 400
    assert history_rows(paper) == before
    with connect() as c:
        assert c.execute('SELECT page FROM notes WHERE id=?', (a,)).fetchone()[0] == 1


def test_free_note_can_move_to_empty_page_and_reject_mixed_target_list(paper):
    a, b = note(paper), note(paper, content='other')
    before = history_rows(paper)
    assert client.post('/api/papers/' + paper['id'] + '/reorder', json={'ids': [a, b], 'target_page': 3, 'moving_id': a}).status_code == 400
    assert history_rows(paper) == before
    assert client.post('/api/papers/' + paper['id'] + '/reorder', json={'ids': [a], 'target_page': 3, 'moving_id': a}).status_code == 200


def test_retired_version_endpoints_leave_existing_records_and_notes_untouched(paper):
    doc = pymupdf.open()
    doc.new_page().insert_text((30, 40), 'Independent ' + uuid.uuid4().hex)
    raw = doc.tobytes(); doc.close()
    other = client.post('/api/import', files={'file': ('other.pdf', raw, 'application/pdf')}).json()['paper']
    nid = note(paper)
    with connect() as c:
        c.execute('UPDATE papers SET version_group=? WHERE id IN (?,?)', ('legacy-group', paper['id'], other['id']))
    for method, path, kwargs in [
        ('get', f"/api/papers/{paper['id']}/versions", {}),
        ('post', f"/api/papers/{paper['id']}/versions", {'json': {'other_id': other['id']}}),
        ('request', f"/api/papers/{paper['id']}/versions/{other['id']}", {'method': 'DELETE', 'json': {'expected_group': 'legacy-group'}}),
    ]:
        response = client.request(kwargs.pop('method', method.upper()), path, **kwargs)
        assert response.status_code in (404, 405)
    with connect() as c:
        assert [r[0] for r in c.execute('SELECT version_group FROM papers WHERE id IN (?,?)', (paper['id'], other['id']))] == ['legacy-group', 'legacy-group']
    assert [n['id'] for n in client.get('/api/notes', params={'paper_id': paper['id']}).json()] == [nid]
    assert client.get('/api/papers/' + other['id'] + '/pdf').content == raw
