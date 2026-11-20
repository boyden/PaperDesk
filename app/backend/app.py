"""PaperDesk: single-user, loopback-only research workspace.

Application assembly only: `create_app(ctx)` builds the app for one data directory (`AppContext`), owns its
startup (schema initialization, analysis service) and shutdown, the local-only middleware, registers the
domain routers and installs with explicit dependencies, and registers the SPA page/static fallback last.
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
from backend.library import folders as library_folders
from backend.integrations.mcp import access as mcp_access
from backend.library import metadata_repair as metadata_repair
from backend.library import exports as paper_exports
from backend.library import pdf_import as paper_import
from backend import reader_features as features
from backend.notes import exports as reading_exports
from backend.integrations.readpaper import report as readpaper_report
from backend.translation import jobs as translation_jobs
from backend.analysis import references as reference_parser
from backend.analysis import routes as analysis
from backend.integrations.extension import routes as extension
from backend.library import routes as library
from backend.reading import routes as reading
from backend.settings import routes as settings
from backend.translation import routes as translation
from backend.context import AppContext
from backend.library.records import library_rows, unpack, update_paper_transaction
from backend.translation.transports import model_translation_target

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
    if request.headers.get('sec-fetch-site') == 'cross-site' and not extension:
        return JSONResponse({'detail': '不允许跨站请求'}, status_code=403)
    response = await call_next(request)
    if request.url.path.startswith('/api/extension/'):
        response.headers['Cache-Control'] = 'no-store'
    response.headers['X-Content-Type-Options'] = 'nosniff'
    response.headers['X-Frame-Options'] = 'DENY'
    response.headers['Referrer-Policy'] = 'no-referrer'
    response.headers['Content-Security-Policy'] = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
    return response


def create_app(ctx):
    @asynccontextmanager
    async def lifespan(_app):
        # The data directory is created and upgraded when this app starts, never on import.
        ctx.initialize()
        ctx.analysis.start()
        try:
            yield
        finally:
            ctx.analysis.close()

    app = FastAPI(title='PaperDesk Local', docs_url=None, redoc_url=None, lifespan=lifespan)
    app.middleware('http')(local_only)

    for domain in (settings, library, reading, analysis, translation, extension):
        app.include_router(domain.router(ctx))
    # Domain modules receive only the dependencies they use.
    features.install(app, {'connect': ctx.connect, 'LOCK': ctx.lock, 'paper': ctx.paper, 'unpack': unpack})
    readpaper_report.install(app, {'connect': ctx.connect, 'FILES': ctx.files})
    metadata_repair.install(app, {'connect': ctx.connect, 'LOCK': ctx.lock})
    reading_exports.install(app, {'connect': ctx.connect, 'paper': ctx.paper, 'pdf': ctx.pdf})
    translation_jobs.install(app, {'connect': ctx.connect, 'LOCK': ctx.lock, 'paper': ctx.paper, 'get_settings': ctx.get_settings,
                                   'model_translation_target': model_translation_target})
    mcp_access.install(app, {'connect': ctx.connect, 'LOCK': ctx.lock, 'paper': ctx.paper, 'pdf_path': ctx.pdf_path,
                             'ANALYSIS': ctx.analysis, 'DATA': ctx.data, 'ROOT': ctx.root, 'unpack': unpack,
                             'library_rows': library_rows, 'update_paper_transaction': update_paper_transaction,
                             'add_folder_transaction': library_folders.create, 'features': features,
                             'library_folders': library_folders, 'figures': ctx.figures,
                             'references': reference_parser, 'get_settings': ctx.get_settings, 'save_settings': lambda body: settings.save_settings(ctx, body),
                             'ingest': lambda raw, name, folders, attach_to, record: paper_import.ingest(ctx, raw, name, folders, attach_to, record=record),
                             'export': lambda kind, paper_ids, batch, figure_id: paper_exports.mcp_export(ctx, kind, paper_ids, batch, figure_id),
                             'translation_plan': lambda body, target: translation.translation_plan(ctx, body, target),
                             'translation_settings': lambda mode, service, target: translation.effective_settings(ctx, mode, service, target)})

    dist = ctx.root / 'dist'
    if dist.exists():
        @app.api_route('/papers/{pid}/', methods=['GET', 'HEAD'], include_in_schema=False)
        @app.api_route('/papers/{pid}', methods=['GET', 'HEAD'], include_in_schema=False)
        def reader_page(pid: str):
            # Deep links need the SPA shell on refresh; assets and APIs keep their
            # normal routes and missing-file responses. The UI handles deleted IDs.
            if not re.fullmatch(r'(?:[a-z]{6}|[a-f0-9]{32})', pid):
                raise HTTPException(404, '文献地址无效')
            return FileResponse(dist / 'index.html', headers={'Cache-Control': 'no-cache'})

        # The catch-all static mount stays last so every API and page route matches first.
        app.mount('/', StaticFiles(directory=dist, html=True), name='web')
    return app


ctx = AppContext(ROOT, os.environ.get('PAPERDESK_DATA', ROOT / 'data'))
app = create_app(ctx)
