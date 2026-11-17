"""Durable reader interactions. No external services are used by these routes."""
import json
import math
import re
import time
import uuid
from urllib.parse import quote

import pymupdf as fitz
from fastapi import File, HTTPException, UploadFile
from fastapi.responses import Response
from backend.pdf_coordinates import display_matrix, extracted_rect

C = {}
COLORS = {'yellow': '#facc15', 'blue': '#60a5fa', 'pink': '#f472b6', 'purple': '#a78bfa', 'orange': '#fb923c'}
KINDS = {'summary', 'excerpt', 'vocabulary', 'highlight', 'screenshot', 'drawing', 'text'}


def migrate(c):
    additions = {'papers': {'remarks': "TEXT DEFAULT ''", 'importance': 'INTEGER DEFAULT 0', 'impact_factor': "TEXT DEFAULT ''", 'quartile': "TEXT DEFAULT ''", 'metric_year': "TEXT DEFAULT ''", 'read_offset': 'REAL DEFAULT 0', 'version_group': "TEXT DEFAULT ''"},
                 'notes': {'segments': "TEXT DEFAULT '[]'", 'geometry': "TEXT DEFAULT '{}'", 'sort_order': 'REAL DEFAULT 0'}}
    for table, fields in additions.items():
        existing = {r[1] for r in c.execute('PRAGMA table_info(' + table + ')')}
        for field, sql in fields.items():
            if field not in existing:
                c.execute('ALTER TABLE ' + table + ' ADD COLUMN ' + field + ' ' + sql)
    c.executescript('''
      CREATE TABLE IF NOT EXISTS note_history(seq INTEGER PRIMARY KEY AUTOINCREMENT, paper_id TEXT NOT NULL,
        before_json TEXT, after_json TEXT, undone INTEGER DEFAULT 0,
        FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE);
      CREATE TABLE IF NOT EXISTS translations(id TEXT PRIMARY KEY, paper_id TEXT NOT NULL, page INTEGER,
        original TEXT, translated TEXT, provider TEXT, batch TEXT, created REAL,
        FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE);
      CREATE TABLE IF NOT EXISTS attachments(id TEXT PRIMARY KEY, paper_id TEXT NOT NULL, name TEXT, size INTEGER,
        content BLOB, created REAL, FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE);
      CREATE TABLE IF NOT EXISTS reading_activity(paper_id TEXT, day TEXT, seconds REAL DEFAULT 0,
        PRIMARY KEY(paper_id,day), FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE);
    ''')


def rects(value):
    if not isinstance(value, list) or len(value) > 4000:
        raise HTTPException(400, '标注坐标格式无效')
    for r in value:
        if not isinstance(r, list) or len(r) != 4 or any(type(v) not in (int, float) or not math.isfinite(v) for v in r) or min(r) < 0 or r[0]+r[2] > 1.01 or r[1]+r[3] > 1.01:
            raise HTTPException(400, '标注坐标无效')
    return value


def segments(value, p):
    if not isinstance(value, list) or len(value) > 100:
        raise HTTPException(400, '选区片段格式无效')
    result = []
    for v in value:
        if not isinstance(v, dict) or type(v.get('page')) != int or not 1 <= v['page'] <= max(1, p['pages']):
            raise HTTPException(400, '选区来源页码无效')
        result.append({'page': v['page'], 'quote': str(v.get('quote', ''))[:40000], 'rects': rects(v.get('rects', []))})
    return result


def geometry(value, kind):
    if not isinstance(value, dict):
        raise HTTPException(400, '绘图格式无效')
    if kind not in {'drawing', 'text'}:
        return {}
    shape = value.get('type')
    if shape not in {'rect', 'ellipse', 'line', 'arrow', 'pen', 'text'}:
        raise HTTPException(400, '绘图类型无效')
    points = value.get('points', [])
    if not isinstance(points, list) or not 1 <= len(points) <= 3000:
        raise HTTPException(400, '绘图点数无效')
    for point in points:
        if not isinstance(point, list) or len(point) != 2 or any(type(v) not in (int, float) or not math.isfinite(v) or not 0 <= v <= 1 for v in point):
            raise HTTPException(400, '绘图坐标无效')
    if shape != 'text' and len(points) < 2:
        raise HTTPException(400, '至少需要两个绘图点')
    return {'type': shape, 'points': points}


