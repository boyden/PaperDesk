"""Two-step backup restore (HOF-20261121-001 C01; PD-DAT-002/004/005/006), each test on its own temporary data dirs.

Preview changes nothing; apply merges new and existing papers, adds the backup's extra notes to a paper already here,
keeps both versions of a conflicting note, skips notes this library deleted, writes a restore point and a report,
and on failure leaves neither database changes nor files. Start-up settles interrupted applies and stale previews.
"""
import hashlib
import io
import json
import os
import sqlite3
import time
import uuid
import zipfile
from pathlib import Path
from unittest.mock import patch

import pymupdf
import pytest
from fastapi.testclient import TestClient

import test_core_api  # noqa: F401  (temporary PAPERDESK_DATA before the assembly is imported)
from backend.context import AppContext
from backend.notes import service as notes_service
from backend.settings import restore
from api_contract_helpers import restore_backup, update_note

APP = Path(__file__).resolve().parents[2]


def open_app(path):
    from backend.app import create_app
    ctx = AppContext(APP, path)
    return ctx, TestClient(create_app(ctx), raise_server_exceptions=False)


@pytest.fixture
def libraries(tmp_path):
    source_ctx, source = open_app(tmp_path / 'source')
    target_ctx, target = open_app(tmp_path / 'target')
    with source, target:
        yield (source_ctx, source), (target_ctx, target)


def pdf(marker):
    doc = pymupdf.open()
    page = doc.new_page()
    page.insert_text((50, 70), f'{marker} {uuid.uuid4().hex}')
    doc.set_metadata({'title': f'{marker} {uuid.uuid4().hex[:8]}'})
    raw = doc.tobytes()
    doc.close()
    return raw


def upload(client, marker):
    response = client.post('/api/import', files={'file': (marker + '.pdf', pdf(marker), 'application/pdf')})
    assert response.status_code == 200, response.text
    return response.json()['paper']


def note(client, pid, content):
    response = client.post('/api/notes', json={'creation_token': uuid.uuid4().hex, 'paper_id': pid, 'page': 1, 'content': content})
    assert response.status_code == 200, response.text
    return response.json()['id']


def notes(client, pid):
    return {n['id']: n for n in client.get('/api/notes', params={'paper_id': pid}).json()}


def state(ctx):
    """Database bytes and library files: what a preview or a failed apply must leave unchanged."""
    files = sorted(str(p.relative_to(ctx.data)) for d in ('pdfs', 'replaced-pdfs') for p in (ctx.data / d).rglob('*') if p.is_file())
    return hashlib.sha256(ctx.db.read_bytes()).hexdigest(), files


def dump(ctx):
    """The library's rows: equal after a return to the restore point, whose file layout may differ."""
    with ctx.connect() as c:
        return hashlib.sha256('\n'.join(c.iterdump()).encode()).hexdigest()


def preview(client, content, name='backup.zip'):
    return client.post('/api/restore/previews', files={'file': (name, content, 'application/zip')})


def staged(ctx):
    folder = ctx.data / restore.STAGING_DIR
    return sorted(p.name for p in folder.iterdir()) if folder.is_dir() else []


