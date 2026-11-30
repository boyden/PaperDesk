"""PDF import shared by pending_imports (web upload and browser extension) and MCP import_pdf: one deduplication, attach
and folder rule (PD-LIB, PD-MCP-004). The title judgement before a new paper is written lives in pending_imports.

`ingest` reads the PDF outside the write lock, then stores it in one transaction. A caller that keeps its own
progress (MCP tasks) passes `record(c, result)`, which runs in that same transaction before it commits. `source`
(('local', '') for a web upload, ('web', page_url) for the browser extension) becomes the current source of the PDF this
call writes (a new paper or an added PDF), in that transaction too; identical bytes already in the library write no PDF
and leave the existing paper's source unchanged. Callers without a known origin (MCP, ReadPaper, demo) pass none.
`replace_pdf` takes the same `source` for the replacing PDF and records it in the replacement's transaction.
`demo` builds the demonstration PDF (PyMuPDF) once and imports it like any other.
`replace_pdf` swaps the PDF of a paper that already has one (PD-REF-003) and keeps no copy of the old file;
`recover_replacements` settles one interrupted by a crash at the next start.
"""
import hashlib
import os
import re
import sqlite3
import time
import uuid
from pathlib import Path

import pymupdf as fitz

from backend.shared.errors import Conflict, InvalidInput, NotFound, OperationFailed, TooLarge
from backend.analysis import service as analysis_service
from backend.library import folders as library_folders
from backend.library import records
from backend.library import rules as library_rules
from backend.library import service as library_service
from backend.library.records import unpack
from backend.notes import service as notes_service
from backend.reading import service as reading_service
from backend.translation import service as translation_service

MAX_BYTES = 80 * 1024 * 1024
MAX_PAGES = 1500
MAX_TITLE_TEXT = 600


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
        meta_title = title = (meta.get('title') or '').strip()
        blocks = doc[0].get_text('dict')['blocks']
        lines = [line for b in blocks for line in b.get('lines', [])]
        year = library_rules.pdf_year(texts[0], [''.join(span['text'] for span in line['spans']) for line in lines])
        heading = _heading(blocks)
        xmp = _xmp(doc)
        authors = library_rules.pdf_authors(meta.get('author'), texts[:2], library_rules.xmp_creators(xmp))
        venue = library_rules.pdf_venue(xmp, meta.get('subject') or '', _margin_lines(doc[0], lines),
                                        doi.group(0).rstrip('.,;') if doi else '', [_line_text(line) for line in lines])
        if not venue:
            venue = library_rules.pdf_running_venue([_running_lines(doc[n]) for n in range(min(3, len(doc)))])
        heading_trusted = not title.isdecimal() or _numeric_title_heading(lines, heading, authors)
        if title.isdecimal() and heading_trusted:
            # Some publisher files put a manuscript number in Title. Prefer a
            # distinct printed heading only when its typography separates it
            # from body text; a numeric work name alone is not an error.
            title = heading
        if not title or title.lower().endswith(('.docx', '.pdf')):
            # The largest span; the whole heading run when it holds that span (a title set over two lines).
            candidates = [(s.get('size', 0), s['text']) for line in lines for s in line['spans'] if len(s['text'].strip()) > 8 and not library_rules.arxiv_stamp(s['text'])]
            title = max(candidates, default=(0, ''))[1]
            if title.strip() and title.strip() in heading and library_rules.usable_title(heading):
                title = heading
        return {'pages': len(doc), 'texts': texts, 'full': full, 'title': title or Path(name).stem, 'authors': authors,
                'year': year, 'doi': doi.group(0).rstrip('.,;') if doi else '', 'venue': venue,
                # Title evidence for the same-title check of pending_imports (comparison only); never the file name.
                'title_evidence': [t for t in (meta_title, heading if heading_trusted else '', title) if t]}
    finally:
        doc.close()


def _line_text(line):
    return ''.join(span['text'] for span in line['spans'])


