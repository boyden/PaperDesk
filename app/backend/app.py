"""PaperDesk: single-user, loopback-only research workspace.

Application assembly only: `create_app(ctx)` builds the app for one data directory (`AppContext`), owns its
startup (schema initialization, analysis service) and shutdown, the local-only and MCP no-cache middleware, the one
domain-error handler (ADR-07 D8), includes every router built from that `ctx`, and registers the SPA page/static
fallback last.
`uvicorn backend.app:app` serves the instance for `PAPERDESK_DATA` (default `app/data`); importing this
module writes nothing.
"""
import os
import re
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from backend.integrations.extension import access as extension_access
from backend.integrations.mcp import access as mcp_access
from backend.integrations.readpaper import report as readpaper_report
from backend.analysis import routes as analysis
from backend.integrations.extension import routes as extension
from backend.library import routes as library
from backend.notes import routes as notes
from backend.reading import routes as reading
from backend.settings import routes as settings
from backend.settings import service as settings_service
from backend.translation import routes as translation
from backend.context import AppContext
from backend.shared.errors import DomainError

ROOT = Path(__file__).resolve().parent.parent


async def local_only(request: Request, call_next):
    host = request.headers.get('host', '').split(':')[0]
    if host not in {'127.0.0.1', 'localhost', 'testserver'}:
        return JSONResponse({'detail': '仅允许本机访问'}, status_code=403)
    origin = request.headers.get('origin')
    # A browser extension's own origin may reach only the extension API, which then checks the paired origin and secret.
    extension = extension_access.is_extension_request(request)
    if origin and origin != str(request.base_url).rstrip('/') and not extension:
        # Vite forwards localhost requests to the same local backend during development.
        if origin not in {'http://127.0.0.1:5173', 'http://localhost:5173'}:
            return JSONResponse({'detail': '不允许跨站请求'}, status_code=403)
    # Opening the local app from another page is a document navigation, not an API call.
    # Only the HTML shell may be opened this way; data, mutations and embedded loads stay guarded.
    page_navigation = (
        request.method in {'GET', 'HEAD'}
        and request.headers.get('sec-fetch-mode') == 'navigate'
        and request.headers.get('sec-fetch-dest') == 'document'
        and (request.url.path in {'/', '/feature-tree'}
             or re.fullmatch(r'/papers/(?:[a-z]{6}|[a-f0-9]{32})/?', request.url.path) is not None)
    )
    if request.headers.get('sec-fetch-site') == 'cross-site' and not extension and not page_navigation:
        return JSONResponse({'detail': '不允许跨站请求'}, status_code=403)
    response = await call_next(request)
    if request.url.path.startswith('/api/extension/'):
        response.headers['Cache-Control'] = 'no-store'
    response.headers['X-Content-Type-Options'] = 'nosniff'
    response.headers['X-Frame-Options'] = 'DENY'
    response.headers['Referrer-Policy'] = 'no-referrer'
    response.headers['Content-Security-Policy'] = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' https://media.merriam-webster.com https://dict.youdao.com https://cn.bing.com/dict/mediamp3; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
    return response


async def domain_error(request: Request, error: DomainError):
    """The one HTTP translation of domain errors (ADR-07 D8): the class's status and `{"detail": message}`, exactly
    what the former HTTPException answered."""
    return JSONResponse({'detail': error.message}, status_code=error.status)


def create_app(ctx):
    @asynccontextmanager
    async def lifespan(_app):
        # The data directory is created and upgraded when this app starts, never on import.
        ctx.initialize()
        ctx.analysis.start()
        ctx.retention.start()
        try:
            yield
        finally:
            ctx.retention.close()
            ctx.analysis.close()

    app = FastAPI(title='PaperDesk Local', docs_url=None, redoc_url=None, lifespan=lifespan)
    app.middleware('http')(local_only)
    app.middleware('http')(mcp_access.no_cache)
    app.add_exception_handler(DomainError, domain_error)

    # Saving settings is shared by the settings page and the MCP preferences tool.
    ctx.mcp_access = mcp_access.build(ctx, save_settings=lambda body: settings_service.save_settings(ctx, body))
    for domain in (settings, library, reading, analysis, translation, extension, notes, readpaper_report):
        app.include_router(domain.router(ctx))
    app.include_router(mcp_access.router(ctx.mcp_access))

    dist = ctx.root / 'dist'
    if dist.exists():
        @app.get('/feature-tree', include_in_schema=False)
        def feature_tree_page():
            return FileResponse(dist / 'index.html', headers={'Cache-Control': 'no-cache'})

        @app.api_route('/papers/{pid}/', methods=['GET', 'HEAD'], include_in_schema=False)
        @app.api_route('/papers/{pid}', methods=['GET', 'HEAD'], include_in_schema=False)
        def reader_page(pid: str):
            # Deep links need the SPA shell on refresh; assets and APIs keep their
            # normal routes and missing-file responses. The UI handles deleted IDs.
            if not re.fullmatch(r'[a-f0-9]{32}', pid):
                raise HTTPException(404, '文献地址无效')
            return FileResponse(dist / 'index.html', headers={'Cache-Control': 'no-cache'})

        # The catch-all static mount stays last so every API and page route matches first.
        app.mount('/', StaticFiles(directory=dist, html=True), name='web')
    return app


ctx = AppContext(ROOT, os.environ.get('PAPERDESK_DATA', ROOT / 'data'))
app = create_app(ctx)
