#!/usr/bin/env python3
"""Validate PM012 classification on a new database copy; never edit the source."""
import argparse
import json
from pathlib import Path
import sqlite3
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from backend.storage import schema as storage_schema
from backend.translation import history as translation_history


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, required=True)
    parser.add_argument('--destination', type=Path, required=True)
    parser.add_argument('--report', type=Path, required=True)
    args = parser.parse_args()
    source, destination, report_path = args.source.resolve(), args.destination.resolve(), args.report.resolve()
    if not source.is_file() or destination.exists() or report_path.exists() or len({source, destination, report_path}) != 3:
        parser.error('源文件必须存在；副本和报告必须是不同的新路径，禁止覆盖')
    destination.parent.mkdir(parents=True, exist_ok=True)
    report_path.parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(source.as_uri() + '?mode=ro', uri=True) as original, sqlite3.connect(destination) as copy:
        original.backup(copy)
        copy.row_factory = sqlite3.Row
        storage_schema.migrate(copy)
        copy.commit()
        result = translation_history.upgrade_copy(copy)
        copy.commit()
        result['database_check'] = copy.execute('PRAGMA integrity_check').fetchone()[0]
        if result['database_check'] != 'ok':
            raise RuntimeError('副本完整性检查失败')
    report_path.write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(json.dumps({'copy': str(destination), 'report': str(report_path), 'records': result['after']['count']}, ensure_ascii=False))


if __name__ == '__main__':
    main()