def record(c, pid, before, after):
    c.execute('DELETE FROM note_history WHERE paper_id=? AND undone=1', (pid,))
    c.execute('INSERT INTO note_history(paper_id,before_json,after_json) VALUES(?,?,?)', (pid, json.dumps(before), json.dumps(after)))
    c.execute('DELETE FROM note_history WHERE paper_id=? AND seq NOT IN (SELECT seq FROM note_history WHERE paper_id=? ORDER BY seq DESC LIMIT 60)', (pid, pid))


def snapshot(c, ids):
    return [dict(r) for nid in ids for r in c.execute('SELECT * FROM notes WHERE id=?', (nid,))]


def note_content(value):
    value = str(value)
    if len(value) > 2200000:
        raise HTTPException(413, '笔记内容过大，请减少插图或分成多条笔记（最多 220 万字符）')
    return value


def create_note(body):
    p = C['paper'](str(body.get('paper_id', '')))
    page = body.get('page', 1)
    if type(page) != int or not 1 <= page <= max(1, p['pages']):
        raise HTTPException(400, '笔记页码无效')
    kind = body.get('kind', 'excerpt')
    if kind not in KINDS:
        raise HTTPException(400, '笔记类型无效')
    color = body.get('color', 'yellow')
    if color not in COLORS:
        raise HTTPException(400, '标注颜色无效')
    values = {'id': uuid.uuid4().hex, 'paper_id': p['id'], 'page': page, 'kind': kind,
              'content': note_content(body.get('content', '')), 'quote': str(body.get('quote', ''))[:40000],
              'rects': json.dumps(rects(body.get('rects', []))), 'color': color,
              'segments': json.dumps(segments(body.get('segments', []), p)),
              'geometry': json.dumps(geometry(body.get('geometry', {}), kind)),
              'created': time.time(), 'updated': time.time(), 'sort_order': time.time()}
    values['tags'] = json.dumps(tags(body.get('tags', []), values['content']), ensure_ascii=False)
    with C['LOCK'], C['connect']() as c:
        c.execute('INSERT INTO notes(' + ','.join(values) + ') VALUES(' + ','.join('?' for _ in values) + ')', list(values.values()))
        record(c, p['id'], [], snapshot(c, [values['id']]))
    return {'id': values['id']}


def tags(value, content=''):
    if not isinstance(value, list) or not all(isinstance(t, str) for t in value):
        raise HTTPException(400, '标签格式无效')
    return list(dict.fromkeys([t.strip().lstrip('#')[:60] for t in value if t.strip()] + re.findall(r'(?:^|\s)#([^\s#.,，。:：;；!?！？/<>]{1,60})', content)))[:30]


def update_note(nid, body):
    with C['LOCK'], C['connect']() as c:
        before = snapshot(c, [nid])
        if not before:
            raise HTTPException(404, '笔记不存在')
        n = before[0]
        values = {}
        if 'content' in body:
            values['content'] = note_content(body['content'])
        if 'tags' in body or 'content' in body:
            values['tags'] = json.dumps(tags(body.get('tags', json.loads(n['tags'])), values.get('content', n['content'])), ensure_ascii=False)
        if 'color' in body:
            if body['color'] not in COLORS:
                raise HTTPException(400, '标注颜色无效')
            values['color'] = body['color']
        if 'page' in body:
            if n['quote'] or json.loads(n['rects']) or json.loads(n['segments']) or json.loads(n['geometry']):
                raise HTTPException(400, '锚定原文的笔记不能移动到其他页')
            p = C['paper'](n['paper_id'])
            if type(body['page']) != int or not 1 <= body['page'] <= max(1, p['pages']):
                raise HTTPException(400, '页码无效')
            values['page'] = body['page']
        values['updated'] = time.time()
        c.execute('UPDATE notes SET ' + ','.join(k + '=?' for k in values) + ' WHERE id=?', list(values.values()) + [nid])
        record(c, n['paper_id'], before, snapshot(c, [nid]))
    return {'ok': True}


def delete_note(nid):
    with C['LOCK'], C['connect']() as c:
        before = snapshot(c, [nid])
        if not before:
            raise HTTPException(404, '笔记不存在')
        c.execute('DELETE FROM notes WHERE id=?', (nid,))
        record(c, before[0]['paper_id'], before, [])
    return {'ok': True}


