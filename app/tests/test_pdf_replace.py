"""PD-REF-003 / HOF-20261120-006: replacing the PDF of a paper that already has one.

Every test runs on its own temporary data directory (tmp_path); nothing touches app/data."""
import hashlib
import io
import json
import sqlite3
import uuid
import zipfile
from pathlib import Path

import pymupdf
import pytest
from fastapi.testclient import TestClient

from backend.context import AppContext
from backend.library import pdf_import

APP = Path(__file__).resolve().parents[1]


def make_pdf(pages, marker):
    doc = pymupdf.open()
    for i in range(pages):
        page = doc.new_page()
        page.insert_text((50, 70), f'{marker} page {i + 1} {uuid.uuid4().hex}')
        page.insert_text((50, 110), 'Evidence sentence for anchored notes.')
    doc.set_metadata({'title': marker + ' title'})
    raw = doc.tobytes()
    doc.close()
    return raw


def open_app(path):
    from backend.app import create_app  # not at import time: importing backend.app binds its default data directory
    ctx = AppContext(APP, path)
    return ctx, TestClient(create_app(ctx), raise_server_exceptions=False)


@pytest.fixture
def env(tmp_path):
    ctx, client = open_app(tmp_path / 'data')
    with client:
        yield ctx, client


def upload(client, raw, name='paper.pdf'):
    response = client.post('/api/import', files={'file': (name, raw, 'application/pdf')})
    assert response.status_code == 200, response.text
    return response.json()['paper']


def replace(client, pid, raw, name='new.pdf'):
    return client.post(f'/api/papers/{pid}/pdf', files={'file': (name, raw, 'application/pdf')})


def note(client, body):
    response = client.post('/api/notes', json={'creation_token': uuid.uuid4().hex, **body})
    assert response.status_code == 200, response.text
    return response.json()['id']


def notes(client, pid):
    return {n['id']: n for n in client.get('/api/notes', params={'paper_id': pid}).json()}


def state(ctx, pid):
    """Everything a failed replacement must leave unchanged."""
    with ctx.connect() as c:
        paper = dict(c.execute('SELECT * FROM papers WHERE id=?', (pid,)).fetchone())
        return {'paper': paper, 'file': (ctx.files / paper['filename']).read_bytes(),
                'pages': [tuple(r) for r in c.execute('SELECT page,text FROM page_text WHERE paper_id=? ORDER BY page', (pid,))],
                'notes': [dict(r) for r in c.execute('SELECT * FROM notes WHERE paper_id=? ORDER BY id', (pid,))],
                'history': [dict(r) for r in c.execute('SELECT * FROM note_history WHERE paper_id=? ORDER BY seq', (pid,))],
                'figures': [dict(r) for r in c.execute('SELECT * FROM figure_regions WHERE paper_id=? ORDER BY id', (pid,))]}


def leftovers(ctx, pid):
    temps = [p.name for p in ctx.files.iterdir() if p.name.startswith(('.replacing-', '.restoring-'))]
    folder = ctx.data / 'replaced-pdfs' / pid
    return temps, sorted(p.name for p in folder.iterdir()) if folder.is_dir() else []


@pytest.fixture
def library(env):
    """One paper with folder, tag, attachment, anchored and free notes, a saved position and a figure region."""
    ctx, client = env
    old = make_pdf(3, 'Original')
    paper = upload(client, old)
    pid = paper['id']
    folder = client.post('/api/folders', json={'name': 'Kept folder'}).json()['id']
    assert client.post('/api/papers/bulk-update', json={'ids': [pid], 'values': {'folder_ids': [folder], 'add_tags': ['kept-tag']}}).status_code == 200
    assert client.post(f'/api/papers/{pid}/attachments', files={'file': ('data.csv', b'a,b\n1,2\n', 'text/csv')}).status_code == 200
    ids = {
        'highlight': note(client, {'paper_id': pid, 'kind': 'highlight', 'page': 2, 'quote': 'Evidence sentence', 'rects': [[.1, .1, .3, .02]], 'content': 'my thought', 'pdf_sha256': paper['sha256']}),
        'page_summary': note(client, {'paper_id': pid, 'kind': 'summary', 'page': 3, 'content': 'about page 3'}),
        'free_summary': note(client, {'paper_id': pid, 'kind': 'summary', 'page': 0, 'content': 'no page'}),
    }
    saved = client.post(f'/api/papers/{pid}/reading-position', json={'page': 3, 'read_offset': .5, 'interaction': 'scroll', 'pdf_sha256': paper['sha256']})
    assert saved.status_code == 200, saved.text
    figure = client.post(f'/api/papers/{pid}/figures', json={'page': 1, 'rect': [.1, .1, .3, .3], 'kind': 'image', 'caption': 'Fig 1', 'pdf_sha256': paper['sha256']})
    assert figure.status_code == 200, figure.text
    return ctx, client, paper, old, folder, ids


