"""Folder memberships: paper_folders is the only store of which folders hold a paper (PD-FLD, architecture 05)."""
import uuid


from backend.shared.errors import Conflict, InvalidInput, NotFound
from backend.library import sidebar_order as sidebar_order

MISSING_FOLDER = '文件夹不存在或已删除'


def migrate(c):
    c.execute('''CREATE TABLE IF NOT EXISTS paper_folders(
        paper_id TEXT NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
        folder_id TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
        PRIMARY KEY(paper_id,folder_id))''')
    c.execute('CREATE INDEX IF NOT EXISTS folder_papers ON paper_folders(folder_id,paper_id)')
    sidebar_order.migrate(c)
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
        paper['folder_ids'] = by_paper.get(paper['id'], [])
    return papers


def validate(c, ids):
    if not isinstance(ids, list) or not all(isinstance(fid, str) for fid in ids):
        raise InvalidInput('Invalid folder selection')
    ids = list(dict.fromkeys(ids))
    for fid in ids:
        if not c.execute('SELECT 1 FROM folders WHERE id=?', (fid,)).fetchone():
            raise InvalidInput('Folder does not exist')
    return ids


def replace(c, pid, ids):
    ids = validate(c, ids)
    before = [r[0] for r in c.execute('SELECT folder_id FROM paper_folders WHERE paper_id=?', (pid,))]
    # A list the paper leaves forgets its place; a paper that was unfiled and joins a folder forgets its 未分类 place.
    left = [fid for fid in before if fid not in ids] + ([sidebar_order.UNFILED] if ids and not before else [])
    sidebar_order.forget(c, pid, left)
    c.execute('DELETE FROM paper_folders WHERE paper_id=?', (pid,))
    c.executemany('INSERT INTO paper_folders(paper_id,folder_id) VALUES(?,?)', [(pid, fid) for fid in ids])


CHANGED = '文件夹已变化，请重新加载后再调整'
LAST = 2147483647


def child_orders(c):
    """{parent id or '': [child ids in shown order]}. Shown order: stored position, then name, then id.

    Folders that were never arranged have no folder_order row and keep their name order after arranged ones,
    so existing data keeps the order it already displayed.
    """
    out = {}
    for fid, parent in c.execute('SELECT f.id,f.parent_id FROM folders f LEFT JOIN folder_order o ON o.folder_id=f.id '
                                 'ORDER BY COALESCE(o.sort_order,%d),f.name,f.id' % LAST):
        out.setdefault(parent or '', []).append(fid)
    return out


def _write_order(c, ids):
    c.executemany('INSERT OR REPLACE INTO folder_order(folder_id,sort_order) VALUES(?,?)', [(fid, n) for n, fid in enumerate(ids)])


def check_name(c, name, parent, exclude=None):
    """Same name under one parent is refused (case-insensitive); 409 names the existing folder."""
    key = name.casefold()
    for _, other in c.execute('SELECT id,name FROM folders WHERE COALESCE(parent_id,\'\')=? AND id IS NOT ?', (parent or '', exclude)):
        if other.strip().casefold() == key:
            raise Conflict('同一位置已有同名文件夹“%s”' % other)


def is_inside(c, ancestor, fid):
    """True when fid is ancestor itself or lies below it."""
    seen = set()
    while fid and fid not in seen:
        if fid == ancestor:
            return True
        seen.add(fid)
        row = c.execute('SELECT parent_id FROM folders WHERE id=?', (fid,)).fetchone()
        fid = row[0] if row else None
    return False


def move(c, fid, parent, before_id=None, expected=None, expected_parent=False):
    """Place folder `fid` under `parent` (None = top level) before sibling `before_id` (None = last).

    One write moves the parent and the sibling order together. `expected` is the child order of the target
    parent the client saw and `expected_parent` the folder's parent it saw (False = not checked): a mismatch
    is 409 and nothing is written. The caller holds the write transaction. An unchanged result writes nothing.
    """
    parent = parent or None
    row = c.execute('SELECT name,parent_id FROM folders WHERE id=?', (fid,)).fetchone()
    if not row:
        raise NotFound('文件夹不存在')
    if parent and not c.execute('SELECT 1 FROM folders WHERE id=?', (parent,)).fetchone():
        raise InvalidInput('父文件夹不存在')
    if parent and is_inside(c, fid, parent):
        raise InvalidInput('不能移动到自身或子文件夹中')
    if expected_parent is not False and (row['parent_id'] or None) != (expected_parent or None):
        raise Conflict(CHANGED)
    shown = child_orders(c).get(parent or '', [])
    if expected is not None and shown != expected:
        raise Conflict(CHANGED)
    rest = [i for i in shown if i != fid]
    if before_id is not None and before_id not in rest:
        raise Conflict(CHANGED)
    result = rest[:rest.index(before_id)] + [fid] + rest[rest.index(before_id):] if before_id is not None else rest + [fid]
    reparent = (row['parent_id'] or None) != parent
    if not reparent and result == shown:
        return {'changed': False, 'parent_id': parent, 'order': shown}
    if reparent:
        check_name(c, row['name'], parent, fid)
        c.execute('UPDATE folders SET parent_id=? WHERE id=?', (parent, fid))
    _write_order(c, result)
    return {'changed': True, 'parent_id': parent, 'order': result}


