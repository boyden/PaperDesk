"""Restore a PaperDesk backup ZIP in two steps: check and preview, then apply (PD-DAT-002/004/005/006).

Preview (`preview`): the uploaded ZIP is staged as `restore-staging/<id>/backup.zip` and checked (format, version,
paths, size, every PDF's hash, the database's tables); then the whole merge runs in one write transaction that is
rolled back, so the preview counts are exactly what apply would do and nothing in the library changes. A preview
waits for apply or explicit cancel; a new preview replaces an older one (one restore at a time).

Apply (`apply`) holds the write lock from start to end, so every other write waits (the maintenance state of
PD-DAT-002, enforced on the server). It checks free space, writes a restore point (`restore-points/`, a SQLite
snapshot of the current library; verified ones expire after 30 days), runs the merge again and compares it with the
preview (a changed library returns a refreshed preview instead of applying), extracts the files to the staging
directory and commits; only then are the new PDFs and replaced-PDF backups moved into place. A failure before the
commit rolls the transaction back and removes the staged files; a failure while moving puts the library back from the
restore point and removes the files already moved. A process stopped mid-apply is settled by `recover` at the next
start, before the app serves requests: finished when the commit happened, discarded when it did not.
A receipt in the same merge transaction proves commit; old journals without it are preserved in restore-quarantine.
Every apply, successful or not, saves a report in `restore-reports/` (reports expire 30 days after generation).

Merge rules: papers match by PDF hash; a paper without PDF by the same id (also kept without PDF here) or the same
DOI with no PDF on either side; the same id with another PDF only when that PDF is one this library replaced
(`replaced-pdfs/`); anything else with a taken id is listed as unresolved and not merged (PD-DAT-003). A matched
paper keeps every local field (PD-DAT-005; differences are listed). Its other rows merge through their owners'
`merge_backup_rows` (ADR-07 D10; settings writes only its own commit receipts) with the paper id mapped to the local paper: notes
by source identity with conflict copies (PD-DAT-004, notes.service), attachments by content hash, other rows by key.
"""
import hashlib
import json
import math
import os
import re
import shutil
import stat
import sqlite3
import tempfile
import time
import uuid
import unicodedata
import zipfile
from contextlib import contextmanager
from pathlib import Path

from backend.analysis import service as analysis_service
from backend.library import records as library_records
from backend.library import service as library_service
from backend.notes import service as notes_service
from backend.reading import service as reading_service
from backend.shared.errors import Conflict, DomainError, InvalidInput, NotFound, OperationFailed
from backend.translation import service as translation_service
from backend.settings import portable
from backend.storage import library_identity

FORMAT_VERSION = portable.FORMAT_VERSION
STAGING_DIR = 'restore-staging'
POINTS_DIR = 'restore-points'
REPORTS_DIR = 'restore-reports'
QUARANTINE_DIR = 'restore-quarantine'
# Room kept free beyond the files and restore point an apply writes.
SPACE_MARGIN = 64 * 1024 ** 2
PREVIEW_ID = re.compile(r'[a-f0-9]{32}')

# Backups of replaced PDFs (library.pdf_import.replace_pdf): replaced-pdfs/<paper id>/<folder>/previous.pdf|anchors.json.
REPLACED_DIR = 'replaced-pdfs'
REPLACED_ENTRY = re.compile(r'replaced-pdfs/([a-f0-9]{32})/[A-Za-z0-9_-]{1,80}/(?:previous\.pdf|anchors\.json)')

# Paper-owned and library tables merged after the papers, in this order; OWNERS maps each to its owner module.
TABLES = ('folders', 'folder_order', 'paper_folders', 'sidebar_order', 'readpaper_sources', 'readpaper_migrations', 'page_text', 'notes', 'note_creation_receipts', 'translation_task_notes', 'translation_task_note_members', 'chats', 'translations', 'translation_batches', 'attachments', 'reading_activity', 'translation_jobs', 'translation_job_units', 'figure_regions', 'paper_sources', 'paper_citations', 'ai_turns', 'ai_answer_notes', 'ai_note_sources', 'remote_translation_tasks', 'remote_translation_units')
OWNERS = {table: owner for owner in (library_service, notes_service, translation_service, reading_service, analysis_service)
          for table in owner.BACKUP_TABLES}
# Rows without a paper: merged whatever the papers.
LIBRARY_WIDE = ('folders', 'folder_order')
# Local paper fields a matched paper keeps; a different backup value is listed, never written (PD-DAT-005).
PAPER_FIELDS = ('title', 'authors', 'year', 'journal', 'doi', 'abstract', 'tags', 'importance', 'remarks', 'takeaway', 'keywords', 'affiliations')
# Summary groups of the preview and report, and the tables counted in each.
GROUPS = {'folders': ('folders',), 'chats': ('chats',), 'translations': ('translations',), 'figures': ('figure_regions',),
          'reading': ('reading_activity',)}


def replaced_entry(name):
    """Whether a ZIP member name is one replaced-PDF backup file (and so safe to write under the data directory)."""
    return bool(REPLACED_ENTRY.fullmatch(name))


# ---------------------------------------------------------------- checking the package

def _bad(message):
    return InvalidInput(message)


def _check_archive(z):
    """Entry budget, safe names, manifest and format version; returns the manifest."""
    entries = z.infolist()
    # SQLite contains all legal attachment bytes and can itself exceed 512 MiB. Keep the archive/expanded/entry-count
    # budgets, exempting only the one required database member from the per-resource cap.
    if (len(entries) > 50000 or len({unicodedata.normalize('NFC', i.filename).casefold() for i in entries}) != len(entries)
            or sum(i.file_size for i in entries) > 20 * 1024 ** 3
            or any(i.file_size > 512 * 1024 ** 2 and i.filename != 'library.sqlite3' for i in entries)):
        raise _bad('备份包过大、条目过多或有重复条目，未做任何修改')
    for i in entries:
        name = i.filename
        if (name.startswith(('/', '\\')) or '\\' in name or re.match(r'[A-Za-z]:', name)
                or any(p in {'', '.', '..'} for p in name.split('/'))
                or stat.S_ISLNK(i.external_attr >> 16) or i.is_dir()):
            raise _bad('备份包含不安全的文件路径，已拒绝，未做任何修改')
    try:
        manifest = json.loads(z.read('manifest.json'))
    except (KeyError, ValueError):
        raise _bad('不是 PaperDesk 备份：缺少有效的 manifest.json')
    if not isinstance(manifest, dict) or manifest.get('app') != 'PaperDesk':
        raise _bad('不是 PaperDesk 备份：缺少有效的 manifest.json')
    version = manifest.get('format_version', manifest.get('version'))
    if not isinstance(version, int) or isinstance(version, bool) or version < 1:
        raise _bad('备份格式版本无效，未做任何修改')
    if version > FORMAT_VERSION:
        raise _bad('备份格式版本高于当前 PaperDesk 支持的版本，请先升级 PaperDesk')
    if 'library.sqlite3' not in z.namelist():
        raise _bad('备份缺少文献数据库，未做任何修改')
    if version >= 2:
        if (manifest.get('database_schema_version') != (2 if version == 2 else portable.SCHEMA_VERSION)
                or not re.fullmatch(r'[a-f0-9]{32}', str(manifest.get('source_library_id', '')))):
            raise _bad('备份数据库协议或来源库身份无效')
        members = manifest.get('members')
        if not isinstance(members, list) or any(not isinstance(m, dict) or set(m) != {'path', 'size', 'sha256'} or not isinstance(m['path'], str) for m in members):
            raise _bad('备份缺少完整资源清单')
        if len({m['path'] for m in members}) != len(members) or {m['path'] for m in members} != set(z.namelist()) - {'manifest.json'}:
            raise _bad('备份资源集合与清单不一致')
        for member in members:
            name = member['path']
            if not (name in {'library.sqlite3', 'settings.json'} or re.fullmatch(r'pdfs/[a-f0-9]{32}\.pdf', name) or replaced_entry(name)):
                raise _bad('备份包含未支持的资源')
            if (type(member['size']) is not int or member['size'] != z.getinfo(name).file_size
                    or not re.fullmatch(r'[a-f0-9]{64}', str(member['sha256'])) or _member_sha(z, name) != member['sha256']):
                raise _bad('备份资源大小或摘要不符，未做任何修改')
    return manifest


