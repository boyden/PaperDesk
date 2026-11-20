"""Analysis routes: figures/tables with manual corrections, parsed references and explicit prioritization.

`router(ctx)` serves one data directory: its analysis service (`ctx.analysis`), its figure catalog
(`ctx.figures`) and its library. Adapters only (ADR-07 D9): parse the request, call one analysis function
(analysis/service.py or the figure catalog), wrap the response.
"""
from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse, JSONResponse, Response

from backend.analysis import service as analysis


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
        result = analysis.references(ctx, pid)
        return result if result['status'] == 'complete' else pending_response(result)

    @api.post('/api/papers/{pid}/analysis/prioritize')
    def prioritize_analysis(pid: str, body: dict):
        kind = body.get('kind')
        if kind not in ('figures', 'references'):
            raise HTTPException(400, '请指定 figures 或 references')
        result = analysis.prioritize(ctx, pid, kind)
        return result if result['status'] == 'complete' else pending_response(result)

    @api.get('/api/papers/{pid}/figures')
    def figures(pid: str):
        result = analysis.figures(ctx, pid)
        return result if result['status'] == 'complete' else pending_response(result)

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