def update(c, fid, body):
    """Rename/move one folder inside c (same rules as the web folder editor)."""
    row = c.execute('SELECT * FROM folders WHERE id=?', (fid,)).fetchone()
    if not row:
        raise NotFound('文件夹不存在')
    name, parent = str(body.get('name', row['name'])).strip()[:80], body.get('parent_id', row['parent_id']) or None
    if not name:
        raise InvalidInput('请输入文件夹名称')
    cursor, visited = parent, {fid}
    while cursor:
        if cursor in visited:
            raise InvalidInput('不能移动到自身或子文件夹中')
        visited.add(cursor)
        ancestor = c.execute('SELECT parent_id FROM folders WHERE id=?', (cursor,)).fetchone()
        if not ancestor:
            raise InvalidInput('父文件夹不存在')
        cursor = ancestor['parent_id']
    if name != row['name']:
        check_name(c, name, parent, fid)
        c.execute('UPDATE folders SET name=? WHERE id=?', (name, fid))
    if parent != (row['parent_id'] or None):
        move(c, fid, parent)  # the same placement rules as dragging; the end of the new parent


def ordered(c):
    """Every folder in sidebar order: stored position, then name and id."""
    return [dict(r) for r in c.execute('SELECT f.* FROM folders f LEFT JOIN folder_order o ON o.folder_id=f.id ORDER BY COALESCE(o.sort_order,2147483647),f.name,f.id')]


def arrange(ctx, fid, parent, before_id, expected, expected_parent):
    """move() in its own write transaction."""
    with ctx.lock, ctx.connect() as c:
        c.execute('BEGIN IMMEDIATE')
        return move(c, fid, parent, before_id, expected, expected_parent)


def delete(ctx, fid):
    """Delete a folder: its memberships and stored paper order go, its children move to the top level.
    A folder that does not exist (never did, or already deleted) raises NotFound and nothing changes (PD-FLD-004)."""
    with ctx.lock, ctx.connect() as c:
        c.execute('BEGIN IMMEDIATE')
        if not c.execute('SELECT 1 FROM folders WHERE id=?', (fid,)).fetchone():
            raise NotFound(MISSING_FOLDER)
        c.execute('DELETE FROM paper_folders WHERE folder_id=?', (fid,))
        sidebar_order.forget_scope(c, fid)
        detach_children(c, fid)
        c.execute('DELETE FROM folders WHERE id=?', (fid,))


def create(c, body):
    name = str(body.get('name', '')).strip()[:80]
    if not name:
        raise InvalidInput('请输入文件夹名称')
    fid = uuid.uuid4().hex
    parent = body.get('parent_id') or None
    if parent and not c.execute('SELECT id FROM folders WHERE id=?', (parent,)).fetchone():
        raise InvalidInput('父文件夹不存在')
    check_name(c, name, parent)
    siblings = child_orders(c).get(parent or '', [])
    c.execute('INSERT INTO folders VALUES(?,?,?)', (fid, name, parent))
    _write_order(c, siblings + [fid])  # a new folder appends; the siblings keep the order they showed
    return {'id': fid, 'name': name, 'parent_id': parent}


def detach_children(c, fid):
    """Deleting a folder lifts its children to the top level, appended after the existing top-level folders in their shown order."""
    orders = child_orders(c)
    lifted = orders.get(fid, [])
    c.execute('DELETE FROM folder_order WHERE folder_id=?', (fid,))
    if lifted:
        c.execute('UPDATE folders SET parent_id=NULL WHERE parent_id=?', (fid,))
        _write_order(c, [i for i in orders.get('', []) if i != fid] + lifted)


def exists(c, fid):
    """The folder's row marker, or None (a truthiness check for adapters)."""
    return c.execute('SELECT 1 FROM folders WHERE id=?', (fid,)).fetchone()


def folder(c, fid):
    """id, name and parent_id of one folder, or None."""
    return c.execute('SELECT id,name,parent_id FROM folders WHERE id=?', (fid,)).fetchone()


def by_id(c):
    """Every folder's id, name and parent_id, ordered by id."""
    return [dict(row) for row in c.execute('SELECT id,name,parent_id FROM folders ORDER BY id')]


def tree(c):
    """Every folder's id, name and parent_id in stored order, then name (the extension's folder picker)."""
    return [dict(r) for r in c.execute('SELECT f.id,f.name,f.parent_id FROM folders f LEFT JOIN folder_order o ON o.folder_id=f.id '
                                       'ORDER BY COALESCE(o.sort_order,2147483647),f.name').fetchall()]


def paper_folder_ids(c, pid):
    """The paper's folder ids in membership order."""
    return [r[0] for r in c.execute('SELECT folder_id FROM paper_folders WHERE paper_id=? ORDER BY rowid', (pid,))]


def link(c, pid, ids):
    """Add memberships that do not exist yet; returns how many rows were added."""
    return c.executemany('INSERT OR IGNORE INTO paper_folders(paper_id,folder_id) VALUES(?,?)', [(pid, fid) for fid in ids]).rowcount


def import_folder(c, fid, name, parent, sort_order):
    """A folder from an external library export, kept as is when its id already exists."""
    c.execute('INSERT OR IGNORE INTO folders(id,name,parent_id) VALUES(?,?,?)', (fid, name, parent))
    c.execute('INSERT OR IGNORE INTO folder_order(folder_id,sort_order) VALUES(?,?)', (fid, sort_order))
