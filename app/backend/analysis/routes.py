"""Analysis routes: figures/tables with manual corrections, parsed references and explicit prioritization.

`router(ctx)` serves one data directory: its analysis service (`ctx.analysis`), its figure catalog
(`ctx.figures`) and its library.
"""
from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse, JSONResponse, Response

from backend.analysis import references as reference_parser
from backend.library import records as library_records


def pending_response(state):
    """D4: 202 while queued/running; 200 with status=failed when it cannot finish."""
    if state['status'] == 'failed':
        return JSONResponse(state)
    return JSONResponse(state, status_code=202)


def download(export):
    """A notes.exports.Export as the download response: the file itself, or its bytes as an attachment."""
    if export.path is not None:
        return FileResponse(export.path, media_type=export.media_type, filename=export.filename)
    return Response(export.content, media_type=export.media_type,
                    headers={'Content-Disposition': 'attachment; filename="' + export.filename + '"'} | export.headers)


def router(ctx):
    api = APIRouter()
    catalog = ctx.figures

    @api.get('/api/papers/{pid}/references')
    def references(pid: str):
        # 06 D4: parsing runs in the analysis process; matching uses the library as it is now.
        p = ctx.paper(pid)
        state = ctx.analysis.request('references', p['sha256'], ctx.pdf_path(p))
        if state['status'] != 'complete':
            return pending_response(state)
        with ctx.connect() as c:
            library = library_records.reference_targets(c)
        return {'status': 'complete', **reference_parser.with_local_matches(state['result'], library, pid)}

    @api.post('/api/papers/{pid}/analysis/prioritize')
    def prioritize_analysis(pid: str, body: dict):
        # An explicit click moves the analysis ahead of others and retries a failed one.
        kind = body.get('kind')
        if kind not in ('figures', 'references'):
            raise HTTPException(400, '请指定 figures 或 references')
        p = ctx.paper(pid)
        state = ctx.analysis.request(kind, p['sha256'], ctx.pdf_path(p), 'explicit')
        if state['status'] == 'complete':
            return {'status': 'complete'}
        return pending_response(state)

    @api.get('/api/papers/{pid}/figures')
    def figures(pid: str):
        # 06 D4: complete list, or 202 while the analysis process works on it.
        state = catalog.automatic_state(pid)
        if state['status'] != 'complete':
            return pending_response(state)
        return {'status': 'complete', 'items': catalog.overlay(pid, state['result'])}

    @api.post('/api/papers/{pid}/figures')
    def save_figure(pid: str, body: dict):
        return catalog.save(pid, body)

    @api.get('/api/papers/{pid}/figures/hidden')
    def hidden_figures(pid: str):
        return catalog.hidden(pid)

    @api.post('/api/papers/{pid}/figures/restore')
    def restore_figures(pid: str, body: dict):
        return catalog.restore(pid, body)

    @api.delete('/api/papers/{pid}/figures/{fid}')
    def remove_figure(pid: str, fid: str):
        return catalog.remove(pid, fid)

    @api.get('/api/papers/{pid}/figures/{fid}/table.csv')
    def table_csv(pid: str, fid: str):
        return download(catalog.table_csv_export(pid, fid))

    return api
