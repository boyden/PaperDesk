"""Two-step backup restore (HOF-20261121-001 C01; PD-DAT-002/004/005/006), each test on its own temporary data dirs.

Preview changes nothing; apply merges new and existing papers, adds the backup's extra notes to a paper already here,
keeps both versions of a conflicting note, restores missing notes regardless of prior bounded undo history, writes a restore point and a report,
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
    assert body['summary']['notes'] == {'new': 2, 'existing': 0, 'conflicts': 1}
    assert body['summary']['pdfs']['new'] == 1 and body['summary']['history_reset'] == 1
    item = next(i for i in body['items'] if i['backup_id'] == p1['id'])
    assert item['status'] == 'existing' and item['reason'] == 'pdf' and item['notes'] == {'new': 1, 'existing': 0, 'conflicts': 1}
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
    assert again['summary']['papers']['new'] == 0 and again['summary']['notes'] == {'new': 0, 'existing': 3, 'conflicts': 0}
    assert set(notes(target, p1['id'])) == {n1, n2, copy}


def test_explicit_backup_restore_adds_deleted_note_even_with_live_undo_history(libraries):
    (_, source), (_, target) = libraries
    p = upload(source, 'Deleted')
    n = note(source, p['id'], 'deleted locally later')
    backup = source.get('/api/backup').content
    assert restore_backup(target, backup).status_code == 200
    assert target.delete('/api/notes/' + n).status_code == 200
    body = preview(target, backup).json()
    assert body['summary']['notes']['new'] == 1
    assert not {'deleted_notes', 'deletion_choices', 'deletion_decision_conflicts'} & set(body)
    assert target.post('/api/restore/previews/' + body['id'] + '/apply').status_code == 200
    assert set(notes(target, p['id'])) == {n}
    assert restore_backup(target, backup).json()['summary']['notes']['new'] == 0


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

    def broken(c, table, cols, rows, *args):
        if table == 'attachments':
            raise sqlite3.OperationalError('disk I/O error')
        return real(c, table, cols, rows, *args)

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
    meta['created'] = time.time() - 31 * 86400
    (ctx.data / restore.STAGING_DIR / old['id'] / 'preview.json').write_text(json.dumps(meta))
    (ctx.data / restore.STAGING_DIR / ('b' * 32)).mkdir()
    (ctx.data / restore.STAGING_DIR / 'stray.tmp').write_text('x')
    counts = AppContext(APP, ctx.data)
    counts.initialize()
    assert staged(ctx) == [old['id']]
    assert (ctx.data / restore.STAGING_DIR / old['id'] / 'backup.zip').is_file()
    assert (ctx.files / (p['id'] + '.pdf')).is_file()
    report = target.get('/api/restore/reports').json()['reports'][0]
    assert report['status'] == 'completed' and report['note'] and report['files'] == ['pdfs/' + p['id'] + '.pdf']


@pytest.mark.parametrize('legacy_marks', [[], ['c' * 32]])
def test_start_up_preserves_legacy_apply_without_provable_commit(libraries, legacy_marks):
    (_, source), (ctx, target) = libraries
    upload(source, 'Never committed')
    backup = source.get('/api/backup').content
    body = preview(target, backup).json()
    folder = ctx.data / restore.STAGING_DIR / body['id']
    meta = json.loads((folder / 'preview.json').read_text())
    (folder / 'files' / 'pdfs').mkdir(parents=True)
    (folder / 'files' / 'pdfs' / ('c' * 32 + '.pdf')).write_bytes(b'%PDF')
    (folder / 'apply.json').write_text(json.dumps({'files': [{'member': 'x', 'target': 'pdfs/' + 'c' * 32 + '.pdf', 'size': 4}],
                                                   'marks': {'papers': legacy_marks, 'notes': []}, 'point': None,
                                                   'meta': meta, 'view': meta['preview']}))
    assert restore.recover(ctx)['quarantined'] == 1
    assert staged(ctx) == [] and not (ctx.files / ('c' * 32 + '.pdf')).exists()
    held = ctx.data / restore.QUARANTINE_DIR / body['id']
    assert (held / 'files' / 'pdfs' / ('c' * 32 + '.pdf')).read_bytes() == b'%PDF'
    assert (held / 'backup.zip').read_bytes() == backup
    assert restore.recover(ctx)['quarantined'] == 0
    assert target.get('/api/restore/reports').json()['reports'][0]['status'] == 'failed'


def receipt_count(ctx):
    with ctx.connect() as c:
        return c.execute('SELECT COUNT(*) FROM restore_operations').fetchone()[0]


@pytest.mark.parametrize('change', ['empty', 'folder', 'note', 'attachment', 'translation'])
def test_committed_merge_without_new_papers_is_proved_by_its_own_receipt(libraries, change):
    (source_ctx, source), (ctx, target) = libraries
    paper = upload(source, 'Existing paper')
    assert restore_backup(target, source.get('/api/backup').content).status_code == 200
    if change == 'folder':
        assert source.post('/api/folders', json={'name': 'Only a new folder'}).status_code == 200
    elif change == 'note':
        note(source, paper['id'], 'Only a new note')
    elif change == 'attachment':
        with source_ctx.connect() as c:
            c.execute('INSERT INTO attachments(id,paper_id,name,size,content,created) VALUES(?,?,?,?,?,?)',
                      (uuid.uuid4().hex, paper['id'], 'synthetic.txt', 4, b'test', time.time()))
    elif change == 'translation':
        with source_ctx.connect() as c:
            c.execute('INSERT INTO translations(id,paper_id,page,original,translated,provider,batch,created) VALUES(?,?,?,?,?,?,?,?)',
                      (uuid.uuid4().hex, paper['id'], 1, 'synthetic', 'translation', 'mock', uuid.uuid4().hex, time.time()))
    body = preview(target, source.get('/api/backup').content).json()
    with patch.object(restore, '_place', side_effect=Stop()):
        with pytest.raises(Stop):
            restore.apply(ctx, body['id'])
    assert receipt_count(ctx) == 1
    result = restore.recover(ctx)
    assert result['finished'] == 1 and result['pending'] == result['quarantined'] == 0
    assert receipt_count(ctx) == 0 and staged(ctx) == []
    reports = restore.reports(ctx)['reports']
    assert reports[0]['status'] == 'completed'
    before = dump(ctx)
    assert restore.recover(ctx)['finished'] == 0 and dump(ctx) == before


@pytest.mark.parametrize('marks', [{'papers': [], 'notes': []}, {'papers': ['exists'], 'notes': []}])
def test_current_journal_without_transaction_receipt_is_not_committed_even_if_rows_exist(libraries, marks):
    (_, source), (ctx, target) = libraries
    paper = upload(source, 'Source')
    assert restore_backup(target, source.get('/api/backup').content).status_code == 200
    body = preview(target, source.get('/api/backup').content).json()
    folder = ctx.data / restore.STAGING_DIR / body['id']
    meta = json.loads((folder / 'preview.json').read_text())
    operation = uuid.uuid4().hex
    meta.update(operation_id=operation)
    if marks['papers']:marks = {'papers': [paper['id']], 'notes': []}
    state = {'operation_id': operation, 'phase': 'placing', 'files': [], 'marks': marks,
             'point': str(ctx.data / restore.POINTS_DIR / 'before-restore-synthetic.sqlite3'), 'meta': meta, 'view': meta['preview']}
    (folder / 'apply.json').write_text(json.dumps(state))
    before = dump(ctx)
    result = restore.recover(ctx)
    assert result['finished'] == 0 and result['discarded'] == 1
    assert dump(ctx) == before and ctx.paper(paper['id'])
    assert restore.reports(ctx)['reports'][0]['status'] == 'failed'


def test_lost_commit_acknowledgement_keeps_the_committed_files_for_startup(libraries):
    (_, source), (ctx, target) = libraries
    paper = upload(source, 'Commit acknowledgement lost')
    body = preview(target, source.get('/api/backup').content).json()
    real_connect = ctx.connect

    class LostAcknowledgement:
        def __init__(self):
            self.c = real_connect()
        def __getattr__(self, name):
            return getattr(self.c, name)
        def __enter__(self):
            self.c.__enter__()
            return self
        def __exit__(self, *args):
            return self.c.__exit__(*args)
        def commit(self):
            self.c.commit()
            raise Stop()

    with patch.object(ctx, 'connect', LostAcknowledgement):
        with pytest.raises(Stop):
            restore.apply(ctx, body['id'])
    folder = ctx.data / restore.STAGING_DIR / body['id']
    assert receipt_count(ctx) == 1 and (folder / 'apply.json').is_file()
    assert (folder / 'files' / 'pdfs' / (paper['id'] + '.pdf')).is_file()
    assert restore.recover(ctx)['finished'] == 1
    assert (ctx.files / (paper['id'] + '.pdf')).is_file()


@pytest.mark.parametrize('boundary', ['report', 'cleanup'])
def test_crash_after_files_placed_is_repeatable_and_reports_once(libraries, boundary):
    (_, source), (ctx, target) = libraries
    paper = upload(source, 'Placed before crash')
    body = preview(target, source.get('/api/backup').content).json()
    method = '_report' if boundary == 'report' else '_discard'
    with patch.object(restore, method, side_effect=Stop()):
        with pytest.raises(Stop):
            restore.apply(ctx, body['id'])
    assert (ctx.files / (paper['id'] + '.pdf')).is_file()
    assert receipt_count(ctx) == 1 and restore.recover(ctx)['finished'] == 1
    reports = restore.reports(ctx)['reports']
    assert len(reports) == 1 and reports[0]['files'] == ['pdfs/' + paper['id'] + '.pdf']
    assert restore.recover(ctx)['finished'] == 0 and len(restore.reports(ctx)['reports']) == 1


def test_failed_compensation_preserves_last_file_copies_and_blocks_startup_until_settled(libraries):
    (_, source), (ctx, target) = libraries
    upload(source, 'First new file')
    upload(source, 'Second new file')
    body = preview(target, source.get('/api/backup').content).json()
    original = dump(ctx)
    placed = []
    real_place = restore._place_file
    def fail_second(src, dst):
        if placed:
            raise OSError('synthetic disk full')
        real_place(src, dst)
        placed.append(dst)
    with patch.object(restore, '_place_file', fail_second), patch.object(restore, '_return_to', side_effect=OSError('synthetic rollback unavailable')):
        result = target.post('/api/restore/previews/' + body['id'] + '/apply')
        assert result.status_code == 500 and '已保留' in result.json()['detail']
        probe = AppContext(APP, ctx.data)
        assert receipt_count(probe) == 1 and placed[0].is_file()
        assert restore.recover(probe)['pending'] == 1
        from backend.shared.errors import OperationFailed
        with pytest.raises(OperationFailed, match='停止读写'):
            ctx.connect()
        with pytest.raises(OperationFailed, match='未开放文献库写入'):
            probe.initialize()
    assert (ctx.data / restore.STAGING_DIR / body['id'] / 'backup.zip').is_file()
    fresh = AppContext(APP, ctx.data)
    fresh.initialize()
    assert dump(fresh) == original and not placed[0].exists() and staged(fresh) == []


def test_interruption_after_database_compensation_still_cleans_only_restore_files(libraries):
    (_, source), (ctx, target) = libraries
    upload(source, 'First')
    upload(source, 'Second')
    body = preview(target, source.get('/api/backup').content).json()
    before = dump(ctx)
    real_place, real_return = restore._place_file, restore._return_to
    placed = []
    def fail_second(src, dst):
        if placed:
            raise OSError('synthetic file failure')
        real_place(src, dst)
        placed.append(dst)
    def stop_after_compensation(*args):
        real_return(*args)
        raise Stop()
    with patch.object(restore, '_place_file', fail_second), patch.object(restore, '_return_to', stop_after_compensation):
        with pytest.raises(Stop):
            restore.apply(ctx, body['id'])
    assert receipt_count(ctx) == 0 and placed[0].is_file()
    assert restore.recover(ctx)['discarded'] == 1
    assert not placed[0].exists() and dump(ctx) == before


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
    newer = rebuilt(backup, lambda m: m.update({'manifest.json': json.dumps({'app': 'PaperDesk', 'format_version': restore.FORMAT_VERSION + 1}).encode()}))
    traversal = rebuilt(backup, lambda m: m.update({'../outside.txt': b'x'}))
    damaged = rebuilt(backup, lambda m: m.update({'pdfs/' + p['id'] + '.pdf': b'%PDF-1.4 changed'}))
    missing = rebuilt(backup, lambda m: m.pop('pdfs/' + p['id'] + '.pdf'))
    foreign = rebuilt(backup, lambda m: m.update({'manifest.json': b'{"app": "Other"}'}))
    for content, reason in ((b'not a zip', '不是有效的 ZIP'), (newer, '版本高于'), (traversal, '不安全的文件路径'),
                            (damaged, '资源大小或摘要不符'), (missing, '资源集合与清单不一致'), (foreign, '不是 PaperDesk 备份')):
        refused = preview(target, content)
        assert refused.status_code == 400 and reason in refused.json()['detail'], (reason, refused.text)
    assert state(ctx) == before and staged(ctx) == []


def test_restore_points_keep_unverified_ones_and_expire_verified_ones_by_original_time(tmp_path):
    ctx=AppContext(APP,tmp_path/'points');ctx.initialize();folder=ctx.data/restore.POINTS_DIR;folder.mkdir()
    originals=[]
    for n in range(7):
        old=folder/f'before-restore-2026010{n}-000000-{n:08d}.sqlite3';old.write_bytes(b'unknown recovery material');originals.append(old)
    point=restore._restore_point(ctx,'d'*32)
    assert len(list(folder.glob('*.sqlite3')))==8
    completed=time.time()
    # A marker alone no longer proves completion; exercise the actual report writer.
    with patch.object(restore.time, 'time', return_value=completed):
        restore._report(ctx, {'id': 'd'*32, 'source': {}}, 'completed', point)
    restore.cleanup_retention(ctx,completed+30*86400-.001);assert point.exists()
    restore.cleanup_retention(ctx,completed+30*86400);assert not point.exists()
    assert all(p.read_bytes()==b'unknown recovery material' for p in originals)


@pytest.mark.parametrize('point_state', ['missing', 'empty'])
def test_missing_or_empty_restore_point_cannot_replace_the_library_with_an_empty_database(libraries, point_state):
    (_, source), (ctx, target) = libraries
    paper = upload(source, 'Protect this committed paper')
    body = preview(target, source.get('/api/backup').content).json()
    with patch.object(restore, '_place', side_effect=Stop()):
        with pytest.raises(Stop):restore.apply(ctx, body['id'])
    folder = ctx.data / restore.STAGING_DIR / body['id']
    state = json.loads((folder / 'apply.json').read_text())
    state['phase'] = 'rollback'
    (folder / 'apply.json').write_text(json.dumps(state))
    point = Path(state['point']);point.unlink()
    if point_state == 'empty':point.touch()
    before = dump(ctx)
    result = restore.recover(ctx)
    assert result['pending'] == 1 and result['finished'] == result['discarded'] == 0
    assert dump(ctx) == before and ctx.paper(paper['id'])
    assert (folder / 'backup.zip').is_file() and (folder / 'apply.json').is_file()
    if point_state == 'missing':assert not point.exists(), 'read-only opening must not create a blank restore point'
