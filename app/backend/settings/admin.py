"""Settings-page principal for local admin endpoints (pairing and revoking local clients).

The settings page opens a session explicitly; the server sets an HttpOnly, SameSite=Strict cookie scoped to the
admin path and returns a CSRF token the page keeps only in memory. Every admin call must carry both, come from
the PaperDesk origin itself (Fetch Metadata same-origin) and carry no Authorization header, so a paired client's
bearer secret can never act as an admin. Used by the browser-extension pairing (PD-EXT-002); the MCP settings
keep their equivalent check in `mcp_access` until that module is moved onto this one.
"""
import hmac
import secrets
import time

from fastapi import HTTPException
from fastapi.responses import JSONResponse

SESSION_SECONDS = 3600


class BrowserAdmin:
    def __init__(self, cookie, path, denied, expired):
        self.cookie, self.path, self.denied, self.expired = cookie, path, denied, expired
        self.sessions = {}

    def _same_origin(self, request, require_origin):
        origin = request.headers.get('origin')
        if (request.headers.get('sec-fetch-site') != 'same-origin'
                or request.headers.get('sec-fetch-mode') not in ('cors', 'same-origin')
                or request.headers.get('authorization')
                or (require_origin and not origin)
                or (origin and origin != str(request.base_url).rstrip('/'))):
            raise HTTPException(403, self.denied)

    def open(self, request):
        self._same_origin(request, True)
        now = time.time()
        self.sessions = {key: value for key, value in self.sessions.items() if value[1] > now}
        cookie, csrf = secrets.token_urlsafe(32), secrets.token_urlsafe(32)
        self.sessions[cookie] = (csrf, now + SESSION_SECONDS)
        response = JSONResponse({'csrf': csrf})
        response.set_cookie(self.cookie, cookie, httponly=True, samesite='strict', path=self.path, max_age=SESSION_SECONDS)
        response.headers['Cache-Control'] = 'no-store'
        return response

    def check(self, request):
        # Fetch GET may omit Origin; writes must carry it. CSRF + Fetch Metadata + cookie are always required.
        self._same_origin(request, request.method != 'GET')
        session = self.sessions.get(request.cookies.get(self.cookie, ''))
        supplied = request.headers.get('x-paperdesk-csrf', '')
        if not session or session[1] < time.time() or not hmac.compare_digest(session[0].encode(), supplied.encode()):
            raise HTTPException(403, self.expired)
