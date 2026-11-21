"""Health, settings, and full-library backup/restore routes.

Adapters only (ADR-07 D9): parse the request, call one settings use case (settings/service.py), wrap the response.
Small, but kept (ADR-07 D12 rule 1): the settings domain's only file that depends on the web framework."""
from fastapi import APIRouter, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from starlette.background import BackgroundTask

from backend.settings import service as settings


def router(ctx):
    api = APIRouter()

    @api.get('/api/health')
    def health():
        return settings.health(ctx)

    @api.get('/api/settings')
    def settings_read():
        return settings.read_settings(ctx)

    @api.put('/api/settings')
    def settings_save(body: dict):
        return settings.save(ctx, body)

    @api.get('/api/backup')
    def backup():
        archive, cleanup = settings.backup(ctx)
        return FileResponse(archive, media_type='application/zip', filename='paperdesk-backup.zip', background=BackgroundTask(cleanup))

    @api.post('/api/restore/previews')
    def restore_preview(file: UploadFile = File(...)):
        # Check and preview only; nothing in the library changes until apply (PD-DAT-002).
        if file.size is not None and file.size > 16 * 1024 ** 3:
            raise HTTPException(413, 'Backup ZIP exceeds 16 GB')
        file.file.seek(0)
        return settings.restore_preview(ctx, file.file, file.filename)

    @api.get('/api/restore/previews/{preview_id}')
    def restore_read(preview_id: str):
        return settings.restore_read(ctx, preview_id)

    @api.post('/api/restore/previews/{preview_id}/apply')
    def restore_apply(preview_id: str):
        return settings.restore_apply(ctx, preview_id)

    @api.delete('/api/restore/previews/{preview_id}')
    def restore_cancel(preview_id: str):
        return settings.restore_cancel(ctx, preview_id)

    @api.get('/api/restore/reports')
    def restore_reports():
        return settings.restore_reports(ctx)

    return api
