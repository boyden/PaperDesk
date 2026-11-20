"""Read-only inspection of preserved ReadPaper payloads and conversion ledgers."""
import hashlib
import json
import math

from fastapi import HTTPException
from backend.integrations.readpaper.importer import stable

C = {}
DEFINITIONS = {
    'retained': '原始载荷中仍保留的 marks/words 条目数；不代表已转换或位置准确。不可解析来源计数未知，不计入已知合计。',
    'conversion': '有迁移台账表示曾执行转换；entries 含去重后的批注及总结，不是页数。',
    'viewable': '按原始条目身份对应、当前仍存在的原生批注笔记数，不依赖可编辑标签。',
    'anchored': '原生批注当前有可用 PDF、有效页码及坐标；未经过人工准确性核验。',
    'pending': '当前仍存在但没有有效几何位置的原生批注；不包含已删除/不存在的笔记，不会自动重建。',
    'unsupported': '原始 mark 的专有绘图类型不支持转换；原始载荷仍保留。',
    'absent_native': '有迁移台账但对应原生批注当前不存在，可能已由用户删除；不表示原始载荷丢失。',
}


def parsed(value, default):
    try:
        result = json.loads(value)
        return result if default is None or isinstance(result, type(default)) else default
    except (ValueError, TypeError):
        return default


def valid_rects(value):
    return isinstance(value, list) and any(isinstance(r, list) and len(r) == 4 and
        all(type(v) in (int, float) and math.isfinite(v) for v in r) and
        min(r) >= 0 and r[2] > 0 and r[3] > 0 and r[0]+r[2] <= 1.01 and r[1]+r[3] <= 1.01 for r in value)


def source_items(raw):
    """Yield the exact identity rule used by the additive native converter."""
    records=json.loads(raw)
    if not isinstance(records,list) or any(not isinstance(r,dict) for r in records):
        raise ValueError('原始载荷不是记录数组')
    for record in records:
        note=record.get('note') or {}
        if not isinstance(note,dict):
            raise ValueError('原始 note 结构无效')
        for kind,entries in [('mark',note.get('marks') or []),('word',note.get('words') or []),
                             ('summary',[note['summary']] if note.get('summary') else [])]:
            if not isinstance(entries,list) or any(not isinstance(item,dict) for item in entries):
                raise ValueError('原始批注结构无效')
            for index,item in enumerate(entries):
                key=str(item['id']) if item.get('id') else f"{record['id']}/{kind}/{index}" if 'id' in record else None
                yield kind,key,item


def imported_native_ids(c):
    result=set()
    for source in c.execute('SELECT paper_id,source_json FROM readpaper_sources'):
        for kind,key,_ in source_items(source['source_json']):
            if key is None:
                raise ValueError('原始条目身份未确认')
            result.add((source['paper_id'],stable('native-'+kind,key)))
    return result