def _numeric_title_heading(lines, heading, authors):
    """A numeric metadata value is not enough reason to trust the largest type.

    Require a single prominent heading above the surrounding text's common
    type size. Another plausible heading between those levels is ambiguous
    (for example, a masthead followed by an article title); leave it unconfirmed.
    """
    if not library_rules.usable_title(heading):
        return False
    typed = [(round(max(s.get('size', 0) for s in line['spans']), 1), _line_text(line).strip())
             for line in lines if _line_text(line).strip() and not _line_text(line).strip().isdecimal()]
    surrounding = [(size, text) for size, text in typed if text not in heading]
    if not surrounding:
        return False
    counts = {}
    for size, text in surrounding:
        counts[size] = counts.get(size, 0) + 1
    body_size = min(counts, key=lambda size: (-counts[size], size))
    if max(size for size, text in typed) <= body_size + .5:
        return False
    for size, text in surrounding:
        if size <= body_size + .5 or not library_rules.usable_title(text):
            continue
        # A verified author line may use a size between the title and body.
        remainder = library_rules.title_key(text)
        for name in authors:
            remainder = remainder.replace(library_rules.title_key(name), '')
        if re.search(r'[^\W\d_]', re.sub(r'\band\b', '', remainder), re.UNICODE):
            return False
    return True


def _xmp(doc):
    try:
        return doc.get_xml_metadata() or ''
    except Exception:
        return ''


def _margin_lines(page, lines):
    """The first page's header and footer lines (top fifth, bottom quarter), where a venue is printed (PD-LIB-003)."""
    height = page.rect.height or 1
    return [_line_text(line) for line in lines if line['bbox'][1] < height * 0.2 or line['bbox'][3] > height * 0.75]


def _running_lines(page):
    """Tight running-head/footer bands only; the cover fallback never inspects body citations."""
    height = page.rect.height or 1
    return [_line_text(line) for block in page.get_text('dict')['blocks'] for line in block.get('lines', [])
            if line['bbox'][1] < height * .1 or line['bbox'][3] > height * .92]


def _heading(blocks):
    """The first page's heading: the first run of consecutive lines set in its largest font, joined (a title over
    several lines), or ''. An arXiv margin stamp is not part of it."""
    lines = []
    for block in blocks:
        for line in block.get('lines', []):
            text = ''.join(span['text'] for span in line['spans']).strip()
            if text and not library_rules.arxiv_stamp(text):
                lines.append((max(span.get('size', 0) for span in line['spans']), text, line['bbox']))
    sizes = [size for size, text, box in lines if len(text) >= 2]
    if not sizes:
        return ''
    top, run = max(sizes) - 0.5, []
    previous = None
    for size, text, box in lines:
        if size >= top:
            run.append(text)
            previous = box
            if len(run) == 6:
                break
        elif run:
            # Manuscript line numbers can be emitted between title lines.
            # Skip only a smaller number beside the preceding printed line,
            # never a number within the heading's own horizontal extent.
            if text.isdecimal() and previous and (box[2] < previous[0] or box[0] > previous[2]) and box[1] < previous[3] and box[3] > previous[1]:
                continue
            break
    return ' '.join(run)[:MAX_TITLE_TEXT]


def _paper_result(c, pid):
    return library_folders.memberships(c, [unpack(c.execute('SELECT * FROM papers WHERE id=?', (pid,)).fetchone())])[0]


def ingest(ctx, raw, name, folders=(), attach_to=None, demo=False, record=None, source=None, parsed=None, title=None, page_venue='',
           page_authors=()):
    """Import one PDF. Returns {'paper', 'duplicate'}; same bytes return the existing record (never a second copy).

    attach_to binds the PDF to an existing record without one. When the same bytes already belong to another
    record, that record is returned as the duplicate and the attach target and folders stay unchanged.
    `parsed` is this file's `read_pdf` result when the caller already read it; `title` (a title the user confirmed in
    in pending_imports) replaces the extracted title of a new paper. The venue is `rules.import_venue` of
    `page_venue` (the matched article page's structured venue, extension only) and the PDF's own: a new paper stores
    it as automatic; an added PDF applies `rules.venue_change` to the record's venue (PD-LIB-003). A new paper's
    authors are `rules.import_authors` of `page_authors` (the matched page's list, extension only) and the PDF's own;
    an added PDF never changes the record's authors."""
    if len(raw) > MAX_BYTES:
        raise TooLarge('单个 PDF 最大 80 MB')
    folders = list(folders)
    digest = hashlib.sha256(raw).hexdigest()
    with ctx.connect() as c:
        if folders:
            library_folders.validate(c, folders)
        known = c.execute('SELECT 1 FROM papers WHERE sha256=?', (digest,)).fetchone()
    # Parse outside the write lock; a known duplicate needs no parsing.
    if parsed is None and not known:
        parsed = read_pdf(raw, name)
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
                venue = library_rules.import_venue(page_venue, parsed.get('venue', ''))
                if attach_to:
                    c.execute('UPDATE papers SET filename=?,sha256=?,pages=?,fulltext=?,updated=? WHERE id=?', (filename, digest, parsed['pages'], parsed['full'], now, pid))
                    records.apply_venue(c, pid, venue)
                else:
                    records.insert_paper(c, records.new_paper_row({
                        'id': pid, 'title': (title or parsed['title'])[:600], 'authors': library_rules.import_authors(page_authors, parsed['authors']),
                        'year': parsed['year'], 'doi': parsed['doi'], 'journal': venue, 'journal_provenance': 'auto' if venue else '',
                        'filename': filename, 'sha256': digest, 'pages': parsed['pages'], 'created': now, 'updated': now,
                        'fulltext': parsed['full'], 'demo': int(demo)}, 'source'))
                c.executemany('INSERT OR IGNORE INTO paper_folders(paper_id,folder_id) VALUES(?,?)', [(pid, fid) for fid in folders])
                c.executemany('INSERT INTO page_text VALUES(?,?,?)', [(pid, n + 1, t) for n, t in enumerate(parsed['texts'])])
                result = {'paper': _paper_result(c, pid), 'duplicate': False}
            if source is not None and not result['duplicate']:
                library_service.record_source(c, result['paper']['id'], *source, digest)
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


