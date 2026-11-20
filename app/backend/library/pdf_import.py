"""PDF import shared by the web upload and MCP import_pdf: one deduplication, attach and folder rule (PD-LIB, PD-MCP-004).

`ingest` reads the PDF outside the write lock, then stores it in one transaction. A caller that keeps its own
progress (MCP tasks) passes `record(c, result)`, which runs in that same transaction before it commits. `source`
(('local', '') for a web upload, ('web', url) for the browser extension) is recorded on the returned paper, new or
duplicate, in that transaction too; callers without a known origin (MCP, ReadPaper, demo) pass none.
"""
import hashlib
import re
import time
import uuid
from pathlib import Path

import pymupdf as fitz
from fastapi import HTTPException

from backend.library import folders as library_folders
from backend.library import ids as paper_ids
from backend.library import records
from backend.library import sources as paper_sources
from backend.library.records import unpack

MAX_BYTES = 80 * 1024 * 1024
MAX_PAGES = 1500


def read_pdf(raw, name):
    """Text, page count and first metadata guesses of one PDF; raises HTTPException for unreadable files."""
    try:
        doc = fitz.open(stream=raw, filetype='pdf')
    except Exception:
        raise HTTPException(400, '无法读取 PDF 文件')
    try:
        if doc.is_encrypted or not len(doc):
            raise HTTPException(400, '请先解密 PDF；空白文档无法导入')
        if len(doc) > MAX_PAGES:
            raise HTTPException(400, '单份文档最多 1500 页')
        texts = [page.get_text(sort=True) for page in doc]
        full = '\n'.join(texts)
        meta = doc.metadata or {}
        doi = re.search(r'10\.\d{4,9}/[^\s<>"\]]+', full[:18000])
        year = re.search(r'\b(19\d{2}|20\d{2})\b', texts[0])
        title = meta.get('title', '').strip()
        if not title or title.lower().endswith(('.docx', '.pdf')):
            candidates = [(s.get('size', 0), s['text']) for b in doc[0].get_text('dict')['blocks'] if 'lines' in b for line in b['lines'] for s in line['spans'] if len(s['text'].strip()) > 8]
            title = max(candidates, default=(0, Path(name).stem))[1]
        return {'pages': len(doc), 'texts': texts, 'full': full, 'title': title, 'author': (meta.get('author') or '').strip(),
                'year': year.group(0) if year else '', 'doi': doi.group(0).rstrip('.,;') if doi else ''}
    finally:
        doc.close()


def _paper_result(c, pid):
    return library_folders.memberships(c, [unpack(c.execute('SELECT * FROM papers WHERE id=?', (pid,)).fetchone())])[0]


def ingest(ctx, raw, name, folders=(), attach_to=None, demo=False, record=None, source=None):
    """Import one PDF. Returns {'paper', 'duplicate'}; same bytes return the existing record (never a second copy).

    attach_to binds the PDF to an existing record without one. When the same bytes already belong to another
    record, that record is returned as the duplicate and the attach target and folders stay unchanged."""
    if len(raw) > MAX_BYTES:
        raise HTTPException(413, '单个 PDF 最大 80 MB')
    folders = list(folders)
    digest = hashlib.sha256(raw).hexdigest()
    with ctx.connect() as c:
        if folders:
            library_folders.validate(c, folders)
        known = c.execute('SELECT 1 FROM papers WHERE sha256=?', (digest,)).fetchone()
    # Parse outside the write lock; a known duplicate needs no parsing.
    parsed = None if known else read_pdf(raw, name)
    if attach_to and not known:
        if ctx.paper(attach_to)['filename']:
            raise HTTPException(409, '此文献已有关联 PDF')
    with ctx.lock:
        c = ctx.connect()
        written = None
        try:
            c.execute('BEGIN IMMEDIATE')
            if folders:
                library_folders.validate(c, folders)
            same = c.execute('SELECT id FROM papers WHERE sha256=?', (digest,)).fetchone()
            if same:
                if folders and not (attach_to and same['id'] != attach_to):
                    c.executemany('INSERT OR IGNORE INTO paper_folders(paper_id,folder_id) VALUES(?,?)', [(same['id'], fid) for fid in folders])
                result = {'paper': _paper_result(c, same['id']), 'duplicate': True}
            else:
                if parsed is None:
                    parsed = read_pdf(raw, name)  # the earlier duplicate was deleted meanwhile
                if attach_to:
                    existing = c.execute('SELECT filename FROM papers WHERE id=?', (attach_to,)).fetchone()
                    if existing is None:
                        raise HTTPException(404, '文献不存在')
                    if existing['filename']:
                        raise HTTPException(409, '此文献已有关联 PDF')
                pid = attach_to or uuid.uuid4().hex
                filename = pid + '.pdf'
                now = time.time()
                written = ctx.files / filename
                written.write_bytes(raw)
                if attach_to:
                    c.execute('UPDATE papers SET filename=?,sha256=?,pages=?,fulltext=?,updated=? WHERE id=?', (filename, digest, parsed['pages'], parsed['full'], now, pid))
                else:
                    records.insert_paper(c, records.new_paper_row({
                        'id': pid, 'title': parsed['title'][:600], 'authors': [parsed['author']], 'year': parsed['year'], 'doi': parsed['doi'],
                        'filename': filename, 'sha256': digest, 'pages': parsed['pages'], 'created': now, 'updated': now,
                        'fulltext': parsed['full'], 'demo': int(demo)}, 'source'))
                c.executemany('INSERT OR IGNORE INTO paper_folders(paper_id,folder_id) VALUES(?,?)', [(pid, fid) for fid in folders])
                if attach_to:
                    paper_ids.assign(c, pid)
                c.executemany('INSERT INTO page_text VALUES(?,?,?)', [(pid, n + 1, t) for n, t in enumerate(parsed['texts'])])
                result = {'paper': _paper_result(c, pid), 'duplicate': False}
            if source is not None:
                paper_sources.add(c, result['paper']['id'], *source)
            if record is not None:
                record(c, result)
            c.commit()
            written = None
            return result
        except BaseException:
            c.rollback()
            if written is not None:
                written.unlink(missing_ok=True)
            raise
        finally:
            c.close()