def test_replace_keeps_the_paper_and_marks_old_anchors(library):
    ctx, client, paper, old, folder, ids = library
    pid = paper['id']
    # An edit before the replacement leaves an undo step holding the pre-replacement anchor.
    edited = client.patch('/api/notes/' + ids['highlight'], json={'content': 'edited thought', 'expected_fields': {'content': 'my thought'}})
    assert edited.status_code == 200, edited.text
    new = make_pdf(2, 'Replacement')
    response = replace(client, pid, new)
    assert response.status_code == 200, response.text
    result = response.json()
    assert result['replaced'] is True and result['same_file'] is False and result['old_file_notes'] == 2 and result['retired_figure_regions'] == 1
    new_sha = hashlib.sha256(new).hexdigest()
    current = client.get(f'/api/papers/{pid}').json()
    assert current['id'] == pid and current['title'] == paper['title'] and current['sha256'] == new_sha and current['pages'] == 2
    assert current['folder_ids'] == [folder] and current['tags'] == ['kept-tag']
    assert current['page'] == 1 and current['read_offset'] == 0 and current['read_position_known'] == 0
    assert current['read_position_evidence'] == 'pdf_replaced' and current['opening_position']['initial_page'] == 1
    assert client.get(f'/api/papers/{pid}/pdf').content == new
    assert [a['name'] for a in client.get(f'/api/papers/{pid}/attachments').json()] == ['data.csv']
    with ctx.connect() as c:
        texts = [r['text'] for r in c.execute('SELECT text FROM page_text WHERE paper_id=? ORDER BY page', (pid,))]
        assert len(texts) == 2 and all('Replacement' in t for t in texts)
        assert not c.execute('SELECT 1 FROM figure_regions WHERE paper_id=?', (pid,)).fetchone()
    listed = notes(client, pid)
    assert listed[ids['highlight']]['old_file_anchor'] is True and listed[ids['highlight']]['content'] == 'edited thought'
    assert listed[ids['highlight']]['quote'] == 'Evidence sentence' and listed[ids['highlight']]['rects'] == [[.1, .1, .3, .02]]
    assert listed[ids['page_summary']]['old_file_anchor'] is True and listed[ids['page_summary']]['page'] == 3
    assert listed[ids['free_summary']]['old_file_anchor'] is False
    fresh = note(client, {'paper_id': pid, 'kind': 'highlight', 'page': 1, 'quote': 'Evidence', 'rects': [[.1, .2, .3, .02]], 'pdf_sha256': new_sha})
    assert notes(client, pid)[fresh]['old_file_anchor'] is False
    # Undo the new note, then the pre-replacement edit: the restored highlight is still an old-file anchor.
    for _ in range(2):
        assert client.post(f'/api/papers/{pid}/history/undo', json={}).status_code == 200
    restored = notes(client, pid)[ids['highlight']]
    assert restored['content'] == 'my thought' and restored['old_file_anchor'] is True
    # Editing the content of an old note on page 3 of a 2-page PDF keeps working (the page is resent unchanged).
    kept = client.patch('/api/notes/' + ids['page_summary'], json={'content': 'still here', 'page': 3, 'expected_fields': {'content': 'about page 3', 'page': 3}})
    assert kept.status_code == 200, kept.text
    # Choosing a page of the new PDF makes the free note current again.
    moved = client.patch('/api/notes/' + ids['page_summary'], json={'page': 1, 'expected_fields': {'page': 3}})
    assert moved.status_code == 200, moved.text
    assert notes(client, pid)[ids['page_summary']]['old_file_anchor'] is False
    # The annotated PDF never writes an old anchor onto the new file.
    report = client.get(f'/api/papers/{pid}/export/pdf/report').json()
    assert any(item['id'] == ids['highlight'] and item['reasons'][0]['code'] == 'old_file' for item in report['skipped'])
    # Local backup: the old PDF and a JSON snapshot of its anchors.
    backup = ctx.data / result['backup']
    assert backup.parent == ctx.data / 'replaced-pdfs' / pid
    assert (backup / 'previous.pdf').read_bytes() == old
    snapshot = json.loads((backup / 'anchors.json').read_text())
    assert snapshot['previous']['sha256'] == paper['sha256'] and snapshot['replacement']['sha256'] == new_sha
    assert snapshot['reading_position']['page'] == 3 and snapshot['reading_position']['read_offset'] == .5
    assert {n['id'] for n in snapshot['notes']} == {ids['highlight'], ids['page_summary']}
    assert [f['caption'] for f in snapshot['figure_regions']] == ['Fig 1']
    assert leftovers(ctx, pid)[0] == []


