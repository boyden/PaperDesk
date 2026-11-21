"""Reading use cases: a paper's opening details, the one write of its reading position, the provenance reads of saved
positions, reading time and the reading part of a backup restore.

`store_position` is the only code that writes the position columns of `papers` (page, read_offset, reading_progress,
last_read_at, read_position_known, read_position_evidence, with status). Each caller derives the values by its own
rule: the reader saves a real PDF interaction checked by rules.valid_position; ReadPaper import maps the source
progress with rules.approximate_position and may record an unknown position.
"""
import json
import math
import time


from backend.shared.errors import Conflict, InvalidInput, NotFound
from backend.library import folders as library_folders
from backend.library import service as library_service
from backend.library.records import library_rows
from backend.reading import rules as reading_rules
from backend.reading.opening_position import opening_position

INTERACTIONS = {'scroll', 'navigate', 'selection', 'annotation', 'resume'}


def paper_opening_details(c,identifier,explicit_page,now):
    rows=library_rows(c,identifier)
    if not rows:
        raise NotFound('文献不存在')
    result=library_folders.memberships(c,rows)[0]
    records,error=source_records(c,result['id'])
    assessment=reading_rules.position_evidence(result,records,error)
    now=time.time() if now is None else now
    provenance_known=assessment['known'] or assessment['evidence']=='invalid_position' and result['pages']>0
    result['opening_position']=opening_position(result,server_now=now,position_known=bool(provenance_known),explicit_page=explicit_page)
    result['opening_position']['evidence']=assessment['evidence']
    result['opening_position']['warnings'].extend(assessment['warnings'])
    result['source']=library_service.paper_source(c,result['id'])  # one current source or None (PD-RDR-002)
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
        if not p['filename'] or not (ctx.files/p['filename']).is_file() or not reading_rules.valid_position({'pages':p['pages'],'page':page,'read_offset':offset}):
            raise InvalidInput('实际阅读位置无效，原位置未修改')
        now=time.time()
        progress=(page-1+offset)/p['pages']*100
        store_position(c,pid,'reading' if p['status']=='unread' else p['status'],page,offset,progress,now,1,'pdf:'+interaction)
        return paper_opening_details(c,pid,None,now)


def source_records(c,pid):
    """The archived ReadPaper progress records of the paper, and whether they were unreadable (positions provenance)."""
    records=[]
    for row in c.execute('SELECT source_json FROM readpaper_sources WHERE paper_id=?',(pid,)):
        try:
            parsed=json.loads(row[0])
            if not isinstance(parsed,list) or any(not isinstance(r,dict) for r in parsed):
                raise ValueError()
            records.extend(parsed)
        except (ValueError,TypeError):
            return [],True
    return records,False


def impact_review(c):
    """Read-only review of every paper's saved position against its provenance (scripts/maintenance/check_positions.py)."""
    rows=[]
    for row in c.execute('SELECT * FROM papers ORDER BY id').fetchall():
        p=dict(row);records,error=source_records(c,p['id'])
        evidence=reading_rules.position_evidence(p,records,error)
        source,ambiguous=reading_rules.latest_source(records)
        progress,reason=reading_rules.source_progress(source)
        review=(not evidence['known'] and bool(p.get('filename')) and p.get('pages',0)>0 and
                (p.get('page',1)!=1 or p.get('read_offset',0)!=0 or evidence['evidence'] not in {'default_without_evidence','source_progress_missing','stored_position_evidence',reading_rules.CORRECTED_EVIDENCE}))
        rows.append({'paper_id':p['id'],'saved':{k:p.get(k) for k in ('page','read_offset','reading_progress','last_read_at','read_position_known','read_position_evidence')},
            'source':{'progress_present':'progress' in source,'progress':source.get('progress'),'readingStatus':source.get('readingStatus'),
                      'lastReadTime':source.get('lastReadTime'),'ambiguous':ambiguous,'unreadable':error},
            'assessment':evidence,'suggested_source_position':dict(zip(('page','read_offset'),reading_rules.approximate_position(progress,p.get('pages',0)))) if progress is not None and not ambiguous and p.get('pages',0)>0 else None,
            'action':'review_only_no_write' if review else 'preserve_current' if evidence['known'] else 'no_recorded_position'})
    return {'read_only':True,'applied':False,'papers':len(rows),'needs_review':sum(r['action']=='review_only_no_write' for r in rows),
            'unrecorded_positions':sum(r['action']=='no_recorded_position' for r in rows),'items':rows}


# Reading time: seconds of active reading per paper and local day, and the 30-day statistics.

def add_reading_seconds(ctx, pid, body):
    """Add one reported interval (0–30 s) to today's reading time of the paper."""
    ctx.paper(pid)
    seconds = body.get('seconds', 0)
    if type(seconds) not in (int, float) or not math.isfinite(seconds) or not 0 <= seconds <= 30:
        raise InvalidInput('阅读时间无效')
    with ctx.lock, ctx.connect() as c:
        c.execute('BEGIN IMMEDIATE')
        c.execute('INSERT INTO reading_activity VALUES(?,?,?) ON CONFLICT(paper_id,day) DO UPDATE SET seconds=seconds+excluded.seconds', (pid, time.strftime('%Y-%m-%d'), seconds))
    return {'ok': True}


def reading_statistics(ctx):
    with ctx.connect() as c:
        return {'days': [dict(r) for r in c.execute('SELECT day,sum(seconds) seconds,count(DISTINCT paper_id) papers FROM reading_activity GROUP BY day ORDER BY day DESC LIMIT 30')], 'seconds': c.execute('SELECT coalesce(sum(seconds),0) FROM reading_activity').fetchone()[0]}


# The reading part of a backup restore (settings/restore.py), inside the restore's transaction `c`.

# Reading tables whose backup rows are merged after the papers; existing rows win.
BACKUP_TABLES = ('reading_activity',)


def merge_backup_rows(c, table, cols, rows):
    """Insert the backup rows (dicts) of one reading table, columns `cols`, in order; a row already present is kept.
    Returns {'new', 'existing'}: how many rows were added and how many were already present."""
    if table not in BACKUP_TABLES:
        raise RuntimeError('not a reading backup table: ' + table)
    counts = {'new': 0, 'existing': 0}
    for d in rows:
        added = c.execute('INSERT OR IGNORE INTO ' + table + '(' + ','.join(cols) + ') VALUES(' + ','.join('?' for _ in cols) + ')', [d[k] for k in cols]).rowcount
        counts['new' if added else 'existing'] += 1
    return counts
