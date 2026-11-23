"""Library use cases and queries (ADR-07 D11 public module): the library view, the 7-day note metric, folder
creation and edits, bulk updates, the stored page texts, where a paper's PDF came from, BibTeX/citation exports with
the one per-paper export dispatch, and the library's part of a backup restore.

Each web-facing function keeps the connection and write-lock placement the route had: reads take a connection only,
writes take `ctx.lock` and one connection (one transaction). Functions taking `c` run inside the caller's transaction.

Per-paper exports (PD-EXP-001/002/003, PD-MCP-007): `paper_export` is the single entry for
`GET /api/papers/{pid}/export/{kind}` and the MCP per-paper kinds: the library answers `original` and `bib` itself and
hands `pdf` (annotated PDF), `md` and `html` to the notes exports. Each returns a shared.export.Export: the web route
answers it as a download and MCP stores the same bytes as an artifact, so both entries produce identical content.
Exports never change the library.

Paper sources (PD-LIB-001 来源记录, PD-EXT-001 来源记录, PD-RDR-002; HOF-20261121-002 r2/r3): `web` with the http(s)
URL of the page the user was on when the browser extension imported the PDF (the article page or the PDF page itself,
`page_url`), or `local` for an upload from this computer (web file picker, drag-and-drop, folder import, the reader's
Replace PDF). Never guessed from DOI, metadata or the downloaded file's address.

Each paper has one current source, the one tied to its current PDF: a source row carries `pdf_sha256`, the SHA-256 of
the PDF that import brought, and the current source is the row whose `pdf_sha256` equals the paper's `sha256`
(`paper_source`). `record_source` runs inside the import's or the replacement's own transaction, so a source can never
become current without its PDF: a new paper, an added PDF or a successful replacement records it; identical bytes
(no replacement), keep-existing, cancel and failures record nothing. Rows of earlier PDFs stay as history (never
deleted). MCP directory imports, ReadPaper imports and papers whose current source cannot be proven have none:
`paper_source` answers None, which the reader shows as 来源未知 / Source unknown without rewriting the stored facts
(HOF-20261122-023: only a real local upload reads Uploaded). A web address is stored and shown only in its safe form
(`rules.safe_source_url`: no credentials, no temporary signatures or tokens); a temporary signed link with no safe
address leaves the source unknown, and an older stored row is shown in its safe form or as unknown.
`migrate_sources` is the one-time upgrade of rows recorded before `pdf_sha256` existed (see its docstring)."""
import re
import time
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from backend.shared.errors import InvalidInput, Unavailable
from backend.shared.export import Export
from backend.library import rules as library_rules
from backend.library import folders as library_folders
from backend.library import readpaper_sources
from backend.library import sidebar_order
from backend.library.records import all_rows, bulk_update, library_rows
from backend.notes import exports as note_exports
from backend.notes import service as notes


def library_view(ctx):
    """Papers with folder memberships, the folder tree, the organized-note count and the sidebar orders, in one read."""
    with ctx.connect() as c:
        papers = library_rows(c)
        library_folders.memberships(c, papers)
        folders = library_folders.ordered(c)
        note_count = notes.organized_count(c)
        order = sidebar_order.orders(c)
    return {'papers': papers, 'folders': folders, 'note_count': note_count, 'sidebar_order': order}


def value_metrics(ctx, tz):
    """Organized notes created in the 7 calendar days ending today in time zone `tz`."""
    try:
        now = datetime.fromtimestamp(time.time(), ZoneInfo(tz))
    except (ZoneInfoNotFoundError, ValueError):
        raise InvalidInput('时区无效')
    start = datetime.combine(now.date() - timedelta(days=6), datetime.min.time(), tzinfo=now.tzinfo).timestamp()
    def imported(c):
        try:
            return readpaper_sources.imported_native_ids(c)
        except (ValueError, TypeError):
            raise Unavailable('ReadPaper 来源记录无法确认，暂不能计算笔记概况；请查看迁移记录并重试')
    with ctx.connect() as c:
        # Provenance and the recent-note count are read in one snapshot.
        recent = notes.recent_organized_count(c, start, now.timestamp(), imported)
    return dict(new_notes_7d=recent, timezone=tz, period_start=start)


