"""Local, additive conversion of archived ReadPaper records to native notes.

ReadPaper rectangles are top-left crop-box points. Never guess an anchor when
the PDF or geometry is missing. Keep a readable fallback and an issue ledger.
"""
import json
import math
from collections import defaultdict
from pathlib import Path

import pymupdf as fitz
from backend.integrations.readpaper.importer import stable, stamp
from backend.reading import positions as reading_positions

REASONS = {'PDF missing': '缺少对应 PDF', 'No source rectangles': '原导出没有选区坐标',
           'Invalid source rectangle': '原选区坐标无效', 'Page outside PDF': '原页码超出 PDF 范围',
           'Proprietary drawing retained in source': '原手绘格式暂不支持转换',
           'Ambiguous rectangle page numbering': '原坐标页码存在歧义',
           'Rotated source needs review': '旋转页面需要人工核对',
           'Scaled PDF needs review': '特殊页面尺寸需要人工核对',
           'Rectangle outside PDF': '原选区超出页面', 'Empty source rectangle': '原选区没有有效面积'}


def geometry(pdf, rectangles, mark=None):
    if pdf is None:
        raise ValueError('PDF missing')
    rectangles = [dict(r) for r in rectangles or []]
    if not rectangles:
        raise ValueError('No source rectangles')
    if mark is not None:
        offset = int(mark['pageNumber']) - int(rectangles[0]['pageNumber'])
        if mark.get('type') == 1 and all(int(r['pageNumber']) == 0 for r in rectangles):
            for r in rectangles:
                r['pageNumber'] = int(mark['pageNumber'])
        elif offset in (0, 1):
            for r in rectangles:
                r['pageNumber'] = int(r['pageNumber']) + offset
        else:
            raise ValueError('Ambiguous rectangle page numbering')
    grouped = defaultdict(list)
    for r in rectangles:
        pn = int(r['pageNumber'])
        if not 1 <= pn <= len(pdf):
            raise ValueError('Page outside PDF')
        page = pdf[pn - 1]
        # Source coordinates for rotated/UserUnit pages are not established.
        if page.rotation or float(r.get('rotation') or 0) % 360:
            raise ValueError('Rotated source needs review')
        if abs(page.rect.width - page.cropbox.width) > .1 or abs(page.rect.height - page.cropbox.height) > .1:
            raise ValueError('Scaled PDF needs review')
        x, y, w, h = (float(r[k]) for k in ('x', 'y', 'width', 'height'))
        if not all(math.isfinite(v) for v in (x, y, w, h)) or w <= 0 or h <= 0:
            raise ValueError('Invalid source rectangle')
        width, height = page.rect.width, page.rect.height
        if x < -3 or y < -3 or x + w > width + 3 or y + h > height + 3:
            raise ValueError('Rectangle outside PDF')
        x0, y0, x1, y1 = max(0, x), max(0, y), min(width, x+w), min(height, y+h)
        if x1 <= x0 or y1 <= y0:
            raise ValueError('Empty source rectangle')
        grouped[pn].append([x0/width, y0/height, (x1-x0)/width, (y1-y0)/height])
    return [{'page': pn, 'rects': rs, 'quote': ''} for pn, rs in sorted(grouped.items())]


