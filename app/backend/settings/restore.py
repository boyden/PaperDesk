"""Merge a PaperDesk backup ZIP into the library. Existing records and files are never overwritten.

New papers go through the library's one new-paper write (records.new_paper_row with the legacy author rule, then
records.insert_paper); every other column of a restored paper is copied as stored in the backup.

Settings writes no other domain's table itself (ADR-07 D10): each table's rows go to its owner's `merge_backup_rows`
(listed in the owner's BACKUP_TABLES) inside this one restore transaction, in the order of TABLES below.
"""
import hashlib
import json
import re
import shutil
import sqlite3
import tempfile
from pathlib import Path

from backend.analysis import service as analysis_service
from backend.library import records as library_records
from backend.library import service as library_service
from backend.notes import service as notes_service
from backend.reading import service as reading_service
from backend.translation import service as translation_service

# Backups of replaced PDFs (library.pdf_import.replace_pdf): replaced-pdfs/<paper id>/<folder>/previous.pdf|anchors.json.
REPLACED_DIR = 'replaced-pdfs'
REPLACED_ENTRY = re.compile(r'replaced-pdfs/[a-f0-9]{32}/[A-Za-z0-9_-]{1,80}/(?:previous\.pdf|anchors\.json)')


def replaced_entry(name):
    """Whether a ZIP member name is one replaced-PDF backup file (and so safe to write under the data directory)."""
    return bool(REPLACED_ENTRY.fullmatch(name))


def merge_replaced(ctx, z):
    """Write the backup's replaced-PDF files that this data directory does not have yet; returns how many."""
    written = 0
    for info in z.infolist():
        if info.is_dir() or not replaced_entry(info.filename):
            continue
        target = ctx.data / info.filename
        if target.exists():
            continue
        target.parent.mkdir(parents=True, exist_ok=True)
        try:
            with z.open(info) as incoming, open(target, 'xb') as out:
                shutil.copyfileobj(incoming, out, length=1024 * 1024)
        except FileExistsError:
            continue
        except BaseException:
            target.unlink(missing_ok=True)
            raise
        written += 1
    return written


# Paper-owned and library tables merged after the papers, in this order; OWNERS maps each to its owner's merge.
TABLES = ('folders', 'folder_order', 'paper_folders', 'sidebar_order', 'readpaper_sources', 'readpaper_migrations', 'page_text', 'notes', 'note_creation_receipts', 'translation_task_notes', 'translation_task_note_members', 'chats', 'translations', 'translation_batches', 'attachments', 'reading_activity', 'translation_jobs', 'translation_job_units', 'figure_regions', 'paper_sources')
OWNERS = {table: owner.merge_backup_rows for owner in (library_service, notes_service, translation_service, reading_service, analysis_service)
          for table in owner.BACKUP_TABLES}


def merge(ctx, z):
    """Merge the open backup ZipFile z; returns {'imported', 'skipped'}.

    Raises ValueError, KeyError, zipfile.BadZipFile or sqlite3.Error for an invalid or damaged backup."""
    entries = z.infolist()
    # SQLite contains all legal attachment bytes and can itself exceed
    # 512 MiB. Keep the archive/expanded/entry-count budgets, exempting
    # only the one required database member from the per-resource cap.
    if (len(entries) > 50000 or len({i.filename for i in entries}) != len(entries)
            or sum(i.file_size for i in entries) > 20 * 1024 ** 3
            or any(i.file_size > 512 * 1024 ** 2 and i.filename != 'library.sqlite3' for i in entries)):
        raise ValueError('backup too large')
    manifest = json.loads(z.read('manifest.json'))
    if manifest.get('app') != 'PaperDesk' or manifest.get('version') != 1:
        raise ValueError('unsupported backup')
    with tempfile.TemporaryDirectory() as temp:
        source = Path(temp) / 'library.sqlite3'
        with z.open('library.sqlite3') as incoming, source.open('wb') as target:
            shutil.copyfileobj(incoming, target, length=1024 * 1024)
        old = sqlite3.connect('file:' + str(source) + '?mode=ro', uri=True)
        old.row_factory = sqlite3.Row
        old.execute('PRAGMA trusted_schema=OFF')
        tables = {r[0] for r in old.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        if not {'papers', 'folders', 'notes', 'page_text', 'chats'}.issubset(tables):
            raise ValueError('invalid schema')
        papers = [dict(r) for r in old.execute('SELECT * FROM papers')]
        for p in papers:
            if not re.fullmatch(r'[a-f0-9]{32}', p['id']):
                raise ValueError('invalid paper id')
            if p['filename'] and p['filename'] != p['id'] + '.pdf':
                raise ValueError('invalid filename')
            if p['filename']:
                content = z.read('pdfs/' + p['filename'])
                if hashlib.sha256(content).hexdigest() != p['sha256']:
                    raise ValueError('PDF checksum mismatch')
        imported = 0
        legacy_folders = []
        with ctx.lock, ctx.connect() as c:
            accepted = set()
            if 'paper_short_ids' in tables:
                library_service.restore_reservations(c, old.execute('SELECT short_id,paper_id FROM paper_short_ids'))
            for p in papers:
                exists = c.execute('SELECT id FROM papers WHERE id=? OR (sha256 IS NOT NULL AND sha256=?)', (p['id'], p['sha256'])).fetchone()
                if exists:
                    continue
                cols = [r[1] for r in c.execute('PRAGMA table_info(papers)') if r[1] in p and r[1] != 'short_id']
                # Old packages stored authors as one string: converted once here (PD-DAT-009), never kept as text.
                row = library_records.new_paper_row({k: p[k] for k in cols}, 'legacy')
                # Old packages kept a single folder in papers.folder_id: it becomes a membership once folders exist.
                if p.get('folder_id'):
                    legacy_folders.append((p['id'], p['folder_id']))
                library_records.insert_paper(c, row, p.get('short_id'))
                if p['filename']:
                    (ctx.files / p['filename']).write_bytes(z.read('pdfs/' + p['filename']))
                accepted.add(p['id'])
                imported += 1
            for table in TABLES:
                if table not in tables:
                    continue
                old_cols = {r[1] for r in old.execute('PRAGMA table_info(' + table + ')')}
                cols = [r[1] for r in c.execute('PRAGMA table_info(' + table + ')') if r[1] in old_cols]
                rows = (dict(row) for row in old.execute('SELECT * FROM ' + table))
                if table not in ('folders', 'folder_order'):
                    rows = (d for d in rows if d['paper_id'] in accepted)
                OWNERS[table](c, table, cols, rows)
            library_service.restore_legacy_memberships(c, legacy_folders)
        old.close()
    with ctx.lock:
        merge_replaced(ctx, z)
    return {'imported': imported, 'skipped': len(papers) - imported}
