"""Synthetic PD-REF-004/B28/B09 metadata and atomic reorder contracts."""
import hashlib
from urllib.parse import quote
import uuid

import pymupdf
import pytest
from test_workflows import client, connect
from test_reader_details import paper, clean_added_records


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
    assert client.post('/api/restore', files={'file': ('backup.zip', backup)}).status_code == 200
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


def test_version_unlink_preserves_records_content_and_remaining_group(paper):
    def independent_pdf(title):
        doc = pymupdf.open()
        doc.new_page().insert_text((30, 40), title + uuid.uuid4().hex)
        raw = doc.tobytes(); doc.close()
        result = client.post('/api/import', files={'file': (title + '.pdf', raw, 'application/pdf')})
        assert result.status_code == 200, result.text
        return result.json()['paper']
    other, third = independent_pdf('second'), independent_pdf('third')
    assert client.post('/api/papers/' + paper['id'] + '/versions', json={'other_id': other['id']}).status_code == 200
    assert client.post('/api/papers/' + paper['id'] + '/versions', json={'other_id': third['id']}).status_code == 200
    with connect() as c:
        before = {r['id']: dict(r) for r in c.execute('SELECT * FROM papers WHERE id IN (?,?,?)', (paper['id'], other['id'], third['id']))}
    pdf_hashes = {pid: hashlib.sha256(client.get('/api/papers/' + pid + '/pdf').content).hexdigest() for pid in before}
    nid = note(paper)
    result = client.request('DELETE', '/api/papers/' + paper['id'] + '/versions/' + other['id'], json={'expected_group': paper['id']})
    assert result.status_code == 200, result.text
    assert {p['id'] for p in result.json()} == {paper['id'], third['id']}
    with connect() as c:
        after = {r['id']: dict(r) for r in c.execute('SELECT * FROM papers WHERE id IN (?,?,?)', (paper['id'], other['id'], third['id']))}
    for pid in before:
        assert {k: v for k, v in before[pid].items() if k != 'version_group'} == {k: v for k, v in after[pid].items() if k != 'version_group'}
        assert hashlib.sha256(client.get('/api/papers/' + pid + '/pdf').content).hexdigest() == pdf_hashes[pid]
    assert after[other['id']]['version_group'] == ''
    assert [n['id'] for n in client.get('/api/notes', params={'paper_id': paper['id']}).json()] == [nid]
    assert client.request('DELETE', '/api/papers/' + paper['id'] + '/versions/' + other['id'], json={'expected_group': paper['id']}).status_code == 409
    assert client.request('DELETE', '/api/papers/' + paper['id'] + '/versions/' + third['id'], json={'expected_group': paper['id']}).status_code == 200
    with connect() as c:
        assert all(r[0] == '' for r in c.execute('SELECT version_group FROM papers WHERE id IN (?,?,?)', (paper['id'], other['id'], third['id'])))