def inspect_source(c, source, details=False):
    raw, ledger_raw = source['source_json'], source['report_json']
    report = parsed(ledger_raw, {})
    issues = report.get('issues', []) if isinstance(report.get('issues', []), list) else []
    counts = dict(retained=0, viewable=0, anchored=0, pending=0, unsupported=0, absent_native=0)
    result = {k: source[k] for k in ('source_id','paper_id','title','short_id')}
    result.update(source_records=0, raw_counts=dict(marks=0,words=0,summaries=0,annotations=0),
        migration_state='recorded' if ledger_raw is not None else 'not_recorded',
        converted_entries=report.get('entries') if type(report.get('entries')) is int else None,
        issues_count=len(issues), counts=counts, source_json_bytes=len(raw.encode('utf-8')),
        source_sha256=hashlib.sha256(raw.encode('utf-8')).hexdigest(), error='')
    if ledger_raw is not None and not isinstance(parsed(ledger_raw, None), dict):
        result['migration_state']='report_unreadable'
        result['error']='迁移台账无法解析，原始台账仍保留'
    native_notes, seen = [], set()
    pdf_available = bool(source['filename'] and (C['FILES']/source['filename']).is_file())
    try:
        result['source_records']=len(json.loads(raw))
        for kind,key,item in source_items(raw):
            counter={'mark':'marks','word':'words','summary':'summaries'}[kind]
            result['raw_counts'][counter]+=1
            if (kind,key) in seen and key is not None:
                continue
            if key is not None:
                seen.add((kind,key))
            nid=stable('native-'+kind,key) if key is not None else None
            native=c.execute('SELECT id,paper_id,page,rects,segments FROM notes WHERE id=? AND paper_id=?',(nid,source['paper_id'])).fetchone() if nid else None
            rects=parsed(native['rects'],[]) if native else []
            segments=parsed(native['segments'],[]) if native else []
            valid_page=lambda n:type(n) is int and 1 <= n <= source['pages']
            anchored=bool(native and pdf_available and (valid_page(native['page']) and valid_rects(rects) or
                any(isinstance(s,dict) and valid_page(s.get('page')) and valid_rects(s.get('rects')) for s in segments)))
            state='present' if native else 'unconfirmed_identity' if not nid else 'not_present' if ledger_raw is not None else 'not_converted'
            if kind!='summary':
                counts['viewable']+=bool(native)
                counts['anchored']+=anchored
                counts['pending']+=bool(native and not anchored)
                counts['unsupported']+=kind=='mark' and item.get('type') not in (0,1)
                counts['absent_native']+=state=='not_present'
            native_notes.append(dict(source_kind=kind,source_item_id=key,native_note_id=nid,
                native_exists=bool(native),native_state=state,page=native['page'] if native and valid_page(native['page']) else None,
                anchored=anchored,rects=rects,segments=segments))
    except (ValueError,TypeError) as exc:
        result['error']=str(exc)
        result['migration_state']='source_unreadable'
        result['source_records']=None
        result['raw_counts']={key:None for key in result['raw_counts']}
        counts.update({key:None for key in counts})
    else:
        result['raw_counts']['annotations']=result['raw_counts']['marks']+result['raw_counts']['words']
    counts['retained']=result['raw_counts']['annotations']
    if details:
        result.update(source_json=raw,report_json=ledger_raw,issues=issues,nativeNotes=native_notes)
    return result


QUERY = '''SELECT s.source_id,s.paper_id,s.source_json,p.title,p.short_id,p.filename,p.pages,m.report_json
    FROM readpaper_sources s JOIN papers p ON p.id=s.paper_id
    LEFT JOIN readpaper_migrations m ON m.source_id=s.source_id AND m.paper_id=s.paper_id'''


def install(app, context):
    C.update(context)

    @app.get('/api/readpaper-migration-report')
    def report():
        with C['connect']() as c:
            sources=[inspect_source(c,dict(row)) for row in c.execute(QUERY+' ORDER BY s.source_id').fetchall()]
        summary={'sources':len(sources),'source_annotations':sum(s['raw_counts']['annotations'] or 0 for s in sources),
                 'converted_sources':sum(s['migration_state']=='recorded' for s in sources),
                 'invalid_sources':sum(bool(s['error']) or s['migration_state']=='report_unreadable' for s in sources)}
        for key,output in [('retained','retained_annotations'),('viewable','viewable_annotations'),('anchored','anchored_annotations'),
                           ('pending','pending_annotations'),('unsupported','unsupported_annotations'),('absent_native','absent_native_annotations')]:
            summary[output]=sum(s['counts'][key] or 0 for s in sources)
        summary['counts_complete']=not any(s['migration_state']=='source_unreadable' for s in sources)
        return {'definitions':DEFINITIONS,'summary':summary,'sources':sources}

    @app.get('/api/readpaper-migration-report/{source_id}')
    def source_report(source_id: str):
        with C['connect']() as c:
            row=c.execute(QUERY+' WHERE s.source_id=?',(source_id,)).fetchone()
            if not row:
                raise HTTPException(404,'迁移来源记录不存在')
            return inspect_source(c,dict(row),details=True)
