#!/usr/bin/env python3
"""Maintenance: 与 ReadPaper 导入配套，导入后只读检查全库阅读位置的来源证据，只出报告。

Reviews every paper's saved reading position against its provenance (read-only).

Inputs: --database, an SQLite library (preferably a copy), and --output, a new JSON report file.
Always read-only: the database is opened with mode=ro inside one transaction; the report records connection_changes
(0) and applied=false. There is no apply mode: the report lists positions to review and never changes them; any
correction is a separate, authorized operation. Uses backend.reading.service.impact_review (architecture 03 section 9;
ENG-20261117-017, ENG-20261119-002). This tool never migrates schema or imports the running app.
  .venv/bin/python scripts/maintenance/check_positions.py --database COPY.sqlite3 --output REPORT.json
"""
import argparse
import json
from pathlib import Path
import sqlite3
import sys

sys.path.insert(0,str(Path(__file__).resolve().parents[2]))
from backend.reading.service import impact_review


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--database',type=Path,required=True)
    parser.add_argument('--output',type=Path,required=True)
    args=parser.parse_args()
    database,output=args.database.resolve(),args.output.resolve()
    if not database.is_file() or output.exists() or database==output:
        parser.error('数据库必须存在，报告必须是不同的新文件；禁止覆盖或应用修改')
    with sqlite3.connect(database.as_uri()+'?mode=ro',uri=True) as c:
        c.row_factory=sqlite3.Row
        c.execute('BEGIN')
        before=c.total_changes
        report=impact_review(c)
        report['connection_changes']=c.total_changes-before
        report['database_check']=c.execute('PRAGMA integrity_check').fetchone()[0]
    output.parent.mkdir(parents=True,exist_ok=True)
    output.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print(json.dumps({'report':str(output),'papers':report['papers'],'needs_review':report['needs_review'],'applied':False},ensure_ascii=False))


if __name__=='__main__':
    main()
