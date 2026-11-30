"""Backend assembly boundaries (architecture roadmap 6.2, S4).

Importing the context and the domain routers never loads the assembly (`backend.app`), and no import
writes data: only app startup initializes the data directory. Routers built for two data directories
keep library, files, settings, request previews and PDF analysis (service, process, cache and figure corrections)
apart. Domain modules still installed through `install(app, deps)` keep one module-level dependency map per process,
so this test builds the per-context routers only.
"""
import os
from pathlib import Path
import subprocess
import sys

from fastapi import FastAPI
from fastapi.testclient import TestClient

from api_contract_helpers import analysis, figure_items
from backend.analysis import routes as analysis_routes
from backend.library import routes as library
from backend.reading import routes as reading
from backend.settings import routes as settings
from backend.translation import routes as translation
from backend.context import AppContext
from backend.shared.errors import DomainError

APP = Path(__file__).resolve().parents[2]
PDF = (APP / 'tests/fixtures/pdfjs-reader.pdf').read_bytes()


def test_imports_write_nothing_and_only_app_startup_initializes_the_data_directory(tmp_path):
    data = tmp_path / 'created-only-at-startup'
    default_existed = (APP / 'data').exists()
    code = ('import os, sys\n'
            'import backend.context, backend.library.records, backend.reading.pdf\n'
            'import backend.library.routes, backend.reading.routes, backend.translation.routes, backend.settings.routes, backend.integrations.extension.routes, backend.analysis.routes\n'
            'print("backend.app" in sys.modules)\n'
            'import backend.app\n'
            'print(os.path.exists(os.environ["PAPERDESK_DATA"]))\n'
            'from fastapi.testclient import TestClient\n'
            'with TestClient(backend.app.app) as client:\n'
            '    print(client.get("/api/library").status_code)\n'
            'print(sorted(os.listdir(os.environ["PAPERDESK_DATA"])))\n')
    result = subprocess.run([sys.executable, '-c', code], cwd=APP, capture_output=True, text=True, check=True,
                            env={**os.environ, 'PAPERDESK_DATA': str(data), 'PYTHONDONTWRITEBYTECODE': '1'})
    routers_loaded_assembly, existed_after_import, status, created = result.stdout.strip().split('\n')
    assert routers_loaded_assembly == 'False' and existed_after_import == 'False'
    assert status == '200' and 'library.sqlite3' in created and 'pdfs' in created
    assert (APP / 'data').exists() == default_existed


def routed(ctx):
    ctx.initialize()
    app = FastAPI()
    # As create_app does (ADR-07 D8). Imported here, not at module level: importing backend.app first would bind its
    # shared ctx to the default data directory before test_core_api points PAPERDESK_DATA at a temporary one.
    from backend.app import domain_error
    app.add_exception_handler(DomainError, domain_error)
    for domain in (settings, library, reading, analysis_routes, translation):
        app.include_router(domain.router(ctx))
    return TestClient(app)


def test_two_data_directories_keep_library_files_settings_and_previews_apart(tmp_path):
    a, b = AppContext(APP, tmp_path / 'a'), AppContext(APP, tmp_path / 'b')
    first, second = routed(a), routed(b)
    paper = first.post('/api/import', files={'file': ('a.pdf', PDF, 'application/pdf')}).json()['paper']
    assert [p['id'] for p in first.get('/api/library').json()['papers']] == [paper['id']]
    assert second.get('/api/library').json()['papers'] == []
    assert second.get('/api/papers/' + paper['id']).status_code == 404
    assert (a.files / paper['filename']).is_file() and not list(b.files.iterdir())

    baseline = first.get('/api/settings').json()
    saved = first.put('/api/settings', json={'translation_target': 'en', 'expected_fields': {'translation_target': baseline['translation_target']}})
    assert saved.status_code == 200 and saved.json()['translation_target'] == 'en'
    assert second.get('/api/settings').json()['translation_target'] == baseline['translation_target']
    assert a.settings_path.exists() and not b.settings_path.exists()
    assert first.get('/api/health').json()['data_dir'] == str(a.data)
    assert second.get('/api/health').json()['data_dir'] == str(b.data)

    from unittest.mock import AsyncMock, patch
    import httpx
    result = httpx.Response(200, request=httpx.Request('GET','https://api.crossref.org/works'), json={'message':{'items':[]}})
    with patch('httpx.AsyncClient.get', new_callable=AsyncMock, return_value=result):
        token = first.post('/api/metadata-repair/query', json={'ids': [paper['id']]}).json()['token']
    assert token in a.repair_batches and token not in b.repair_batches
    assert second.post('/api/metadata-repair/apply', json={'token': token, 'ids': []}).status_code == 400
    assert token in a.repair_batches
    assert a.lock is not b.lock and a.analysis is not b.analysis


def figure_shapes(items):
    # Automatic IDs include the paper ID, so compare the regions themselves across libraries.
    return sorted((f['page'], f['kind'], tuple(f['rect']), f['caption']) for f in items)


def test_two_data_directories_keep_analysis_service_cache_and_figure_corrections_apart(tmp_path):
    # The same synthetic PDF in both libraries: identical SHA-256, so a shared cache or catalog would show.
    a, b = AppContext(APP, tmp_path / 'a'), AppContext(APP, tmp_path / 'b')
    try:
        first, second = routed(a), routed(b)
        pa = first.post('/api/import', files={'file': ('a.pdf', PDF, 'application/pdf')}).json()['paper']
        pb = second.post('/api/import', files={'file': ('b.pdf', PDF, 'application/pdf')}).json()['paper']
        assert pa['sha256'] == pb['sha256']
        assert a.analysis is not b.analysis and a.analysis.cache.path != b.analysis.cache.path
        assert a.figures is not b.figures and a.figures.ctx is a and b.figures.ctx is b

        automatic = figure_items(first, pa['id'])
        assert a.analysis.cache.get(a.analysis.key('figures', pa['sha256'])) is not None
        # A's finished analysis is invisible to B, which has not started an analysis process of its own.
        assert b.analysis.cache.get(b.analysis.key('figures', pb['sha256'])) is None and b.analysis.process is None
        assert second.get('/api/papers/%s/figures' % pa['id']).status_code == 404

        manual = first.post('/api/papers/%s/figures' % pa['id'],
                            json={'page': 1, 'rect': [.1, .1, .3, .2], 'caption': 'Only in A', 'kind': 'image'}).json()
        assert manual['id'] in [f['id'] for f in figure_items(first, pa['id'])]
        in_b = figure_items(second, pb['id'])
        assert figure_shapes(in_b) == figure_shapes(automatic) and 'Only in A' not in [f['caption'] for f in in_b]
        assert second.delete('/api/papers/%s/figures/%s' % (pb['id'], manual['id'])).status_code == 404
        assert analysis(second, pb['id'], 'references')['status'] == 'complete'
        assert a.analysis.process.pid != b.analysis.process.pid

        # Closing one instance's analysis leaves the other's service, process and cache working.
        a.analysis.close()
        assert a.analysis.process is None and b.analysis.process.is_alive()
        b.analysis.forget(pb['sha256'])
        assert b.analysis.cache.get(b.analysis.key('figures', pb['sha256'])) is None
        assert figure_shapes(figure_items(second, pb['id'])) == figure_shapes(automatic)
        assert a.analysis.cache.get(a.analysis.key('figures', pa['sha256'])) is not None
        assert a.figures.hidden(pa['id'])['count'] == 0 and manual['id'] in [f['id'] for f in a.figures.overlay(pa['id'], [])]
    finally:
        a.analysis.close()
        b.analysis.close()
