"""Library exports: BibTeX, citations and the one per-paper export dispatch (PD-EXP-001/002/003, PD-MCP-007).

`paper_export` is the single entry for `GET /api/papers/{pid}/export/{kind}` and the MCP per-paper kinds: the
library answers `original` and `bib` itself and hands `pdf` (annotated PDF), `md` and `html` to the notes exports.
Each returns a notes.exports.Export: the web route answers it as a download and MCP stores the same bytes as an
artifact, so both entries produce identical content. Exports never change the library.
"""
from fastapi import HTTPException
from fastapi.responses import Response

from backend.library import authors as paper_authors
from backend.library import terms as paper_terms
from backend.notes import exports as note_exports
from backend.library.records import all_rows

KINDS = ('pdf', 'original', 'bib', 'md', 'html')


def library_bibtex(ctx, ids=''):
    """BibTeX of the listed papers (comma-separated IDs), or of the whole library when ids is empty."""
    with ctx.connect() as c:
        rows = all_rows(c)
    selected = set(ids.split(',')) if ids else None
    return note_exports.bibtex_export([dict(p) for p in rows if selected is None or p['id'] in selected])


def papers_bibtex(ctx, paper_ids):
    """BibTeX of exactly these papers, in the given order (MCP bibtex export)."""
    with ctx.connect() as c:
        rows = [dict(c.execute('SELECT * FROM papers WHERE id=?', (pid,)).fetchone()) for pid in paper_ids]
    return note_exports.bibtex_export(rows)


def paper_export(ctx, pid, kind):
    if kind not in KINDS:
        raise HTTPException(400, '不支持此导出格式')
    p = ctx.paper(pid)
    if kind == 'original':
        return note_exports.Export('original.pdf', 'application/pdf', path=ctx.pdf_path(p), details={'complete': True})
    if kind == 'bib':
        return note_exports.bibtex_export([p], 'reference.bib', 'text/plain')
    if kind == 'pdf':
        return note_exports.annotated_pdf(ctx, pid)
    return note_exports.notes_document(ctx, p, kind)


def citation(p, style='plain'):
    """Citation of one paper from its saved metadata: an RIS download, or a plain one-line reference."""
    if style == 'ris':
        lines = ['TY  - JOUR', 'TI  - '+p['title']]+['AU  - '+a for a in paper_authors.names(p['authors'])]+['PY  - '+p['year'], 'JO  - '+p['journal'], 'DO  - '+p['doi']]+['KW  - '+k for k in paper_terms.values(p.get('keywords'))]+['AD  - '+a for a in paper_terms.values(p.get('affiliations'))]+['ER  - ']
        return Response('\n'.join(lines)+'\n', media_type='application/x-research-info-systems', headers={'Content-Disposition':'attachment; filename="reference.ris"'})
    return {'text': '. '.join(v for v in [', '.join(paper_authors.names(p['authors'])), '('+p['year']+')' if p['year'] else '', p['title'], p['journal'], 'https://doi.org/'+p['doi'] if p['doi'] else ''] if v)+'.', 'format': '简式引用（基于已保存元数据）'}