def convert_sources(c, data_dir):
    report = dict(sources=0, skipped=0, marks=0, highlights=0, vocabulary=0, summaries=0,
                  fallback_notes=0, reading_mapped=0, reading_preserved=0, issues=[])
    for row in c.execute('SELECT * FROM readpaper_sources ORDER BY source_id').fetchall():
        sid, pid = row['source_id'], row['paper_id']
        if c.execute('SELECT 1 FROM readpaper_migrations WHERE source_id=?', (sid,)).fetchone():
            report['skipped'] += 1
            continue
        records = json.loads(row['source_json'])
        p = dict(c.execute('SELECT * FROM papers WHERE id=?', (pid,)).fetchone())
        path = Path(data_dir) / 'pdfs' / p['filename']
        pdf = fitz.open(path) if p['filename'] and path.is_file() else None
        issues, seen = [], set()
        try:
            for record in records:
                note = record.get('note') or {}
                for kind, entries in [('mark', note.get('marks')), ('word', note.get('words')),
                                      ('summary', [note['summary']] if note.get('summary') else [])]:
                    for index, item in enumerate(entries or []):
                        key = str(item.get('id') or f"{record['id']}/{kind}/{index}")
                        if (kind, key) in seen:
                            continue
                        seen.add((kind, key))
                        select = item.get('select') or item.get('rect') or {}
                        quote = str(item.get('word') or item.get('keyContent') or select.get('rectStr') or '')
                        content = str(item.get('content') or item.get('idea') or select.get('idea') or '')
                        native = 'summary' if kind == 'summary' else 'vocabulary' if kind == 'word' else 'highlight'
                        if kind == 'word':
                            translated = (item.get('translateInfo') or {}).get('targetContent') or []
                            content = '\n'.join(map(str, translated)) if isinstance(translated, list) else str(translated)
                        segments, tags = [], ['ReadPaper']
                        for tag in item.get('tags') or []:
                            name = tag.get('tagName') or tag.get('name') if isinstance(tag, dict) else str(tag)
                            if name:
                                tags.append(name)
                        if kind != 'summary':
                            try:
                                if kind == 'mark' and item.get('type') not in (0, 1):
                                    raise ValueError('Proprietary drawing retained in source')
                                segments = geometry(pdf, item.get('rectangle') if kind == 'word' else select.get('rectangles'), item if kind == 'mark' else None)
                                segments[0]['quote'] = quote
                                if kind == 'mark' and item.get('type') == 1:
                                    native = 'screenshot'
                            except (ValueError, TypeError, KeyError) as exc:
                                issues.append(dict(source_id=sid, id=key, kind=kind, reason=str(exc)))
                                tags.append('迁移待校对')
                                if kind == 'mark':
                                    native = 'excerpt'
                                content += '\n\n[ReadPaper 迁移待校对：' + REASONS.get(str(exc), '原坐标需要人工核对') + '；原始数据已保留]'
                                report['fallback_notes'] += 1
                        if kind == 'summary' and not content.strip():
                            continue
                        pn = segments[0]['page'] if segments else max(1, min(int(item.get('pageNumber') or 1), max(1, p['pages'])))
                        nid = stable('native-' + kind, key)
                        # Unknown source colour IDs are preserved in source_json;
                        # use PaperDesk yellow rather than claim a colour mapping.
                        c.execute('''INSERT OR IGNORE INTO notes(id,paper_id,page,kind,content,quote,rects,color,tags,created,updated,segments,sort_order)
                            VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)''', (nid, pid, pn, native, content, quote,
                            json.dumps(segments[0]['rects'] if segments else []), 'yellow', json.dumps(tags, ensure_ascii=False),
                            stamp(item.get('createdAt') or note.get('createdAt')), stamp(item.get('updatedAt') or note.get('updatedAt')),
                            json.dumps(segments), stamp(item.get('createdAt') or note.get('createdAt'))))
                        if kind == 'mark':
                            report['marks'] += 1
                            report['highlights'] += native == 'highlight'
                        elif kind == 'word':
                            report['vocabulary'] += 1
                        else:
                            report['summaries'] += 1
            # Preserve local reading activity; import source timestamps independently
            # of generic metadata updated times. Percentage is an approximate anchor.
            recent,ambiguous = reading_positions.latest_source(records)
            progress,evidence = reading_positions.source_progress(recent)
            if ambiguous:
                progress,evidence = None,'source_progress_conflict'
            local_position = p.get('read_position_known') == 1 or p['last_read_at'] or p['page'] != 1 or p['read_offset']
            reading_report={'progress_present':'progress' in recent,'source_progress':recent.get('progress'),
                'source_status':recent.get('readingStatus'),'source_last_read':recent.get('lastReadTime'),
                'source_time_known':bool(reading_positions.source_time(recent)),'position_evidence':evidence,
                'local_position_preserved':bool(local_position)}
            if not local_position:
                status = p['status'] if p['status'] != 'unread' else {'UNREAD':'unread','READING':'reading','READ':'done'}.get(recent.get('readingStatus'),'unread')
                pn,offset = reading_positions.approximate_position(progress,p['pages'],pdf) if progress is not None and p['pages']>0 else (1,0)
                known=int(progress is not None and p['pages']>0)
                last=reading_positions.source_time(recent)
                if progress is not None or last or status != p['status']:
                    c.execute('UPDATE papers SET status=?,page=?,read_offset=?,reading_progress=?,last_read_at=?,read_position_known=?,read_position_evidence=? WHERE id=?',
                        (status,pn,offset,progress if progress is not None else 0,last,known,evidence,pid))
                    reading_report.update(page=pn,read_offset=offset,position_known=bool(known))
                    report['reading_mapped'] += 1
                else:
                    reading_report['no_new_reading_evidence']=True
                    report['reading_preserved'] += 1
            else:
                report['reading_preserved'] += 1
            c.execute('INSERT INTO readpaper_migrations VALUES(?,?,?)', (sid, pid, json.dumps({'issues': issues, 'entries': len(seen),'reading':reading_report}, ensure_ascii=False)))
            report['sources'] += 1
            report['issues'].extend(issues)
        finally:
            if pdf is not None:
                pdf.close()
    return report
