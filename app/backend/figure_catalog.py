"""Local raster/vector/table catalog with durable manual corrections."""
import copy
import csv
import hashlib
import io
import json
import math
import re
import threading
import time
import uuid

import pymupdf as fitz
from fastapi import HTTPException
from fastapi.responses import Response
from backend.pdf_coordinates import extracted_bounds, extracted_rect, normalized_rect

C = {}
_CACHE = {}
_LOCK = threading.RLock()
CAPTION = re.compile(r'^\s*(?:Fig(?:ure)?\.?|Table|图|表)\s*[\dIVX]+', re.I)


def migrate(c):
    c.execute('''CREATE TABLE IF NOT EXISTS figure_regions(
      id TEXT PRIMARY KEY, paper_id TEXT NOT NULL, page INTEGER NOT NULL,
      rect TEXT NOT NULL, caption TEXT DEFAULT '', kind TEXT DEFAULT 'image',
      source TEXT DEFAULT 'manual', cells TEXT DEFAULT '[]', hidden INTEGER DEFAULT 0,
      created REAL, updated REAL,
      FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE)''')


def _ratio(a, b):
    area = min(a.width*a.height, b.width*b.height)
    intersection = a & b
    return intersection.width*intersection.height / area if area > 0 else 0


def _caption(page, rect, table=False):
    choices = []
    for b in page.get_text('blocks'):
        text = str(b[4]).strip()
        if not CAPTION.match(text):
            continue
        is_table = bool(re.match(r'^\s*(?:Table|表)', text, re.I))
        if table != is_table:
            continue
        box = fitz.Rect(b[:4])
        overlap = max(0, min(box.x1, rect.x1) - max(box.x0, rect.x0))
        distance = max(box.y0-rect.y1, rect.y0-box.y1, 0)
        if distance < 100 and overlap > min(rect.width, box.width) * .2:
            choices.append((distance, text[:1800]))
    return min(choices)[1] if choices else ''


def _cells(table):
    values = table.extract()
    if len(values) > 500 or any(len(row) > 60 for row in values):
        return []
    rows = [[str(v or '').strip() for v in row] for row in values]
    if sum(len(v) for row in rows for v in row) > 400000:
        return []
    return rows


def _ruled_tables(page, clip=None):
    """Three-line tables: require matching rules and a nearby table caption (or user clip)."""
    rules = []
    for path in page.get_drawings():
        for item in path['items']:
            if item[0] == 'l':
                a, b = item[1:3]
                if abs(a.y-b.y) < 1.5 and abs(a.x-b.x) > 60:
                    rules.append((min(a.x,b.x), max(a.x,b.x), (a.y+b.y)/2))
    rules = sorted(set(rules), key=lambda v:v[2])
    captions = [fitz.Rect(b[:4]) for b in page.get_text('blocks')
                if re.match(r'^\s*(?:Table|表)\s*[\dIVX]+', str(b[4]), re.I)]
    starts = []
    if clip is not None:
        starts = [r for r in rules if r[0]>=clip.x0-2 and r[1]<=clip.x1+2 and clip.y0-2<=r[2]<=clip.y1+2]
        starts = starts[:1]
    else:
        for caption in captions:
            near = [r for r in rules if 0<=r[2]-caption.y1<85 and r[0]-12<=caption.x0<=r[1]]
            if near:
                starts.append(near[0])
    result = []
    for start in starts:
        limit = clip.y1+2 if clip is not None else min([c.y0 for c in captions if c.y0>start[2]]+[start[2]+420])
        matching = [r for r in rules if abs(r[0]-start[0])<5 and abs(r[1]-start[1])<5 and start[2]<=r[2]<limit]
        if len(matching)<3:
            continue
        bottom = matching[-1][2]
        region = fitz.Rect(start[0]-2, start[2]-2, start[1]+2, bottom+2) & page.rect
        try:
            # Text separators are used only inside the ruled/caption-bounded area.
            tables = page.find_tables(clip=region, vertical_strategy='text', horizontal_strategy='text').tables
            if len(tables)!=1:
                continue
            cells = [row for row in _cells(tables[0]) if any(row)]
            if len(cells)>=3 and 2<=max(map(len,cells),default=0)<=30:
                result.append((region,cells,'ruled'))
        except (ValueError,RuntimeError,IndexError,TypeError):
            continue
    return result


def _tables(page, clip=None):
    # find_tables auto-derotates some versions internally. Analyze a temporary
    # unrotated view explicitly so its boxes and text stay in extraction space.
    rotation = page.rotation
    if rotation:
        page.set_rotation(0)
    try:
        return _unrotated_tables(page, clip)
    finally:
        if rotation:
            page.set_rotation(rotation)