def _write_synced(path, data):
    with open(path, 'xb') as f:
        f.write(data)
        f.flush()
        os.fsync(f.fileno())


def _sync_directory(path):
    try:
        fd = os.open(path, os.O_RDONLY)
    except OSError:
        return
    try:
        os.fsync(fd)
    except OSError:
        pass
    finally:
        os.close(fd)


def _other_paper(c, digest, pid):
    other = c.execute('SELECT id,title FROM papers WHERE sha256=? AND id<>?', (digest, pid)).fetchone()
    if other:
        title = (other['title'] or '').strip()
        raise Conflict('这个 PDF 已属于文献库中的另一篇：《' + (title[:120] + ('…' if len(title) > 120 else '')) + '》；未替换，两篇文献都未改动')


REPLACING = '.replacing-'           # the new PDF being written, before it is moved over the paper's file
PREVIOUS = '.replace-previous-'     # the paper's current PDF, held only until the replacement commits


def _hold_previous(target, held):
    """Keep the current PDF reachable under `held` until the commit: a hard link (no copy) where the disk allows it."""
    try:
        os.link(target, held)
    except OSError:
        _write_synced(held, target.read_bytes())


def replace_pdf(ctx, pid, raw, name, record=None, parsed=None, source=None, page_venue=''):
    """Replace the PDF of a paper that already has one (PD-REF-003). Returns {'paper', 'replaced', ...}.

    The paper keeps its ID, metadata, folders, tags, attachments and notes. Validation is the import's (signature,
    80 MB, 1500 pages, readable and unencrypted). The same bytes as the current PDF change nothing ('same_file');
    bytes of another paper raise Conflict and neither paper changes. A paper without a PDF raises Conflict: it takes
    the add-PDF import (attach_to) instead. A successful replacement keeps no copy of the old PDF (HOF-20261120-016
    r2): nothing is written to replaced-pdfs/, and only the backups made before this rule remain there.

    Order, all under the write lock: parse outside the lock; BEGIN IMMEDIATE; write the new file to a temporary path
    in the PDF directory and fsync it; hold the current file under a temporary name (`_hold_previous`); update the
    paper's file fields and page texts, mark its anchored notes and its translation history as belonging to the old
    file, retire its figure regions and reset its reading position to an unknown page 1; move the new file over the
    old one (atomic rename); commit; then remove the held old file. A failure before the commit moves the held file
    back, rolls back and removes the temporary files; a crash in between is settled at the next start by
    `recover_replacements`.

    A caller that keeps its own ledger (the extension) passes `record(c, result)`, run in the same transaction before
    the commit, and `parsed`, this file's `read_pdf` result when it already read it. `source` (kind, url) becomes the
    paper's current source in that same transaction, so it changes exactly when the PDF does (PD-EXT-001 来源记录);
    the same bytes ('same_file') and any failure leave the current source as it was.

    Venue (PD-REF-003 替换时的 Venue): the replacing file's venue (`rules.import_venue` of `page_venue` and the new
    PDF) goes through `rules.venue_change` in the same transaction: an empty or automatic venue is updated, a manual
    one is kept with the new value offered as `journal_candidate`, nothing recognised keeps it. The result's `venue`
    is {'outcome': 'none'|'unchanged'|'updated'|'candidate', 'value': the recognised venue or ''}; never a reason to
    refuse the replacement."""
    if len(raw) > MAX_BYTES:
        raise TooLarge('单个 PDF 最大 80 MB')
    digest = hashlib.sha256(raw).hexdigest()
    paper = ctx.paper(pid)
    if not paper['filename']:
        raise Conflict('这条文献还没有 PDF，请使用“添加 PDF”')
    if paper['sha256'] == digest:
        with ctx.connect() as c:
            return {'paper': _paper_result(c, pid), 'replaced': False, 'same_file': True}
    with ctx.connect() as c:
        _other_paper(c, digest, pid)
    if parsed is None:
        parsed = read_pdf(raw, name)
    with ctx.lock:
        c = ctx.connect()
        temp = held = target = None
        moved = committed = False
        try:
            c.execute('BEGIN IMMEDIATE')
            current = c.execute('SELECT * FROM papers WHERE id=?', (pid,)).fetchone()
            if current is None:
                raise NotFound('文献不存在')
            current = dict(current)
            if not current['filename']:
                raise Conflict('这条文献还没有 PDF，请使用“添加 PDF”')
            if current['sha256'] == digest:
                c.rollback()
                return {'paper': _paper_result(c, pid), 'replaced': False, 'same_file': True}
            _other_paper(c, digest, pid)
            old_sha = current['sha256'] or ''
            target = ctx.files / current['filename']
            token = uuid.uuid4().hex
            temp = ctx.files / (REPLACING + pid + '-' + token + '.pdf')
            _write_synced(temp, raw)
            if target.is_file():
                held = ctx.files / (PREVIOUS + pid + '-' + token + '.pdf')
                _hold_previous(target, held)
            now = time.time()
            regions = analysis_service.retire_figure_regions(c, pid)
            c.execute('UPDATE papers SET sha256=?,pages=?,fulltext=?,updated=? WHERE id=?', (digest, parsed['pages'], parsed['full'], now, pid))
            library_service.replace_page_texts(c, pid, parsed['texts'])
            venue = library_rules.import_venue(page_venue, parsed.get('venue', ''))
            venue_outcome = records.apply_venue(c, pid, venue)
            marked = notes_service.mark_old_file_anchors(c, pid, old_sha)
            translation_service.mark_history_file(c, pid, old_sha)
            # A fresh open: page 1, no trusted position; the old position is not carried to the new file.
            reading_service.store_position(c, pid, current['status'], 1, 0, 0, current.get('last_read_at') or 0, 0, 'pdf_replaced')
            if source is not None:
                library_service.record_source(c, pid, *source, digest)
            result = {'paper': _paper_result(c, pid), 'replaced': True, 'same_file': False,
                      'old_file_notes': len(marked), 'retired_figure_regions': len(regions),
                      'venue': {'outcome': venue_outcome, 'value': venue}}
            if record is not None:
                record(c, result)
            os.replace(temp, target)
            moved = True
            _sync_directory(ctx.files)
            c.commit()
            committed = True
        except BaseException as error:
            c.rollback()
            restored = True
            if moved:
                # The new file was already moved into place: put the held old one back (atomic rename).
                try:
                    if held is not None:
                        os.replace(held, target)
                    else:
                        target.unlink(missing_ok=True)
                    _sync_directory(ctx.files)
                except OSError:
                    restored = False  # the held file stays; recover_replacements moves it back at the next start
            else:
                if temp is not None:
                    temp.unlink(missing_ok=True)
                if held is not None:
                    held.unlink(missing_ok=True)
            if isinstance(error, (OSError, sqlite3.Error)):
                if not restored:
                    raise OperationFailed('PDF 未能写入，替换已取消；原 PDF 暂未复原，重启 PaperDesk 后会自动恢复，笔记和阅读位置未改动（' + type(error).__name__ + '）') from error
                raise OperationFailed('PDF 未能写入，替换已取消；原 PDF、笔记和阅读位置未改动（' + type(error).__name__ + '）') from error
            raise
        finally:
            c.close()
        if committed and held is not None:
            # Committed: the old PDF is not kept. A failed removal only leaves a temporary file for the next start.
            try:
                held.unlink(missing_ok=True)
                _sync_directory(ctx.files)
            except OSError:
                pass
        return result


