"""Notes web routes: per-paper undo/redo history, note order, attachments and the bilingual export download.

Adapters only: parse the request, call the notes use cases with this data directory's `AppContext`, shape
the response. Note create/edit/delete are routed with the reader (`reading/routes.py`) onto the same use cases.
"""
from urllib.parse import quote

from fastapi import APIRouter, File, HTTPException, UploadFile
from fastapi.responses import Response

from backend.notes import exports as note_exports
from backend.notes import service as notes


def router(ctx):
    api = APIRouter()

    @api.get('/api/papers/{pid}/history')
    def history(pid: str):
        return notes.history_state(ctx, pid)

    @api.post('/api/papers/{pid}/history/{action}')
    def replay(pid: str, action: str, body: dict = None):
        if action not in {'undo', 'redo'}:
            raise HTTPException(400, '操作无效')
        body = {} if body is None else body
        if set(body) - {'expected_seq'} or ('expected_seq' in body and (type(body['expected_seq']) is not int or body['expected_seq'] <= 0)):
            raise HTTPException(400, '撤销操作编号无效')
        return notes.replay(ctx, pid, action, body.get('expected_seq'))

    @api.post('/api/papers/{pid}/reorder')
    def reorder(pid: str, body: dict):
        return notes.reorder(ctx, pid, body)

    @api.get('/api/papers/{pid}/attachments')
    def attachments(pid: str):
        return notes.attachments(ctx, pid)

    @api.post('/api/papers/{pid}/attachments')
    async def attach(pid: str, file: UploadFile = File(...)):
        ctx.paper(pid)
        content = await file.read(30*1024*1024+1)
        if not content or len(content) > 30*1024*1024:
            raise HTTPException(400, '附件需为 1 字节至 30 MB')
        return notes.add_attachment(ctx, pid, file.filename, content)

    @api.get('/api/attachments/{aid}')
    def attachment(aid: str):
        row = notes.attachment(ctx, aid)
        return Response(bytes(row['content']), media_type='application/octet-stream', headers={'Content-Disposition': "attachment; filename*=UTF-8''" + quote(row['name'], safe='')})

    @api.patch('/api/attachments/{aid}')
    def rename_attachment(aid: str, body: dict):
        return notes.rename_attachment(ctx, aid, body)

    @api.delete('/api/attachments/{aid}')
    def delete_attachment(aid: str):
        return notes.delete_attachment(ctx, aid)

    @api.get('/api/papers/{pid}/bilingual')
    def bilingual_pdf(pid, batch):
        return note_exports.bilingual_export(ctx, pid, batch).response()

    return api
