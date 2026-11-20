"""Archived ReadPaper source records (readpaper_sources) and their conversion ledger (readpaper_migrations).

The tables are created with the folders (folders.migrate) and kept with the library. `stable` and `source_items`
are the identity rules that tie each source entry to the native note converted from it.
"""
import json
import uuid

REPORT = '''SELECT s.source_id,s.paper_id,s.source_json,p.title,p.short_id,p.filename,p.pages,m.report_json
    FROM readpaper_sources s JOIN papers p ON p.id=s.paper_id
    LEFT JOIN readpaper_migrations m ON m.source_id=s.source_id AND m.paper_id=s.paper_id'''


def stable(kind, source):
    return uuid.uuid5(uuid.NAMESPACE_URL, f'paperdesk/readpaper/{kind}/{source}').hex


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
    """(paper_id, note_id) of every native note converted from an archived source entry; ValueError if unreadable."""
    result=set()
    for source in c.execute('SELECT paper_id,source_json FROM readpaper_sources'):
        for kind,key,_ in source_items(source['source_json']):
            if key is None:
                raise ValueError('原始条目身份未确认')
            result.add((source['paper_id'],stable('native-'+kind,key)))
    return result


def archived(c, sid):
    """The marker row of an already archived source, or None."""
    return c.execute('SELECT 1 FROM readpaper_sources WHERE source_id=?', (sid,)).fetchone()


def archive(c, sid, pid, records):
    """Keep one source's records verbatim with the paper they were merged into."""
    c.execute('INSERT INTO readpaper_sources(source_id,paper_id,source_json) VALUES(?,?,?)', (sid,pid,json.dumps(records,ensure_ascii=False)))


def sources(c):
    """Every archived source row, ordered by source id."""
    return c.execute('SELECT * FROM readpaper_sources ORDER BY source_id').fetchall()


def converted(c, sid):
    """The marker row of a source whose conversion is recorded, or None."""
    return c.execute('SELECT 1 FROM readpaper_migrations WHERE source_id=?', (sid,)).fetchone()


def record_conversion(c, sid, pid, report):
    c.execute('INSERT INTO readpaper_migrations VALUES(?,?,?)', (sid, pid, json.dumps(report, ensure_ascii=False)))


def report_rows(c):
    """Each archived source with its paper and conversion ledger, ordered by source id."""
    return c.execute(REPORT+' ORDER BY s.source_id').fetchall()


def report_row(c, source_id):
    """One archived source with its paper and conversion ledger, or None."""
    return c.execute(REPORT+' WHERE s.source_id=?',(source_id,)).fetchone()
