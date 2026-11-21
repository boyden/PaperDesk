"""Pure reading rules: the text a selection translation sends, selection anchors, and the provenance review of saved
and imported reading positions. Values in, decisions out; nothing here opens the database, a PDF or reads the clock
(`datetime` only parses the source's recorded time).

Selection text (PD-STC-003): trim the ends (incl. Unicode spaces) and turn every real LF/CRLF/CR line break, together
with the whitespace touching it, into one ordinary space. Other spaces, tabs, hyphens and a literal backslash-n stay as
they are. Idempotent. The original selection stays the source; only the sent snapshot uses this.

Selection anchors: normalized page rectangles and the per-page segments of one selection, shared by notes (where a
note is anchored) and translation (which selection a task sent). Values are validated, never repaired; an invalid
anchor is rejected with a domain error (HTTP 400).

Positions: reading provenance and non-mutating review of legacy derived positions; the database reads that feed it
(`source_records`, `impact_review`) are in reading/service.py.
"""
from datetime import datetime
import math
import re

from backend.shared.errors import InvalidInput

# Evidence for a legacy derived position reset to "no reliable position" by an
# authorized correction plan (ENG-20261119-002 corrected 7 papers; the one-off tool is in Git history).
CORRECTED_EVIDENCE='legacy_derived_corrected'


def source_time(record):
    value=record.get('lastReadTime')
    try:
        parsed=datetime.fromisoformat(str(value).replace('Z','+00:00'))
        result=parsed.timestamp() if parsed.tzinfo is not None else 0
        return result if math.isfinite(result) and result>0 else 0
    except (ValueError,TypeError,OverflowError):
        return 0


def source_progress(record):
    if 'progress' not in record or record['progress'] is None or record['progress']=='':
        return None,'source_progress_missing'
    try:
        if isinstance(record['progress'],bool):
            raise ValueError()
        value=float(record['progress'])
        if not math.isfinite(value) or not 0<=value<=100:
            raise ValueError()
        return value,'source_percent_approximate'
    except (ValueError,TypeError,OverflowError):
        return None,'source_progress_invalid'


def latest_source(records):
    if not records:
        return {},False
    highest=max(source_time(r) for r in records)
    candidates=[r for r in records if source_time(r)==highest]
    values={source_progress(r)[0] for r in candidates}
    return candidates[0],len(values)>1


def approximate_position(progress,pages,pdf=None):
    pages=max(1,pages)
    if progress==100:
        return pages,.999
    heights=[float(p.rect.height) for p in pdf] if pdf is not None else [1.0]*pages
    if len(heights)!=pages or any(not math.isfinite(h) or h<=0 for h in heights):
        heights=[1.0]*pages
    remaining=progress/100*sum(heights)
    for index,height in enumerate(heights):
        if remaining<height or index==pages-1:
            return index+1,min(.999,max(0,remaining/height))
        remaining-=height
    return pages,.999


def valid_position(paper):
    page,offset=paper.get('page'),paper.get('read_offset',0)
    return (type(page) is int and 1<=page<=paper.get('pages',0) and
        type(offset) in (int,float) and math.isfinite(offset) and 0<=offset<1)


def position_evidence(paper,records=None,source_error=False):
    """Do not rewrite legacy data or infer trust merely from a read timestamp."""
    if not valid_position(paper):
        return {'known':False,'evidence':'invalid_position','warnings':['原阅读位置无效，原记录仍保留待核对。']}
    known=paper.get('read_position_known')
    if known is not None:
        evidence=paper.get('read_position_evidence') or 'stored_position_evidence'
        return {'known':bool(known),'evidence':evidence,
                'warnings':['迁入进度为近似位置，未经过精确锚点核验。'] if evidence=='source_percent_approximate' else []}
    if source_error:
        return {'known':False,'evidence':'legacy_source_unreadable','warnings':['来源记录无法确认，原位置仍保留待核对。']}
    if records:
        source,ambiguous=latest_source(records)
        progress,evidence=source_progress(source)
        if ambiguous:
            return {'known':False,'evidence':'legacy_source_conflict','warnings':['原始进度互相冲突，原位置仍保留待核对。']}
        suspect=(source.get('readingStatus')=='READ' and (progress is None or progress==0) and
            paper.get('reading_progress')==100 and paper['page']==paper['pages'] and paper['read_offset']==0)
        if suspect:
            return {'known':False,'evidence':'legacy_derived_needs_review',
                    'warnings':['旧末页位置与源进度缺失/0冲突；未自动修正，原位置仍保留待核对。']}
        if progress is not None:
            if progress>0 and paper['page']==1 and paper['read_offset']==0:
                return {'known':False,'evidence':'legacy_source_needs_review',
                        'warnings':['默认首页与明确源进度不一致，不能将默认值当作已保存位置；原记录仍保留待核对。']}
            return {'known':True,'evidence':'legacy_source_or_local_position','warnings':['迁入进度为近似位置，未经过精确锚点核验。']}
    nondefault=paper['page']!=1 or paper['read_offset']!=0
    return {'known':nondefault,'evidence':'legacy_nondefault_position' if nondefault else 'default_without_evidence',
            'warnings':['旧位置缺少独立交互凭据，保留现有非默认位置。'] if nondefault else []}


_LINE_BREAK = re.compile(r'[^\S\r\n]*(?:\r\n|\r|\n)(?:[^\S\r\n]*(?:\r\n|\r|\n))*[^\S\r\n]*')


def send_text(text):
    return _LINE_BREAK.sub(' ', str(text)).strip()


def rects(value):
    if not isinstance(value, list) or len(value) > 4000:
        raise InvalidInput('标注坐标格式无效')
    for r in value:
        if not isinstance(r, list) or len(r) != 4 or any(type(v) not in (int, float) or not math.isfinite(v) for v in r) or min(r) < 0 or r[0]+r[2] > 1.01 or r[1]+r[3] > 1.01:
            raise InvalidInput('标注坐标无效')
    return value


def segments(value, p):
    if not isinstance(value, list) or len(value) > 100:
        raise InvalidInput('选区片段格式无效')
    result = []
    for v in value:
        if not isinstance(v, dict) or type(v.get('page')) != int or not 1 <= v['page'] <= max(1, p['pages']):
            raise InvalidInput('选区来源页码无效')
        result.append({'page': v['page'], 'quote': str(v.get('quote', ''))[:40000], 'rects': rects(v.get('rects', []))})
    return result
