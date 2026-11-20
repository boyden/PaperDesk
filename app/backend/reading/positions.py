"""Reading provenance and non-mutating review of legacy derived positions."""
from datetime import datetime
import json
import math

# Evidence for a legacy derived position reset to "no reliable position" by an
# authorized correction plan (app/scripts/correct_reading_positions.py).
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


def paper_sources(c,pid):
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
    rows=[]
    for row in c.execute('SELECT * FROM papers ORDER BY id').fetchall():
        p=dict(row);records,error=paper_sources(c,p['id'])
        evidence=position_evidence(p,records,error)
        source,ambiguous=latest_source(records)
        progress,reason=source_progress(source)
        review=(not evidence['known'] and bool(p.get('filename')) and p.get('pages',0)>0 and
                (p.get('page',1)!=1 or p.get('read_offset',0)!=0 or evidence['evidence'] not in {'default_without_evidence','source_progress_missing','stored_position_evidence',CORRECTED_EVIDENCE}))
        rows.append({'paper_id':p['id'],'saved':{k:p.get(k) for k in ('page','read_offset','reading_progress','last_read_at','read_position_known','read_position_evidence')},
            'source':{'progress_present':'progress' in source,'progress':source.get('progress'),'readingStatus':source.get('readingStatus'),
                      'lastReadTime':source.get('lastReadTime'),'ambiguous':ambiguous,'unreadable':error},
            'assessment':evidence,'suggested_source_position':dict(zip(('page','read_offset'),approximate_position(progress,p.get('pages',0)))) if progress is not None and not ambiguous and p.get('pages',0)>0 else None,
            'action':'review_only_no_write' if review else 'preserve_current' if evidence['known'] else 'no_recorded_position'})
    return {'read_only':True,'applied':False,'papers':len(rows),'needs_review':sum(r['action']=='review_only_no_write' for r in rows),
            'unrecorded_positions':sum(r['action']=='no_recorded_position' for r in rows),'items':rows}