def _unrotated_tables(page, clip=None):
    # Grid detection is intentionally conservative: text columns alone can be prose.
    try:
        finder = page.find_tables(clip=clip, strategy='lines_strict')
        result = []
        for table in finder.tables:
            if table.row_count < 2 or table.col_count < 2:
                continue
            cells = _cells(table)
            if sum(bool(v) for row in cells for v in row) < 2:
                continue
            result.append((fitz.Rect(table.bbox), cells, 'grid'))
        for region, cells, source in _ruled_tables(page, clip):
            if not any(_ratio(region, existing[0])>.7 for existing in result):
                result.append((region,cells,source))
        return result
    except (ValueError, RuntimeError, IndexError, TypeError):
        return []


def _item(pid, number, page, rect, kind, source, cells=None):
    rect = rect & extracted_bounds(page)
    norm = [round(value, 6) for value in normalized_rect(page, rect)]
    key = json.dumps([pid, number, kind, norm], separators=(',', ':'))
    return {'id': 'auto_' + hashlib.sha256(key.encode()).hexdigest()[:24], 'page': number,
            'rect': norm, 'kind': kind, 'source': source, 'cells': cells or [],
            'caption': _caption(page, rect, kind == 'table'), 'manual': False, 'corrected': False}


def automatic_figures(pid):
    paper = C['paper'](pid)
    key = (pid, paper['sha256'])
    with _LOCK:
        if key in _CACHE:
            return copy.deepcopy(_CACHE[key])
        result = []
        with C['pdf'](pid) as doc:
            for number, page in enumerate(doc, 1):
                tables = _tables(page)
                page_items = [_item(pid, number, page, rect, 'table', source, cells) for rect, cells, source in tables]
                candidates = []
                for image in page.get_image_info():
                    rect = fitz.Rect(image['bbox']) & extracted_bounds(page)
                    if rect.width >= 60 and rect.height >= 40:
                        candidates.append((rect, 'raster'))
                drawings = page.get_drawings()
                if drawings:
                    for rect in page.cluster_drawings(clip=extracted_bounds(page), drawings=drawings, x_tolerance=10, y_tolerance=10):
                        rect = rect & extracted_bounds(page)
                        # Exclude short rules and page frames; keep vector diagrams without raster images.
                        if rect.width >= 50 and rect.height >= 35 and rect.width*rect.height < page.rect.width*page.rect.height*.85:
                            candidates.append((rect, 'vector'))
                accepted = []
                for rect, source in sorted(candidates, key=lambda x: x[0].width*x[0].height, reverse=True):
                    if any(_ratio(rect, tr) > .65 for tr, _, _ in tables):
                        continue
                    if any(_ratio(rect, previous) > .85 for previous in accepted):
                        continue
                    accepted.append(rect)
                    caption = _caption(page,rect)
                    # Reunite adjacent panels that share a figure caption.
                    joined = False
                    if caption:
                        for index, old in enumerate(page_items):
                            if old['kind']!='image' or old['caption']!=caption:
                                continue
                            x,y,w,h = old['rect']
                            prior = extracted_rect(page, fitz.Rect(x*page.rect.width,y*page.rect.height,(x+w)*page.rect.width,(y+h)*page.rect.height))
                            dx=max(rect.x0-prior.x1,prior.x0-rect.x1,0)
                            dy=max(rect.y0-prior.y1,prior.y0-rect.y1,0)
                            if dx<=36 and dy<=36:
                                page_items[index]=_item(pid,number,page,rect|prior,'image',source if source==old['source'] else 'mixed')
                                joined=True
                                break
                    if not joined:
                        page_items.append(_item(pid, number, page, rect, 'image', source))
                result.extend(sorted(page_items, key=lambda v: (v['rect'][1], v['rect'][0])))
        if len(_CACHE) >= 16:
            _CACHE.pop(next(iter(_CACHE)))
        _CACHE[key] = copy.deepcopy(result)
        return result


def get_figures(pid, include_hidden=False):
    result = automatic_figures(pid)
    with C['connect']() as c:
        stored = {r['id']: dict(r) for r in c.execute('SELECT * FROM figure_regions WHERE paper_id=?', (pid,))}
    automatic_ids = {v['id'] for v in result}
    for item in result:
        if item['id'] in stored:
            row = stored[item['id']]
            item.update({k: row[k] for k in ('page', 'caption', 'kind', 'source', 'hidden')})
            item.update(rect=json.loads(row['rect']), cells=json.loads(row['cells']), corrected=True)
    for fid, row in stored.items():
        if fid not in automatic_ids and row['source'] == 'manual':
            result.append({'id': fid, 'page': row['page'], 'rect': json.loads(row['rect']),
                           'caption': row['caption'], 'kind': row['kind'], 'source': row['source'],
                           'cells': json.loads(row['cells']), 'hidden': row['hidden'], 'manual': True,
                           'corrected': False})
    return sorted((v for v in result if include_hidden or not v.get('hidden')), key=lambda v: (v['page'], v['rect'][1], v['rect'][0]))


