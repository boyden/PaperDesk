"""Reading routes: opening details and position, reading time, PDF pages/images/search/crops, notes and exports."""
import math
from typing import Optional

import pymupdf as fitz
from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse, Response

from backend.library import exports as paper_exports
from backend.notes import service as notes
from backend.reading import activity as reading_activity
from backend.reading import service as reading
from backend.reading.pdf_coordinates import normalized_rect
from backend.reading.pdf_pages import check_page, crop_png


def router(ctx):
    api = APIRouter()

    @api.get('/api/papers/{identifier}')
    def get_paper_details(identifier: str, page: Optional[str] = None):
        return reading.paper_details(ctx, identifier, page)

    @api.post('/api/papers/{pid}/reading-position')
    def save_reading_position(pid: str, body: dict):
        if set(body)!={'page','read_offset','interaction'} or not isinstance(body.get('interaction'),str) or body['interaction'] not in reading.INTERACTIONS:
            raise HTTPException(400,'请使用真实 PDF 阅读交互保存位置')
        return reading.save_position(ctx, pid, body['page'], body['read_offset'], body['interaction'])

    @api.post('/api/papers/{pid}/activity')
    def activity(pid: str, body: dict):
        return reading_activity.add_seconds(ctx, pid, body)

    @api.get('/api/statistics')
    def statistics():
        return reading_activity.statistics(ctx)

    @api.get('/api/papers/{pid}/pdf')
    def get_pdf(pid: str):
        p = ctx.paper(pid)
        if not p['filename']:
            raise HTTPException(404, '没有 PDF')
        return FileResponse(ctx.files / p['filename'], media_type='application/pdf')

    @api.get('/api/papers/{pid}/pages')
    def page_layout(pid: str):
        with ctx.pdf(pid) as doc:
            return {'pages': [{'page': i + 1, 'width': p.rect.width, 'height': p.rect.height} for i, p in enumerate(doc)], 'toc': doc.get_toc()}

    @api.get('/api/papers/{pid}/page/{number}')
    def page_info(pid: str, number: int):
        with ctx.pdf(pid) as doc:
            p = check_page(doc, number)
            words = []
            for word in p.get_text('words', sort=True):
                x, y, width, height = normalized_rect(p, word[:4])
                if width > 0 and height > 0:
                    words.append({'text': word[4], 'x': x, 'y': y, 'w': width, 'h': height, 'block': word[5], 'line': word[6]})
            return {'width': p.rect.width, 'height': p.rect.height, 'rotation': p.rotation, 'words': words, 'text': p.get_text(sort=True), 'toc': doc.get_toc()}

    @api.get('/api/papers/{pid}/page/{number}/image')
    def page_image(pid: str, number: int, scale: float = 1.6):
        with ctx.pdf(pid) as doc:
            p = check_page(doc, number)
            if not math.isfinite(scale):
                raise HTTPException(400, '页面清晰度参数无效')
            # Support HiDPI and actual page zoom without unbounded bitmap allocations.
            safe_scale = min(8, max(.2, scale), 6000 / max(p.rect.width, p.rect.height), math.sqrt(24000000 / (p.rect.width * p.rect.height)))
            pix = p.get_pixmap(matrix=fitz.Matrix(safe_scale, safe_scale), alpha=False)
            return Response(pix.tobytes('png'), media_type='image/png', headers={'Cache-Control': 'private, max-age=3600'})

    @api.get('/api/papers/{pid}/search')
    def search_paper(pid: str, q: str = ''):
        ctx.paper(pid)
        if not q.strip():
            return []
        with ctx.pdf(pid) as doc:
            result = []
            for i, p in enumerate(doc):
                matches = p.search_for(q[:200])
                if matches:
                    text = p.get_text(sort=True)
                    pos = text.lower().find(q.lower())
                    result.append({'page': i + 1, 'snippet': text[max(0, pos - 90):max(0, pos) + 230], 'rects': [normalized_rect(p, r) for r in matches[:60]]})
            return result[:100]

    @api.get('/api/papers/{pid}/crop')
    def crop(pid: str, page: int, x: float, y: float, w: float, h: float, scale: float = 1.6):
        return Response(crop_png(ctx.pdf, pid, page, x, y, w, h, scale), media_type='image/png')

    @api.get('/api/notes')
    def list_notes(paper_id: str = ''):
        return paper_exports.paper_notes(ctx, paper_id)

    @api.post('/api/notes')
    def create_note(body: dict):
        return notes.create_note(ctx, body)

    @api.patch('/api/notes/{nid}')
    def update_note(nid: str, body: dict):
        return notes.update_note(ctx, nid, body)

    @api.delete('/api/notes/{nid}')
    def delete_note(nid: str):
        return notes.delete_note(ctx, nid)

    @api.get('/api/papers/{pid}/export/pdf/report')
    def export_pdf_report(pid: str):
        """The exact simplified/not-written list of the annotated PDF export, before downloading (PD-EXP-001)."""
        return paper_exports.annotation_report(ctx, pid)

    @api.get('/api/papers/{pid}/export/{kind}')
    def export_paper(pid: str, kind: str):
        return paper_exports.paper_export(ctx, pid, kind).response()

    return api
