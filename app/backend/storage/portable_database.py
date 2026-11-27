"""Allocate a fresh SQLite file from explicitly supplied table/row projections.

The caller's domains choose what is portable. This storage primitive knows no
business tables and never copies database pages, free lists or deleted bytes.
"""
import sqlite3


def project(source, destination, tables, schema_version, rows=None, allowed_columns=None):
    existing = {r[0]: r[1] for r in source.execute("SELECT name,sql FROM sqlite_master WHERE type='table'")}
    with sqlite3.connect(destination) as target:
        for table in tables:
            if table not in existing:
                continue
            target.execute(existing[table])
            columns = [r[1] for r in source.execute('PRAGMA table_info(' + table + ')')]
            if allowed_columns is not None and set(columns) - set(allowed_columns[table]):
                raise sqlite3.DatabaseError('unreviewed portable columns in ' + table)
            values = rows(source, table, columns) if rows else source.execute('SELECT ' + ','.join(columns) + ' FROM ' + table)
            target.executemany('INSERT INTO ' + table + ' VALUES(' + ','.join('?' for _ in columns) + ')',
                               ([row[col] for col in columns] if isinstance(row, dict) else tuple(row) for row in values))
        target.execute('PRAGMA user_version=' + str(int(schema_version)))
        if target.execute('PRAGMA integrity_check').fetchone()[0] != 'ok':
            raise sqlite3.DatabaseError('portable projection integrity')
