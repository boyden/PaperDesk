"""Library routes: import, paper records, folders, global search, BibTeX, per-paper exports, discovery, metadata,
DOI keyword lookup and demo.

Adapters only (ADR-07 D9): parse the request, call one library function, wrap the response."""
from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse, Response

from backend.library import doi_keywords
from backend.library import folders as library_folders
from backend.library import metadata_repair
from backend.library import pdf_import as paper_import
from backend.library import pending_imports
from backend.library import records
from backend.library import service as library_service
from backend.library import sidebar_order


def download(export):
    """A shared.export.Export as the download response: the file itself, or its bytes as an attachment."""
    if export.path is not None:
        return FileResponse(export.path, media_type=export.media_type, filename=export.filename)
    return Response(export.content, media_type=export.media_type,
                    headers={'Content-Disposition': 'attachment; filename="' + export.filename + '"'} | export.headers)


def router(ctx):
    api = APIRouter()

    @api.get('/api/library')
    def library():
        return library_service.library_view(ctx)

    @api.get('/api/value-metrics')
    def value_metrics(tz: str = 'America/New_York'):
        return library_service.value_metrics(ctx, tz)

    @api.post('/api/import')
    async def import_pdf(file: UploadFile = File(...), folder: str = '', attach_to: str = '', request_id: str = Form('')):
        raw = await file.read(80 * 1024 * 1024 + 1)
        # The web file picker, drag-and-drop and folder import (PD-LIB-001): the shared title judgement; the result is
        # imported/existing, or pending until the user decides. A successful import records a local upload.
        return pending_imports.upload(ctx, raw, file.filename or 'document.pdf', request_id, folder, attach_to)

    @api.get('/api/imports/pending')
    def waiting_imports():
        return pending_imports.local_waiting(ctx)

    @api.post('/api/imports/pending/{key}')
    def resolve_import(key: str, body: dict):
        return pending_imports.local_resolve(ctx, key, body)

    @api.post('/api/papers/{pid}/pdf')
    async def replace_pdf(pid: str, file: UploadFile = File(...)):
        raw = await file.read(80 * 1024 * 1024 + 1)
        # PD-REF-003: only a paper that already has a PDF; one without takes /api/import?attach_to=. A file from this
        # computer: a successful replacement makes the local upload the current source (PD-LIB-001 来源记录).
        return paper_import.replace_pdf(ctx, pid, raw, file.filename or 'document.pdf', source=('local', ''))

    @api.patch('/api/papers/{pid}')
    def update_paper(pid: str, body: dict):
        return records.update_paper(ctx, pid, body)

    @api.delete('/api/papers/{pid}')
    def delete_paper(pid: str):
        return records.delete_paper(ctx, pid)

    @api.get('/api/papers/{pid}/replaced-pdfs')
    def replaced_backups(pid: str):
        return records.replaced_backups(ctx, pid)

    @api.delete('/api/papers/{pid}/replaced-pdfs')
    def retry_replaced_cleanup(pid: str):
        return records.retry_replaced_cleanup(ctx, pid)

    @api.post('/api/sidebar-order')
    def arrange_sidebar(body: dict):
        # One write: same-list reorder, or (move=true) FLD-005 membership replacement plus insertion.
        if not isinstance(body, dict) or set(body) - {'scope', 'paper_ids', 'before_id', 'expected_order', 'move'}:
            raise HTTPException(400, '排序请求无效')
        return sidebar_order.arrange(ctx, body.get('scope', ''), body.get('paper_ids'), body.get('before_id'), body.get('expected_order'), bool(body.get('move')))

    @api.post('/api/folders')
    def add_folder(body: dict):
        return library_service.create_folder(ctx, body)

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
        library_service.update_folder(ctx, fid, body)
        return {'ok': True}

    @api.post('/api/papers/bulk-update')
    def bulk(body: dict):
        return library_service.bulk(ctx, body)

    @api.get('/api/papers/{pid}/citation')
    def citation(pid: str, style: str = 'plain'):
        result = library_service.citation(ctx, pid, style)
        return download(result) if style == 'ris' else result

    @api.get('/api/papers/{pid}/export/{kind}')
    def export_paper(pid: str, kind: str):
        # One dispatch for every kind: original/bib by the library, pdf/md/html by the notes exports.
        return download(library_service.paper_export(ctx, pid, kind))

    @api.delete('/api/folders/{fid}')
    def delete_folder(fid: str):
        library_folders.delete(ctx, fid)
        return {'ok': True}

    @api.get('/api/search')
    def global_search(q: str = ''):
        return records.search(ctx, q)

    @api.get('/api/export/bibtex')
    def export_bibtex(ids: str = ''):
        return download(library_service.library_bibtex(ctx, ids))

    @api.get('/api/discover')
    async def discover(q: str):
        raise HTTPException(403, '请先预览搜索词，再点击 Send')

    @api.post('/api/discover/preview')
    def discovery_preview(body: dict):
        return metadata_repair.discovery_preview(ctx, body)

    @api.post('/api/discover/run')
    async def discovery_run(body: dict):
        return await metadata_repair.discovery_run(ctx, body)

    @api.post('/api/metadata')
    def add_metadata(body: dict):
        return records.create_from_metadata(ctx, body)

    @api.post('/api/demo')
    def demo():
        return paper_import.demo(ctx)

    # Metadata repair (Crossref fields plus DOI/clue-based author lookup): preview -> explicit Send -> review -> apply.
    @api.post('/api/metadata-repair/preview')
    def preview(body: dict):
        return metadata_repair.preview(ctx, body)

    @api.post('/api/metadata-repair/run')
    async def run(body: dict):
        return await metadata_repair.run(ctx, body)

    @api.post('/api/metadata-repair/apply')
    def apply(body: dict):
        return metadata_repair.apply(ctx, body)

    # 按 DOI 查找关键词 (PD-LIB-017): preview of the exact requests -> explicit Send -> the user's picks are appended.
    @api.post('/api/papers/{pid}/doi-keywords/preview')
    def keyword_preview(pid: str):
        return doi_keywords.preview(ctx, pid)

    @api.post('/api/doi-keywords/run')
    async def keyword_run(body: dict):
        return await doi_keywords.run(ctx, body)

    @api.post('/api/doi-keywords/apply')
    def keyword_apply(body: dict):
        return doi_keywords.apply(ctx, body)

    return api
