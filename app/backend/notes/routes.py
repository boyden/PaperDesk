"""Notes web routes: note list/create/edit/delete, per-paper undo/redo history, note order, attachments, the
annotated-PDF export report and the bilingual export download.

Adapters only: parse the request, call the notes use cases with this data directory's `AppContext`, shape
the response. The per-paper export download (`/export/{kind}`) is the library's single dispatch (`library/routes.py`).
"""
from urllib.parse import quote

from fastapi import APIRouter, File, HTTPException, UploadFile
from fastapi.responses import FileResponse, Response

from backend.notes import exports as note_exports
from backend.notes import service as notes
from backend.notes import ai_results


def download(export):
    """A shared.export.Export as the download response: the file itself, or its bytes as an attachment."""
    if export.path is not None:
        return FileResponse(export.path, media_type=export.media_type, filename=export.filename)
    return Response(export.content, media_type=export.media_type,
                    headers={'Content-Disposition': 'attachment; filename="' + export.filename + '"'} | export.headers)


def router(ctx):
    api = APIRouter()

    @api.get('/api/notes')
    def list_notes(paper_id: str = ''):
        return notes.paper_notes(ctx, paper_id)

    @api.post('/api/notes')
    def create_note(body: dict):
        return notes.create_note(ctx, body)

    @api.patch('/api/notes/{nid}/translation-tasks')
    def link_translation_tasks(nid: str, body: dict):
        return notes.link_translation_tasks(ctx, nid, body)

    @api.get('/api/ai/answers/{answer_id}/note')
    def ai_note_state(answer_id: str):
        return ai_results.note_state(ctx, answer_id)

    @api.post('/api/ai/answers/{answer_id}/note')
    def save_ai_note(answer_id: str, body: dict):
        return ai_results.save_answer(ctx, answer_id, body)

    @api.patch('/api/notes/{nid}')
    def update_note(nid: str, body: dict):
        return notes.update_note(ctx, nid, body)

    @api.delete('/api/notes/{nid}')
    def delete_note(nid: str):
        return notes.delete_note(ctx, nid)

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

    @api.get('/api/papers/{pid}/export/pdf/report')
    def export_pdf_report(pid: str):
        """The exact simplified/not-written list of the annotated PDF export, before downloading (PD-EXP-001)."""
        return note_exports.annotation_report(ctx, pid)

    @api.get('/api/papers/{pid}/bilingual')
    def bilingual_pdf(pid, batch):
        return download(note_exports.bilingual_export(ctx, pid, batch))

    return api
