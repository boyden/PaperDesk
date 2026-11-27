"""Stable library identity. Artifact hashes identify files, never libraries."""
import uuid

SCHEMA_VERSION = 2


def migrate(c):
    c.execute('CREATE TABLE IF NOT EXISTS library_identity(id TEXT PRIMARY KEY, schema_version INTEGER NOT NULL)')
    if not c.execute('SELECT 1 FROM library_identity').fetchone():
        c.execute('INSERT INTO library_identity VALUES(?,?)', (uuid.uuid4().hex, SCHEMA_VERSION))
    c.execute('UPDATE library_identity SET schema_version=?', (SCHEMA_VERSION,))
    c.execute('''CREATE TABLE IF NOT EXISTS restore_source_bindings(
        artifact_sha256 TEXT PRIMARY KEY, source_library_id TEXT NOT NULL, label TEXT NOT NULL, confirmed REAL NOT NULL)''')


def read(c):
    row = c.execute('SELECT id FROM library_identity').fetchone()
    if not row:
        raise RuntimeError('library identity has not been initialized')
    return row[0]


def bindings(c):
    return [dict(r) for r in c.execute('SELECT * FROM restore_source_bindings ORDER BY confirmed DESC')]


def bind(c, sha, source_id, label, confirmed):
    c.execute('INSERT OR REPLACE INTO restore_source_bindings VALUES(?,?,?,?)', (sha, source_id, label, confirmed))


def assign_source(c, source_id):
    c.execute('CREATE TABLE IF NOT EXISTS library_identity(id TEXT PRIMARY KEY,schema_version INTEGER NOT NULL)')
    c.execute('DELETE FROM library_identity')
    c.execute('INSERT INTO library_identity VALUES(?,?)', (source_id, SCHEMA_VERSION))


def matches(c, source_id):
    rows = c.execute('SELECT id,schema_version FROM library_identity').fetchall()
    return len(rows) == 1 and rows[0][0] == source_id and rows[0][1] == SCHEMA_VERSION