def write_manifest(z, source_id, created=None, conversion=None):
    manifest = {'app': 'PaperDesk', 'format_version': FORMAT_VERSION, 'database_schema_version': portable.SCHEMA_VERSION,
                'source_library_id': source_id, 'created': created or time.time(),
                'members': [{'path': i.filename, 'size': i.file_size, 'sha256': _member_sha(z, i.filename)} for i in z.infolist()]}
    if conversion:
        manifest['conversion'] = conversion
    z.writestr('manifest.json', json.dumps(manifest, ensure_ascii=False))


def _convert_legacy(folder, source_id):
    """One import boundary: preserve v1 bytes, project them once into the current format."""
    raw = folder / 'original.zip'
    out = folder / 'converted.zip'
    with zipfile.ZipFile(raw) as source:
        old_manifest = _check_archive(source)
        with _source(source, current=False) as (old, tables, papers):
            target = folder / 'converted.sqlite3'
            target.unlink(missing_ok=True)
            # The extracted old database is disposable. Convert its retired address
            # fields once at this import boundary; runtime reads only the current model.
            working = sqlite3.connect(folder / 'import.sqlite3')
            old.backup(working)
            working.execute('DROP TABLE IF EXISTS paper_short_ids')
            working.execute('DROP INDEX IF EXISTS papers_short_id_unique')
            if 'short_id' in {r[1] for r in working.execute('PRAGMA table_info(papers)')}:
                working.execute('ALTER TABLE papers DROP COLUMN short_id')
            working.commit()
            working.row_factory = sqlite3.Row
            try:
                portable.database(working, target)
            finally:
                working.close()
                (folder / 'import.sqlite3').unlink(missing_ok=True)
            with sqlite3.connect(target) as c:
                library_identity.assign_source(c, source_id)
            with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
                z.write(target, 'library.sqlite3')
                for member in source.infolist():
                    if re.fullmatch(r'pdfs/[a-f0-9]{32}\.pdf', member.filename) or replaced_entry(member.filename):
                        z.writestr(member.filename, source.read(member.filename))
                if old_manifest.get('format_version', old_manifest.get('version')) >= 2 and 'settings.json' in source.namelist():
                    z.writestr('settings.json', source.read('settings.json'))
                write_manifest(z, source_id, old_manifest.get('created'), {'legacy_format': old_manifest.get('format_version', old_manifest.get('version')), 'original_sha256': _file_sha(raw),
                               'excluded_tables': sorted(tables - set(portable.TABLES)),
                               'excluded_members': sorted(set(source.namelist()) - set(z.namelist()) - {'manifest.json'}),
                               'settings_missing': 'settings.json' not in z.namelist()})
            target.unlink(missing_ok=True)
    os.replace(out, folder / 'backup.zip')


def _member_sha(z, name):
    digest = hashlib.sha256()
    with z.open(name) as incoming:
        for block in iter(lambda: incoming.read(1024 * 1024), b''):
            digest.update(block)
    return digest.hexdigest()


@contextmanager
def _source(z, current=True):
    """The package's database opened read-only, its table names and papers, every PDF checked against its hash."""
    with tempfile.TemporaryDirectory(prefix='paperdesk-restore-') as temp:
        path = Path(temp) / 'library.sqlite3'
        with z.open('library.sqlite3') as incoming, path.open('wb') as target:
            shutil.copyfileobj(incoming, target, length=1024 * 1024)
        try:
            old = sqlite3.connect('file:' + str(path) + '?mode=ro', uri=True)
        except sqlite3.Error:
            raise _bad('备份中的文献数据库无法读取，未做任何修改')
        try:
            old.row_factory = sqlite3.Row
            old.execute('PRAGMA trusted_schema=OFF')
            try:
                tables = {r[0] for r in old.execute("SELECT name FROM sqlite_master WHERE type='table'")}
                papers = [dict(r) for r in old.execute('SELECT * FROM papers')] if 'papers' in tables else []
            except sqlite3.Error:
                raise _bad('备份中的文献数据库已损坏，未做任何修改')
            if not {'papers', 'folders', 'notes', 'page_text', 'chats'}.issubset(tables):
                raise _bad('备份中的文献数据库缺少必需的表，未做任何修改')
            if old.execute('PRAGMA integrity_check').fetchone()[0] != 'ok' or old.execute('PRAGMA foreign_key_check').fetchone():
                raise _bad('备份数据库完整性或关联校验失败')
            if current:
                manifest = json.loads(z.read('manifest.json'))
                if (tables - set(portable.TABLES) - {'sqlite_sequence'} or 'library_identity' not in tables
                        or old.execute('PRAGMA user_version').fetchone()[0] != portable.SCHEMA_VERSION
                        or not library_identity.matches(old, manifest['source_library_id'])):
                    raise _bad('备份成果数据库协议与清单不一致')
                for table in tables - {'sqlite_sequence'}:
                    if {r[1] for r in old.execute('PRAGMA table_info(' + table + ')')} - set(portable.COLUMNS[table]):
                        raise _bad('备份成果数据库包含未经确认的字段')
            names = set(z.namelist())
            for p in papers:
                if not isinstance(p.get('id'), str) or not re.fullmatch(r'[a-f0-9]{32}', p['id']):
                    raise _bad('备份中的文献编号无效，未做任何修改')
                if p.get('filename'):
                    if p['filename'] != p['id'] + '.pdf':
                        raise _bad('备份中的 PDF 文件名不安全，已拒绝，未做任何修改')
                    if 'pdfs/' + p['filename'] not in names:
                        raise _bad('备份缺少文献的 PDF 文件，未做任何修改')
                    if _member_sha(z, 'pdfs/' + p['filename']) != p.get('sha256'):
                        raise _bad('备份中的 PDF 校验不符，备份可能已损坏，未做任何修改')
            yield old, tables, papers
        finally:
            old.close()


