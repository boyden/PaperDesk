"""Persistent six-letter public IDs; internal paper/annotation IDs never change."""
import re
import secrets
import string


def valid(value):
    return isinstance(value, str) and re.fullmatch(r'[a-z]{6}', value) is not None


def candidate():
    return ''.join(secrets.choice(string.ascii_lowercase) for _ in range(6))


def assign(connection, paper_id, preferred=None):
    existing = connection.execute('SELECT short_id FROM paper_short_ids WHERE paper_id=?', (paper_id,)).fetchone()
    if existing:
        code = existing[0]
    else:
        for attempt in range(128):
            code = preferred if attempt == 0 and valid(preferred) else candidate()
            # Also handle partially migrated/restored libraries safely.
            occupied = connection.execute('SELECT id FROM papers WHERE short_id=? AND id!=?', (code, paper_id)).fetchone()
            if occupied:
                continue
            inserted = connection.execute('INSERT OR IGNORE INTO paper_short_ids(short_id,paper_id) VALUES(?,?)', (code, paper_id))
            if inserted.rowcount:
                break
        else:
            raise RuntimeError('暂时无法分配文献编号，请重试')
    connection.execute('UPDATE papers SET short_id=? WHERE id=?', (code, paper_id))
    return code


def migrate(connection):
    columns = {row[1] for row in connection.execute('PRAGMA table_info(papers)')}
    if 'short_id' not in columns:
        connection.execute('ALTER TABLE papers ADD COLUMN short_id TEXT')
    # No cascading foreign key: deleted papers keep their address reserved so
    # an old bookmark can never open a different paper after an ID is reused.
    connection.execute('''CREATE TABLE IF NOT EXISTS paper_short_ids(
        short_id TEXT PRIMARY KEY CHECK(length(short_id)=6 AND short_id NOT GLOB '*[^a-z]*'),
        paper_id TEXT NOT NULL UNIQUE)''')
    connection.execute('CREATE UNIQUE INDEX IF NOT EXISTS papers_short_id_unique ON papers(short_id)')
    # Only papers whose stored address is missing or differs from its reservation (architecture 05 M0);
    # a healthy library is not rewritten on every start.
    for row in connection.execute('''SELECT p.id,p.short_id FROM papers p LEFT JOIN paper_short_ids s ON s.paper_id=p.id
                                     WHERE s.short_id IS NULL OR p.short_id IS NOT s.short_id''').fetchall():
        assign(connection, row[0], row[1])


def restore_reservations(connection, rows):
    for row in rows:
        if valid(row['short_id']) and re.fullmatch(r'[a-f0-9]{32}', row['paper_id'] or ''):
            # Existing local addresses take precedence during a merge.
            connection.execute('INSERT OR IGNORE INTO paper_short_ids(short_id,paper_id) VALUES(?,?)', (row['short_id'], row['paper_id']))