def test_replacing_back_to_the_old_bytes_makes_its_anchors_current_again(library):
    ctx, client, paper, old, _, ids = library
    pid = paper['id']
    assert replace(client, pid, make_pdf(2, 'Other')).status_code == 200
    assert replace(client, pid, old).status_code == 200
    assert notes(client, pid)[ids['highlight']]['old_file_anchor'] is False
    assert len(leftovers(ctx, pid)[1]) == 2


@pytest.mark.parametrize('case', ['corrupt', 'oversize', 'too_many_pages', 'encrypted'])
def test_invalid_files_change_nothing(library, monkeypatch, case):
    ctx, client, paper, *_ = library
    pid = paper['id']
    before = state(ctx, pid)
    raw = make_pdf(2, 'Bad')
    if case == 'corrupt':
        raw = b'%PDF-1.7\nthis is not a pdf'
    elif case == 'oversize':
        monkeypatch.setattr(pdf_import, 'MAX_BYTES', 100)
    elif case == 'too_many_pages':
        monkeypatch.setattr(pdf_import, 'MAX_PAGES', 1)
    else:
        doc = pymupdf.open(stream=raw, filetype='pdf')
        raw = doc.tobytes(encryption=pymupdf.PDF_ENCRYPT_AES_256, owner_pw='o', user_pw='u')
        doc.close()
    response = replace(client, pid, raw)
    assert response.status_code == (413 if case == 'oversize' else 400), response.text
    assert response.json()['detail']
    assert state(ctx, pid) == before and leftovers(ctx, pid) == ([], [])


@pytest.mark.parametrize('failure', ['move', 'database', 'after_move'])
def test_write_failures_keep_the_old_pdf_and_rows(library, monkeypatch, failure):
    ctx, client, paper, *_ = library
    pid = paper['id']
    before = state(ctx, pid)
    if failure == 'move':
        def broken(*args):
            raise OSError('disk full')
        monkeypatch.setattr(pdf_import.os, 'replace', broken)
    elif failure == 'database':
        def broken(*args):
            raise sqlite3.OperationalError('disk I/O error')
        monkeypatch.setattr(pdf_import.notes_service, 'mark_old_file_anchors', broken)
    else:
        # The new file is already in place when the last step fails: the old file must come back.
        def broken(path):
            if Path(path) == ctx.files:
                raise OSError('interrupted')
        monkeypatch.setattr(pdf_import, '_sync_directory', broken)
    response = replace(client, pid, make_pdf(2, 'Never'))
    assert response.status_code == 500, response.text
    assert '原 PDF' in response.json()['detail']
    assert state(ctx, pid) == before and leftovers(ctx, pid) == ([], [])


def test_same_file_and_another_papers_file(library):
    ctx, client, paper, old, *_ = library
    pid = paper['id']
    before = state(ctx, pid)
    same = replace(client, pid, old)
    assert same.status_code == 200 and same.json()['replaced'] is False and same.json()['same_file'] is True
    assert state(ctx, pid) == before
    other_raw = make_pdf(1, 'Second paper')
    other = upload(client, other_raw)
    other_before = state(ctx, other['id'])
    duplicate = replace(client, pid, other_raw)
    assert duplicate.status_code == 409 and other['title'] in duplicate.json()['detail']
    assert state(ctx, pid) == before and state(ctx, other['id']) == other_before and leftovers(ctx, pid) == ([], [])


