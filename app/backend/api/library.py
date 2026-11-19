"""Library routes: import, paper records, folders, global search, BibTeX, discovery, metadata and demo."""
import hashlib
import re
import secrets
import time
import uuid
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import httpx
import pymupdf as fitz
from fastapi import APIRouter, File, HTTPException, UploadFile
from fastapi.responses import Response

from backend import library_folders
from backend import paper_authors
from backend import paper_ids
from backend import reading_exports
from backend import readpaper_report
from backend.paper_records import library_rows, unpack, update_paper_transaction


def router(ctx):
    api = APIRouter()

    def ingest(raw, name, folder='', attach_to=None, demo=False):
        if len(raw) > 80 * 1024 * 1024:
            raise HTTPException(413, '单个 PDF 最大 80 MB')
        digest = hashlib.sha256(raw).hexdigest()
        with ctx.connect() as c:
            if folder:
                library_folders.validate(c, [folder])
            same = c.execute('SELECT * FROM papers WHERE sha256=?', (digest,)).fetchone()
        if same:
            with ctx.lock, ctx.connect() as c:
                if folder:
                    library_folders.validate(c, [folder])
                    c.execute('INSERT OR IGNORE INTO paper_folders(paper_id,folder_id) VALUES(?,?)', (same['id'],folder))
                result = library_folders.memberships(c, [unpack(same)])[0]
            return {'paper': result, 'duplicate': True}
        try:
            doc = fitz.open(stream=raw, filetype='pdf')
        except Exception:
            raise HTTPException(400, '无法读取 PDF 文件')
        if doc.is_encrypted or not len(doc):
            doc.close()
            raise HTTPException(400, '请先解密 PDF；空白文档无法导入')
        if len(doc) > 1500:
            doc.close()
            raise HTTPException(400, '单份文档最多 1500 页')
        texts = [page.get_text(sort=True) for page in doc]
        full = '\n'.join(texts)
        meta = doc.metadata or {}
        first = texts[0]
        doi = re.search(r'10\.\d{4,9}/[^\s<>"\]]+', full[:18000])
        year = re.search(r'\b(19\d{2}|20\d{2})\b', first)
        title = meta.get('title', '').strip()
        if not title or title.lower().endswith(('.docx', '.pdf')):
            candidates = [(s.get('size', 0), s['text']) for b in doc[0].get_text('dict')['blocks'] if 'lines' in b for line in b['lines'] for s in line['spans'] if len(s['text'].strip()) > 8]
            title = max(candidates, default=(0, Path(name).stem))[1]
        pid = attach_to or uuid.uuid4().hex
        filename = pid + '.pdf'
        now = time.time()
        if attach_to:
            existing = ctx.paper(attach_to)
            if existing['filename']:
                doc.close()
                raise HTTPException(409, '此文献已有关联 PDF')
        else:
            existing = None
        with ctx.lock:
            if folder:
                with ctx.connect() as c:
                    library_folders.validate(c, [folder])
            (ctx.files / filename).write_bytes(raw)
            with ctx.connect() as c:
                if existing:
                    c.execute('UPDATE papers SET filename=?,sha256=?,pages=?,fulltext=?,updated=? WHERE id=?', (filename, digest, len(doc), full, now, pid))
                else:
                    c.execute('INSERT INTO papers(id,title,authors,year,doi,filename,sha256,pages,created,updated,fulltext,demo) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
                              (pid, title[:600], paper_authors.encode([meta['author'].strip()] if (meta.get('author') or '').strip() else []), year.group(0) if year else '', doi.group(0).rstrip('.,;') if doi else '', filename, digest, len(doc), now, now, full, int(demo)))
                    if folder:
                        c.execute('INSERT INTO paper_folders(paper_id,folder_id) VALUES(?,?)', (pid, folder))
                paper_ids.assign(c, pid)
                c.executemany('INSERT INTO page_text VALUES(?,?,?)', [(pid, n + 1, t) for n, t in enumerate(texts)])
        doc.close()
        with ctx.connect() as c:
            return {'paper': library_folders.memberships(c, [unpack(ctx.paper(pid))])[0], 'duplicate': False}

    @api.get('/api/library')
    def library():
        with ctx.connect() as c:
            papers = library_rows(c)
            library_folders.memberships(c, papers)
            folders = [dict(r) for r in c.execute('SELECT f.* FROM folders f LEFT JOIN folder_order o ON o.folder_id=f.id ORDER BY COALESCE(o.sort_order,2147483647),f.name')]
            notes = c.execute('SELECT COUNT(*) FROM notes WHERE organized_note(kind,content,quote)=1').fetchone()[0]
        return {'papers': papers, 'folders': folders, 'note_count': notes}

    @api.get('/api/value-metrics')
    def value_metrics(tz: str = 'America/New_York'):
        try:
            now = datetime.fromtimestamp(time.time(), ZoneInfo(tz))
        except (ZoneInfoNotFoundError, ValueError):
            raise HTTPException(400, '时区无效')
        start = datetime.combine(now.date() - timedelta(days=6), datetime.min.time(), tzinfo=now.tzinfo).timestamp()
        with ctx.connect() as c:
            c.execute('BEGIN')  # Keep provenance and the recent-note count in one read snapshot.
            try:
                imported = readpaper_report.imported_native_ids(c)
            except (ValueError, TypeError):
                raise HTTPException(503, 'ReadPaper 来源记录无法确认，暂不能计算笔记概况；请查看迁移记录并重试')
            recent = sum((row['paper_id'],row['id']) not in imported for row in c.execute(
                'SELECT id,paper_id FROM notes WHERE created>=? AND created<=? AND organized_note(kind,content,quote)=1',
                (start,now.timestamp())))
        return dict(new_notes_7d=recent, timezone=tz, period_start=start)

    @api.post('/api/import')
    async def import_pdf(file: UploadFile = File(...), folder: str = '', attach_to: str = ''):
        raw = await file.read(80 * 1024 * 1024 + 1)
        return ingest(raw, file.filename or 'document.pdf', folder, attach_to or None)

    @api.patch('/api/papers/{pid}')
    def update_paper(pid: str, body: dict):
        with ctx.lock, ctx.connect() as c:
            c.execute('BEGIN IMMEDIATE')
            return update_paper_transaction(c, pid, body)

    @api.delete('/api/papers/{pid}')
    def delete_paper(pid: str):
        p = ctx.paper(pid)
        with ctx.lock, ctx.connect() as c:
            c.execute('DELETE FROM papers WHERE id=?', (pid,))
            if p['filename']:
                (ctx.files / p['filename']).unlink(missing_ok=True)
        if p['sha256']:
            ctx.analysis.forget(p['sha256'])
        return {'ok': True}

    @api.post('/api/folders')
    def add_folder(body: dict):
        with ctx.connect() as c:
            return library_folders.create(c, body)

    @api.delete('/api/folders/{fid}')
    def delete_folder(fid: str):
        with ctx.lock, ctx.connect() as c:
            c.execute('DELETE FROM paper_folders WHERE folder_id=?', (fid,))
            c.execute('UPDATE folders SET parent_id=NULL WHERE parent_id=?', (fid,))
            c.execute('DELETE FROM folders WHERE id=?', (fid,))
        return {'ok': True}

    @api.get('/api/search')
    def global_search(q: str = ''):
        if not q.strip():
            return []
        with ctx.connect() as c:
            rows = c.execute('SELECT DISTINCT p.id FROM papers p LEFT JOIN notes n ON n.paper_id=p.id WHERE instr(lower(p.fulltext),lower(?))>0 OR instr(lower(n.content),lower(?))>0 OR instr(lower(n.quote),lower(?))>0 OR instr(lower(p.remarks),lower(?))>0', (q, q, q, q)).fetchall()
        return [r['id'] for r in rows]

    @api.get('/api/export/bibtex')
    def export_bibtex(ids: str = ''):
        with ctx.connect() as c:
            rows = c.execute('SELECT * FROM papers').fetchall()
        selected = set(ids.split(',')) if ids else None
        content = '\n'.join(reading_exports.bibtex(dict(p)) for p in rows if selected is None or p['id'] in selected)
        return Response(content, media_type='text/plain; charset=utf-8', headers={'Content-Disposition': 'attachment; filename="references.bib"'})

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
        doi = str(body.get('doi', '')).strip()
        title = str(body.get('title', '')).strip()
        if not title:
            raise HTTPException(400, '标题不能为空')
        with ctx.connect() as c:
            if doi:
                row = c.execute('SELECT * FROM papers WHERE lower(doi)=lower(?)', (doi,)).fetchone()
                if row:
                    return {'paper': unpack(row), 'duplicate': True}
            pid = uuid.uuid4().hex
            now = time.time()
            try:
                authors = paper_authors.clean(body.get('authors', []))
            except paper_authors.AuthorError as error:
                raise HTTPException(400, str(error))
            c.execute('INSERT INTO papers(id,title,authors,year,journal,doi,created,updated) VALUES(?,?,?,?,?,?,?,?)', (pid, title[:600], paper_authors.encode(authors), str(body.get('year', ''))[:10], str(body.get('journal', ''))[:500], doi[:300], now, now))
            paper_ids.assign(c, pid)
        with ctx.connect() as c:
            return {'paper': library_folders.memberships(c, [unpack(ctx.paper(pid))])[0], 'duplicate': False}

    @api.post('/api/demo')
    def demo():
        with ctx.connect() as c:
            existing = c.execute('SELECT * FROM papers WHERE demo=1').fetchone()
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

    return api