def annotate(doc, n):
    color = tuple(int(COLORS.get(n['color'], '#facc15')[i:i+2], 16)/255 for i in (1, 3, 5))
    g = n.get('geometry', {})
    if g:
        page = doc[n['page']-1]
        view_points = [fitz.Point(x*page.rect.width, y*page.rect.height) for x, y in g['points']]
        inverse = ~display_matrix(page)
        points = [point * inverse for point in view_points]
        a, b = points[0], points[-1]
        box = fitz.Rect(min(a.x,b.x), min(a.y,b.y), max(a.x,b.x)+.1, max(a.y,b.y)+.1)
        if g['type'] == 'text':
            anchor = view_points[0]
            box = extracted_rect(page, fitz.Rect(anchor.x, anchor.y, min(page.rect.width, anchor.x+250), min(page.rect.height, anchor.y+80)))
            # Counter-rotate the text appearance so notes stay horizontal to the reader.
            annot = page.add_freetext_annot(box, n['content'], fontsize=12, fontname='china-s', text_color=color, rotate=page.rotation)
        elif g['type'] == 'pen':
            annot = page.add_ink_annot([[(p.x,p.y) for p in points]])
        elif g['type'] in {'line', 'arrow'}:
            annot = page.add_line_annot(a, b)
            if g['type'] == 'arrow':
                annot.set_line_ends(0, fitz.PDF_ANNOT_LE_CLOSED_ARROW)
        else:
            annot = page.add_circle_annot(box) if g['type'] == 'ellipse' else page.add_rect_annot(box)
        if g['type'] != 'text':
            annot.set_colors(stroke=color)
            annot.set_border(width=2)
        annot.set_info(content=n['content'])
        annot.update()
        return
    pieces = n.get('segments') or [{'page': n['page'], 'rects': n['rects']}]
    for piece in pieces:
        page = doc[piece['page']-1]
        for r in piece['rects']:
            rect = fitz.Rect(r[0]*page.rect.width, r[1]*page.rect.height, (r[0]+r[2])*page.rect.width, (r[1]+r[3])*page.rect.height)
            rect = extracted_rect(page, rect)
            annot = page.add_rect_annot(rect) if n['kind'] == 'screenshot' else page.add_highlight_annot(rect)
            annot.set_colors(stroke=color)
            annot.set_info(content=n['content'] or n['quote'])
            annot.update()
    if not any(s['rects'] for s in pieces) and n['content']:
        annot = doc[n['page']-1].add_text_annot((30, 30), n['content'])
        annot.update()


def save_translation(pid, page, original, translated, provider, batch):
    with C['connect']() as c:
        c.execute('INSERT INTO translations VALUES(?,?,?,?,?,?,?,?)', (uuid.uuid4().hex, pid, page, original, translated, provider, batch, time.time()))


