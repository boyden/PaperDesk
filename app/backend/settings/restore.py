"""Merge a PaperDesk backup ZIP into the library. Existing records are never overwritten.

New papers go through the library's one new-paper write (records.new_paper_row with the legacy author rule, then
records.insert_paper); every other column of a restored paper is copied as stored in the backup.
"""
import hashlib
import json
import re
import shutil
import sqlite3
import tempfile
from pathlib import Path

from backend.library import ids as paper_ids
from backend.library import records as library_records

# Paper-owned and library tables merged after the papers, in this order.
TABLES = ('folders', 'folder_order', 'paper_folders', 'sidebar_order', 'readpaper_sources', 'readpaper_migrations', 'page_text', 'notes', 'note_creation_receipts', 'translation_task_notes', 'translation_task_note_members', 'chats', 'translations', 'translation_batches', 'attachments', 'reading_activity', 'translation_jobs', 'translation_job_units', 'figure_regions', 'paper_sources')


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
                paper_ids.restore_reservations(c, old.execute('SELECT short_id,paper_id FROM paper_short_ids'))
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
                for row in old.execute('SELECT * FROM ' + table):
                    d = dict(row)
                    if table not in ('folders', 'folder_order') and d['paper_id'] not in accepted:
                        continue
                    if table == 'translation_jobs' and d.get('status') in {'running', 'pausing'}:
                        d['status'] = 'paused'
                    if table == 'translation_job_units' and d.get('status') == 'running':
                        d['status'] = 'pending'
                    c.execute('INSERT OR IGNORE INTO ' + table + '(' + ','.join(cols) + ') VALUES(' + ','.join('?' for _ in cols) + ')', [d[k] for k in cols])
            c.executemany('INSERT OR IGNORE INTO paper_folders(paper_id,folder_id) SELECT ?,? WHERE EXISTS(SELECT 1 FROM folders WHERE id=?)',
                          [(pid, fid, fid) for pid, fid in legacy_folders])
        old.close()
    return {'imported': imported, 'skipped': len(papers) - imported}
