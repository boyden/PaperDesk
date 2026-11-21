"""PD-REF-003 / HOF-20261120-006, HOF-20261120-016 r2: replacing the PDF of a paper that already has one keeps no copy
of the old file; PD-LIB-013: deleting a paper also deletes only its own old-PDF backups made before that rule;
PD-REF-003 翻译历史与旧来源: translation history of a replaced PDF is marked as the old file.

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
from backend.library import pdf_import, records
from backend.translation import service as translation_service

APP = Path(__file__).resolve().parents[2]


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
    """Temporary files in the PDF directory and anything under replaced-pdfs/ (a successful replace adds neither)."""
    temps = [p.name for p in ctx.files.iterdir() if p.name.startswith('.')]
    root = ctx.data / 'replaced-pdfs'
    return temps, sorted(str(p.relative_to(root)) for p in root.rglob('*')) if root.exists() else []


def legacy_backup(ctx, pid, name='20261120T000000Z-abc-123456', raw=b'%PDF-1.4 old'):
    """An old-PDF backup as replacements made it before HOF-20261120-016 r2."""
    folder = ctx.data / 'replaced-pdfs' / pid / name
    folder.mkdir(parents=True)
    (folder / 'previous.pdf').write_bytes(raw)
    (folder / 'anchors.json').write_text('{"kind": "replaced_pdf"}')
    return folder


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
    # No copy of the old PDF is kept: no replaced-pdfs folder, no temporary file, no backup in the answer.
    assert 'backup' not in result
    assert leftovers(ctx, pid) == ([], [])
    assert not (ctx.data / 'replaced-pdfs').exists()
    assert sorted(p.name for p in ctx.files.iterdir()) == [paper['filename']]


def test_replacing_back_to_the_old_bytes_makes_its_anchors_current_again(library):
    ctx, client, paper, old, _, ids = library
    pid = paper['id']
    assert replace(client, pid, make_pdf(2, 'Other')).status_code == 200
    assert replace(client, pid, old).status_code == 200
    assert notes(client, pid)[ids['highlight']]['old_file_anchor'] is False
    assert leftovers(ctx, pid) == ([], [])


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


def test_backup_zip_carries_existing_replaced_pdfs_and_restore_never_overwrites(library, tmp_path):
    """Backups made before HOF-20261120-016 r2 stay in backup ZIPs and restores; replacing adds none."""
    ctx, client, paper, old, _, ids = library
    pid = paper['id']
    legacy = legacy_backup(ctx, pid, raw=old)
    entry = legacy.relative_to(ctx.data).as_posix()
    assert replace(client, pid, make_pdf(2, 'Backed up')).status_code == 200
    assert leftovers(ctx, pid)[1] == sorted([pid, pid + '/' + legacy.name, pid + '/' + legacy.name + '/anchors.json', pid + '/' + legacy.name + '/previous.pdf'])
    archive = client.get('/api/backup')
    assert archive.status_code == 200
    with zipfile.ZipFile(io.BytesIO(archive.content)) as z:
        names = set(z.namelist())
    assert entry + '/previous.pdf' in names and entry + '/anchors.json' in names
    other_ctx, other = open_app(tmp_path / 'restored')
    with other:
        restored = other.post('/api/restore', files={'file': ('backup.zip', archive.content, 'application/zip')})
        assert restored.status_code == 200, restored.text
        target = other_ctx.data / entry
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


# Interruption and recovery (PD-REF-003 中断恢复) -----------------------------------------------------------------

def test_failed_restore_after_the_move_is_finished_at_the_next_start(library, monkeypatch, tmp_path):
    ctx, client, paper, old, *_ = library
    pid = paper['id']
    before = state(ctx, pid)
    real_replace = pdf_import.os.replace

    def sync(path):
        if Path(path) == ctx.files:
            raise OSError('interrupted')

    def replace_once(src, dst):
        if Path(src).name.startswith(pdf_import.PREVIOUS):
            raise OSError('cannot move back')
        return real_replace(src, dst)
    monkeypatch.setattr(pdf_import, '_sync_directory', sync)
    monkeypatch.setattr(pdf_import.os, 'replace', replace_once)
    response = replace(client, pid, make_pdf(2, 'Half done'))
    assert response.status_code == 500 and '重启' in response.json()['detail']
    monkeypatch.undo()
    # The database was rolled back; the held old file is still there and the next start puts it back.
    restarted = AppContext(APP, ctx.data)
    restarted.initialize()
    assert state(ctx, pid) == before and leftovers(ctx, pid) == ([], [])


@pytest.mark.parametrize('moment', ['before_move', 'after_move', 'after_commit'])
def test_a_crash_at_any_step_is_settled_at_the_next_start(library, moment):
    """Simulates the files a killed process leaves behind; the database is whatever the crash left committed."""
    ctx, client, paper, old, *_ = library
    pid = paper['id']
    target = ctx.files / paper['filename']
    new = make_pdf(2, 'Crash')
    token = uuid.uuid4().hex
    held = ctx.files / (pdf_import.PREVIOUS + pid + '-' + token + '.pdf')
    held.write_bytes(old)
    if moment == 'before_move':
        (ctx.files / (pdf_import.REPLACING + pid + '-' + token + '.pdf')).write_bytes(new)
    else:
        target.write_bytes(new)
    if moment == 'after_commit':
        with ctx.connect() as c:
            c.execute('UPDATE papers SET sha256=? WHERE id=?', (hashlib.sha256(new).hexdigest(), pid))
    restarted = AppContext(APP, ctx.data)
    restarted.initialize()
    assert target.read_bytes() == (new if moment == 'after_commit' else old)
    assert leftovers(ctx, pid) == ([], [])


# Deleting a paper and its old backups (PD-LIB-013) ---------------------------------------------------------------

def test_delete_removes_only_that_papers_old_backups(library, tmp_path):
    ctx, client, paper, old, folder, ids = library
    pid = paper['id']
    other = upload(client, make_pdf(1, 'Other paper'))
    mine = legacy_backup(ctx, pid)
    legacy_backup(ctx, pid, name='20261121T000000Z-def-654321')
    theirs = legacy_backup(ctx, other['id'])
    original = tmp_path / 'my-import.pdf'
    original.write_bytes(old)
    exported = tmp_path / 'paperdesk-backup.zip'
    exported.write_bytes(client.get('/api/backup').content)
    assert client.get(f'/api/papers/{pid}/replaced-pdfs').json() == {'count': 2}
    assert client.get(f"/api/papers/{other['id']}/replaced-pdfs").json() == {'count': 1}
    # Removing from a folder, a failed delete and deleting another paper leave the backups alone.
    assert client.patch(f'/api/papers/{pid}', json={'folder_ids': [], 'expected_fields': {'folder_ids': [folder]}}).status_code == 200
    assert client.delete('/api/papers/' + uuid.uuid4().hex).status_code == 404
    assert mine.is_dir()
    third = upload(client, make_pdf(1, 'Third paper'))
    assert client.delete('/api/papers/' + third['id']).json() == {'ok': True}
    assert mine.is_dir() and theirs.is_dir()
    # Deleting the paper removes replaced-pdfs/<its id>/ only.
    assert client.delete('/api/papers/' + pid).json() == {'ok': True}
    assert not (ctx.data / 'replaced-pdfs' / pid).exists()
    assert theirs.is_dir() and (theirs / 'previous.pdf').is_file()
    assert original.read_bytes() == old and exported.stat().st_size > 0
    assert client.get(f'/api/papers/{pid}').status_code == 404
    assert client.get(f"/api/papers/{other['id']}/replaced-pdfs").json() == {'count': 1}


def test_paper_without_backups_reports_zero_and_deletes_normally(library):
    ctx, client, paper, *_ = library
    assert client.get(f"/api/papers/{paper['id']}/replaced-pdfs").json() == {'count': 0}
    assert client.delete('/api/papers/' + paper['id']).json() == {'ok': True}
    assert client.get(f"/api/papers/{paper['id']}/replaced-pdfs").status_code == 404


def test_backup_cleanup_failure_is_reported_and_can_be_retried(library, monkeypatch):
    ctx, client, paper, *_ = library
    pid = paper['id']
    backup = legacy_backup(ctx, pid)
    # A paper still in the library keeps its backups: the cleanup route refuses it.
    assert client.delete(f'/api/papers/{pid}/replaced-pdfs').status_code == 409 and backup.is_dir()

    def broken(path, *args, **kwargs):
        raise PermissionError('read-only')
    monkeypatch.setattr(records.shutil, 'rmtree', broken)
    answer = client.delete('/api/papers/' + pid)
    assert answer.status_code == 200
    body = answer.json()
    assert body['ok'] is False and body['deleted'] is True and body['cleanup_failed'] == 'replaced_pdfs'
    assert '旧 PDF 备份未能删除' in body['detail'] and 'PermissionError' in body['detail']
    assert client.get(f'/api/papers/{pid}').status_code == 404 and backup.is_dir()
    retry = client.delete(f'/api/papers/{pid}/replaced-pdfs')
    assert retry.status_code == 500 and '仍未能删除' in retry.json()['detail']
    monkeypatch.undo()
    assert client.delete(f'/api/papers/{pid}/replaced-pdfs').json() == {'ok': True, 'removed': True}
    assert not (ctx.data / 'replaced-pdfs' / pid).exists()
    assert client.delete(f'/api/papers/{pid}/replaced-pdfs').json() == {'ok': True, 'removed': False}
    assert client.delete('/api/papers/../replaced-pdfs').status_code in (400, 404, 405)
    assert client.delete('/api/papers/NOT-AN-ID/replaced-pdfs').status_code == 400


def test_a_symbolic_link_in_place_of_the_backup_folder_is_never_followed(library, tmp_path):
    ctx, client, paper, *_ = library
    outside = tmp_path / 'outside'
    outside.mkdir()
    (outside / 'keep.pdf').write_bytes(b'keep')
    (ctx.data / 'replaced-pdfs').mkdir()
    (ctx.data / 'replaced-pdfs' / paper['id']).symlink_to(outside, target_is_directory=True)
    assert client.get(f"/api/papers/{paper['id']}/replaced-pdfs").json() == {'count': 0}
    assert client.delete('/api/papers/' + paper['id']).json() == {'ok': True}
    assert (outside / 'keep.pdf').read_bytes() == b'keep'
    assert not (ctx.data / 'replaced-pdfs' / paper['id']).exists()


# Translation history of a replaced PDF (PD-REF-003 翻译历史与旧来源) -----------------------------------------------

def history_row(ctx, pid, page, original, mode='translate_selection'):
    batch, rid = uuid.uuid4().hex, uuid.uuid4().hex
    with ctx.connect() as c:
        translation_service.save_translation(c, pid, page, original, '译文 ' + original, 'microsoft', batch, target='zh',
                                             source_quote=original, source_page=page, mode=mode, source_pages=[page],
                                             source_segments=[{'page': page, 'quote': original, 'rects': [[.1, .2, .3, .02]]}], result_id=rid)
    return batch, rid


def test_a_note_saved_from_old_translation_history_is_marked_old_file(library):
    ctx, client, paper, old, *_ = library
    pid = paper['id']
    before = history_row(ctx, pid, 3, 'Evidence sentence')          # page 3 of the 3-page old PDF
    saved_before = history_row(ctx, pid, 2, 'Saved before replace')
    early = client.post('/api/notes', json={'paper_id': pid, 'task_token': saved_before[0], 'history_result_id': saved_before[1], 'kind': 'excerpt', 'content': 'early'})
    assert early.status_code == 200, early.text
    new = make_pdf(2, 'Replacement')
    assert replace(client, pid, new).status_code == 200
    after = history_row(ctx, pid, 1, 'New file sentence')
    history = {r['id']: r for r in client.get(f'/api/papers/{pid}/translations').json()}
    assert history[before[1]]['old_file'] is True and history[before[1]]['page'] == 3 and history[before[1]]['source_pages'] == [3]
    assert history[after[1]]['old_file'] is False
    # Saved after the replacement: content and the old page kept, marked as the old file (no jump into the new PDF).
    response = client.post('/api/notes', json={'paper_id': pid, 'task_token': before[0], 'history_result_id': before[1], 'kind': 'excerpt', 'content': 'my thought'})
    assert response.status_code == 200, response.text
    listed = notes(client, pid)
    note = listed[response.json()['id']]
    assert note['old_file_anchor'] is True and note['page'] == 3 and note['quote'] == 'Evidence sentence' and note['content'] == 'my thought'
    assert listed[early.json()['id']]['old_file_anchor'] is True   # saved before the replacement: marked by it
    fresh = client.post('/api/notes', json={'paper_id': pid, 'task_token': after[0], 'history_result_id': after[1], 'kind': 'excerpt', 'content': 'current'})
    assert fresh.status_code == 200 and notes(client, pid)[fresh.json()['id']]['old_file_anchor'] is False
    # The bilingual export of an old task never pairs it with pages of the new file.
    export = client.get(f'/api/papers/{pid}/bilingual', params={'batch': before[0]})
    assert export.status_code == 200 and export.headers['content-type'].startswith('text/plain') and '旧文件' in export.text
    # A second replacement keeps the first old file's mark; replacing back to the old bytes makes its results current.
    assert replace(client, pid, make_pdf(1, 'Third')).status_code == 200
    with ctx.connect() as c:
        marks = dict(c.execute('SELECT id,anchor_sha FROM translations WHERE paper_id=?', (pid,)).fetchall())
    assert marks[before[1]] == paper['sha256'] and marks[after[1]] == hashlib.sha256(new).hexdigest()
    assert replace(client, pid, old).status_code == 200
    history = {r['id']: r for r in client.get(f'/api/papers/{pid}/translations').json()}
    assert history[before[1]]['old_file'] is False and history[after[1]]['old_file'] is True
