"""PDF import shared by the web upload and MCP import_pdf: one deduplication, attach and folder rule (PD-LIB, PD-MCP-004).

`ingest` reads the PDF outside the write lock, then stores it in one transaction. A caller that keeps its own
progress (MCP tasks) passes `record(c, result)`, which runs in that same transaction before it commits. `source`
(('local', '') for a web upload, ('web', url) for the browser extension) is recorded on the returned paper, new or
duplicate, in that transaction too; callers without a known origin (MCP, ReadPaper, demo) pass none.
`demo` builds the demonstration PDF (PyMuPDF) once and imports it like any other.
"""
import hashlib
import re
import time
import uuid
from pathlib import Path

import pymupdf as fitz

from backend.shared.errors import Conflict, InvalidInput, NotFound, TooLarge
from backend.library import folders as library_folders
from backend.library import ids as paper_ids
from backend.library import records
from backend.library import sources as paper_sources
from backend.library.records import unpack

MAX_BYTES = 80 * 1024 * 1024
MAX_PAGES = 1500


def read_pdf(raw, name):
    """Text, page count and first metadata guesses of one PDF; raises InvalidInput for unreadable files."""
    try:
        doc = fitz.open(stream=raw, filetype='pdf')
    except Exception:
        raise InvalidInput('无法读取 PDF 文件')
    try:
        if doc.is_encrypted or not len(doc):
            raise InvalidInput('请先解密 PDF；空白文档无法导入')
        if len(doc) > MAX_PAGES:
            raise InvalidInput('单份文档最多 1500 页')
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
        raise TooLarge('单个 PDF 最大 80 MB')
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
            raise Conflict('此文献已有关联 PDF')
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
                        raise NotFound('文献不存在')
                    if existing['filename']:
                        raise Conflict('此文献已有关联 PDF')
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


def demo(ctx):
    """Import the demonstration guide once: {'paper', 'duplicate'}; an existing demo paper is returned as the duplicate."""
    existing = records.demo_paper(ctx)
    if existing:
        return {'paper': unpack(existing), 'duplicate': True}
    doc = fitz.open()
    sections = [
        ('A calmer way to read research', 'PAPERDESK  /  INTERACTIVE READING GUIDE', [
            ('Your research, in one place', 'This is a demonstration document created for PaperDesk, not a published research paper. Import your own PDFs to build a private, durable research library.'),
            ('01  Read with context', 'Select a sentence to highlight it, add an anchored note, or translate it with your chosen model. Notes remember their original page. Click a note to return to its evidence.'),
            ('02  Keep figures close', 'Open the Figures tab to inspect embedded images. For vector figures and tables, use the crop tool to pin any region beside the text. Figure 1 on page 2 illustrates this workflow.'),
            ('03  Make knowledge portable', 'Your documents live on this computer. Export notes as Markdown, citations as BibTeX, or a PDF with annotations. A complete backup contains the library and original PDFs.'),
        ]),
        ('From a paper to an idea', 'READING WORKFLOW', [
            ('A deliberate reading loop', 'Start with a question. Read the abstract and methods, inspect figures, and record the evidence supporting each conclusion. Distinguish observations from interpretations.'),
            ('Figure 1. A simple reading workflow', 'Import a paper, read with context, capture an observation, and connect it to the next question. The diagram below is an illustrative image, not experimental data.'),
            ('Try this now', 'Select this sentence and save an excerpt. Then open the Notes tab to find your note. You can also drag a rectangle with the crop tool to pin Figure 1.'),
        ]),
        ('An assistant you can choose', 'LOCAL FIRST / OPEN FORMATS', [
            ('Bring your own model', 'PaperDesk can connect to a local Ollama server or a compatible Chat Completions endpoint. A running model is required for translation and AI answers. No simulated answer is substituted when the model is unavailable.'),
            ('Review before sending', 'For a remote endpoint, review the full request before clicking Send. The preview shows exactly which paper text will leave your computer. Local reading, annotations, search and exports require no remote model.'),
            ('References', '[1] PaperDesk. Local reading guide. Demonstration material, 2026.\n\n[2] PaperDesk. Portable notes and backups. Demonstration material, 2026.'),
        ]),
    ]
    for i, (title, eyebrow, paras) in enumerate(sections):
        page = doc.new_page(width=595, height=842)
        page.draw_rect(fitz.Rect(0, 0, 595, 8), color=(.14, .35, .30), fill=(.14, .35, .30))
        page.insert_text((55, 63), eyebrow, fontsize=9, color=(.27, .45, .40))
        page.insert_textbox(fitz.Rect(55, 95, 540, 175), title, fontsize=27, fontname='hebo', color=(.12, .20, .18))
        y = 195
        for heading, paragraph in paras:
            page.insert_text((55, y), heading, fontsize=13, fontname='hebo', color=(.16, .27, .23))
            page.insert_textbox(fitz.Rect(55, y + 16, 535, y + 115), paragraph, fontsize=11, lineheight=1.55, color=(.27, .31, .29))
            y += 130
        if i == 1:
            diagram = fitz.open()
            d = diagram.new_page(width=480, height=90)
            for j, label in enumerate(['IMPORT', 'READ', 'CAPTURE', 'CONNECT']):
                x = 5 + j * 120
                d.draw_rect(fitz.Rect(x, 15, x + 105, 75), fill=(.88, .94, .91), color=(.65, .80, .74))
                d.insert_text((x + 13, 50), label, fontsize=11, color=(.13, .32, .26))
            image = d.get_pixmap(matrix=fitz.Matrix(2, 2)).tobytes('png')
            page.insert_image(fitz.Rect(55, 620, 535, 710), stream=image)
            diagram.close()
        page.insert_text((55, 800), 'PaperDesk demonstration  |  No scientific claims or real research data', fontsize=8, color=(.5, .55, .52))
        page.insert_text((525, 800), str(i + 1), fontsize=9)
    doc.set_metadata({'title': 'A calmer way to read research', 'author': 'PaperDesk · Demo'})
    raw = doc.tobytes()
    doc.close()
    result = ingest(ctx, raw, 'PaperDesk-reading-guide.pdf', [], None, True)
    records.update_paper(ctx, result['paper']['id'], {'tags': ['使用指南', '示例文献'], 'year': '2026', 'journal': 'PaperDesk Guide'})
    return result
