"""Test safety net: pytest never runs against the real library.

Loaded before any test module, so a module that imports `backend.app` early still binds to a temporary data
directory when PAPERDESK_DATA is unset (scripts/qa/run_qa.py sets its own). A run pointed at app/data is refused."""
import os
import tempfile
from pathlib import Path

_TEMP = None
if not os.environ.get('PAPERDESK_DATA'):
    _TEMP = tempfile.TemporaryDirectory(prefix='paperdesk-test-')
    os.environ['PAPERDESK_DATA'] = str(Path(_TEMP.name) / 'data')
if Path(os.environ['PAPERDESK_DATA']).resolve() == (Path(__file__).resolve().parents[2] / 'data').resolve():
    raise SystemExit('Refusing to run tests against the real library (PAPERDESK_DATA points at app/data).')
