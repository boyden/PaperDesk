"""Browser-extension routes (PD-EXT-001 to 003).

`/api/extension/*` (except `v1`) is the settings page's admin surface; `/api/extension/v1/*` is called only by the
paired extension from its own origin with its bearer secret. Extension calls are all POST so the browser always
sends Origin. No route sends CORS headers, so ordinary web pages can neither read responses nor pass a preflight.
"""
from fastapi import APIRouter, File, Form, Request, UploadFile
from fastapi.responses import JSONResponse

from backend.integrations.extension.access import SESSION_SECONDS, ExtensionAccess


def router(ctx):
    api = APIRouter()
    access = ExtensionAccess(ctx)

    @api.post('/api/extension/browser-session')
    def browser_session(request: Request):
        cookie, csrf = access.admin.open(request)
        response = JSONResponse({'csrf': csrf})
        response.set_cookie(access.admin.cookie, cookie, httponly=True, samesite='strict', path=access.admin.path, max_age=SESSION_SECONDS)
        response.headers['Cache-Control'] = 'no-store'
        return response

    @api.get('/api/extension/admin')
    def admin(request: Request):
        return access.admin_state(request)

    @api.post('/api/extension/pairing-code')
    def create_code(request: Request, body: dict):
        return access.create_code(request, body)

    @api.post('/api/extension/pairing-code/cancel')
    def cancel_code(request: Request, body: dict):
        return access.cancel_code(request, body)

    @api.post('/api/extension/connections/{identifier}/revoke')
    def revoke(identifier: str, request: Request, body: dict):
        return access.revoke(request, identifier, body)

    @api.post('/api/extension/v1/pair')
    def pair(request: Request, body: dict):
        return access.pair(request, body)

    @api.post('/api/extension/v1/connection')
    def connection(request: Request, body: dict):
        return access.connection(request, body)

    @api.post('/api/extension/v1/imports')
    def submit(request: Request, request_id: str = Form(...), file: UploadFile = File(...), page_url: str = Form(''),
               page_title: str = Form(''), folder_ids: str = Form(''), page_venue: str = Form(''), update_of: str = Form(''),
               page_authors: str = Form('')):
        return access.submit(request, request_id, file, page_url, page_title, folder_ids, page_venue, update_of, page_authors)

    @api.post('/api/extension/v1/imports/resolve')
    def resolve(request: Request, body: dict):
        return access.resolve(request, body)

    @api.post('/api/extension/v1/imports/lookup')
    def lookup(request: Request, body: dict):
        return access.lookup(request, body)

    @api.post('/api/extension/v1/folders')
    def folders(request: Request, body: dict):
        return access.folders(request, body)

    @api.post('/api/extension/v1/imports/membership')
    def membership(request: Request, body: dict):
        return access.membership(request, body)

    @api.post('/api/extension/v1/imports/folders')
    def add_to_folders(request: Request, body: dict):
        return access.add_to_folders(request, body)

    return api