# ---------------------------------------------------------------- the merge (preview and apply share it)

def _doi(value):
    value = (value or '').strip().lower()
    for prefix in ('https://doi.org/', 'http://doi.org/', 'https://dx.doi.org/', 'doi:'):
        if value.startswith(prefix):
            value = value[len(prefix):]
    return value.strip()


def _replaced_hashes(ctx, pid):
    folder = ctx.data / REPLACED_DIR / pid
    found = set()
    for path in folder.glob('*/previous.pdf') if folder.is_dir() else ():
        digest = hashlib.sha256()
        with path.open('rb') as f:
            for block in iter(lambda: f.read(1024 * 1024), b''):
                digest.update(block)
        found.add(digest.hexdigest())
    return found


def _match(ctx, c, papers):
    """Each backup paper's outcome: ('new'|'existing'|'unresolved', local id or None, reason code)."""
    local = {r['id']: dict(r) for r in c.execute('SELECT id,sha256,doi,filename FROM papers')}
    by_sha = {r['sha256']: r['id'] for r in local.values() if r['sha256']}
    by_doi = {}
    for r in local.values():
        if not r['sha256'] and _doi(r['doi']):
            by_doi.setdefault(_doi(r['doi']), r['id'])
    outcome = {}
    for p in papers:
        sha, pid = p.get('sha256'), p['id']
        here = local.get(pid)
        if sha and sha in by_sha:
            outcome[pid] = ('existing', by_sha[sha], 'pdf')
        elif here and not sha and not here['sha256']:
            outcome[pid] = ('existing', pid, 'id')
        elif not sha and _doi(p.get('doi')) in by_doi:
            outcome[pid] = ('existing', by_doi[_doi(p['doi'])], 'doi')
        elif here and (not sha or sha in _replaced_hashes(ctx, pid)):
            # This library attached or replaced the PDF after the backup: the same paper.
            outcome[pid] = ('existing', pid, 'replaced' if sha else 'id')
        elif here:
            outcome[pid] = ('unresolved', None, 'id_taken')
        elif p.get('filename') and (ctx.files / p['filename']).exists() and _file_sha(ctx.files / p['filename']) != sha:
            outcome[pid] = ('unresolved', None, 'file_taken')
        else:
            outcome[pid] = ('new', pid, 'new')
    return outcome


def _file_sha(path):
    digest = hashlib.sha256()
    with path.open('rb') as f:
        for block in iter(lambda: f.read(1024 * 1024), b''):
            digest.update(block)
    return digest.hexdigest()


def _field_differences(c, p, local_id):
    here = dict(c.execute('SELECT * FROM papers WHERE id=?', (local_id,)).fetchone())
    theirs = dict(p)
    if 'authors' in theirs:
        theirs['authors'] = library_records.new_paper_row({'authors': theirs['authors']}, 'legacy')['authors']
    return [f for f in PAPER_FIELDS if f in here and f in theirs and (here[f] or '') != (theirs[f] or '') and (theirs[f] or '') not in ('', '[]')]


def _merge(ctx, c, z, old, tables, papers):
    """Every database write of a restore, in the caller's open transaction `c`; returns the result (summary, items,
    conflicts and files to place). Commit receipts belong to apply, not to merge heuristics. Writes no file."""
    manifest = json.loads(z.read('manifest.json'))
    source = notes_service.backup_provenance(old, tables, manifest['source_library_id'])
    outcome = _match(ctx, c, papers)
    mapping = {pid: local for pid, (status, local, _) in outcome.items() if status != 'unresolved'}
    items, legacy_folders, files, new_papers = [], [], [], []
    cols = [r[1] for r in c.execute('PRAGMA table_info(papers)')]
    for p in papers:
        status, local, reason = outcome[p['id']]
        item = {'backup_id': p['id'], 'local_id': local, 'title': p.get('title') or '', 'status': status, 'reason': reason,
                'fields': [], 'notes': {'new': 0, 'existing': 0, 'conflicts': 0}}
        items.append(item)
        if status == 'existing':
            item['fields'] = _field_differences(c, p, local)
        if status != 'new':
            continue
        # Old packages stored authors as one string: converted once here (PD-DAT-009), never kept as text.
        row = library_records.new_paper_row({k: p[k] for k in cols if k in p}, 'legacy')
        # Old packages kept a single folder in papers.folder_id: it becomes a membership once folders exist.
        if p.get('folder_id'):
            legacy_folders.append((p['id'], p['folder_id']))
        library_records.insert_paper(c, row)
        new_papers.append(p['id'])
        target = ctx.files / p['filename'] if p.get('filename') else None
        if target is not None and not target.exists():
            files.append({'member': 'pdfs/' + p['filename'], 'target': 'pdfs/' + p['filename'], 'size': z.getinfo('pdfs/' + p['filename']).file_size})
    by_backup = {item['backup_id']: item for item in items}
    counts = {table: {'new': 0, 'existing': 0} for table in TABLES}
    note_result = {'conflicts': [], 'added': [], 'papers': set()}
    attachment_conflicts = []
    for table in TABLES:
        if table not in tables:
            continue
        old_cols = {r[1] for r in old.execute('PRAGMA table_info(' + table + ')')}
        table_cols = [r[1] for r in c.execute('PRAGMA table_info(' + table + ')') if r[1] in old_cols]
        rows = (dict(row) for row in old.execute('SELECT * FROM ' + table))
        if table not in LIBRARY_WIDE:
            rows = ({**d, 'paper_id': mapping[d['paper_id']]} for d in rows if d.get('paper_id') in mapping)
        result = (notes_service.merge_backup_rows(c, table, table_cols, rows, source) if table in notes_service.BACKUP_TABLES
                  else OWNERS[table].merge_backup_rows(c, table, table_cols, rows))
        counts[table] = {'new': result['new'], 'existing': result['existing']}
        if table == 'notes':
            note_result = result
        elif table == 'attachments':
            attachment_conflicts = result['conflicts']
    library_service.restore_legacy_memberships(c, legacy_folders)
    # Per-paper note counts, by the local paper id the notes were merged into.
    by_local = {}
    for item in items:
        if item['local_id']:
            by_local.setdefault(item['local_id'], item)
    old_notes = {}
    for r in old.execute('SELECT id,paper_id FROM notes'):
        old_notes[r['id']] = r['paper_id']
    added = set(note_result['added'])
    conflicted = {x['note_id'] for x in note_result['conflicts']}
    for nid, pid in old_notes.items():
        item = by_backup.get(pid)
        if item is None or item['status'] == 'unresolved':
            continue
        key = 'conflicts' if nid in conflicted else 'new' if nid in added else 'existing'
        item['notes'][key] += 1
    for item in items:
        if item['status'] == 'unresolved':
            item['notes']['skipped'] = sum(1 for pid in old_notes.values() if pid == item['backup_id'])
    # Undo/redo history of the existing papers whose notes change is reset with the merge (PD-DAT-006).
    history = sorted(pid for pid in note_result['papers'] if pid not in new_papers)
    notes_service.reset_history(c, history)
    # Replaced-PDF backups of papers kept under the same id here, written only where this library has none.
    same_id = {pid for pid, (status, local, _) in outcome.items() if status != 'unresolved' and local == pid}
    for info in z.infolist():
        m = REPLACED_ENTRY.fullmatch(info.filename)
        if not info.is_dir() and m and m.group(1) in same_id and not (ctx.data / info.filename).exists():
            files.append({'member': info.filename, 'target': info.filename, 'size': info.file_size})
    summary = {
        'papers': {'new': sum(i['status'] == 'new' for i in items), 'existing': sum(i['status'] == 'existing' for i in items),
                   'conflicts': sum(bool(i['fields']) for i in items), 'unresolved': sum(i['status'] == 'unresolved' for i in items)},
        'notes': {'new': counts['notes']['new'],
                  'existing': counts['notes']['existing'], 'conflicts': len(note_result['conflicts'])},
        'attachments': {'new': counts['attachments']['new'], 'existing': counts['attachments']['existing'], 'conflicts': len(attachment_conflicts)},
        'pdfs': {'new': sum(1 for f in files if f['target'].startswith('pdfs/')), 'bytes': sum(f['size'] for f in files)},
        'replaced_files': sum(1 for f in files if f['target'].startswith(REPLACED_DIR + '/')),
        'history_reset': len(history),
    }
    for group, group_tables in GROUPS.items():
        summary[group] = {'new': sum(counts[t]['new'] for t in group_tables), 'existing': sum(counts[t]['existing'] for t in group_tables)}
    return {'summary': summary, 'items': items, 'note_conflicts': note_result['conflicts'],
            'attachment_conflicts': attachment_conflicts,
            'history_reset': history, 'files': files}


