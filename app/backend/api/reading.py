"""Reading routes: opening details and position, PDF pages/images/search/crops, analysis, notes and exports."""
import base64
import html
import math
import time
from typing import Optional

import pymupdf as fitz
from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse, Response

from backend import analysis_jobs
from backend import library_folders
from backend import paper_authors
from backend import reader_features as features
from backend import reading_exports
from backend import reading_positions
from backend import reference_catalog
from backend.opening_position import opening_position
from backend.paper_records import library_rows, unpack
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
        with ctx.connect() as c:
            query = '''SELECT n.*,p.title paper_title,COALESCE(t.task_token,'') task_token,
                COALESCE(t.provider,'') source_provider,COALESCE(t.target,'') translation_target,
                COALESCE(t.model,'') translation_model FROM notes n JOIN papers p ON p.id=n.paper_id
                LEFT JOIN translation_task_notes t ON t.note_id=n.id AND t.paper_id=n.paper_id'''
            rows = c.execute(query + (' WHERE n.paper_id=?' if paper_id else '') + ' ORDER BY n.created DESC', (paper_id,) if paper_id else ()).fetchall()
        return [unpack(r) for r in rows]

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
        ctx.paper(pid)
        notes = list_notes(pid)
        with ctx.pdf(pid) as doc:
            return features.annotation_export(doc, notes)

    @api.get('/api/papers/{pid}/export/{kind}')
    def export_paper(pid: str, kind: str):
        p = ctx.paper(pid)
        notes = list_notes(pid)
        if kind == 'pdf':
            with ctx.pdf(pid) as doc:
                report = features.annotation_export(doc, notes)
                summary = 'exported=%d; simplified=%d; skipped=%d' % (report['exported'], len(report['simplified']), len(report['skipped']))
                return Response(doc.tobytes(), media_type='application/pdf', headers={'Content-Disposition': 'attachment; filename="annotated.pdf"',
                                                                                      'X-PaperDesk-Annotation-Report': summary})
        if kind == 'original':
            return FileResponse(ctx.files / p['filename'], media_type='application/pdf', filename='original.pdf')
        if kind == 'bib':
            return Response(reading_exports.bibtex(p), media_type='text/plain', headers={'Content-Disposition': 'attachment; filename="reference.bib"'})
        byline = paper_authors.joined(paper_authors.names(p['authors'])) + ' · ' + p['year']
        text = '# ' + p['title'] + '\n\n' + byline + '\n\n'
        html_parts = ['<h1>' + html.escape(p['title']) + '</h1><p>' + html.escape(byline) + '</p>']
        if p.get('takeaway'):
            text += '## 阅读要点\n\n' + p['takeaway'] + '\n\n'
            html_parts.append('<section><h2>阅读要点</h2><p>' + html.escape(p['takeaway']).replace('\n', '<br>') + '</p></section>')
        for n in sorted(notes, key=lambda n: (n['page'], n['sort_order'], n['created'])):
            if not features.organized_note(n['kind'], n['content'], n['quote']):
                continue
            heading = {'summary': '总结', 'excerpt': '摘录', 'vocabulary': '单词与短语', 'highlight': '高亮', 'screenshot': '截图'}[n['kind']] + (' · 第 ' + str(n['page']) + ' 页' if n['page'] else ' · 未关联页码')
            text += '## ' + heading + '\n\n'
            html_parts.append('<section><h2>' + heading + '</h2>')
            if n['tags']:
                tag_line = '标签：' + '、'.join(n['tags'])
                text += tag_line + '\n\n'
                html_parts.append('<p class="note-tags">' + html.escape(tag_line) + '</p>')
            if n.get('task_token'):
                provenance = '翻译来源：' + n['source_provider'] + ' · 目标语言：' + (n['translation_target'] or '未知')
                if n.get('translation_model'):
                    provenance += ' · 模型：' + n['translation_model']
                text += provenance + '\n\n'
                html_parts.append('<p class="translation-source">' + html.escape(provenance) + '</p>')
            quoted = '\n\n'.join('[第 %d 页] %s' % (seg['page'], seg['quote']) for seg in n['segments']) if n.get('segments') else n['quote']
            if quoted:
                text += '> ' + quoted.replace('\n', '\n> ') + '\n\n'
                html_parts.append('<blockquote>' + html.escape(quoted) + '</blockquote>')
            if n['kind'] == 'screenshot' and n['rects']:
                r = n['rects'][0]
                png = crop_png(ctx.pdf, pid, n['page'], *r)
                data_url = 'data:image/png;base64,' + base64.b64encode(png).decode()
                text += '![截图](' + data_url + ')\n\n'
                html_parts.append('<img alt="截图" src="' + data_url + '">')
            text += n['content'] + '\n\n'
            safe_content = reading_exports.markdown_html(n['content'])
            html_parts.append('<div class="note-text">' + safe_content + '</div></section>')
        if kind == 'html':
            content = reading_exports.note_document(p['title'], ''.join(html_parts))
            return Response(content, media_type='text/html', headers={'Content-Disposition': 'attachment; filename="reading-notes.html"'})
        if kind != 'md':
            raise HTTPException(400, '不支持此导出格式')
        return Response(text, media_type='text/markdown', headers={'Content-Disposition': 'attachment; filename="notes.md"'})

    return api