def test_paper_without_pdf_is_refused(env):
    ctx, client = env
    record = client.post('/api/metadata', json={'title': 'Metadata only'})
    assert record.status_code == 200, record.text
    pid = record.json()['paper']['id']
    response = replace(client, pid, make_pdf(1, 'Attach'))
    assert response.status_code == 409 and '添加 PDF' in response.json()['detail']
    assert client.post(f'/api/papers/{pid}/pdf', files={'file': ('x.pdf', b'x', 'application/pdf')}).status_code == 409
    assert not client.get(f'/api/papers/{pid}').json()['filename']
    assert replace(client, uuid.uuid4().hex, make_pdf(1, 'Missing')).status_code == 404


def test_a_reader_of_the_replaced_pdf_cannot_write(library):
    ctx, client, paper, *_ = library
    pid, old_sha = paper['id'], paper['sha256']
    new = make_pdf(2, 'Current')
    new_sha = hashlib.sha256(new).hexdigest()
    assert replace(client, pid, new).status_code == 200
    position = lambda sha: client.post(f'/api/papers/{pid}/reading-position', json={'page': 2, 'read_offset': .1, 'interaction': 'scroll', **({'pdf_sha256': sha} if sha is not None else {})})
    assert position(old_sha).status_code == 409
    assert position(None).status_code == 409
    assert client.get(f'/api/papers/{pid}').json()['page'] == 1
    assert position(new_sha).status_code == 200
    anchored = {'paper_id': pid, 'kind': 'highlight', 'page': 1, 'quote': 'Evidence', 'rects': [[.1, .1, .2, .02]]}
    stale = client.post('/api/notes', json={**anchored, 'creation_token': uuid.uuid4().hex, 'pdf_sha256': old_sha})
    assert stale.status_code == 409 and '替换' in stale.json()['detail']
    assert note(client, {**anchored, 'pdf_sha256': new_sha})
    assert note(client, anchored)  # entries that take the source from the server (MCP, history) send no PDF version
    figure = {'page': 1, 'rect': [.2, .2, .2, .2], 'kind': 'image'}
    assert client.post(f'/api/papers/{pid}/figures', json={**figure, 'pdf_sha256': old_sha}).status_code == 409
    assert client.post(f'/api/papers/{pid}/figures', json={**figure, 'pdf_sha256': new_sha}).status_code == 200


def test_backup_zip_carries_replaced_pdfs_and_restore_never_overwrites(library, tmp_path):
    ctx, client, paper, old, _, ids = library
    pid = paper['id']
    result = replace(client, pid, make_pdf(2, 'Backed up')).json()
    archive = client.get('/api/backup')
    assert archive.status_code == 200
    with zipfile.ZipFile(io.BytesIO(archive.content)) as z:
        names = set(z.namelist())
    assert result['backup'] + '/previous.pdf' in names and result['backup'] + '/anchors.json' in names
    other_ctx, other = open_app(tmp_path / 'restored')
    with other:
        restored = other.post('/api/restore', files={'file': ('backup.zip', archive.content, 'application/zip')})
        assert restored.status_code == 200, restored.text
        target = other_ctx.data / result['backup']
        assert (target / 'previous.pdf').read_bytes() == old
        assert notes(other, pid)[ids['highlight']]['old_file_anchor'] is True
        assert notes(other, pid)[ids['free_summary']]['old_file_anchor'] is False
        # A second restore keeps what is already there.
        (target / 'anchors.json').write_text('{"local": true}')
        assert other.post('/api/restore', files={'file': ('backup.zip', archive.content, 'application/zip')}).status_code == 200
        assert json.loads((target / 'anchors.json').read_text()) == {'local': True}


def test_restore_ignores_unexpected_replaced_paths(env):
    from backend.settings import restore as restore_library
    assert restore_library.replaced_entry('replaced-pdfs/' + 'a' * 32 + '/20261120T000000Z-abc-123456/previous.pdf')
    for name in ('replaced-pdfs/../library.sqlite3', 'replaced-pdfs/' + 'a' * 32 + '/../x/previous.pdf',
                 'replaced-pdfs/' + 'a' * 32 + '/f/run.sh', 'replaced-pdfs/' + 'a' * 31 + '/f/previous.pdf'):
        assert not restore_library.replaced_entry(name)
