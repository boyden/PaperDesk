#!/usr/bin/env python3
"""Maintenance: convert the archived ReadPaper sources of a data directory into PaperDesk notes and reading state
(helper entry, manual docs/manual/backup-and-migration.md; architecture 03 section 9; ENG-20261117-001).

Inputs: --data-dir (contains library.sqlite3 and pdfs/) and --report, a JSON report path.
Default: read-only for the target. The library is copied into a temporary directory, brought to the current schema
and converted there; the report shows what would change and the copy is discarded.
Apply with --apply: an SQLite backup before-readpaper-notes-<time>.sqlite3 is written next to the library, then the
target is brought to the current schema and converted:
  .venv/bin/python scripts/maintenance/migrate_readpaper_annotations.py --data-dir DIR --report R.json [--apply]
The schema step is the application's own initialization (backend.context.AppContext.initialize) and the conversion is
the ReadPaper adapter's convert_sources, which writes notes, sources and reading positions through their owning
domains; this script runs no SQL of its own.
"""
import argparse
import json
import sqlite3
import sys
import tempfile
from datetime import datetime
from pathlib import Path

APP = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(APP))
p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
p.add_argument('--data-dir', type=Path, required=True)
p.add_argument('--apply', action='store_true')
p.add_argument('--report', type=Path, required=True)
a = p.parse_args()
data = a.data_dir.resolve()
db = data / 'library.sqlite3'
if not db.is_file():
    p.error('Target library does not exist')
from backend.context import AppContext
from backend.integrations.readpaper.annotations import convert_sources
with tempfile.TemporaryDirectory() as temp:
    staged = Path(temp) / 'library.sqlite3'
    with sqlite3.connect(db) as source, sqlite3.connect(staged) as target:
        source.backup(target)
    backup = None
    if a.apply:
        backup = data / ('before-readpaper-notes-' + datetime.now().strftime('%Y%m%d-%H%M%S-%f') + '.sqlite3')
        with sqlite3.connect(db) as source, sqlite3.connect(backup) as target:
            source.backup(target)
    # The preview works on the staged copy in its own temporary data directory; PDFs are still read from the target.
    ctx = AppContext(APP, data if a.apply else Path(temp))
    ctx.initialize()
    with ctx.connect() as c:
        result = convert_sources(c, data)
    result.update(applied=a.apply, backup=str(backup) if backup else None)
    a.report.parent.mkdir(parents=True, exist_ok=True)
    a.report.write_text(json.dumps(result, ensure_ascii=False, indent=2))
    print(json.dumps({k: v for k, v in result.items() if k != 'issues'}, ensure_ascii=False))
    print('Issues:', len(result['issues']), 'Report:', a.report)