def create_folder(ctx, body):
    with ctx.connect() as c:
        return library_folders.create(c, body)


def update_folder(ctx, fid, body):
    with ctx.lock, ctx.connect() as c:
        library_folders.update(c, fid, body)


def bulk(ctx, body):
    """One bulk status/folder/tag update of up to 10,000 papers; returns {'updated': count}."""
    ids = body.get('ids', [])
    if not isinstance(ids, list) or len(ids) > 10000 or not ids or not all(isinstance(i, str) for i in ids):
        raise InvalidInput('请选择文献')
    ids = list(dict.fromkeys(ids))
    values = body.get('values', {})
    if set(values) - {'status', 'folder_ids', 'add_tags'}:
        raise InvalidInput('不支持此批量操作')
    with ctx.lock, ctx.connect() as c:
        bulk_update(c, ids, values)
    return {'updated': len(ids)}


# Stored extracted text of each PDF page (page_text), written when a paper is imported or its PDF replaced.

def page_texts(c, pid):
    """Every stored page of the paper as (page, text) rows in page order."""
    return c.execute('SELECT page,text FROM page_text WHERE paper_id=? ORDER BY page', (pid,)).fetchall()


def page_text(c, pid, number):
    """The text row of one stored page, or None."""
    return c.execute('SELECT text FROM page_text WHERE paper_id=? AND page=?', (pid, number)).fetchone()


def selected_page_texts(c, pid, numbers):
    """(page, text) rows of the listed pages that are stored."""
    numbers = sorted(set(numbers))
    return c.execute('SELECT page,text FROM page_text WHERE paper_id=? AND page IN (%s)' % ','.join('?' * len(numbers)), [pid, *numbers]).fetchall()


def insert_page_texts(c, pid, texts):
    """Store the texts of a newly imported paper as pages 1..n inside the caller's transaction."""
    c.executemany('INSERT INTO page_text(paper_id,page,text) VALUES(?,?,?)', [(pid, i + 1, text) for i, text in enumerate(texts)])


def replace_page_texts(c, pid, texts):
    """Replace every stored page of the paper with the texts of its new PDF, inside the caller's transaction."""
    c.execute('DELETE FROM page_text WHERE paper_id=?', (pid,))
    insert_page_texts(c, pid, texts)


# Where a paper's PDF came from (paper_sources; see the module docstring).

def record_source(c, pid, kind, url, pdf_sha256):
    """Make (kind, url) the paper's current source for the PDF with this SHA-256, inside the caller's transaction (the
    one that writes that PDF). Another row tied to the same PDF becomes history; rows are never deleted. A web address
    is stored in its safe form; one without a safe form (a temporary signed link) records nothing, so the new PDF's
    source is unknown."""
    if kind not in ('web', 'local') or not pdf_sha256:
        raise ValueError('invalid paper source')
    url = library_rules.safe_source_url(url) if kind == 'web' else ''
    if kind == 'web' and not url:
        return
    c.execute("UPDATE paper_sources SET pdf_sha256='' WHERE paper_id=? AND pdf_sha256=? AND NOT (kind=? AND url=?)",
              (pid, pdf_sha256, kind, url))
    c.execute('INSERT INTO paper_sources(paper_id,kind,url,created,pdf_sha256) VALUES(?,?,?,?,?) '
              'ON CONFLICT(paper_id,kind,url) DO UPDATE SET pdf_sha256=excluded.pdf_sha256', (pid, kind, url, time.time(), pdf_sha256))


def paper_source(c, pid):
    """The current source of the paper's current PDF: {'kind': 'web', 'url'} | {'kind': 'local'} | None (unknown)."""
    row = c.execute("SELECT s.kind,s.url FROM paper_sources s JOIN papers p ON p.id=s.paper_id WHERE s.paper_id=? "
                    "AND s.pdf_sha256<>'' AND s.pdf_sha256=p.sha256 ORDER BY s.created DESC LIMIT 1", (pid,)).fetchone()
    if row is None:
        return None
    if row['kind'] == 'local':
        return {'kind': 'local'}
    # A row stored before addresses were made safe is shown in its safe form, or as unknown (never rewritten here).
    url = library_rules.safe_source_url(row['url'])
    return {'kind': 'web', 'url': url} if url else None


