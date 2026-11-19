"""Reading routes: opening details and position, PDF pages/images/search/crops, analysis, notes and exports."""
import math
import time
from typing import Optional

import pymupdf as fitz
from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse, Response

from backend import analysis_jobs
from backend import library_folders
from backend import reader_features as features
from backend import paper_exports
from backend import reading_positions
from backend import reference_catalog
from backend.opening_position import opening_position
from backend.paper_records import library_rows
from backend.pdf_coordinates import normalized_rect
from backend.pdf_pages import check_page, crop_png


def paper_opening_details(c,identifier,explicit_page,now):
    rows=library_rows(c,identifier)
    if not rows:
        raise HTTPException(404,'文献不存在')
    result=library_folders.memberships(c,rows)[0]
    records,error=reading_positions.paper_sources(c,result['id'])
    assessment=reading_positions.position_evidence(result,records,error)
    now=time.time() if now is None else now
    provenance_known=assessment['known'] or assessment['evidence']=='invalid_position' and result['pages']>0
    result['opening_position']=opening_position(result,server_now=now,position_known=bool(provenance_known),explicit_page=explicit_page)
    result['opening_position']['evidence']=assessment['evidence']
    result['opening_position']['warnings'].extend(assessment['warnings'])
    return result


def router(ctx):
    api = APIRouter()

    @api.get('/api/papers/{identifier}')
    def get_paper_details(identifier: str, page: Optional[str] = None):
        with ctx.connect() as c:
            c.execute('BEGIN')
            return paper_opening_details(c,identifier,page,None)

    @api.post('/api/papers/{pid}/reading-position')
    def save_reading_position(pid: str, body: dict):
        if set(body)!={'page','read_offset','interaction'} or not isinstance(body.get('interaction'),str) or body['interaction'] not in {'scroll','navigate','selection','annotation','resume'}:
            raise HTTPException(400,'请使用真实 PDF 阅读交互保存位置')
        with ctx.lock,ctx.connect() as c:
            c.execute('BEGIN IMMEDIATE')
            row=c.execute('SELECT * FROM papers WHERE id=?',(pid,)).fetchone()
            if not row:
                raise HTTPException(404,'文献不存在')
            p=dict(row);page,offset=body['page'],body['read_offset']
            if not p['filename'] or not (ctx.files/p['filename']).is_file() or not reading_positions.valid_position({'pages':p['pages'],'page':page,'read_offset':offset}):
                raise HTTPException(400,'实际阅读位置无效，原位置未修改')
            now=time.time()
            progress=(page-1+offset)/p['pages']*100
            c.execute('''UPDATE papers SET page=?,read_offset=?,reading_progress=?,last_read_at=?,
                read_position_known=1,read_position_evidence=?,status=? WHERE id=?''',
                (page,offset,progress,now,'pdf:'+body['interaction'],'reading' if p['status']=='unread' else p['status'],pid))
            return paper_opening_details(c,pid,None,now)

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

    @api.get('/api/papers/{pid}/references')
    def references(pid: str):
        # 06 D4: parsing runs in the analysis process; matching uses the library as it is now.
        p = ctx.paper(pid)
        state = ctx.analysis.request('references', p['sha256'], ctx.pdf_path(p))
        if state['status'] != 'complete':
            return analysis_jobs.pending_response(state)
        with ctx.connect() as c:
            library = [dict(row) for row in c.execute('SELECT id,title,doi FROM papers')]
        return {'status': 'complete', **reference_catalog.with_local_matches(state['result'], library, pid)}

    @api.post('/api/papers/{pid}/analysis/prioritize')
    def prioritize_analysis(pid: str, body: dict):
        # An explicit click moves the analysis ahead of others and retries a failed one.
        kind = body.get('kind')
        if kind not in ('figures', 'references'):
            raise HTTPException(400, '请指定 figures 或 references')
        p = ctx.paper(pid)
        state = ctx.analysis.request(kind, p['sha256'], ctx.pdf_path(p), 'explicit')
        if state['status'] == 'complete':
            return {'status': 'complete'}
        return analysis_jobs.pending_response(state)

    @api.get('/api/notes')
    def list_notes(paper_id: str = ''):
        return paper_exports.paper_notes(ctx, paper_id)

    @api.post('/api/notes')
    def create_note(body: dict):
        return features.create_note(body)

    @api.patch('/api/notes/{nid}')
    def update_note(nid: str, body: dict):
        return features.update_note(nid, body)

    @api.delete('/api/notes/{nid}')
    def delete_note(nid: str):
        return features.delete_note(nid)

    @api.get('/api/papers/{pid}/export/pdf/report')
    def export_pdf_report(pid: str):
        """The exact simplified/not-written list of the annotated PDF export, before downloading (PD-EXP-001)."""
        return paper_exports.annotation_report(ctx, pid)

    @api.get('/api/papers/{pid}/export/{kind}')
    def export_paper(pid: str, kind: str):
        return paper_exports.paper_export(ctx, pid, kind).response()

    return api