def test_preview_changes_nothing_and_apply_merges_notes_into_existing_papers(libraries):
    (_, source), (ctx, target) = libraries
    p1 = upload(source, 'First')
    n1 = note(source, p1['id'], 'original first note')
    first_backup = source.get('/api/backup').content
    n2 = note(source, p1['id'], 'added after the first backup')
    p2 = upload(source, 'Second')
    n3 = note(source, p2['id'], 'note on the second paper')
    second_backup = source.get('/api/backup').content

    assert restore_backup(target, first_backup).status_code == 200
    edited = update_note(target, n1, {'content': 'edited here'})
    assert edited.status_code == 200, edited.text
    assert target.get(f"/api/papers/{p1['id']}/history").json()['undo'] == 1
    before = state(ctx)

    shown = preview(target, second_backup, 'second.zip')
    assert shown.status_code == 200, shown.text
    body = shown.json()
    assert body['name'] == 'second.zip' and body['space']['enough'] is True
    assert body['summary']['papers'] == {'new': 1, 'existing': 1, 'conflicts': 0, 'unresolved': 0}
    assert body['summary']['notes'] == {'new': 2, 'existing': 0, 'conflicts': 1, 'deleted': 0}
    assert body['summary']['pdfs']['new'] == 1 and body['summary']['history_reset'] == 1
    item = next(i for i in body['items'] if i['backup_id'] == p1['id'])
    assert item['status'] == 'existing' and item['reason'] == 'pdf' and item['notes'] == {'new': 1, 'existing': 0, 'conflicts': 1, 'deleted': 0}
    assert [c['note_id'] for c in body['note_conflicts']] == [n1]
    # Nothing in the library changed; the ZIP waits in the staging directory.
    assert state(ctx) == before and staged(ctx) == [body['id']]
    assert target.get('/api/restore/previews/' + body['id']).json()['summary'] == body['summary']

    applied = target.post('/api/restore/previews/' + body['id'] + '/apply')
    assert applied.status_code == 200, applied.text
    report = applied.json()
    assert report['status'] == 'completed' and report['summary'] == body['summary']
    assert Path(report['restore_point']).is_file() and Path(report['restore_point']).parent == ctx.data / restore.POINTS_DIR
    assert report['files'] == ['pdfs/' + p2['id'] + '.pdf']
    assert staged(ctx) == []
    here = notes(target, p1['id'])
    copy = body['note_conflicts'][0]['copy_id']
    assert set(here) == {n1, n2, copy}
    assert here[n1]['content'] == 'edited here' and here[copy]['content'] == 'original first note'
    assert notes_service.CONFLICT_TAG in here[copy]['tags']
    assert set(notes(target, p2['id'])) == {n3}
    assert target.get(f"/api/papers/{p2['id']}/pdf").status_code == 200
    assert target.get(f"/api/papers/{p1['id']}/history").json() == {'undo': 0, 'redo': 0}
    listed = target.get('/api/restore/reports').json()
    assert listed['reports'][0]['id'] == body['id'] and listed['folder'] == str(ctx.data / restore.REPORTS_DIR)

    # Restoring the same package again changes nothing (PD-DAT-004 重恢复不变).
    again = restore_backup(target, second_backup).json()
    assert again['summary']['papers']['new'] == 0 and again['summary']['notes'] == {'new': 0, 'existing': 3, 'conflicts': 0, 'deleted': 0}
    assert set(notes(target, p1['id'])) == {n1, n2, copy}


def test_a_note_deleted_here_is_listed_and_not_restored(libraries):
    (_, source), (_, target) = libraries
    p = upload(source, 'Deleted')
    n = note(source, p['id'], 'deleted locally later')
    backup = source.get('/api/backup').content
    assert restore_backup(target, backup).status_code == 200
    assert target.delete('/api/notes/' + n).status_code == 200
    body = preview(target, backup).json()
    assert body['summary']['notes']['deleted'] == 1 and body['deleted_notes'][0]['note_id'] == n
    assert target.post('/api/restore/previews/' + body['id'] + '/apply').status_code == 200
    assert notes(target, p['id']) == {}


def test_cancel_removes_the_staged_zip_and_the_library_stays(libraries):
    (_, source), (ctx, target) = libraries
    upload(source, 'Cancelled')
    backup = source.get('/api/backup').content
    before = state(ctx)
    body = preview(target, backup).json()
    assert staged(ctx) == [body['id']]
    assert target.delete('/api/restore/previews/' + body['id']).status_code == 200
    assert staged(ctx) == [] and state(ctx) == before
    assert target.delete('/api/restore/previews/' + body['id']).status_code == 404
    assert target.post('/api/restore/previews/' + body['id'] + '/apply').status_code == 404
    assert target.post('/api/restore/previews/not-an-id/apply').status_code == 404
    # A new preview replaces an older one: one restore waits at a time.
    first, second = preview(target, backup).json(), preview(target, backup).json()
    assert staged(ctx) == [second['id']] and first['id'] != second['id']


