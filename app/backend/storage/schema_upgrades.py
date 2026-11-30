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


def _paper_digest(c, skip):
    """Digest of every papers column except `skip`, so an upgrade can prove it touched nothing else."""
    columns = [r[1] for r in c.execute('PRAGMA table_info(papers)') if r[1] != skip]
    digest = hashlib.sha256()
    for row in c.execute('SELECT ' + ','.join(f'"{col}"' for col in columns) + ' FROM papers ORDER BY id'):
        digest.update(json.dumps(list(row), ensure_ascii=False, default=str).encode())
    return digest.hexdigest()


def authors_list(db, data, library_rules):
    """PD-LIB-016/DAT-009: papers.authors becomes an ordered JSON array of names, once.

    Old "; "-separated text (PaperDesk's own form/import separator) splits there; any other text
    stays one whole name and is listed for manual tidying. Empty text becomes []. No name is
    dropped: re-joining every converted list reproduces the trimmed original parts.

    `library_rules` is the library's pure rules module (its author codec `authors_from_legacy`, `encode_authors`,
    `decode_authors`), passed in by
    the caller so storage does not import a business domain (ADR-07 D6).
    """
    c = sqlite3.connect(db, isolation_level=None)
    try:
        c.execute('CREATE TABLE IF NOT EXISTS schema_upgrades(id TEXT PRIMARY KEY, applied REAL NOT NULL, report TEXT NOT NULL)')
        if c.execute("SELECT 1 FROM schema_upgrades WHERE id='authors-list'").fetchone():
            return None
        papers = c.execute('SELECT COUNT(*) FROM papers').fetchone()[0]
        recovery = _recovery_point(c, data, 'authors-list') if papers else None
        counts, others = _counts(c), _paper_digest(c, 'authors')
        c.execute('BEGIN IMMEDIATE')
        try:
            converted, review, already = 0, [], 0
            for pid, text in c.execute('SELECT id, authors FROM papers').fetchall():
                names, flagged = library_rules.authors_from_legacy(text)
                source = '' if text is None else str(text).strip()
                if source.startswith('[') and not flagged and library_rules.encode_authors(names) == source:
                    already += 1
                    continue
                expected = [part.strip() for part in source.split(';') if part.strip()] if ';' in source and not source.startswith('[') else names
                if names != expected or (source and not names):
                    raise UpgradeError('author conversion would lose a name: ' + pid)
                c.execute('UPDATE papers SET authors=? WHERE id=?', (library_rules.encode_authors(names), pid))
                converted += 1
                if flagged:
                    review.append(pid)
            if _counts(c) != counts or _paper_digest(c, 'authors') != others:
                raise UpgradeError('papers changed outside authors during the author upgrade')
            for pid, stored in c.execute('SELECT id, authors FROM papers'):
                library_rules.decode_authors(stored)
            report = {'field': 'papers.authors', 'to': 'ordered JSON array of names', 'converted': converted,
                      'already_arrays': already, 'needs_manual_review': review,
                      'recovery_point': recovery.name if recovery else None, 'counts': counts}
            c.execute('INSERT INTO schema_upgrades VALUES(?,?,?)', ('authors-list', time.time(), json.dumps(report, ensure_ascii=False)))
            c.execute('COMMIT')
        except BaseException:
            c.execute('ROLLBACK')
            raise
        return report
    finally:
        c.close()