def _mark_provable_sources(c, pids=None):
    """Tie a source row recorded without `pdf_sha256` to the paper's current PDF only when that is proven: every row
    was recorded when its import's bytes were the paper's PDF, and every PDF change (replacement, added PDF) moves
    `papers.updated`, so a row created at or after `updated` holds the current bytes. Exactly one such row becomes
    current; none or several (ambiguous) leave the paper unknown. Order of rows or DOI is never used. Returns the count."""
    marked = 0
    papers = c.execute("SELECT DISTINCT p.id,p.sha256,p.updated FROM papers p JOIN paper_sources s ON s.paper_id=p.id "
                       "WHERE s.pdf_sha256='' AND p.sha256 IS NOT NULL AND p.sha256<>'' AND p.updated IS NOT NULL").fetchall()
    for paper in papers:
        if pids is not None and paper['id'] not in pids:
            continue
        if c.execute("SELECT 1 FROM paper_sources WHERE paper_id=? AND pdf_sha256=?", (paper['id'], paper['sha256'])).fetchone():
            continue  # already has a current source
        rows = c.execute("SELECT kind,url FROM paper_sources WHERE paper_id=? AND created>=?", (paper['id'], paper['updated'])).fetchall()
        if len(rows) == 1:
            c.execute("UPDATE paper_sources SET pdf_sha256=? WHERE paper_id=? AND kind=? AND url=? AND pdf_sha256=''",
                      (paper['sha256'], paper['id'], rows[0]['kind'], rows[0]['url']))
            marked += 1
    return marked


def migrate_sources(c):
    """One-time upgrade (inside AppContext.initialize's schema transaction): add `pdf_sha256` to paper_sources when it
    is missing, keep every existing row, and mark a row current only where `_mark_provable_sources` proves it; the rest
    stay as history and their papers show as unknown (Uploaded). Runs only while the column is missing."""
    columns = {r[1] for r in c.execute('PRAGMA table_info(paper_sources)')}
    if not columns or 'pdf_sha256' in columns:
        return None
    c.execute("ALTER TABLE paper_sources ADD COLUMN pdf_sha256 TEXT NOT NULL DEFAULT ''")
    return _mark_provable_sources(c)


# Exports: BibTeX, citations and the one per-paper export dispatch (see the module docstring).

EXPORT_KINDS = ('pdf', 'original', 'bib', 'md', 'html')


def library_bibtex(ctx, ids=''):
    """BibTeX of the listed papers (comma-separated IDs), or of the whole library when ids is empty."""
    with ctx.connect() as c:
        rows = all_rows(c)
    selected = set(ids.split(',')) if ids else None
    return bibtex_export([dict(p) for p in rows if selected is None or p['id'] in selected])


def papers_bibtex(ctx, paper_ids):
    """BibTeX of exactly these papers, in the given order (MCP bibtex export)."""
    with ctx.connect() as c:
        rows = [dict(c.execute('SELECT * FROM papers WHERE id=?', (pid,)).fetchone()) for pid in paper_ids]
    return bibtex_export(rows)


def paper_export(ctx, pid, kind):
    if kind not in EXPORT_KINDS:
        raise InvalidInput('不支持此导出格式')
    p = ctx.paper(pid)
    if kind == 'original':
        return Export('original.pdf', 'application/pdf', path=ctx.pdf_path(p), details={'complete': True})
    if kind == 'bib':
        return bibtex_export([p], 'reference.bib', 'text/plain')
    if kind == 'pdf':
        return note_exports.annotated_pdf(ctx, pid)
    return note_exports.notes_document(ctx, p, kind)


def citation(ctx, pid, style='plain'):
    """Citation of one paper from its saved metadata: an RIS download (Export), or a plain one-line reference."""
    p = ctx.paper(pid)
    if style == 'ris':
        lines = ['TY  - JOUR', 'TI  - '+p['title']]+['AU  - '+a for a in library_rules.author_names(p['authors'])]+['PY  - '+p['year'], 'JO  - '+p['journal'], 'DO  - '+p['doi']]+['KW  - '+k for k in library_rules.term_values(p.get('keywords'))]+['AD  - '+a for a in library_rules.term_values(p.get('affiliations'))]+['ER  - ']
        return Export('reference.ris', 'application/x-research-info-systems', ('\n'.join(lines)+'\n').encode('utf-8'))
    return {'text': '. '.join(v for v in [', '.join(library_rules.author_names(p['authors'])), '('+p['year']+')' if p['year'] else '', p['title'], p['journal'], 'https://doi.org/'+p['doi'] if p['doi'] else ''] if v)+'.', 'format': '简式引用（基于已保存元数据）'}