def _file_sha(path):
    digest = hashlib.sha256()
    with open(path, 'rb') as f:
        for block in iter(lambda: f.read(1 << 20), b''):
            digest.update(block)
    return digest.hexdigest()


def recover_replacements(ctx):
    """Settle replacements interrupted by a crash, at start before any request (PD-REF-003 中断恢复).

    A held old PDF whose bytes are still the paper's recorded file (the commit never happened) goes back over the
    paper's file when that file no longer matches; otherwise the replacement committed and the held file is removed.
    Unfinished new files are removed. Returns {'restored': n, 'removed': n}."""
    restored = removed = 0
    if not ctx.files.is_dir():
        return {'restored': 0, 'removed': 0}
    entries = sorted(ctx.files.iterdir())
    with ctx.lock, ctx.connect() as c:
        for path in entries:
            name = path.name
            if name.startswith(REPLACING):
                path.unlink(missing_ok=True)
                removed += 1
                continue
            if not name.startswith(PREVIOUS):
                continue
            pid = name[len(PREVIOUS):len(PREVIOUS) + 32]
            row = c.execute('SELECT filename,sha256 FROM papers WHERE id=?', (pid,)).fetchone()
            if row and row['filename'] and row['sha256'] and _file_sha(path) == row['sha256']:
                target = ctx.files / row['filename']
                if not target.is_file() or _file_sha(target) != row['sha256']:
                    os.replace(path, target)
                    restored += 1
                    continue
            path.unlink(missing_ok=True)
            removed += 1
    if restored or removed:
        _sync_directory(ctx.files)
    return {'restored': restored, 'removed': removed}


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
            ('Figure 1. A simple reading workflow', 'Import a paper, read with context, capture an observation, and connect it to the next question. The diagram is an illustrative image, not experimental data.'),
            ('Try this now', 'Select this sentence and save an excerpt. Then open the Notes tab to find your note. You can also drag a rectangle with the crop tool to pin Figure 1.'),
        ]),
        ('An assistant you can choose', 'LOCAL FIRST / OPEN FORMATS', [
            ('Bring your own model', 'PaperDesk can connect to a local Ollama server or a compatible Chat Completions endpoint. A running model is required for translation and AI answers. No simulated answer is substituted when the model is unavailable.'),
            ('Choose what to send', 'AI questions, including image questions, run when you click Send or press Enter. Adding an image only prepares a draft; inspect or remove it before sending. Remote page and full-document translations show their complete text for confirmation. Local reading, notes, search and exports require no remote model.'),
            ('References', '[1] PaperDesk. Local reading guide. Demonstration material, 2026.\n\n[2] PaperDesk. Portable notes and backups. Demonstration material, 2026.'),
        ]),
    ]
    for i, (title, eyebrow, paras) in enumerate(sections):
        page = doc.new_page(width=595, height=842)
        page.draw_rect(fitz.Rect(0, 0, 595, 8), color=(.14, .35, .30), fill=(.14, .35, .30))
        page.insert_text((55, 63), eyebrow, fontsize=9, color=(.27, .45, .40))
        page.insert_textbox(fitz.Rect(55, 95, 540, 175), title, fontsize=27, fontname='hebo', color=(.12, .20, .18))
        y = 195
        for paragraph_index, (heading, paragraph) in enumerate(paras):
            if i == 1:
                y = [195, 450, 580][paragraph_index]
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
            page.insert_image(fitz.Rect(55, 330, 535, 420), stream=image)
            diagram.close()
        page.insert_text((55, 800), 'PaperDesk demonstration  |  No scientific claims or real research data', fontsize=8, color=(.5, .55, .52))
        page.insert_text((525, 800), str(i + 1), fontsize=9)
    doc.set_metadata({'title': 'A calmer way to read research', 'author': 'PaperDesk · Demo'})
    raw = doc.tobytes()
    doc.close()
    result = ingest(ctx, raw, 'PaperDesk-reading-guide.pdf', [], None, True)
    # Controlled initialization uses the same conditional transaction as edits. The freshly ingested values are
    # its baseline, so a concurrent user edit between import and initialization cannot be overwritten.
    fields = {'tags': ['使用指南', '示例文献'], 'year': '2026', 'journal': 'PaperDesk Guide'}
    with ctx.lock, ctx.connect() as c:
        c.execute('BEGIN IMMEDIATE')
        records.update_paper_transaction(c, result['paper']['id'], {**fields,
            'expected_fields': {field: result['paper'].get(field) for field in fields}})
    return result