def _view(result):
    """The part of a merge result the user confirms: what apply must still find before it commits."""
    return {k: result[k] for k in ('summary', 'items', 'note_conflicts', 'attachment_conflicts', 'history_reset')}


# ---------------------------------------------------------------- staging

def _staging(ctx):
    return ctx.data / STAGING_DIR


def _dir(ctx, preview_id):
    if not isinstance(preview_id, str) or not PREVIEW_ID.fullmatch(preview_id):
        raise NotFound('恢复预览不存在或已过期，请重新选择备份')
    return _staging(ctx) / preview_id


def _write_json(path, value):
    temporary = path.with_name(path.name + '.tmp')
    try:
        with temporary.open('w') as stream:
            stream.write(json.dumps(value, ensure_ascii=False))
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temporary, path)
        directory = os.open(path.parent, os.O_RDONLY)
        try:
            os.fsync(directory)
        finally:
            os.close(directory)
    finally:
        temporary.unlink(missing_ok=True)


def _load_preview(ctx, preview_id):
    folder = _dir(ctx, preview_id)
    try:
        meta = json.loads((folder / 'preview.json').read_text())
        if (folder / 'backup.zip').stat().st_size != meta['size']:
            raise ValueError('stale')
    except (OSError, ValueError, KeyError, TypeError):
        if folder.is_dir() and not (folder / 'apply.json').exists():
            shutil.rmtree(folder, ignore_errors=True)
        raise NotFound('恢复预览不存在或已过期，请重新选择备份')
    return meta


def _discard(folder):
    if folder.exists():
        shutil.rmtree(folder)


def _space(ctx, summary):
    """Free space against what an apply writes: the new files and the restore point (about the database's size)."""
    needed = summary['pdfs']['bytes'] + (ctx.db.stat().st_size if ctx.db.exists() else 0) + SPACE_MARGIN
    free = shutil.disk_usage(ctx.data).free
    return {'needed': needed, 'free': free, 'enough': free >= needed}


def _preview_view(meta):
    return {k: meta[k] for k in ('id', 'name', 'size', 'created', 'backup_created', 'space', 'source', 'settings', 'choices')} | meta['preview']


def _calculate(ctx, folder):
    with zipfile.ZipFile(folder / 'backup.zip') as z:
        manifest = _check_archive(z)
        incoming = portable.validate_settings(json.loads(z.read('settings.json'))) if 'settings.json' in z.namelist() else None
        with _source(z) as (old, tables, papers):
            c = ctx.connect()
            try:
                c.execute('BEGIN IMMEDIATE')
                result = _merge(ctx, c, z, old, tables, papers)
            except (sqlite3.Error, KeyError, ValueError, TypeError) as error:
                raise _bad('备份中的数据无法合并（' + type(error).__name__ + '），未做任何修改')
            finally:
                c.rollback()
                c.close()
    return result, manifest, portable.settings_preview(ctx, incoming)


def preview(ctx, upload, name):
    """Stage, validate all payloads, then calculate a rolled-back preview."""
    preview_id = uuid.uuid4().hex
    folder = _staging(ctx) / preview_id
    folder.mkdir(parents=True, exist_ok=True)
    folder.chmod(0o700)
    try:
        archive = folder / 'backup.zip'
        with archive.open('wb') as out:
            shutil.copyfileobj(upload, out, length=1024 * 1024)
        original_sha = _file_sha(archive)
        with ctx.lock:
            try:
                with zipfile.ZipFile(archive) as z:
                    manifest = _check_archive(z)
            except (zipfile.BadZipFile, OSError):
                raise _bad('不是有效的 ZIP 文件，未做任何修改')
            legacy = manifest.get('format_version', manifest.get('version')) == 1
            with ctx.connect() as c:
                bindings = library_identity.bindings(c)
                local_source_id = library_identity.read(c)
            binding = next((b for b in bindings if b['artifact_sha256'] == original_sha), None)
            source_id = binding['source_library_id'] if binding else uuid.uuid4().hex if legacy else manifest['source_library_id']
            source = {'library_id': source_id, 'legacy': legacy, 'confirmed': not legacy or bool(binding),
                      'original_sha256': original_sha, 'known_sources': list({**{local_source_id: {'id': local_source_id, 'label': '本机文献库'}},
                          **{b['source_library_id']: {'id': b['source_library_id'], 'label': b['label']} for b in bindings}}.values())}
            if manifest.get('format_version', manifest.get('version')) < FORMAT_VERSION:
                os.replace(archive, folder / 'original.zip')
                _convert_legacy(folder, source_id)
            result, manifest, setting_view = _calculate(ctx, folder)
            now = time.time()
            meta = {'id': preview_id, 'name': str(name or 'backup.zip')[:200], 'size': archive.stat().st_size, 'sha256': _file_sha(archive),
                    'created': now, 'backup_created': manifest.get('created'),
                    'space': _space(ctx, result['summary']), 'preview': _view(result), 'source': source, 'settings': setting_view,
                    'conversion': manifest.get('conversion'),
                    'choices': {'settings_fields': [f['field'] for f in setting_view['fields'] if f['default'] == 'source']}}
            _write_json(folder / 'preview.json', meta)
            for other in _staging(ctx).iterdir():
                if other.is_dir() and other.name != preview_id and not (other / 'apply.json').exists():
                    _discard(other)
        return _preview_view(meta)
    except BaseException:
        _discard(folder)
        raise