def test_library_changed_after_preview_refreshes_it_instead_of_applying(libraries):
    (_, source), (ctx, target) = libraries
    p = upload(source, 'Changed')
    note(source, p['id'], 'source note')
    backup = source.get('/api/backup').content
    assert restore_backup(target, backup).status_code == 200
    body = preview(target, backup).json()
    assert body['summary']['papers']['existing'] == 1
    assert target.delete('/api/papers/' + p['id']).status_code == 200
    before = state(ctx)
    stale = target.post('/api/restore/previews/' + body['id'] + '/apply')
    assert stale.status_code == 409 and state(ctx) == before
    assert not list((ctx.data / restore.POINTS_DIR).glob('*' + body['id'][:8] + '*'))
    refreshed = target.get('/api/restore/previews/' + body['id']).json()
    assert refreshed['summary']['papers'] == {'new': 1, 'existing': 0, 'conflicts': 0, 'unresolved': 0}
    assert target.post('/api/restore/previews/' + body['id'] + '/apply').status_code == 200
    assert notes(target, p['id'])


def test_failure_before_commit_rolls_back_and_leaves_no_files(libraries):
    (_, source), (ctx, target) = libraries
    upload(source, 'Fails')
    backup = source.get('/api/backup').content
    body = preview(target, backup).json()
    before = state(ctx)
    real = notes_service.merge_backup_rows

    def broken(c, table, cols, rows):
        if table == 'attachments':
            raise sqlite3.OperationalError('disk I/O error')
        return real(c, table, cols, rows)

    with patch.object(notes_service, 'merge_backup_rows', broken):
        failed = target.post('/api/restore/previews/' + body['id'] + '/apply')
    assert failed.status_code == 500 and 'OperationalError' in failed.json()['detail']
    assert state(ctx) == before
    assert not (ctx.data / restore.STAGING_DIR / body['id'] / 'files').exists()
    report = target.get('/api/restore/reports').json()['reports'][0]
    assert report['status'] == 'failed' and 'OperationalError' in report['error'] and report['restore_point']
    # The preview still waits: retry or cancel.
    assert target.delete('/api/restore/previews/' + body['id']).status_code == 200


def test_failure_while_placing_files_returns_to_the_restore_point(libraries):
    (_, source), (ctx, target) = libraries
    upload(source, 'Placed one')
    upload(source, 'Placed two')
    backup = source.get('/api/backup').content
    body = preview(target, backup).json()
    assert body['summary']['pdfs']['new'] == 2
    before = dump(ctx), state(ctx)[1]
    calls = []

    def flaky(src, dst):
        calls.append(dst)
        if len(calls) == 2:
            raise OSError('No space left on device')
        dst.parent.mkdir(parents=True, exist_ok=True)
        os.replace(src, dst)

    with patch.object(restore, '_place_file', flaky):
        failed = target.post('/api/restore/previews/' + body['id'] + '/apply')
    assert failed.status_code == 500 and '已回到恢复前的文献库' in failed.json()['detail']
    assert (dump(ctx), state(ctx)[1]) == before and target.get('/api/library').json()['papers'] == []
    assert staged(ctx) == []
    assert target.get('/api/restore/reports').json()['reports'][0]['status'] == 'failed'


class Stop(BaseException):
    """Stands for the process stopping mid-apply."""


def test_start_up_finishes_a_committed_apply_and_removes_stale_staging(libraries, tmp_path):
    (_, source), (ctx, target) = libraries
    p = upload(source, 'Interrupted')
    backup = source.get('/api/backup').content
    body = preview(target, backup).json()
    with patch.object(restore, '_place', side_effect=Stop()):
        with pytest.raises(Stop):
            restore.apply(ctx, body['id'])
    assert (ctx.data / restore.STAGING_DIR / body['id'] / 'apply.json').exists()
    assert not (ctx.files / (p['id'] + '.pdf')).exists()
    # A stale preview, a half-written one and a stray file are removed at the same start.
    old = preview(target, backup).json()
    meta = json.loads((ctx.data / restore.STAGING_DIR / old['id'] / 'preview.json').read_text())
    meta['created'] = time.time() - restore.PREVIEW_SECONDS - 1
    (ctx.data / restore.STAGING_DIR / old['id'] / 'preview.json').write_text(json.dumps(meta))
    (ctx.data / restore.STAGING_DIR / ('b' * 32)).mkdir()
    (ctx.data / restore.STAGING_DIR / 'stray.tmp').write_text('x')
    counts = AppContext(APP, ctx.data)
    counts.initialize()
    assert staged(ctx) == []
    assert (ctx.files / (p['id'] + '.pdf')).is_file()
    report = target.get('/api/restore/reports').json()['reports'][0]
    assert report['status'] == 'completed' and report['note'] and report['files'] == ['pdfs/' + p['id'] + '.pdf']


