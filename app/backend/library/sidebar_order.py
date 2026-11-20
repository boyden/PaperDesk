"""Manual order of papers inside one sidebar list (PD-FLD-007).

A scope is a folder id, or '' for the independent 未分类 list. `sidebar_order` stores positions only for
scopes the user has arranged; until then (and for papers that joined later) the list keeps its existing
display order: most recently updated first. The shown order of a scope is therefore
  papers with a stored position (by position), then every other member in display order.
The order a client last saw doubles as the revision: a write whose expected order differs from the current
one is rejected with 409 and nothing is written (no silent mis-insertion).
"""
import time

from fastapi import HTTPException

UNFILED = ''
CHANGED = '列表已变化，请重新加载后再调整顺序'


def migrate(c):
    c.execute('''CREATE TABLE IF NOT EXISTS sidebar_order(
        scope TEXT NOT NULL,
        paper_id TEXT NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
        position INTEGER NOT NULL,
        PRIMARY KEY(scope,paper_id))''')


def _members(c):
    """{scope: [paper ids in display order]} from memberships; display order is updated DESC, id."""
    folders = {}
    for pid, fid in c.execute('SELECT paper_id,folder_id FROM paper_folders ORDER BY rowid'):
        folders.setdefault(pid, []).append(fid)
    scopes = {}
    for (pid,) in c.execute('SELECT id FROM papers ORDER BY updated DESC,id'):
        for scope in folders.get(pid) or [UNFILED]:
            scopes.setdefault(scope, []).append(pid)
    return scopes


def _positions(c):
    out = {}
    for scope, pid, position in c.execute('SELECT scope,paper_id,position FROM sidebar_order ORDER BY position,paper_id'):
        out.setdefault(scope, {})[pid] = position
    return out


def _arranged(ids, positions):
    ranked = sorted((i for i in ids if i in positions), key=lambda i: positions[i])
    return ranked + [i for i in ids if i not in positions]


def orders(c):
    """Current shown order of every non-empty scope, for the library payload."""
    positions = _positions(c)
    return {scope: _arranged(ids, positions.get(scope, {})) for scope, ids in _members(c).items()}


def forget(c, pid, scopes):
    """A paper that leaves a scope loses its place there, so it appends if it ever comes back."""
    for scope in scopes:
        c.execute('DELETE FROM sidebar_order WHERE scope=? AND paper_id=?', (scope, pid))


def forget_scope(c, scope):
    c.execute('DELETE FROM sidebar_order WHERE scope=?', (scope,))


def _marks(ids):
    return ','.join('?' * len(ids))


def place(c, scope, ids, before_id, expected, move=False):
    """Put `ids` (in the given relative order) before `before_id` (None = at the end) in `scope`.

    move=False: pure reorder, every id must already be in the scope; memberships are not touched.
    move=True: the FLD-005 replacement (the target becomes each paper's only membership) and the
    insertion commit together. The caller holds the write transaction.
    Returns {'changed': bool, 'order': [ids]}; an unchanged result writes nothing.
    """
    from backend.library import folders as library_folders
    if not isinstance(scope, str) or not isinstance(ids, list) or not ids or len(ids) > 10000 \
            or not all(isinstance(i, str) for i in ids) or len(set(ids)) != len(ids):
        raise HTTPException(400, '请选择要排序的文献')
    if before_id is not None and not isinstance(before_id, str):
        raise HTTPException(400, '插入位置无效')
    if not isinstance(expected, list) or not all(isinstance(i, str) for i in expected):
        raise HTTPException(400, '缺少当前列表顺序')
    if scope != UNFILED and not c.execute('SELECT 1 FROM folders WHERE id=?', (scope,)).fetchone():
        raise HTTPException(409, CHANGED)
    shown = orders(c).get(scope, [])
    if shown != expected:
        raise HTTPException(409, CHANGED)
    if {r[0] for r in c.execute('SELECT id FROM papers WHERE id IN (%s)' % _marks(ids), ids)} != set(ids):
        raise HTTPException(409, CHANGED)
    moved = set(ids)
    if not move and not moved <= set(shown):
        raise HTTPException(409, CHANGED)
    rest = [i for i in shown if i not in moved]
    if before_id is not None and before_id not in rest:
        raise HTTPException(409, CHANGED)
    at = rest.index(before_id) if before_id is not None else len(rest)
    inserted = list(ids) if move else [i for i in shown if i in moved]
    result = rest[:at] + inserted + rest[at:]
    target = [] if scope == UNFILED else [scope]
    changing = []
    if move:
        held = {pid: [] for pid in ids}
        for pid, fid in c.execute('SELECT paper_id,folder_id FROM paper_folders WHERE paper_id IN (%s) ORDER BY rowid' % _marks(ids), ids):
            held[pid].append(fid)
        changing = [pid for pid in ids if held[pid] != target]
    if result == shown and not changing:
        return {'changed': False, 'order': shown}
    now = time.time()
    for pid in changing:
        library_folders.replace(c, pid, target)
        c.execute('UPDATE papers SET updated=? WHERE id=?', (now, pid))
    forget_scope(c, scope)
    c.executemany('INSERT INTO sidebar_order(scope,paper_id,position) VALUES(?,?,?)', [(scope, pid, n) for n, pid in enumerate(result)])
    return {'changed': True, 'order': result}


def arrange(ctx, scope, ids, before_id, expected, move=False):
    """place() in its own write transaction."""
    with ctx.lock, ctx.connect() as c:
        c.execute('BEGIN IMMEDIATE')
        return place(c, scope, ids, before_id, expected, move)