def configure(ctx, preview_id, body):
    """Explicit source/field/object choices update the same preview, never target business rows."""
    if not isinstance(body, dict) or set(body) - {'source_library_id', 'settings_fields'}:
        raise InvalidInput('恢复选择格式无效')
    with ctx.lock:
        meta = _load_preview(ctx, preview_id)
        folder = _dir(ctx, preview_id)
        if _file_sha(folder / 'backup.zip') != meta['sha256']:
            raise InvalidInput('预览后备份包已变化，请重新选择')
        source = meta['source']
        if 'source_library_id' in body:
            if not source['legacy']:
                raise InvalidInput('当前备份已含稳定来源，不能重写来源')
            if _file_sha(folder / 'original.zip') != source['original_sha256']:
                raise InvalidInput('预览后备份包已变化，请重新选择')
            sid = body['source_library_id']
            if sid == 'new':
                sid = source['library_id'] if not source['confirmed'] else uuid.uuid4().hex
            if not isinstance(sid, str) or not PREVIEW_ID.fullmatch(sid):
                raise InvalidInput('请选择已知来源或明确登记新来源')
            source.update(library_id=sid, confirmed=True)
            _convert_legacy(folder, sid)
        for field in ('settings_fields',):
            if field in body:
                value = body[field]
                if not isinstance(value, list) or any(not isinstance(v, str) for v in value) or len(value) != len(set(value)):
                    raise InvalidInput('恢复选择列表无效')
                meta['choices'][field] = value
        result, manifest, view = _calculate(ctx, folder)
        available = {f['field'] for f in view['fields']}
        if set(meta['choices']['settings_fields']) - available:
            raise InvalidInput('恢复设置字段不在备份中')
        if set(meta['choices']['settings_fields']) & {f['field'] for f in view['fields'] if f.get('blocked')}:
            raise InvalidInput('其他模型配置含不同地址的本机凭据，已保留本机绑定；请取消该字段后恢复')
        meta.update(size=(folder / 'backup.zip').stat().st_size, sha256=_file_sha(folder / 'backup.zip'),
                    preview=_view(result), settings=view, space=_space(ctx, result['summary']), conversion=manifest.get('conversion'))
        _write_json(folder / 'preview.json', meta)
        return _preview_view(meta)


def read(ctx, preview_id):
    """A waiting preview as it stands (refreshed by an apply that found the library changed)."""
    with ctx.lock:
        return _preview_view(_load_preview(ctx, preview_id))


def cancel(ctx, preview_id):
    """Cancel a preview: its staged ZIP is removed; the library was never changed."""
    folder = _dir(ctx, preview_id)
    with ctx.lock:
        if not folder.is_dir() or (folder / 'apply.json').exists():
            raise NotFound('恢复预览不存在或已过期，请重新选择备份')
        _discard(folder)
    return {'ok': True}


# ---------------------------------------------------------------- applying

def _restore_point(ctx, preview_id):
    """A SQLite snapshot, including note history; verified points expire after 30 days."""
    folder = ctx.data / POINTS_DIR
    folder.mkdir(exist_ok=True)
    target = folder / f'before-restore-{time.strftime("%Y%m%d-%H%M%S")}-{preview_id[:8]}.sqlite3'
    try:
        with ctx.connect() as source:
            dest = sqlite3.connect(target)
            try:
                source.backup(dest)
                if dest.execute('PRAGMA integrity_check').fetchone()[0] != 'ok':
                    raise sqlite3.DatabaseError('integrity_check')
            finally:
                dest.close()
        if ctx.settings_path.exists():
            saved = target.with_suffix('.settings.json')
            _atomic_bytes(saved, ctx.settings_path.read_bytes())
        else:
            _atomic_bytes(target.with_suffix('.settings-absent'), b'')
    except (OSError, sqlite3.Error) as error:
        target.unlink(missing_ok=True)
        raise OperationFailed('恢复点未能生成，恢复没有开始，文献库未修改（' + type(error).__name__ + '）')
    return target