def folder_single_source(db, data):
    """Architecture 05 / HOF-20261117-003 M1: paper_folders becomes the only folder store; papers.folder_id goes.

    Any old single-folder value not yet in paper_folders is added first (as that paper's first membership,
    matching how it used to be shown); every paper's resulting folder list must equal what the old merged
    read showed before the column is dropped. Values pointing at deleted folders are reported, not kept.
    """
    c = sqlite3.connect(db, isolation_level=None)
    try:
        if 'folder_id' not in {r[1] for r in c.execute('PRAGMA table_info(papers)')}:
            return None
        recovery = _recovery_point(c, data, 'folder-single-source') if c.execute('SELECT COUNT(*) FROM papers').fetchone()[0] else None
        counts, others = _counts(c), _paper_digest(c, 'folder_id')
        c.execute('BEGIN IMMEDIATE')
        try:
            folders = {r[0] for r in c.execute('SELECT id FROM folders')}
            def shown(pid, legacy):
                ids = [r[0] for r in c.execute('SELECT folder_id FROM paper_folders WHERE paper_id=? ORDER BY rowid', (pid,))]
                return list(dict.fromkeys(([legacy] if legacy else []) + ids))
            before = {pid: shown(pid, legacy) for pid, legacy in c.execute('SELECT id, folder_id FROM papers').fetchall()}
            added, dangling = [], []
            for pid, legacy in c.execute('SELECT id, folder_id FROM papers').fetchall():
                if not legacy:
                    continue
                if legacy not in folders:
                    dangling.append(pid)
                    continue
                current = [r[0] for r in c.execute('SELECT folder_id FROM paper_folders WHERE paper_id=? ORDER BY rowid', (pid,))]
                if legacy not in current:
                    c.execute('DELETE FROM paper_folders WHERE paper_id=?', (pid,))
                    c.executemany('INSERT INTO paper_folders(paper_id,folder_id) VALUES(?,?)', [(pid, fid) for fid in [legacy] + current])
                    added.append(pid)
            c.execute('ALTER TABLE papers DROP COLUMN folder_id')
            after = {pid: [r[0] for r in c.execute('SELECT folder_id FROM paper_folders WHERE paper_id=? ORDER BY rowid', (pid,))] for pid in before}
            for pid, ids in before.items():
                expected = [fid for fid in ids if fid in folders]
                if sorted(after[pid]) != sorted(expected):
                    raise UpgradeError('folder membership would change for ' + pid)
            if _counts(c)['papers'] != counts['papers'] or _paper_digest(c, 'folder_id') != others:
                raise UpgradeError('papers changed outside folder_id during the folder upgrade')
            report = {'removed_field': 'papers.folder_id', 'added_memberships': added, 'dangling_old_values': dangling,
                      'recovery_point': recovery.name if recovery else None, 'counts_before': counts, 'counts_after': _counts(c)}
            c.execute('CREATE TABLE IF NOT EXISTS schema_upgrades(id TEXT PRIMARY KEY, applied REAL NOT NULL, report TEXT NOT NULL)')
            c.execute('INSERT INTO schema_upgrades VALUES(?,?,?)', ('folder-single-source', time.time(), json.dumps(report, ensure_ascii=False)))
            c.execute('COMMIT')
        except BaseException:
            c.execute('ROLLBACK')
            raise
        return report
    finally:
        c.close()


def stable_addresses(db, data):
    """One-time exit of the six-letter address model. User object IDs and content never change."""
    c = sqlite3.connect(db, isolation_level=None)
    try:
        if 'short_id' not in {r[1] for r in c.execute('PRAGMA table_info(papers)')}:
            return None
        recovery = _recovery_point(c, data, 'stable-addresses')
        counts, content = _counts(c), _paper_digest(c, 'short_id')
        c.execute('BEGIN IMMEDIATE')
        try:
            c.execute('''CREATE TABLE IF NOT EXISTS paper_number_reservations(
                code TEXT PRIMARY KEY,paper_id TEXT NOT NULL UNIQUE,deleted_at REAL)''')
            mappings = list(c.execute('SELECT code,paper_id FROM paper_number_reservations'))
            if c.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='paper_short_ids'").fetchone():
                mappings += list(c.execute('SELECT short_id,paper_id FROM paper_short_ids'))
            mappings += list(c.execute('SELECT short_id,id FROM papers WHERE short_id IS NOT NULL'))
            codes, papers = {}, {}
            for code, pid in mappings:
                if code in codes and codes[code] != pid or pid in papers and papers[pid] != code:
                    raise UpgradeError('conflicting number reservations; original data preserved')
                codes[code], papers[pid] = pid, code
                c.execute('INSERT OR IGNORE INTO paper_number_reservations VALUES(?,?,NULL)', (code,pid))
            c.execute('DROP TABLE IF EXISTS paper_short_ids')
            c.execute('DROP INDEX IF EXISTS papers_short_id_unique')
            c.execute('ALTER TABLE papers DROP COLUMN short_id')
            if _counts(c) != counts or _paper_digest(c, 'short_id') != content:
                raise UpgradeError('stable-address migration changed user data')
            c.execute('CREATE TABLE IF NOT EXISTS schema_upgrades(id TEXT PRIMARY KEY, applied REAL NOT NULL, report TEXT NOT NULL)')
            report = {'removed_field': 'papers.short_id', 'removed_table': 'paper_short_ids',
                      'recovery_point': recovery.name, 'counts': counts, 'content_sha256': content}
            c.execute('INSERT INTO schema_upgrades VALUES(?,?,?)', ('stable-addresses', time.time(), json.dumps(report)))
            c.execute('COMMIT')
        except BaseException:
            c.execute('ROLLBACK')
            raise
        return report
    finally:
        c.close()
