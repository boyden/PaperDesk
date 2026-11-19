"""Backend assembly boundaries (architecture roadmap 6.2, S4).

Importing the context and the domain routers performs no data I/O and never loads the assembly
(`backend.app`); routers built for two data directories keep library, files, settings and request
previews apart. Domain modules still installed through `install(app, deps)` keep one module-level
dependency map per process, so this test builds the per-context routers only.
"""
import os
from pathlib import Path
import subprocess
import sys

from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend.api import library, reading, settings, translation
from backend.context import AppContext

APP = Path(__file__).resolve().parents[1]
PDF = (APP / 'tests/fixtures/pdfjs-reader.pdf').read_bytes()


def test_importing_context_and_routers_has_no_data_side_effects_and_never_loads_the_assembly(tmp_path):
    data = tmp_path / 'never-created'
    default_existed = (APP / 'data').exists()
    code = ('import sys\n'
            'import backend.context, backend.paper_records, backend.pdf_pages\n'
            'import backend.api.library, backend.api.reading, backend.api.translation, backend.api.settings\n'
            'print("backend.app" in sys.modules)')
    result = subprocess.run([sys.executable, '-c', code], cwd=APP, capture_output=True, text=True, check=True,
                            env={**os.environ, 'PAPERDESK_DATA': str(data), 'PYTHONDONTWRITEBYTECODE': '1'})
    assert result.stdout.strip() == 'False'
    assert not data.exists()
    assert (APP / 'data').exists() == default_existed


def routed(ctx):
    ctx.initialize()
    app = FastAPI()
    for domain in (settings, library, reading, translation):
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

    token = first.post('/api/discover/preview', json={'query': 'isolation'}).json()['token']
    assert token in a.previews and token not in b.previews
    assert second.post('/api/discover/run', json={'token': token, 'approval': 'Send'}).status_code == 400
    assert token in a.previews
    assert a.lock is not b.lock and a.analysis is not b.analysis