def install(app, context):
    C.update(context)

    @app.get('/api/papers/{pid}/history')
    def history(pid: str):
        C['paper'](pid)
        with C['connect']() as c:
            return {'undo': c.execute('SELECT count(*) FROM note_history WHERE paper_id=? AND undone=0', (pid,)).fetchone()[0], 'redo': c.execute('SELECT count(*) FROM note_history WHERE paper_id=? AND undone=1', (pid,)).fetchone()[0]}

    @app.post('/api/papers/{pid}/history/{action}')
    def replay(pid: str, action: str):
        if action not in {'undo', 'redo'}:
            raise HTTPException(400, '操作无效')
        with C['LOCK'], C['connect']() as c:
            h = c.execute('SELECT * FROM note_history WHERE paper_id=? AND undone=? ORDER BY seq ' + ('DESC' if action == 'undo' else 'ASC') + ' LIMIT 1', (pid, int(action == 'redo'))).fetchone()
            if not h:
                raise HTTPException(409, '没有可' + ('撤销' if action == 'undo' else '重做') + '的操作')
            before, after = json.loads(h['before_json']), json.loads(h['after_json'])
            for nid in {n['id'] for n in before + after}:
                c.execute('DELETE FROM notes WHERE id=? AND paper_id=?', (nid, pid))
            for n in before if action == 'undo' else after:
                c.execute('INSERT INTO notes(' + ','.join(n) + ') VALUES(' + ','.join('?' for _ in n) + ')', list(n.values()))
            c.execute('UPDATE note_history SET undone=? WHERE seq=?', (int(action == 'undo'), h['seq']))
        return history(pid)

    @app.post('/api/papers/{pid}/reorder')
    def reorder(pid: str, body: dict):
        ids = body.get('ids', [])
        if not isinstance(ids, list) or not ids or len(ids) != len(set(ids)):
            raise HTTPException(400, '排序列表无效')
        with C['LOCK'], C['connect']() as c:
            before = snapshot(c, ids)
            if len(before) != len(ids) or any(n['paper_id'] != pid for n in before) or len({n['page'] for n in before}) != 1:
                raise HTTPException(400, '只能在同一文献的同一页内调整顺序；自由笔记请先修改页码')
            for order, nid in enumerate(ids):
                c.execute('UPDATE notes SET sort_order=? WHERE id=?', (order+1, nid))
            record(c, pid, before, snapshot(c, ids))
        return {'ok': True}

    @app.get('/api/papers/{pid}/translations')
    def translations(pid: str):
        C['paper'](pid)
        with C['connect']() as c:
            return [dict(r) for r in c.execute('SELECT * FROM translations WHERE paper_id=? ORDER BY created', (pid,))]

    @app.get('/api/papers/{pid}/attachments')
    def attachments(pid: str):
        C['paper'](pid)
        with C['connect']() as c:
            return [dict(r) for r in c.execute('SELECT id,name,size,created FROM attachments WHERE paper_id=? ORDER BY created', (pid,))]

    @app.post('/api/papers/{pid}/attachments')
    async def attach(pid: str, file: UploadFile = File(...)):
        C['paper'](pid)
        content = await file.read(30*1024*1024+1)
        if not content or len(content) > 30*1024*1024:
            raise HTTPException(400, '附件需为 1 字节至 30 MB')
        aid = uuid.uuid4().hex
        name = (file.filename or 'attachment').replace('\\', '/').split('/')[-1][:200]
        with C['connect']() as c:
            c.execute('INSERT INTO attachments VALUES(?,?,?,?,?,?)', (aid, pid, name, len(content), content, time.time()))
        return {'id': aid}

    @app.get('/api/attachments/{aid}')
    def attachment(aid: str):
        with C['connect']() as c:
            row = c.execute('SELECT * FROM attachments WHERE id=?', (aid,)).fetchone()
        if not row:
            raise HTTPException(404, '附件不存在')
        return Response(bytes(row['content']), media_type='application/octet-stream', headers={'Content-Disposition': "attachment; filename*=UTF-8''" + quote(row['name'], safe='')})

    @app.delete('/api/attachments/{aid}')
    def delete_attachment(aid: str):
        with C['connect']() as c:
            c.execute('DELETE FROM attachments WHERE id=?', (aid,))
        return {'ok': True}

    @app.patch('/api/folders/{fid}')
    def folder_update(fid: str, body: dict):
        with C['LOCK'], C['connect']() as c:
            row = c.execute('SELECT * FROM folders WHERE id=?', (fid,)).fetchone()
            if not row:
                raise HTTPException(404, '文件夹不存在')
            name, parent = str(body.get('name', row['name'])).strip()[:80], body.get('parent_id', row['parent_id']) or None
            if not name:
                raise HTTPException(400, '请输入文件夹名称')
            cursor, visited = parent, {fid}
            while cursor:
                if cursor in visited:
                    raise HTTPException(400, '不能移动到自身或子文件夹中')
                visited.add(cursor)
                ancestor = c.execute('SELECT parent_id FROM folders WHERE id=?', (cursor,)).fetchone()
                if not ancestor:
                    raise HTTPException(400, '父文件夹不存在')
                cursor = ancestor['parent_id']
            c.execute('UPDATE folders SET name=?,parent_id=? WHERE id=?', (name, parent, fid))
        return {'ok': True}

    @app.post('/api/papers/bulk-update')
    def bulk(body: dict):
        ids = body.get('ids', [])
        if not isinstance(ids, list) or len(ids) > 1000 or not ids or not all(isinstance(i, str) for i in ids):
            raise HTTPException(400, '请选择文献')
        ids = list(dict.fromkeys(ids))
        values = body.get('values', {})
        if set(values) - {'status', 'folder_id', 'add_tags'}:
            raise HTTPException(400, '不支持此批量操作')
        with C['LOCK'], C['connect']() as c:
            papers = [C['paper'](pid) for pid in ids]
            if 'status' in values and values['status'] not in {'unread', 'reading', 'done'}:
                raise HTTPException(400, '阅读状态无效')
            if values.get('folder_id') and not c.execute('SELECT id FROM folders WHERE id=?', (values['folder_id'],)).fetchone():
                raise HTTPException(400, '文件夹不存在')
            added = tags(values.get('add_tags', []))
            for p in papers:
                fields = {k:v for k,v in values.items() if k != 'add_tags'}
                if 'add_tags' in values:
                    fields['tags'] = json.dumps(tags(json.loads(p['tags']) + added), ensure_ascii=False)
                fields['updated'] = time.time()
                c.execute('UPDATE papers SET ' + ','.join(k+'=?' for k in fields) + ' WHERE id=?', list(fields.values())+[p['id']])
        return {'updated': len(ids)}

    @app.get('/api/papers/{pid}/versions')
    def versions(pid: str):
        p = C['paper'](pid)
        with C['connect']() as c:
            return [C['unpack'](r) for r in c.execute('SELECT * FROM papers WHERE id=? OR (version_group!=\'\' AND version_group=?) ORDER BY created', (pid, p['version_group']))]

    @app.post('/api/papers/{pid}/versions')
    def link_version(pid: str, body: dict):
        p, other = C['paper'](pid), C['paper'](str(body.get('other_id', '')))
        if p['id'] == other['id']:
            raise HTTPException(400, '请选择另一份 PDF')
        if not p['filename'] or not other['filename']:
            raise HTTPException(400, '两个版本都需要 PDF 文件')
        group = p['version_group'] or p['id']
        with C['LOCK'], C['connect']() as c:
            if other['version_group']:
                c.execute('UPDATE papers SET version_group=? WHERE version_group=?', (group, other['version_group']))
            c.execute('UPDATE papers SET version_group=? WHERE id IN (?,?)', (group, pid, other['id']))
        return versions(pid)

    @app.post('/api/papers/{pid}/activity')
    def activity(pid: str, body: dict):
        C['paper'](pid)
        seconds = body.get('seconds', 0)
        if type(seconds) not in (int, float) or not math.isfinite(seconds) or not 0 <= seconds <= 30:
            raise HTTPException(400, '阅读时间无效')
        with C['connect']() as c:
            c.execute('INSERT INTO reading_activity VALUES(?,?,?) ON CONFLICT(paper_id,day) DO UPDATE SET seconds=seconds+excluded.seconds', (pid, time.strftime('%Y-%m-%d'), seconds))
        return {'ok': True}

    @app.get('/api/statistics')
    def statistics():
        with C['connect']() as c:
            return {'days': [dict(r) for r in c.execute('SELECT day,sum(seconds) seconds,count(DISTINCT paper_id) papers FROM reading_activity GROUP BY day ORDER BY day DESC LIMIT 30')], 'seconds': c.execute('SELECT coalesce(sum(seconds),0) FROM reading_activity').fetchone()[0]}

    @app.get('/api/papers/{pid}/citation')
    def citation(pid: str, style: str = 'plain'):
        p = C['paper'](pid)
        if style == 'ris':
            lines = ['TY  - JOUR', 'TI  - '+p['title']]+['AU  - '+a.strip() for a in p['authors'].split(';') if a.strip()]+['PY  - '+p['year'], 'JO  - '+p['journal'], 'DO  - '+p['doi'], 'ER  - ']
            return Response('\n'.join(lines)+'\n', media_type='application/x-research-info-systems', headers={'Content-Disposition':'attachment; filename="reference.ris"'})
        return {'text': '. '.join(v for v in [p['authors'], '('+p['year']+')' if p['year'] else '', p['title'], p['journal'], 'https://doi.org/'+p['doi'] if p['doi'] else ''] if v)+'.', 'format': '简式引用（基于已保存元数据）'}