def _return_to(ctx, point):
    """Put the library back to the restore point (after a failure that followed the commit)."""
    source = sqlite3.connect(Path(point).resolve().as_uri() + '?mode=ro', uri=True)
    try:
        tables = {row[0] for row in source.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        if not {'papers', 'folders', 'notes', 'page_text', 'chats'}.issubset(tables) or source.execute('PRAGMA integrity_check').fetchone()[0] != 'ok':
            raise sqlite3.DatabaseError('restore point is incomplete or corrupt')
        with ctx.connect() as dest:
            source.backup(dest)
    finally:
        source.close()
    saved = Path(point).with_suffix('.settings.json')
    if saved.exists():
        _atomic_bytes(ctx.settings_path, saved.read_bytes())
    elif Path(point).with_suffix('.settings-absent').exists():
        ctx.settings_path.unlink(missing_ok=True)


def _atomic_bytes(path, content):
    temporary = path.with_name(path.name + '.restore-' + uuid.uuid4().hex)
    try:
        with temporary.open('xb') as out:
            temporary.chmod(0o600)
            out.write(content)
            out.flush()
            os.fsync(out.fileno())
        os.replace(temporary, path)
        _sync_directory(path.parent)
    finally:
        temporary.unlink(missing_ok=True)


def _sync_directory(path):
    descriptor = os.open(path, os.O_RDONLY)
    try:
        os.fsync(descriptor)
    finally:
        os.close(descriptor)


def _stage_settings(ctx, z, folder, fields):
    if not fields:
        return None
    incoming = portable.validate_settings(json.loads(z.read('settings.json')))
    payload = portable.merged_settings(ctx, incoming, fields)
    _atomic_bytes(folder / 'settings-after.json', payload)
    return {'sha256': hashlib.sha256(payload).hexdigest()}


def _place_settings(ctx, folder, state):
    change = state.get('settings')
    if not change:
        return
    staged = folder / 'settings-after.json'
    if staged.exists():
        if _file_sha(staged) != change['sha256']:
            raise OSError('staged settings digest mismatch')
        os.replace(staged, ctx.settings_path)
        _sync_directory(ctx.settings_path.parent)
        _sync_directory(folder)
    elif not ctx.settings_path.exists() or _file_sha(ctx.settings_path) != change['sha256']:
        raise OSError('placed settings digest mismatch')


def _extract(z, files, folder):
    """Copy the files to place out of the ZIP into the staging directory; replaced PDFs are re-checked by size."""
    staged = folder / 'files'
    for f in files:
        target = staged / f['target']
        target.parent.mkdir(parents=True, exist_ok=True)
        with z.open(f['member']) as incoming, target.open('wb') as out:
            shutil.copyfileobj(incoming, out, length=1024 * 1024)
            out.flush()
            os.fsync(out.fileno())
        if target.stat().st_size != f['size']:
            raise OSError('incomplete file')


def _place_file(source, target):
    """Move one staged file into the library; a separate function so tests can make it fail."""
    target.parent.mkdir(parents=True, exist_ok=True)
    os.replace(source, target)


def _place(ctx, folder, files, placed):
    """Move every staged file to its place, appending each target moved to `placed`. Never overwrites a file."""
    for f in files:
        source, target = folder / 'files' / f['target'], ctx.data / f['target']
        if target.exists():
            if not source.exists():
                continue  # moved before an interruption
            raise FileExistsError(f['target'])
        _place_file(source, target)
        placed.append(target)


def _report(ctx, meta, status, point=None, result=None, error=None, placed=(), note=None):
    folder = ctx.data / REPORTS_DIR
    folder.mkdir(exist_ok=True)
    now = time.time()
    source = meta.get('source', {})
    original = _staging(ctx) / meta['id'] / 'original.zip'
    retained = None
    if source.get('legacy'):
        retained = folder / 'imports' / (source['original_sha256'] + '.zip')
    report = {'id': meta['id'], 'status': status, 'created': now,
              'source': {'name': meta.get('name'), 'sha256': meta.get('sha256'), 'size': meta.get('size'), 'backup_created': meta.get('backup_created')},
              'restore_point': str(point) if point else None, 'error': error, 'note': note,
              'files': sorted(str(Path(p).relative_to(ctx.data)) for p in placed)}
    report.update(source={**report['source'], **source}, settings_restored=meta.get('choices', {}).get('settings_fields', []),
                  original_backup=str(retained) if retained else None,
                  original_backup_staged=str(original) if original.exists() else None,
                  conversion=meta.get('conversion'))
    report.update(_view(result) if result else meta.get('preview', {}))
    stamp = meta.get('operation_created', now)
    identity = meta.get('operation_id', meta['id'])
    report_path = folder / f'{time.strftime("%Y%m%d-%H%M%S", time.localtime(stamp))}-{int(stamp * 1e6) % 1000000:06d}-{identity}.json'
    _write_json(report_path, report)
    from backend.storage import retention
    if status == 'completed' and point:
        for member in (Path(point), Path(point).with_suffix('.settings.json'), Path(point).with_suffix('.settings-absent')):
            if member.exists():
                _point_deadline(Path(point), now)
    return report


def _committed(ctx, state):
    """Only a receipt written by the merge transaction proves that transaction committed."""
    with ctx.connect() as c:
        return c.execute('SELECT 1 FROM restore_operations WHERE operation_id=? AND preview_id=?',
                         (state['operation_id'], state['meta']['id'])).fetchone() is not None


def _forget_operation(ctx, operation_id):
    with ctx.connect() as c:
        c.execute('DELETE FROM restore_operations WHERE operation_id=?', (operation_id,))


def _settle(ctx, folder, state):
    # Remove the journal before its receipt. A crash between these steps only leaves an orphan receipt, never a
    # committed journal falsely classified as uncommitted. Recover cleans orphans after checking preserved journals.
    source = state.get('meta', {}).get('source', {})
    original = folder / 'original.zip'
    if source.get('legacy') and original.exists():
        originals = ctx.data / REPORTS_DIR / 'imports'
        originals.mkdir(parents=True, exist_ok=True)
        target = originals / (source['original_sha256'] + '.zip')
        if _file_sha(original) != source['original_sha256'] or target.exists() and _file_sha(target) != source['original_sha256']:
            raise OSError('preserved legacy original mismatch')
        if not target.exists():
            os.replace(original, target)
            target.chmod(0o600)
        _point_deadline(target, time.time())
    _discard(folder)
    _forget_operation(ctx, state['operation_id'])


def _compensate(ctx, folder, state):
    """Return the database first. If that fails, keep every file and journal so the next start can retry."""
    if _committed(ctx, state):
        _return_to(ctx, state['point'])
    elif state.get('settings'):
        # A previous compensation may already have restored the receipt-bearing DB.
        saved = Path(state['point']).with_suffix('.settings.json')
        if saved.exists():
            _atomic_bytes(ctx.settings_path, saved.read_bytes())
        elif Path(state['point']).with_suffix('.settings-absent').exists():
            ctx.settings_path.unlink(missing_ok=True)
    # Only missing staged sources identify files this operation already moved; a pre-existing collision is kept.
    for file in state['files']:
        if not (folder / 'files' / file['target']).exists():
            (ctx.data / file['target']).unlink(missing_ok=True)


def apply(ctx, preview_id, body=None):
    """The restore gate: never start a second apply or permit later writes over an unsettled compensation."""
    folder = _dir(ctx, preview_id)
    with ctx.lock:
        if any(_staging(ctx).glob('*/apply.json')):
            raise Conflict('上次恢复尚未结算，请排除磁盘错误后重启；原暂存和恢复点仍保留')
        try:
            return _apply(ctx, preview_id, body)
        except Exception:
            if (folder / 'apply.json').exists():
                ctx.restore_pending = '恢复尚未结算，文献库已停止读写以保护资料；暂存和恢复点已保留，请排除磁盘错误后重启。'
            raise


def _apply(ctx, preview_id, body=None):
    """Apply a confirmed preview with an atomic database receipt and a recoverable file phase."""
    folder = _dir(ctx, preview_id)
    meta = {**_load_preview(ctx, preview_id), 'operation_id': uuid.uuid4().hex, 'operation_created': time.time()}
    point = result = state = None
    if body not in (None, {}) and body != meta['choices']:
        raise Conflict('请先更新恢复选择并核对预览')
    if not meta['source']['confirmed']:
        raise InvalidInput('旧备份来源尚未确认，请关联来源或明确登记新来源')
    if _file_sha(folder / 'backup.zip') != meta['sha256']:
        raise InvalidInput('预览后备份包已变化，请重新选择')
    if portable.revision(ctx) != meta['settings']['revision']:
        _, _, meta['settings'] = _calculate(ctx, folder)
        _write_json(folder / 'preview.json', meta)
        raise Conflict('目标设置在预览后已变化，请重新核对设置选择')
    try:
        if not _space(ctx, meta['preview']['summary'])['enough']:
            raise InvalidInput('磁盘空间不足，恢复没有开始，文献库未修改')
        with zipfile.ZipFile(folder / 'backup.zip') as z:
            manifest = _check_archive(z)
            with _source(z) as (old, tables, papers):
                point = _restore_point(ctx, preview_id)
                c = ctx.connect()
                try:
                    c.execute('BEGIN IMMEDIATE')
                    result = _merge(ctx, c, z, old, tables, papers)
                    if _view(result) != meta['preview']:
                        c.rollback()
                        point.unlink(missing_ok=True)
                        point.with_suffix('.settings.json').unlink(missing_ok=True)
                        point.with_suffix('.settings-absent').unlink(missing_ok=True)
                        point = None
                        meta.update(preview=_view(result), space=_space(ctx, result['summary']), backup_created=manifest.get('created'))
                        _write_json(folder / 'preview.json', meta)
                        raise Conflict('文献库在预览后已变化，预览已更新；请重新核对后再应用')
                    _extract(z, result['files'], folder)
                    settings_change = _stage_settings(ctx, z, folder, meta['choices']['settings_fields'])
                    state = {'operation_id': meta['operation_id'], 'phase': 'placing', 'files': result['files'],
                             'point': str(point), 'meta': meta, 'view': _view(result), 'settings': settings_change}
                    if meta['source']['legacy']:
                        library_identity.bind(c, meta['source']['original_sha256'], meta['source']['library_id'], meta['name'], time.time())
                    c.execute('INSERT INTO restore_operations(operation_id,preview_id,created) VALUES(?,?,?)',
                              (state['operation_id'], preview_id, meta['operation_created']))
                    _write_json(folder / 'apply.json', state)
                    c.commit()
                except BaseException:
                    c.rollback()
                    # A commit may succeed before its acknowledgement is lost. Check the receipt on another
                    # connection; if the outcome cannot be read, preserve staging rather than guessing rollback.
                    if state is None or not _committed(ctx, state):
                        (folder / 'apply.json').unlink(missing_ok=True)
                        shutil.rmtree(folder / 'files', ignore_errors=True)
                    raise
                finally:
                    c.close()
    except (Conflict, NotFound):
        raise
    except DomainError as error:
        _report(ctx, meta, 'failed', point, result, error.message)
        raise
    except Exception as error:
        pending = (folder / 'apply.json').exists()
        message = ('恢复提交结果待启动时核对，暂存和恢复点已保留' if pending else '恢复失败，文献库未修改') + '（' + type(error).__name__ + '）'
        _report(ctx, meta, 'failed', point, result, message)
        raise OperationFailed(message)
    placed = []
    try:
        _place(ctx, folder, result['files'], placed)
        _place_settings(ctx, folder, state)
    except Exception as error:
        state['phase'] = 'rollback'
        # This intent must be durable before compensation; otherwise a crash could be resumed as success.
        _write_json(folder / 'apply.json', state)
        try:
            _compensate(ctx, folder, state)
        except (OSError, sqlite3.Error) as rollback_error:
            message = '恢复的文件未能写入，回到恢复前状态也失败；暂存、已放置文件和恢复点已保留，启动时重试（' + type(rollback_error).__name__ + '）'
            _report(ctx, meta, 'failed', point, result, message)
            raise OperationFailed(message)
        message = '恢复的文件未能写入，已回到恢复前的文献库（' + type(error).__name__ + '）'
        _report(ctx, meta, 'failed', point, result, message)
        _settle(ctx, folder, state)
        raise OperationFailed(message)
    report = _report(ctx, meta, 'completed', point, result, placed=placed)
    _settle(ctx, folder, state)
    return report


def reports(ctx, limit=10):
    """The newest saved restore reports, newest first."""
    folder = ctx.data / REPORTS_DIR
    found = []
    for path in sorted(folder.glob('*.json'), reverse=True) if folder.is_dir() else ():
        if path.is_symlink():
            continue
        try:
            item = _retention_report(path)
            if item is not None:
                found.append(item)
                if len(found) == limit:
                    break
        except (OSError, ValueError):
            continue
    return {'folder': str(folder), 'points': str(ctx.data / POINTS_DIR), 'reports': found[:limit]}


# ---------------------------------------------------------------- start-up

def _quarantine(ctx, path, state=None):
    """One-time preservation of an old/invalid journal whose commit cannot be proved. Never infer from row ids."""
    root = ctx.data / QUARANTINE_DIR
    root.mkdir(exist_ok=True)
    target = root / path.name
    if target.exists():
        target = root / (path.name + '-' + uuid.uuid4().hex)
    os.replace(path, target)
    note = '旧恢复日志缺少可靠事务凭据或结构无效，提交结果未判定；原备份、暂存及恢复点已保留：' + str(target)
    _write_json(target / 'quarantine.json', {'reason': note, 'created': time.time()})
    original = state.get('meta') if isinstance(state, dict) else None
    meta = {k: original.get(k) for k in ('name', 'sha256', 'size', 'backup_created')} if isinstance(original, dict) else {}
    _report(ctx, {**meta, 'id': path.name}, 'failed', error=note)


def _current_journal(ctx, path, state):
    """Validate the one live journal format before any file operation; invalid input is evidence to preserve."""
    if (not isinstance(state, dict) or not PREVIEW_ID.fullmatch(str(state.get('operation_id', '')))
            or state.get('phase') not in {'placing', 'rollback'} or not isinstance(state.get('meta'), dict)
            or state['meta'].get('id') != path.name or state['meta'].get('operation_id') != state['operation_id']
            or not isinstance(state.get('view'), dict) or not isinstance(state.get('files'), list)):
        return False
    point = state.get('point')
    if not isinstance(point, str) or Path(point).parent != ctx.data / POINTS_DIR:
        return False
    settings = state.get('settings')
    if settings is not None and (not isinstance(settings, dict) or set(settings) != {'sha256'}
                                 or not re.fullmatch(r'[a-f0-9]{64}', str(settings.get('sha256', '')))):
        return False
    source = state['meta'].get('source', {})
    if not isinstance(source, dict):
        return False
    if source.get('legacy') and (not re.fullmatch(r'[a-f0-9]{64}', str(source.get('original_sha256', '')))
                                 or not PREVIEW_ID.fullmatch(str(source.get('library_id', '')))):
        return False
    for file in state['files']:
        if (not isinstance(file, dict) or not isinstance(file.get('target'), str)
                or not (re.fullmatch(r'pdfs/[a-f0-9]{32}\.pdf', file['target']) or replaced_entry(file['target']))
                or type(file.get('size')) is not int or file['size'] < 0):
            return False
    return True


def recover(ctx):
    """Settle current journals by transactional receipt. Unprovable legacy journals are preserved once in quarantine."""
    folder = _staging(ctx)
    counts = {'kept': 0, 'removed': 0, 'finished': 0, 'discarded': 0, 'quarantined': 0, 'pending': 0}
    if not folder.is_dir():
        return counts
    for path in sorted(folder.iterdir()):
        if not path.is_dir() or not PREVIEW_ID.fullmatch(path.name):
            if path.is_dir():
                shutil.rmtree(path, ignore_errors=True)
            else:
                path.unlink(missing_ok=True)
            counts['removed'] += 1
            continue
        journal = path / 'apply.json'
        if journal.exists():
            state = None
            try:
                state = json.loads(journal.read_text())
                if not _current_journal(ctx, path, state):
                    _quarantine(ctx, path, state)
                    counts['quarantined'] += 1
                    continue
                meta = {**state['meta'], 'preview': state['view']}
                if state['phase'] == 'rollback':
                    _compensate(ctx, path, state)
                    _report(ctx, meta, 'failed', state['point'], error='恢复被中断，启动时已回到恢复前状态')
                    outcome = 'discarded'
                elif _committed(ctx, state):
                    placed = []
                    _place(ctx, path, state['files'], placed)
                    _place_settings(ctx, path, state)
                    _report(ctx, meta, 'completed', state['point'], placed=[ctx.data / f['target'] for f in state['files']], note='恢复在中断后于启动时完成')
                    outcome = 'finished'
                else:
                    _report(ctx, meta, 'failed', state['point'], error='恢复被中断，尚未提交，文献库未修改')
                    outcome = 'discarded'
                _settle(ctx, path, state)
                counts[outcome] += 1
            except (ValueError, KeyError, TypeError):
                # A malformed journal is evidence, not proof of a rollback. Keep all bytes outside the live queue.
                _quarantine(ctx, path, state)
                counts['quarantined'] += 1
            except (OSError, sqlite3.Error):
                # File placement, compensation, receipt lookup or reporting can be retried at the next start.
                # In particular, never remove the last staged copy after a failed compensation.
                counts['pending'] += 1
            continue
        try:
            _load_preview(ctx, path.name)
            counts['kept'] += 1
        except NotFound:
            shutil.rmtree(path, ignore_errors=True)
            counts['removed'] += 1
    # A crash after removing a settled journal but before deleting its receipt leaves only local bookkeeping.
    # Quarantined journals still retain their receipts for diagnosis and manual recovery.
    with ctx.connect() as c:
        for row in c.execute('SELECT operation_id,preview_id FROM restore_operations').fetchall():
            if not (folder / row['preview_id']).exists() and not any((ctx.data / QUARANTINE_DIR).glob(row['preview_id'] + '*')):
                c.execute('DELETE FROM restore_operations WHERE operation_id=?', (row['operation_id'],))
    return counts


def _point_deadline(point, completed):
    marker = point.with_suffix('.retention.json')
    if not marker.exists():
        _write_json(marker, {'verified': completed})


def _retention_time(value):
    if type(value) not in (int, float):
        return False
    try:
        return math.isfinite(value)
    except OverflowError:
        return False


def _retention_report(path):
    item = json.loads(path.read_text())
    # Unrecognized nonempty material proves neither completion nor an expiry.
    # Apply the same object/time checks before registration and later cleanup.
    required = {'id', 'status', 'created', 'source', 'restore_point', 'error', 'note', 'files',
                'settings_restored', 'original_backup', 'original_backup_staged', 'conversion'}
    if (not isinstance(item, dict) or not required <= item.keys() or not _retention_time(item['created'])
            or not isinstance(item.get('id'), str) or not PREVIEW_ID.fullmatch(item['id'])
            or not isinstance(item.get('status'), str) or item['status'] not in {'completed', 'failed'}
            or not isinstance(item.get('source'), dict)):
        return None
    if not {'name', 'sha256', 'size', 'backup_created'} <= item['source'].keys():
        return None
    if any(item[key] is not None and not isinstance(item[key], str)
           for key in ('restore_point', 'error', 'note', 'original_backup', 'original_backup_staged')):
        return None
    if any(not isinstance(item[key], list) or any(not isinstance(value, str) for value in item[key])
           for key in ('files', 'settings_restored')):
        return None
    if item['conversion'] is not None and not isinstance(item['conversion'], dict):
        return None
    view = ('summary', 'items', 'note_conflicts', 'attachment_conflicts', 'history_reset')
    if any(key in item for key in view):
        if not all(key in item for key in view) or not isinstance(item['summary'], dict):
            return None
        if any(not isinstance(item[key], list) for key in view[1:]):
            return None
        counts = {'papers': ('new', 'existing', 'conflicts', 'unresolved'),
                  'notes': ('new', 'existing', 'conflicts'), 'attachments': ('new', 'existing', 'conflicts'),
                  'pdfs': ('new', 'bytes'), **{group: ('new', 'existing') for group in GROUPS}}
        for group, fields in counts.items():
            values = item['summary'].get(group)
            if not isinstance(values, dict) or any(type(values.get(key)) is not int or values[key] < 0 for key in fields):
                return None
        if any(type(item['summary'].get(key)) is not int or item['summary'][key] < 0
               for key in ('replaced_files', 'history_reset')):
            return None
    try:
        # Match the actual JSON response contract, including nested metadata.
        json.dumps(item, ensure_ascii=False, allow_nan=False).encode('utf-8')
    except (ValueError, UnicodeError):
        return None
    return item


def register_retention(ctx):
    # Original reports prove completion. Unknown/unverified snapshots remain intact.
    known = []
    for path in (ctx.data / REPORTS_DIR).glob('*.json'):
        if path.is_symlink():
            continue
        try:
            item = _retention_report(path)
            if item is None:
                continue
            point = Path(item['restore_point']) if item.get('restore_point') else None
            if item.get('status') == 'completed' and point and point.parent == ctx.data / POINTS_DIR and point.is_file():
                known.append((item['created'], point))
            source = item.get('source', {})
            digest = source.get('original_sha256')
            if item.get('status') == 'completed' and source.get('legacy') and isinstance(digest,str) and re.fullmatch('[a-f0-9]{64}',digest):
                original = ctx.data / REPORTS_DIR / 'imports' / (digest+'.zip')
                if original.is_file() and _file_sha(original)==digest:
                    known.append((item['created'],original))
        except (ValueError, TypeError, KeyError, OSError):
            continue
    for created, point in sorted(known):
        _point_deadline(point, created)
    return {(point, created) for created, point in known}


def cleanup_retention(ctx, now):
    from backend.storage import retention
    verified_points = register_retention(ctx)
    count = 0
    markers = [(p,'.sqlite3') for p in (ctx.data / POINTS_DIR).glob('*.retention.json')]
    markers += [(p,'.zip') for p in (ctx.data / REPORTS_DIR / 'imports').glob('*.retention.json')]
    for marker, suffix in markers:
        if marker.is_symlink():
            continue
        try:
            completed = json.loads(marker.read_text())['verified']
            if not _retention_time(completed) or completed + retention.SECONDS > now:
                continue
        except (ValueError, KeyError, TypeError):
            continue
        point = marker.with_suffix('').with_suffix(suffix)
        # A derived marker alone cannot prove completion when its original
        # report is unknown or unreadable; keep that material without renewal.
        if suffix == '.sqlite3':
            if (point, completed) not in verified_points:
                continue
        # _settle also writes markers for its hash-verified converted ZIPs.
        # Their source is the current content-addressed managed filename, not
        # the snapshot report's earlier completion timestamp.
        elif not re.fullmatch(r'[a-f0-9]{64}', point.stem) or point.exists() and (not point.is_file() or _file_sha(point) != point.stem):
            continue
        members = (point, point.with_suffix('.settings.json'), point.with_suffix('.settings-absent')) if suffix=='.sqlite3' else (point,)
        for member in members:
            retention.remove(ctx, member.relative_to(ctx.data))
        marker.unlink()
        count += 1
    for path in (ctx.data / REPORTS_DIR).glob('*.json'):
        if path.is_symlink():
            continue
        try:
            item = _retention_report(path)
            if item is None or item['created'] + retention.SECONDS > now:
                continue
        except (ValueError, KeyError, TypeError):
            continue
        path.unlink()
        count += 1
    return count
