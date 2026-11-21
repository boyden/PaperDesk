#!/usr/bin/env python3
"""Maintenance: additive restore of a ReadPaper export into a PaperDesk data directory (helper entry, manual
docs/manual/backup-and-migration.md; architecture 03 section 9).

Inputs: the ReadPaper export archive (zip with data.json and the PDFs) and --data-dir, the target data directory.
Default: refuses to run and writes nothing; there is no read-only preview. Inspect the export and back up the target
database first, then apply with:
  .venv/bin/python scripts/maintenance/import_readpaper.py EXPORT.zip --data-dir DIR --apply
Writes go through the ReadPaper adapter (backend.integrations.readpaper.importer.merge_export), which records papers,
folders, sources and notes through the owning domains; progress and the result are printed as JSON.
"""
import argparse
import json
import sys
from pathlib import Path

APP = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(APP))
p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
p.add_argument('archive', type=Path)
p.add_argument('--data-dir', required=True, type=Path)
p.add_argument('--apply', action='store_true')
a = p.parse_args()
if not a.apply:
    p.error('Inspect the export and back up the target database before using --apply')
from backend.context import AppContext
from backend.integrations.readpaper.importer import merge_export
ctx = AppContext(APP, a.data_dir)
ctx.initialize()
with ctx.connect() as c:
    result = merge_export(c, a.archive, a.data_dir, lambda value: print(json.dumps(value), flush=True))
print(json.dumps(result, indent=2))