def bibtex(p):
    clean = lambda v: re.sub(r'[{}\\]', '', str(v)).replace('\n', ' ')
    authors = library_rules.author_names(p['authors'])
    key = re.sub(r'[^A-Za-z0-9]', '', (authors[0] if authors else '').split(' ')[0]) or 'paper'
    fields = {'title': p['title'], 'author': ' and '.join(authors), 'year': p['year'], 'journal': p['journal'], 'doi': p['doi'],
              'keywords': ', '.join(library_rules.term_values(p.get('keywords'))), 'affiliation': '; '.join(library_rules.term_values(p.get('affiliations')))}
    return '@article{' + key + p['year'] + p['id'][:6] + ',\n' + ',\n'.join('  ' + k + ' = {' + clean(v) + '}' for k, v in fields.items() if v) + '\n}\n'


def bibtex_export(papers, filename='references.bib', media_type='text/plain; charset=utf-8'):
    """BibTeX of the given paper rows in order; missing authors/year/DOI are counted, never invented (PD-EXP-003)."""
    incomplete = sum(1 for p in papers if not library_rules.author_names(p['authors']) or not p['year'] or not p['doi'])
    return Export(filename, media_type, '\n'.join(bibtex(p) for p in papers).encode('utf-8'),
                  details={'papers': len(papers), 'incomplete_entries': incomplete})


# The library's part of a backup restore (settings/restore.py), inside the restore's transaction `c`.

# Library tables whose backup rows are merged after the papers; existing rows win.
BACKUP_TABLES = ('folders', 'folder_order', 'paper_folders', 'sidebar_order', 'readpaper_sources', 'readpaper_migrations', 'page_text', 'paper_sources')


def restore_reservations(c, rows):
    """Merge the backup's short-ID reservations; existing local addresses take precedence."""
    for row in rows:
        if library_rules.valid_short_id(row['short_id']) and re.fullmatch(r'[a-f0-9]{32}', row['paper_id'] or ''):
            c.execute('INSERT OR IGNORE INTO paper_short_ids(short_id,paper_id) VALUES(?,?)', (row['short_id'], row['paper_id']))


def merge_backup_rows(c, table, cols, rows):
    """Insert the backup rows (dicts) of one library table, columns `cols`, in order; a row already present is kept.
    Returns {'new', 'existing'}: how many rows were added and how many were already present."""
    if table not in BACKUP_TABLES:
        raise RuntimeError('not a library backup table: ' + table)
    counts = {'new': 0, 'existing': 0}
    sources = table == 'paper_sources'
    touched = set()
    for d in rows:
        if sources and d.get('pdf_sha256') and c.execute('SELECT 1 FROM paper_sources WHERE paper_id=? AND pdf_sha256=? AND NOT (kind=? AND url=?)',
                                                          (d['paper_id'], d['pdf_sha256'], d['kind'], d['url'])).fetchone():
            d = {**d, 'pdf_sha256': ''}  # this library already has a current source for that PDF: the backup's row is history
        added = c.execute('INSERT OR IGNORE INTO ' + table + '(' + ','.join(cols) + ') VALUES(' + ','.join('?' for _ in cols) + ')', [d[k] for k in cols]).rowcount
        counts['new' if added else 'existing'] += 1
        if sources:
            touched.add(d['paper_id'])
    if sources and 'pdf_sha256' not in cols and touched:
        # A package from before pdf_sha256: its rows are tied to the current PDF only where that is proven.
        _mark_provable_sources(c, touched)
    return counts


def restore_legacy_memberships(c, pairs):
    """Old packages kept a single folder in papers.folder_id: each (paper, folder) becomes a membership if the folder exists."""
    c.executemany('INSERT OR IGNORE INTO paper_folders(paper_id,folder_id) SELECT ?,? WHERE EXISTS(SELECT 1 FROM folders WHERE id=?)',
                  [(pid, fid, fid) for pid, fid in pairs])
