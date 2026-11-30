"""Analysis use cases behind the web routes: a paper's references matched against the library, explicit
prioritization, the figure list with this data directory's corrections, the retirement of a paper's stored figure
regions when its PDF is replaced, and the analysis part of a backup restore.

Each returns the analysis state while it is queued, running or failed (`status` is not 'complete'); the route
answers that as pending (architecture 06 D4)."""
from backend.analysis import references as reference_parser
from backend.library import records as library_records


def migrate_retention(ctx):
    with ctx.connect() as c:
        c.execute('CREATE TABLE IF NOT EXISTS analysis_deletions(sha256 TEXT PRIMARY KEY)')
    # Only the retired analysis-cache diagnostic copies; never user PDFs.
    for path in ctx.data.glob('analysis-cache.sqlite3.corrupt-*'):
        if path.is_file() or path.is_symlink():
            path.unlink()
    ctx.analysis.cache.clean_invalid()


def delete_cache(c, sha256):
    if sha256:
        c.execute('INSERT OR IGNORE INTO analysis_deletions VALUES(?)', (sha256,))


def sweep_retention(ctx, c):
    for row in c.execute('SELECT sha256 FROM analysis_deletions').fetchall():
        ctx.analysis.forget(row['sha256'])
        c.execute('DELETE FROM analysis_deletions WHERE sha256=?', (row['sha256'],))


def references(ctx, pid):
    # 06 D4: parsing runs in the analysis process; matching uses the library as it is now.
    p = ctx.paper(pid)
    state = ctx.analysis.request('references', p['sha256'], ctx.pdf_path(p))
    if state['status'] != 'complete':
        return state
    return {'status': 'complete', **matched_references(ctx, state['result'], pid)}


def matched_references(ctx, parsed, pid):
    """Parsed references of paper `pid` matched against the library as it is now (the web route and MCP)."""
    with ctx.connect() as c:
        library = library_records.reference_targets(c)
    return reference_parser.with_local_matches(parsed, library, pid)


def prioritize(ctx, pid, kind):
    """An explicit click moves the analysis ahead of others and retries a failed one."""
    p = ctx.paper(pid)
    state = ctx.analysis.request(kind, p['sha256'], ctx.pdf_path(p), 'explicit')
    if state['status'] == 'complete':
        return {'status': 'complete'}
    return state


def figures(ctx, pid):
    # 06 D4: the complete list, or the state while the analysis process works on it.
    state = ctx.figures.automatic_state(pid)
    if state['status'] != 'complete':
        return state
    return {'status': 'complete', 'items': ctx.figures.overlay(pid, state['result'])}


def retire_figure_regions(c, pid):
    """Inside the caller's transaction, remove the paper's stored figure regions (manual regions, corrections and
    hidden marks) because they belong to a PDF that is being replaced (PD-REF-003); returns them as stored, for the
    caller's recoverable backup. Automatic results need no change: the analysis cache is keyed by the PDF's SHA-256."""
    rows = [dict(r) for r in c.execute('SELECT * FROM figure_regions WHERE paper_id=? ORDER BY page,id', (pid,))]
    c.execute('DELETE FROM figure_regions WHERE paper_id=?', (pid,))
    return rows


# The analysis part of a backup restore (settings/restore.py), inside the restore's transaction `c`. The analysis
# cache is not part of a backup; only the manual figure corrections are.

BACKUP_TABLES = ('figure_regions',)


def merge_backup_rows(c, table, cols, rows):
    """Insert the backup rows (dicts) of one analysis table, columns `cols`, in order; a row already present is kept.
    Returns {'new', 'existing'}: how many rows were added and how many were already present."""
    if table not in BACKUP_TABLES:
        raise RuntimeError('not an analysis backup table: ' + table)
    counts = {'new': 0, 'existing': 0}
    for d in rows:
        added = c.execute('INSERT OR IGNORE INTO ' + table + '(' + ','.join(cols) + ') VALUES(' + ','.join('?' for _ in cols) + ')', [d[k] for k in cols]).rowcount
        counts['new' if added else 'existing'] += 1
    return counts