def _region(body, paper):
    page = body.get('page')
    if type(page) is not int or not 1 <= page <= paper['pages']:
        raise HTTPException(400, '图表页码无效')
    rect = body.get('rect')
    if not isinstance(rect, list) or len(rect) != 4 or any(type(v) not in (int, float) or not math.isfinite(v) for v in rect):
        raise HTTPException(400, '图表范围无效')
    x, y, w, h = rect
    if x < 0 or y < 0 or w <= 0 or h <= 0 or x+w > 1.000001 or y+h > 1.000001:
        raise HTTPException(400, '图表范围必须位于 PDF 页面内')
    kind = body.get('kind', 'image')
    if kind not in {'image', 'table'}:
        raise HTTPException(400, '请选择图片或表格')
    return page, rect, kind, str(body.get('caption', '')).strip()[:1800]


def _save(pid, body):
    paper = C['paper'](pid)
    page, rect, kind, caption = _region(body, paper)
    fid = body.get('id')
    if fid:
        known = next((v for v in get_figures(pid) if v['id'] == fid), None)
        if not known:
            raise HTTPException(404, '图表不存在或已隐藏')
        source = known['source']
    else:
        fid, source = 'manual_' + uuid.uuid4().hex, 'manual'
    cells = []
    if kind == 'table':
        with _LOCK, C['pdf'](pid) as doc:
            p = doc[page-1]
            clip = fitz.Rect(rect[0]*p.rect.width, rect[1]*p.rect.height,
                             (rect[0]+rect[2])*p.rect.width, (rect[1]+rect[3])*p.rect.height)
            clip = extracted_rect(p, clip)
            candidates = _tables(p, clip)
            if len(candidates) == 1:
                cells = candidates[0][1]
    now = time.time()
    with C['LOCK'], C['connect']() as c:
        c.execute('''INSERT INTO figure_regions(id,paper_id,page,rect,caption,kind,source,cells,hidden,created,updated)
          VALUES(?,?,?,?,?,?,?,?,0,?,?) ON CONFLICT(id) DO UPDATE SET page=excluded.page,rect=excluded.rect,
          caption=excluded.caption,kind=excluded.kind,cells=excluded.cells,hidden=0,updated=excluded.updated''',
          (fid, pid, page, json.dumps(rect), caption, kind, source, json.dumps(cells, ensure_ascii=False), now, now))
    return next(v for v in get_figures(pid) if v['id'] == fid)


def _spreadsheet_value(value):
    # Spreadsheet programs may execute a cell starting with a formula marker.
    return "'"+value if value.lstrip().startswith(('=', '+', '-', '@')) else value


def install(app, context):
    C.update(context)

    @app.post('/api/papers/{pid}/figures')
    def save_figure(pid: str, body: dict):
        return _save(pid, body)

    @app.get('/api/papers/{pid}/figures/hidden')
    def hidden_figures(pid: str):
        C['paper'](pid)
        items = [item for item in get_figures(pid, include_hidden=True) if item.get('hidden')]
        return {'count': len(items), 'items': items}

    @app.post('/api/papers/{pid}/figures/restore')
    def restore_figures(pid: str, body: dict):
        C['paper'](pid)
        ids = body.get('ids')
        if not isinstance(ids, list) or not ids or any(not isinstance(fid, str) for fid in ids) or len(set(ids)) != len(ids):
            raise HTTPException(400, '请选择要恢复的图表')
        with C['LOCK'], C['connect']() as c:
            hidden = {row['id'] for row in c.execute('SELECT id FROM figure_regions WHERE paper_id=? AND hidden=1', (pid,))}
            if any(fid not in hidden for fid in ids):
                raise HTTPException(409, '隐藏图表已变化，请刷新列表后重试')
            c.executemany('UPDATE figure_regions SET hidden=0 WHERE paper_id=? AND id=?', [(pid, fid) for fid in ids])
        return {'ok': True}

    @app.delete('/api/papers/{pid}/figures/{fid}')
    def remove_figure(pid: str, fid: str):
        figure = next((v for v in get_figures(pid) if v['id'] == fid), None)
        if not figure:
            raise HTTPException(404, '图表不存在')
        if figure['manual']:
            with C['LOCK'], C['connect']() as c:
                c.execute('DELETE FROM figure_regions WHERE paper_id=? AND id=?', (pid, fid))
        else:
            _save(pid, figure)
            with C['LOCK'], C['connect']() as c:
                c.execute('UPDATE figure_regions SET hidden=1 WHERE paper_id=? AND id=?', (pid, fid))
        return {'ok': True}

    @app.get('/api/papers/{pid}/figures/{fid}/table.csv')
    def table_csv(pid: str, fid: str):
        figure = next((v for v in get_figures(pid) if v['id'] == fid), None)
        if not figure or not figure['cells']:
            raise HTTPException(404, '没有可导出的表格单元格，请先核对或框选表格范围')
        out = io.StringIO(newline='')
        writer = csv.writer(out)
        writer.writerows([_spreadsheet_value(v) for v in row] for row in figure['cells'])
        return Response('\ufeff'+out.getvalue(), media_type='text/csv; charset=utf-8',
                        headers={'Content-Disposition': 'attachment; filename="table-page-%d.csv"' % figure['page']})
