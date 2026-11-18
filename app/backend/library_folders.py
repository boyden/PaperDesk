"""Additional folder memberships; keep legacy papers.folder_id compatible."""
from fastapi import HTTPException


def migrate(c):
    c.execute('''CREATE TABLE IF NOT EXISTS paper_folders(
        paper_id TEXT NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
        folder_id TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
        PRIMARY KEY(paper_id,folder_id))''')
    c.execute('CREATE INDEX IF NOT EXISTS folder_papers ON paper_folders(folder_id,paper_id)')
    c.execute('''CREATE TABLE IF NOT EXISTS folder_order(
        folder_id TEXT PRIMARY KEY REFERENCES folders(id) ON DELETE CASCADE,
        sort_order INTEGER NOT NULL DEFAULT 0)''')
    # Keep original exported records, including annotations, without pretending
    # that their private geometry is already a PaperDesk annotation.
    c.execute('''CREATE TABLE IF NOT EXISTS readpaper_sources(
        source_id TEXT PRIMARY KEY, paper_id TEXT NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
        source_json TEXT NOT NULL)''')
    c.execute('''CREATE TABLE IF NOT EXISTS readpaper_migrations(
        source_id TEXT PRIMARY KEY REFERENCES readpaper_sources(source_id) ON DELETE CASCADE,
        paper_id TEXT NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
        report_json TEXT NOT NULL)''')


SMALL_MEMBERSHIP_QUERY = 64


def memberships(c, papers):
    by_paper = {}
    ids = [paper['id'] for paper in papers]
    if len(ids) <= SMALL_MEMBERSHIP_QUERY:
        # A few papers (e.g. opening one) use the (paper_id, folder_id) primary key instead of the full table.
        rows = c.execute('SELECT paper_id,folder_id FROM paper_folders WHERE paper_id IN (%s) ORDER BY rowid' % ','.join('?' * len(ids)), ids) if ids else []
    else:
        rows = c.execute('SELECT paper_id,folder_id FROM paper_folders ORDER BY rowid')
    for pid, fid in rows:
        by_paper.setdefault(pid, []).append(fid)
    for paper in papers:
        paper['folder_ids'] = list(dict.fromkeys(([paper['folder_id']] if paper.get('folder_id') else []) + by_paper.get(paper['id'], [])))
    return papers


def validate(c, ids):
    if not isinstance(ids, list) or not all(isinstance(fid, str) for fid in ids):
        raise HTTPException(400, 'Invalid folder selection')
    ids = list(dict.fromkeys(ids))
    for fid in ids:
        if not c.execute('SELECT 1 FROM folders WHERE id=?', (fid,)).fetchone():
            raise HTTPException(400, 'Folder does not exist')
    return ids


def replace(c, pid, ids):
    ids = validate(c, ids)
    c.execute('DELETE FROM paper_folders WHERE paper_id=?', (pid,))
    c.executemany('INSERT INTO paper_folders(paper_id,folder_id) VALUES(?,?)', [(pid, fid) for fid in ids])
    c.execute('UPDATE papers SET folder_id=? WHERE id=?', (ids[0] if ids else '', pid))
