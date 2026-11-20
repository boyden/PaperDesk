"""Reading use cases: a paper's opening details and the one write of its reading position.

`store_position` is the only code that writes the position columns of `papers` (page, read_offset, reading_progress,
last_read_at, read_position_known, read_position_evidence, with status). Each caller derives the values by its own
rule: the reader saves a real PDF interaction checked by positions.valid_position; ReadPaper import maps the source
progress with positions.approximate_position and may record an unknown position.
"""
import time


from backend.shared.errors import Conflict, InvalidInput, NotFound
from backend.library import folders as library_folders
from backend.library import sources as paper_sources
from backend.library.records import library_rows
from backend.reading import positions as reading_positions
from backend.reading.opening_position import opening_position

INTERACTIONS = {'scroll', 'navigate', 'selection', 'annotation', 'resume'}


def paper_opening_details(c,identifier,explicit_page,now):
    rows=library_rows(c,identifier)
    if not rows:
        raise NotFound('文献不存在')
    result=library_folders.memberships(c,rows)[0]
    records,error=reading_positions.paper_sources(c,result['id'])
    assessment=reading_positions.position_evidence(result,records,error)
    now=time.time() if now is None else now
    provenance_known=assessment['known'] or assessment['evidence']=='invalid_position' and result['pages']>0
    result['opening_position']=opening_position(result,server_now=now,position_known=bool(provenance_known),explicit_page=explicit_page)
    result['opening_position']['evidence']=assessment['evidence']
    result['opening_position']['warnings'].extend(assessment['warnings'])
    result['sources']=paper_sources.for_paper(c,result['id'])
    return result


def paper_details(ctx, identifier, page):
    """Opening details of a paper by ID or short ID, read in one snapshot."""
    with ctx.connect() as c:
        c.execute('BEGIN')
        return paper_opening_details(c,identifier,page,None)


def store_position(c, pid, status, page, offset, progress, last_read_at, known, evidence):
    """Write a paper's reading position inside the caller's transaction (see module docstring)."""
    c.execute('UPDATE papers SET status=?,page=?,read_offset=?,reading_progress=?,last_read_at=?,read_position_known=?,read_position_evidence=? WHERE id=?',
        (status,page,offset,progress,last_read_at,known,evidence,pid))


def save_position(ctx, pid, page, offset, interaction, pdf_sha256):
    """Save the position of a real PDF interaction; an invalid position changes nothing (400).

    pdf_sha256 is the SHA-256 of the PDF the reader has open. It must be the paper's current PDF: a reader still
    showing a replaced PDF (PD-REF-003), or one too old to say which PDF it shows (None), changes nothing (409)."""
    with ctx.lock,ctx.connect() as c:
        c.execute('BEGIN IMMEDIATE')
        row=c.execute('SELECT * FROM papers WHERE id=?',(pid,)).fetchone()
        if not row:
            raise NotFound('文献不存在')
        p=dict(row)
        if pdf_sha256 is None or pdf_sha256!=(p['sha256'] or ''):
            raise Conflict('PDF 已被替换或阅读器版本已过期，请重新打开论文；阅读位置未修改')
        if not p['filename'] or not (ctx.files/p['filename']).is_file() or not reading_positions.valid_position({'pages':p['pages'],'page':page,'read_offset':offset}):
            raise InvalidInput('实际阅读位置无效，原位置未修改')
        now=time.time()
        progress=(page-1+offset)/p['pages']*100
        store_position(c,pid,'reading' if p['status']=='unread' else p['status'],page,offset,progress,now,1,'pdf:'+interaction)
        return paper_opening_details(c,pid,None,now)
