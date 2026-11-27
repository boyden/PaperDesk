"""Origin mappings for notes that currently exist; deletion cascades remove them.

Origins identify current content across libraries, never a deleted-object list.
Only the existing bounded undo snapshots may retain the origin of an undoable note.
"""
from backend.storage import library_identity


def _create(c):
    c.execute('''CREATE TABLE note_origins(
        source_library_id TEXT NOT NULL, source_note_id TEXT NOT NULL, variant TEXT NOT NULL DEFAULT '',
        local_note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
        paper_id TEXT NOT NULL, provenance TEXT NOT NULL DEFAULT 'local',
        PRIMARY KEY(source_library_id,source_note_id,variant))''')


def migrate(c):
    exists = c.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='note_origins'").fetchone()
    cascade = exists and any(r[2] == 'notes' and r[3] == 'local_note_id' and r[6] == 'CASCADE'
                             for r in c.execute('PRAGMA foreign_key_list(note_origins)'))
    if exists and not cascade:
        c.execute('ALTER TABLE note_origins RENAME TO note_origins_previous')
        _create(c)
        c.execute('''INSERT OR IGNORE INTO note_origins
            SELECT o.* FROM note_origins_previous o JOIN notes n ON n.id=o.local_note_id AND n.paper_id=o.paper_id''')
        c.execute('DROP TABLE note_origins_previous')
    elif not exists:
        _create(c)
    c.execute('CREATE INDEX IF NOT EXISTS note_origins_local ON note_origins(local_note_id)')
    # r3 was a development candidate. Remove the withdrawn design, not a renamed retention path.
    c.execute('DROP TABLE IF EXISTS note_deletion_decisions')
    c.execute('DROP TABLE IF EXISTS notes_ledger_upgrades')
    c.execute('DELETE FROM note_origins WHERE NOT EXISTS(SELECT 1 FROM notes n WHERE n.id=note_origins.local_note_id)')
    for row in c.execute('SELECT id,paper_id FROM notes').fetchall():
        ensure(c, dict(row))


def for_note(c, nid):
    return [dict(r) for r in c.execute('SELECT * FROM note_origins WHERE local_note_id=?', (nid,))]


def ensure(c, note):
    aliases = for_note(c, note['id'])
    if not aliases:
        bind(c, {'source_library_id': library_identity.read(c), 'source_note_id': note['id'],
                 'variant': '', 'provenance': 'local-or-historical-origin-unknown'}, note['id'], note['paper_id'])
        aliases = for_note(c, note['id'])
    return aliases


def bind(c, origin, local_id, paper_id):
    c.execute('INSERT OR IGNORE INTO note_origins VALUES(?,?,?,?,?,?)',
              (origin['source_library_id'], origin['source_note_id'], origin.get('variant', ''), local_id, paper_id,
               origin.get('provenance', 'backup')))


def local(c, origin):
    row = c.execute('SELECT local_note_id FROM note_origins WHERE source_library_id=? AND source_note_id=? AND variant=?',
                    (origin['source_library_id'], origin['source_note_id'], origin.get('variant', ''))).fetchone()
    return row[0] if row else None
