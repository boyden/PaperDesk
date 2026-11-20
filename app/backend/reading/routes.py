"""Reading routes: opening details and position, reading time, PDF pages/images/search/crops.

Adapters only (ADR-07 D9): parse the request, call one reading function (PDF work in reading/pdf.py), wrap
the response."""
from typing import Optional

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse, Response

from backend.reading import activity as reading_activity
from backend.reading import pdf as reading_pdf
from backend.reading import service as reading


def router(ctx):
    api = APIRouter()

    @api.get('/api/papers/{identifier}')
    def get_paper_details(identifier: str, page: Optional[str] = None):
        return reading.paper_details(ctx, identifier, page)

    @api.post('/api/papers/{pid}/reading-position')
    def save_reading_position(pid: str, body: dict):
        if not {'page','read_offset','interaction'}<=set(body)<={'page','read_offset','interaction','pdf_sha256'} or not isinstance(body.get('interaction'),str) or body['interaction'] not in reading.INTERACTIONS:
            raise HTTPException(400,'请使用真实 PDF 阅读交互保存位置')
        if not isinstance(body.get('pdf_sha256',''),str):
            raise HTTPException(400,'PDF 版本无效')
        return reading.save_position(ctx, pid, body['page'], body['read_offset'], body['interaction'], body.get('pdf_sha256'))

    @api.post('/api/papers/{pid}/activity')
    def activity(pid: str, body: dict):
        return reading_activity.add_seconds(ctx, pid, body)

    @api.get('/api/statistics')
    def statistics():
        return reading_activity.statistics(ctx)

    @api.get('/api/papers/{pid}/pdf')
    def get_pdf(pid: str):
        return FileResponse(reading_pdf.pdf_file(ctx, pid), media_type='application/pdf')

    @api.get('/api/papers/{pid}/pages')
    def page_layout(pid: str):
        return reading_pdf.layout(ctx, pid)

    @api.get('/api/papers/{pid}/page/{number}')
    def page_info(pid: str, number: int):
        return reading_pdf.page_words(ctx, pid, number)

    @api.get('/api/papers/{pid}/page/{number}/image')
    def page_image(pid: str, number: int, scale: float = 1.6):
        return Response(reading_pdf.page_png(ctx, pid, number, scale), media_type='image/png', headers={'Cache-Control': 'private, max-age=3600'})

    @api.get('/api/papers/{pid}/search')
    def search_paper(pid: str, q: str = ''):
        return reading_pdf.search(ctx, pid, q)

    @api.get('/api/papers/{pid}/crop')
    def crop(pid: str, page: int, x: float, y: float, w: float, h: float, scale: float = 1.6):
        return Response(reading_pdf.crop_png(ctx.pdf, pid, page, x, y, w, h, scale), media_type='image/png')

    return api
