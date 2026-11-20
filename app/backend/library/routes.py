"""Library routes: import, paper records, folders, global search, BibTeX, per-paper exports, discovery, metadata and demo."""
import secrets
import time
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import httpx
import pymupdf as fitz
from fastapi import APIRouter, File, HTTPException, UploadFile
from fastapi.responses import FileResponse, Response

from backend.library import folders as library_folders
from backend.library import records
from backend.library import sidebar_order as sidebar_order
from backend.library import authors as paper_authors
from backend.library import pdf_import as paper_import
from backend.library import readpaper_sources
from backend.notes import service as notes
from backend.library import exports as paper_exports
from backend.library import metadata_repair
from backend.library.records import bulk_update, library_rows, unpack


def download(export):
    """A notes.exports.Export as the download response: the file itself, or its bytes as an attachment."""
    if export.path is not None:
        return FileResponse(export.path, media_type=export.media_type, filename=export.filename)
    return Response(export.content, media_type=export.media_type,
                    headers={'Content-Disposition': 'attachment; filename="' + export.filename + '"'} | export.headers)


def router(ctx):
    api = APIRouter()

    def ingest(raw, name, folder='', attach_to=None, demo=False, source=None):
        return paper_import.ingest(ctx, raw, name, [folder] if folder else [], attach_to, demo, source=source)

    @api.get('/api/library')
    def library():
        with ctx.connect() as c:
            papers = library_rows(c)
            library_folders.memberships(c, papers)
            folders = library_folders.ordered(c)
            note_count = notes.organized_count(c)
            order = sidebar_order.orders(c)
        return {'papers': papers, 'folders': folders, 'note_count': note_count, 'sidebar_order': order}

    @api.get('/api/value-metrics')
    def value_metrics(tz: str = 'America/New_York'):
        try:
            now = datetime.fromtimestamp(time.time(), ZoneInfo(tz))
        except (ZoneInfoNotFoundError, ValueError):
            raise HTTPException(400, '时区无效')
        start = datetime.combine(now.date() - timedelta(days=6), datetime.min.time(), tzinfo=now.tzinfo).timestamp()
        def imported(c):
            try:
                return readpaper_sources.imported_native_ids(c)
            except (ValueError, TypeError):
                raise HTTPException(503, 'ReadPaper 来源记录无法确认，暂不能计算笔记概况；请查看迁移记录并重试')
        with ctx.connect() as c:
            # Provenance and the recent-note count are read in one snapshot.
            recent = notes.recent_organized_count(c, start, now.timestamp(), imported)
        return dict(new_notes_7d=recent, timezone=tz, period_start=start)

    @api.post('/api/import')
    async def import_pdf(file: UploadFile = File(...), folder: str = '', attach_to: str = ''):
        raw = await file.read(80 * 1024 * 1024 + 1)
        # The web file picker and drag-and-drop: a successful import is a local upload (PD-LIB-001 来源记录).
        return ingest(raw, file.filename or 'document.pdf', folder, attach_to or None, source=('local', ''))

    @api.patch('/api/papers/{pid}')
    def update_paper(pid: str, body: dict):
        return records.update_paper(ctx, pid, body)

    @api.delete('/api/papers/{pid}')
    def delete_paper(pid: str):
        records.delete_paper(ctx, pid)
        return {'ok': True}

    @api.post('/api/sidebar-order')
    def arrange_sidebar(body: dict):
        # One write: same-list reorder, or (move=true) FLD-005 membership replacement plus insertion.
        if not isinstance(body, dict) or set(body) - {'scope', 'paper_ids', 'before_id', 'expected_order', 'move'}:
            raise HTTPException(400, '排序请求无效')
        return sidebar_order.arrange(ctx, body.get('scope', ''), body.get('paper_ids'), body.get('before_id'), body.get('expected_order'), bool(body.get('move')))

    @api.post('/api/folders')
    def add_folder(body: dict):
        with ctx.connect() as c:
            return library_folders.create(c, body)

    @api.post('/api/folders/{fid}/order')
    def arrange_folder(fid: str, body: dict):
        # One write: new parent and sibling position together (PD-FLD-003). expected_* guard against a stale tree.
        if not isinstance(body, dict) or set(body) - {'parent_id', 'before_id', 'expected_order', 'expected_parent'} \
                or not isinstance(body.get('expected_order'), list) or not all(isinstance(i, str) for i in body['expected_order']) \
                or not all(body.get(k) is None or isinstance(body[k], str) for k in ('parent_id', 'before_id', 'expected_parent')):
            raise HTTPException(400, '排序请求无效')
        return library_folders.arrange(ctx, fid, body.get('parent_id'), body.get('before_id'), body['expected_order'], body.get('expected_parent', False))

    @api.patch('/api/folders/{fid}')
    def folder_update(fid: str, body: dict):
        with ctx.lock, ctx.connect() as c:
            library_folders.update(c, fid, body)
        return {'ok': True}

    @api.post('/api/papers/bulk-update')
    def bulk(body: dict):
        ids = body.get('ids', [])
        if not isinstance(ids, list) or len(ids) > 10000 or not ids or not all(isinstance(i, str) for i in ids):
            raise HTTPException(400, '请选择文献')
        ids = list(dict.fromkeys(ids))
        values = body.get('values', {})
        if set(values) - {'status', 'folder_ids', 'add_tags'}:
            raise HTTPException(400, '不支持此批量操作')
        with ctx.lock, ctx.connect() as c:
            bulk_update(c, ids, values)
        return {'updated': len(ids)}

    @api.get('/api/papers/{pid}/citation')
    def citation(pid: str, style: str = 'plain'):
        result = paper_exports.citation(ctx.paper(pid), style)
        return download(result) if style == 'ris' else result

    @api.get('/api/papers/{pid}/export/{kind}')
    def export_paper(pid: str, kind: str):
        # One dispatch for every kind: original/bib by the library, pdf/md/html by the notes exports.
        return download(paper_exports.paper_export(ctx, pid, kind))

    @api.delete('/api/folders/{fid}')
    def delete_folder(fid: str):
        library_folders.delete(ctx, fid)
        return {'ok': True}

    @api.get('/api/search')
    def global_search(q: str = ''):
        return records.search(ctx, q)

    @api.get('/api/export/bibtex')
    def export_bibtex(ids: str = ''):
        return download(paper_exports.library_bibtex(ctx, ids))

    @api.get('/api/discover')
    async def discover(q: str):
        raise HTTPException(403, '请先预览搜索词，再点击 Send')

    @api.post('/api/discover/preview')
    def discovery_preview(body: dict):
        q = body.get('query')
        if not isinstance(q, str) or not q.strip() or len(q) > 500:
            raise HTTPException(400, '请输入 1–500 个字符的搜索词')
        q = q.strip()
        for key in list(ctx.previews):
            if ctx.previews[key]['expires'] < time.time():
                ctx.previews.pop(key, None)
        if len(ctx.previews) >= 100:
            raise HTTPException(429, '待确认请求过多，请关闭旧预览后重试')
        token = secrets.token_urlsafe(28)
        ctx.previews[token] = {'engine': 'discovery', 'query': q, 'expires': time.time()+900}
        return {'token': token, 'query': q, 'endpoint': 'https://api.crossref.org/works'}

    @api.post('/api/discover/run')
    async def discovery_run(body: dict):
        item = ctx.previews.get(body.get('token', ''))
        if not item or item.get('engine') != 'discovery' or item['expires'] < time.time():
            raise HTTPException(400, '搜索预览已过期，请重新准备')
        if body.get('approval') not in {'Send', 'I approve submission'}:
            raise HTTPException(403, '请核对完整搜索词后点击 Send')
        ctx.previews.pop(body['token'], None)
        q = item['query']
        if not q.strip():
            return []
        try:
            async with httpx.AsyncClient(timeout=25, trust_env=False, follow_redirects=False) as client:
                r = await client.get('https://api.crossref.org/works', params={'query.bibliographic': q, 'rows': 12}, headers={'User-Agent': 'PaperDeskLocal/0.1 (local literature search)'})
                r.raise_for_status()
                items = r.json()['message']['items']
        except Exception:
            raise HTTPException(502, 'Crossref 暂时无法访问，请稍后重试；本地文献库仍可使用')
        return [{'title': (i.get('title') or ['Untitled'])[0], 'authors': paper_authors.from_source(a.get('name') or ' '.join([a.get('given', ''), a.get('family', '')]) for a in i.get('author', [])), 'year': str((i.get('published', {}).get('date-parts') or [['']])[0][0]), 'doi': i.get('DOI', ''), 'journal': (i.get('container-title') or [''])[0], 'url': i.get('URL', '')} for i in items]

    @api.post('/api/metadata')
    def add_metadata(body: dict):
        return records.create_from_metadata(ctx, body)

    @api.post('/api/demo')
    def demo():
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
        result = ingest(raw, 'PaperDesk-reading-guide.pdf', demo=True)
        update_paper(result['paper']['id'], {'tags': ['使用指南', '示例文献'], 'year': '2026', 'journal': 'PaperDesk Guide'})
        return result

    # Title-only Crossref metadata repair (library/metadata_repair.py): preview -> explicit Send -> review -> apply.
    @api.post('/api/metadata-repair/preview')
    def preview(body: dict):
        return metadata_repair.preview(ctx, body)

    @api.post('/api/metadata-repair/run')
    async def run(body: dict):
        return await metadata_repair.run(ctx, body)

    @api.post('/api/metadata-repair/apply')
    def apply(body: dict):
        return metadata_repair.apply(ctx, body)

    return api
