"""One-time schema upgrades with a recovery point (PD-DAT-009).

Each upgrade runs only when the old field is present, takes a SQLite online backup first,
applies the change in one transaction that re-checks what must not change, and records
the run in schema_upgrades. Any failure rolls back and stops startup: the app never keeps
writing on a half-upgraded library.
"""
import hashlib
import json
import sqlite3
import time

KEPT_TABLES = ('papers', 'notes', 'folders', 'paper_folders')


class UpgradeError(RuntimeError):
    pass


def _counts(c):
    tables = {r[0] for r in c.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    return {table: c.execute(f'SELECT COUNT(*) FROM "{table}"').fetchone()[0] for table in KEPT_TABLES if table in tables}


def _importance_digest(c):
    digest = hashlib.sha256()
    for pid, importance in c.execute('SELECT id, importance FROM papers ORDER BY id'):
        digest.update(json.dumps([pid, importance]).encode())
    return digest.hexdigest()


def _recovery_point(c, data, name):
    target = data / f'before-{name}-{time.strftime("%Y%m%d-%H%M%S")}.sqlite3'
    backup = sqlite3.connect(target)
    try:
        c.backup(backup)
        if backup.execute('PRAGMA integrity_check').fetchone()[0] != 'ok':
            raise UpgradeError('recovery point failed integrity_check')
    finally:
        backup.close()
    return target


def remove_starred(db, data):
    """User decision (PM-20261118-004, PD-LIB-011/DAT-009): discard the separate favourite flag.

    Stars are dropped, never converted to importance or any other marker; importance keeps its
    exact stored values; papers, notes, folders and memberships keep their counts.
    """
    c = sqlite3.connect(db, isolation_level=None)
    try:
        if 'starred' not in {r[1] for r in c.execute('PRAGMA table_info(papers)')}:
            return None
        recovery = _recovery_point(c, data, 'remove-starred')
        counts, importance = _counts(c), _importance_digest(c)
        starred = c.execute('SELECT COUNT(*) FROM papers WHERE starred').fetchone()[0]
        c.execute('BEGIN IMMEDIATE')
        try:
            c.execute('ALTER TABLE papers DROP COLUMN starred')
            if _counts(c) != counts or _importance_digest(c) != importance:
                raise UpgradeError('counts or importance changed while removing starred')
            c.execute('CREATE TABLE IF NOT EXISTS schema_upgrades(id TEXT PRIMARY KEY, applied REAL NOT NULL, report TEXT NOT NULL)')
            report = {'removed_field': 'papers.starred', 'discarded_starred_papers': starred, 'converted_to': None,
                      'recovery_point': recovery.name, 'counts': counts, 'importance_sha256': importance}
            c.execute('INSERT INTO schema_upgrades VALUES(?,?,?)', ('remove-starred', time.time(), json.dumps(report, ensure_ascii=False)))
            c.execute('COMMIT')
        except BaseException:
            c.execute('ROLLBACK')
            raise
        return report
    finally:
        c.close()
