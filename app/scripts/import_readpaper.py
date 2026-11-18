#!/usr/bin/env python3
"""Local-only additive restore. Requires explicit data directory and --apply."""
import argparse
import json
import os
import sqlite3
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
p = argparse.ArgumentParser()
p.add_argument('archive', type=Path)
p.add_argument('--data-dir', required=True, type=Path)
p.add_argument('--apply', action='store_true')
a = p.parse_args()
if not a.apply:
    p.error('Inspect the export and back up the target database before using --apply')
os.environ['PAPERDESK_DATA'] = str(a.data_dir.resolve())
from backend.app import connect
from backend.readpaper_import import merge_export
with connect() as c:
    result=merge_export(c,a.archive,a.data_dir,lambda value:print(json.dumps(value),flush=True))
print(json.dumps(result,indent=2))
