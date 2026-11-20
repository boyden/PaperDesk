#!/usr/bin/env python3
"""Preview by default in an isolated SQLite copy; --apply backs up then commits."""
import argparse
import json
import os
import sqlite3
import sys
import tempfile
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
p = argparse.ArgumentParser()
p.add_argument('--data-dir', type=Path, required=True)
p.add_argument('--apply', action='store_true')
p.add_argument('--report', type=Path, required=True)
a = p.parse_args()
data = a.data_dir.resolve()
db = data / 'library.sqlite3'
if not db.is_file():
    p.error('Target library does not exist')
from backend.integrations.readpaper.annotations import convert_sources
from backend.storage import schema as storage_schema
from backend.library import folders as library_folders
with tempfile.TemporaryDirectory() as temp:
    staged = Path(temp) / 'library.sqlite3'
    with sqlite3.connect(db) as source, sqlite3.connect(staged) as target:
        source.backup(target)
    backup = None
    if a.apply:
        backup = data / ('before-readpaper-notes-' + datetime.now().strftime('%Y%m%d-%H%M%S-%f') + '.sqlite3')
        with sqlite3.connect(db) as source, sqlite3.connect(backup) as target:
            source.backup(target)
    with sqlite3.connect(db if a.apply else staged) as c:
        c.row_factory = sqlite3.Row
        c.execute('PRAGMA foreign_keys=ON')
        storage_schema.migrate(c)
        library_folders.migrate(c)
        result = convert_sources(c, data)
    result.update(applied=a.apply, backup=str(backup) if backup else None)
    a.report.parent.mkdir(parents=True, exist_ok=True)
    a.report.write_text(json.dumps(result, ensure_ascii=False, indent=2))
    print(json.dumps({k: v for k, v in result.items() if k != 'issues'}, ensure_ascii=False))
    print('Issues:', len(result['issues']), 'Report:', a.report)
