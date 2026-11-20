"""Analysis use cases behind the web routes: a paper's references matched against the library, explicit
prioritization, the figure list with this data directory's corrections, and the retirement of a paper's stored
figure regions when its PDF is replaced.

Each returns the analysis state while it is queued, running or failed (`status` is not 'complete'); the route
answers that as pending (architecture 06 D4)."""
from backend.analysis import references as reference_parser
from backend.library import records as library_records


def references(ctx, pid):
    # 06 D4: parsing runs in the analysis process; matching uses the library as it is now.
    p = ctx.paper(pid)
    state = ctx.analysis.request('references', p['sha256'], ctx.pdf_path(p))
    if state['status'] != 'complete':
        return state
    with ctx.connect() as c:
        library = library_records.reference_targets(c)
    return {'status': 'complete', **reference_parser.with_local_matches(state['result'], library, pid)}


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