def test_start_up_discards_an_apply_that_never_committed(libraries):
    (_, source), (ctx, target) = libraries
    upload(source, 'Never committed')
    backup = source.get('/api/backup').content
    body = preview(target, backup).json()
    folder = ctx.data / restore.STAGING_DIR / body['id']
    meta = json.loads((folder / 'preview.json').read_text())
    (folder / 'files' / 'pdfs').mkdir(parents=True)
    (folder / 'files' / 'pdfs' / ('c' * 32 + '.pdf')).write_bytes(b'%PDF')
    (folder / 'apply.json').write_text(json.dumps({'files': [{'member': 'x', 'target': 'pdfs/' + 'c' * 32 + '.pdf', 'size': 4}],
                                                   'marks': {'papers': ['c' * 32], 'notes': []}, 'point': None,
                                                   'meta': meta, 'view': meta['preview']}))
    assert restore.recover(ctx)['discarded'] == 1
    assert staged(ctx) == [] and not (ctx.files / ('c' * 32 + '.pdf')).exists()
    assert target.get('/api/restore/reports').json()['reports'][0]['status'] == 'failed'


def rebuilt(backup, change):
    """The backup with its members changed by change(dict of name -> bytes)."""
    with zipfile.ZipFile(io.BytesIO(backup)) as z:
        members = {n: z.read(n) for n in z.namelist()}
    change(members)
    out = io.BytesIO()
    with zipfile.ZipFile(out, 'w') as z:
        for name, data in members.items():
            z.writestr(name, data)
    return out.getvalue()


def test_invalid_packages_are_refused_with_their_reason_and_leave_nothing(libraries):
    (_, source), (ctx, target) = libraries
    p = upload(source, 'Refused')
    backup = source.get('/api/backup').content
    before = state(ctx)
    newer = rebuilt(backup, lambda m: m.update({'manifest.json': json.dumps({'app': 'PaperDesk', 'version': 2}).encode()}))
    traversal = rebuilt(backup, lambda m: m.update({'../outside.txt': b'x'}))
    damaged = rebuilt(backup, lambda m: m.update({'pdfs/' + p['id'] + '.pdf': b'%PDF-1.4 changed'}))
    missing = rebuilt(backup, lambda m: m.pop('pdfs/' + p['id'] + '.pdf'))
    foreign = rebuilt(backup, lambda m: m.update({'manifest.json': b'{"app": "Other"}'}))
    for content, reason in ((b'not a zip', '不是有效的 ZIP'), (newer, '版本高于'), (traversal, '不安全的文件路径'),
                            (damaged, 'PDF 校验不符'), (missing, '缺少文献的 PDF'), (foreign, '不是 PaperDesk 备份')):
        refused = preview(target, content)
        assert refused.status_code == 400 and reason in refused.json()['detail'], (reason, refused.text)
    assert state(ctx) == before and staged(ctx) == []


def test_restore_points_keep_only_the_newest(tmp_path):
    ctx = AppContext(APP, tmp_path / 'points')
    ctx.initialize()
    folder = ctx.data / restore.POINTS_DIR
    folder.mkdir()
    for n in range(restore.POINTS_KEPT + 2):
        old = folder / f'before-restore-2026010{n}-000000-{n:08d}.sqlite3'
        old.write_bytes(b'')
        os.utime(old, (time.time() - 1000 + n, time.time() - 1000 + n))
    point = restore._restore_point(ctx, 'd' * 32)
    kept = sorted(folder.glob('before-restore-*.sqlite3'))
    assert len(kept) == restore.POINTS_KEPT and point in kept
    with sqlite3.connect(point) as c:
        assert c.execute("SELECT COUNT(*) FROM sqlite_master WHERE name='papers'").fetchone()[0] == 1
