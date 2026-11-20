"""Durable reader interactions. No external services are used by these routes."""
import json
import hashlib
import math
import re
import time
import uuid
import unicodedata
from urllib.parse import quote

import pymupdf as fitz
from fastapi import File, HTTPException, UploadFile
from fastapi.responses import Response
from backend.pdf_coordinates import display_matrix, extracted_rect
from backend import translation_history
from backend import paper_authors
from backend import paper_terms
from backend import library_folders
from backend import selection_text
from backend import reading_exports

C = {}
COLORS = {'yellow': '#facc15', 'blue': '#60a5fa', 'pink': '#f472b6', 'purple': '#a78bfa', 'orange': '#fb923c'}
KINDS = {'summary', 'excerpt', 'vocabulary', 'highlight', 'screenshot', 'drawing', 'text'}


def organized_note(kind, content, quote):
    if kind not in {'highlight', 'drawing', 'text'}:
        return True
    normalize = lambda value: ' '.join(unicodedata.normalize('NFKC', str(value or '')).split())
    thought = normalize(content)
    return kind == 'highlight' and bool(thought) and thought != normalize(quote)


def migrate(c):
    additions = {'papers': {'takeaway': "TEXT DEFAULT ''", 'last_read_at': 'REAL DEFAULT 0', 'reading_progress': 'REAL DEFAULT 0', 'remarks': "TEXT DEFAULT ''", 'importance': 'INTEGER DEFAULT 0', 'impact_factor': "TEXT DEFAULT ''", 'quartile': "TEXT DEFAULT ''", 'metric_year': "TEXT DEFAULT ''", 'read_offset': 'REAL DEFAULT 0', 'version_group': "TEXT DEFAULT ''"},
                 'notes': {'segments': "TEXT DEFAULT '[]'", 'geometry': "TEXT DEFAULT '{}'", 'sort_order': 'REAL DEFAULT 0'}}
    additions['papers'].update(read_position_known='INTEGER DEFAULT NULL',read_position_evidence="TEXT DEFAULT ''")
    for table, fields in additions.items():
        existing = {r[1] for r in c.execute('PRAGMA table_info(' + table + ')')}
        for field, sql in fields.items():
            if field not in existing:
                c.execute('ALTER TABLE ' + table + ' ADD COLUMN ' + field + ' ' + sql)
    c.executescript('''
      CREATE TABLE IF NOT EXISTS note_history(seq INTEGER PRIMARY KEY AUTOINCREMENT, paper_id TEXT NOT NULL,
        before_json TEXT, after_json TEXT, undone INTEGER DEFAULT 0,
        FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE);
      CREATE TABLE IF NOT EXISTS note_creation_receipts(token TEXT PRIMARY KEY, paper_id TEXT NOT NULL,
        note_id TEXT NOT NULL, payload_hash TEXT NOT NULL, created REAL NOT NULL,
        FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE);
      CREATE TABLE IF NOT EXISTS translations(id TEXT PRIMARY KEY, paper_id TEXT NOT NULL, page INTEGER,
        original TEXT, translated TEXT, provider TEXT, batch TEXT, created REAL,
        FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE);
      CREATE TABLE IF NOT EXISTS translation_batches(batch TEXT PRIMARY KEY, paper_id TEXT NOT NULL,
        partial INTEGER DEFAULT 0, completed INTEGER DEFAULT 1, total INTEGER DEFAULT 1,
        FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE);
      CREATE TABLE IF NOT EXISTS translation_task_notes(task_token TEXT PRIMARY KEY, paper_id TEXT NOT NULL,
        note_id TEXT NOT NULL UNIQUE, provider TEXT DEFAULT '', target TEXT DEFAULT '', model TEXT DEFAULT '', created REAL,
        FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE);
      CREATE TABLE IF NOT EXISTS translation_task_note_members(task_token TEXT PRIMARY KEY, paper_id TEXT NOT NULL,
        note_id TEXT NOT NULL, FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE);
      CREATE TABLE IF NOT EXISTS translation_history_upgrades(version TEXT PRIMARY KEY, report TEXT NOT NULL, created REAL);
      CREATE TABLE IF NOT EXISTS attachments(id TEXT PRIMARY KEY, paper_id TEXT NOT NULL, name TEXT, size INTEGER,
        content BLOB, created REAL, FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE);
      CREATE TABLE IF NOT EXISTS reading_activity(paper_id TEXT, day TEXT, seconds REAL DEFAULT 0,
        PRIMARY KEY(paper_id,day), FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE);
    ''')
    existing = {r[1] for r in c.execute('PRAGMA table_info(translation_batches)')}
    for field, sql in {'provider': "TEXT DEFAULT ''", 'target': "TEXT DEFAULT ''", 'model': "TEXT DEFAULT ''",
                       'source_quote': "TEXT DEFAULT ''", 'source_page': 'INTEGER DEFAULT 0', 'mode': "TEXT DEFAULT ''",
                       'source_segments': "TEXT DEFAULT '[]'", 'source_pages': "TEXT DEFAULT '[]'",
                       'skipped_pages': "TEXT DEFAULT '[]'",
                       'completeness_known': 'INTEGER DEFAULT 0', 'classification_basis': "TEXT DEFAULT 'unconfirmed'"}.items():
        if field not in existing:
            c.execute('ALTER TABLE translation_batches ADD COLUMN ' + field + ' ' + sql)
    # Preserve the existing selection-chain identity (result_id=''), while
    # letting separate displayed rows in a page/full task save independently.
    for table in ('translation_task_notes', 'translation_task_note_members'):
        columns = {r[1] for r in c.execute('PRAGMA table_info(' + table + ')')}
        if 'result_id' not in columns:
            c.execute('ALTER TABLE ' + table + ' RENAME TO ' + table + '_previous')
            if table == 'translation_task_notes':
                c.execute('''CREATE TABLE translation_task_notes(task_token TEXT NOT NULL,paper_id TEXT NOT NULL,
                    note_id TEXT NOT NULL UNIQUE,provider TEXT DEFAULT '',target TEXT DEFAULT '',model TEXT DEFAULT '',created REAL,
                    result_id TEXT NOT NULL DEFAULT '',PRIMARY KEY(task_token,result_id),
                    FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE)''')
                c.execute('INSERT INTO translation_task_notes SELECT *,\'\' FROM translation_task_notes_previous')
            else:
                c.execute('''CREATE TABLE translation_task_note_members(task_token TEXT NOT NULL,paper_id TEXT NOT NULL,
                    note_id TEXT NOT NULL,result_id TEXT NOT NULL DEFAULT '',PRIMARY KEY(task_token,result_id),
                    FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE)''')
                c.execute('INSERT INTO translation_task_note_members SELECT *,\'\' FROM translation_task_note_members_previous')
            c.execute('DROP TABLE ' + table + '_previous')
    c.execute('''INSERT OR IGNORE INTO translation_task_note_members(task_token,paper_id,note_id,result_id)
        SELECT task_token,paper_id,note_id,result_id FROM translation_task_notes''')


def completed_translation_chain(c, p, values, tokens):
    batches, completed = [], []
    for token in tokens:
        batch = c.execute('SELECT * FROM translation_batches WHERE batch=? AND paper_id=?', (token, p['id'])).fetchone()
        rows = c.execute('SELECT * FROM translations WHERE batch=? AND paper_id=? ORDER BY created,id', (token, p['id'])).fetchall()
        if not batch or not rows:
            raise HTTPException(400, '翻译任务尚未执行或不属于这篇论文')
        if batch['mode'] not in {'translate_selection', 'dictionary'} or not batch['source_quote'] or batch['source_page'] < 1:
            raise HTTPException(400, '这批译文没有可验证的选区来源，请重新准备选区翻译')
        batches.append(batch)
        # A truncated model row is incomplete. An API batch may contain fully
        # returned chunks before a later chunk failed; those can be used on retry.
        if batch['partial'] and batch['model']:
            continue
        if batch['total'] < 1 or batch['completed'] != len(rows) or len(rows) > batch['total']:
            raise HTTPException(409, '翻译任务仍在处理中，请完成后再保存摘录')
        completed.extend(rows)
    first = batches[0]
    if any((b['provider'], b['target'], b['model'], b['mode']) !=
           (first['provider'], first['target'], first['model'], first['mode']) for b in batches):
        raise HTTPException(400, '重试任务的服务、语言或类型不同，请分别保存')
    if values['kind'] not in {'excerpt', 'vocabulary'} or values['quote'].strip() != first['source_quote'].strip() or values['page'] != first['source_page']:
        raise HTTPException(400, '笔记来源与已完成的翻译任务不一致')
    expected = json.loads(first['source_segments'])
    supplied = json.loads(values['segments'])
    if expected and '\n\n'.join(s['quote'] for s in expected).strip() != first['source_quote'].strip():
        raise HTTPException(400, '翻译任务的选文与片段不一致，请重新选择')
    if expected and (supplied != expected or json.loads(values['rects']) != expected[0]['rects']):
        raise HTTPException(400, '笔记片段或坐标与翻译任务不一致')
    if not expected:
        expected = [{'page': first['source_page'], 'quote': first['source_quote']}]
        if supplied and (len(supplied) != 1 or supplied[0]['page'] != first['source_page'] or supplied[0]['quote'].strip() != first['source_quote'].strip()):
            raise HTTPException(400, '笔记片段与翻译任务不一致')
    for batch in batches[1:]:
        if batch['source_quote'] == first['source_quote'] and batch['source_page'] == first['source_page']:
            continue
        retry_parts = json.loads(batch['source_segments']) or [{'page': batch['source_page'], 'quote': batch['source_quote']}]
        if any(not part['quote'] or not any(part['page'] == s['page'] and part['quote'] in s['quote'] for s in expected) for part in retry_parts):
            raise HTTPException(400, '重试任务不属于原选区，不能合并保存')
    # A complete model request can cover the full selection in one returned row,
    # including a multi-page selection whose history is labelled page=0.
    def whole_selection(row):
        return row['original'] == first['source_quote'] and (
            (len(expected) == 1 and row['page'] == first['source_page']) or (bool(first['model']) and row['page'] == 0))
    if any(not whole_selection(row) and not any(row['page'] == s['page'] and row['original'] in s['quote'] for s in expected) for row in completed):
        raise HTTPException(400, '重试结果包含其他来源，不能合并保存')
    if any(whole_selection(r) for r in completed):
        return first
    unused = list(completed)
    for segment in expected:
        remaining = segment['quote']
        while remaining:
            candidates = [r for r in unused if r['page'] == segment['page'] and r['original'] and remaining.startswith(r['original'])]
            if not candidates:
                raise HTTPException(409, '译文尚未覆盖完整选区，请重试未完成部分后再保存')
            row = max(candidates, key=lambda r: len(r['original']))
            unused.remove(row)
            remaining = remaining[len(row['original']):]
    return first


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
    seq = c.execute('INSERT INTO note_history(paper_id,before_json,after_json) VALUES(?,?,?)', (pid, json.dumps(before), json.dumps(after))).lastrowid
    c.execute('DELETE FROM note_history WHERE paper_id=? AND seq NOT IN (SELECT seq FROM note_history WHERE paper_id=? ORDER BY seq DESC LIMIT 60)', (pid, pid))
    return seq


def snapshot(c, ids):
    return [dict(r) for nid in ids for r in c.execute('SELECT * FROM notes WHERE id=?', (nid,))]


def note_content(value):
    value = str(value)
    if len(value) > 2200000:
        raise HTTPException(413, '笔记内容过大，请减少插图或分成多条笔记（最多 220 万字符）')
    return value


def history_note_source(c, p, body):
    token, rid = body.get('task_token'), body.get('history_result_id')
    if not isinstance(token, str) or not token or not isinstance(rid, str) or not rid:
        raise HTTPException(400, '历史结果编号无效')
    rows, meta = translation_history.task(c, p['id'], token, p['pages'])
    row = next((r for r in rows if r['id'] == rid), None)
    if not row:
        raise HTTPException(400, '结果不属于这批翻译任务')
    kind = body.get('kind')
    if kind not in {'vocabulary', 'excerpt', 'summary'}:
        raise HTTPException(400, '请选择单词、摘录或普通总结笔记')
    if kind == 'excerpt' and (meta['partial'] or not meta['completeness_known']):
        raise HTTPException(409, '部分结果或完整性未确认，请保存为明确标记的普通总结')
    page = row['page'] if row['page'] in meta['source_pages'] else 0
    parts = []
    source_quote = meta.get('source_quote')
    sent_whole = source_quote is not None and meta['mode'] == 'translate_selection' and row['original'] == selection_text.send_text(source_quote)
    # The sent text is the cleaned snapshot; the note keeps the original selection and coordinates (PD-STC-003).
    own_segment = [s for s in meta['source_segments'] if s['page'] == row['page'] and selection_text.send_text(s['quote']) == row['original']] if meta['mode'] == 'translate_selection' else []
    if meta['mode'] in {'dictionary', 'translate_selection'} and (row['original'] == source_quote or sent_whole):
        parts = meta['source_segments']
        page = parts[0]['page'] if parts else meta.get('source_page', page)
    elif own_segment:
        parts, page = own_segment[:1], own_segment[0]['page']
    elif row['page'] == 0 and meta['mode'] == 'translate_full' and meta.get('model'):
        parts = meta['source_segments']
        page = parts[0]['page'] if parts else 0
    if not parts and page:
        parts = [{'page': page, 'quote': row['original'], 'rects': []}]
    if page not in meta['source_pages']:
        page, parts = 0, []
    if not page and kind != 'summary':
        raise HTTPException(400, '未关联可靠页码的结果只能保存为无锚点普通总结')
    if page and meta['mode'] == 'dictionary' and kind != 'vocabulary':
        raise HTTPException(400, '查词结果请保存为生词笔记')
    if page and meta['mode'] not in {'unknown', 'dictionary'} and kind == 'vocabulary':
        raise HTTPException(400, '翻译结果请保存为摘录或普通总结')
    source = {'page': page, 'quote': row['original'], 'rects': parts[0].get('rects', []) if parts else [], 'segments': parts}
    for key, expected in source.items():
        if key in body and body[key] != expected:
            raise HTTPException(400, '历史笔记来源与服务端保存的结果不一致：' + key)
    content = note_content(body.get('content', ''))
    if kind == 'summary' and not page:
        content = '> 人工总结；来源页码未知，未关联 PDF 原文位置。\n\n' + content
    if kind == 'summary' and (meta['partial'] or not meta['completeness_known'] or meta['mode'] == 'unknown'):
        content = '> 人工总结；来源任务类型或完整性未确认，不能视为完整译文。\n\n' + content
    return {**body, **source, 'content': content}, meta


def create_note(body, c=None):
    """Create one note. With c, run inside the caller's open write transaction (MCP ledger)."""
    p = C['paper'](str(body.get('paper_id', '')))
    historical = 'history_result_id' in body
    provenance = None
    if historical:
        if c is None:
            with C['connect']() as reader:
                body, provenance = history_note_source(reader, p, body)
        else:
            body, provenance = history_note_source(c, p, body)
    page = body.get('page', 1)
    # Page 0 means "source page unknown": only an unanchored summary may carry it; it never becomes a PDF anchor.
    unanchored = not body.get('quote') and not body.get('rects') and not body.get('segments') and not body.get('geometry')
    if type(page) != int or not (1 <= page <= max(1, p['pages']) or page == 0 and body.get('kind') == 'summary' and (historical or unanchored)):
        raise HTTPException(400, '笔记页码无效')
    kind = body.get('kind', 'excerpt')
    if kind not in KINDS:
        raise HTTPException(400, '笔记类型无效')
    color = body.get('color', 'yellow')
    if color not in COLORS:
        raise HTTPException(400, '标注颜色无效')
    values = {'id': uuid.uuid4().hex, 'paper_id': p['id'], 'page': page, 'kind': kind,
              'content': note_content(body.get('content', '')), 'quote': str(body.get('quote', '')) if historical else str(body.get('quote', ''))[:40000],
              'rects': json.dumps(rects(body.get('rects', []))), 'color': color,
              'segments': json.dumps(segments(body.get('segments', []), p)),
              'geometry': json.dumps(geometry(body.get('geometry', {}), kind)),
              'created': time.time(), 'updated': time.time(), 'sort_order': time.time()}
    values['tags'] = json.dumps(tags(body.get('tags', [])), ensure_ascii=False)
    tokens = body.get('task_tokens')
    if tokens is None and 'task_tokens' not in body:
        tokens = [body['task_token']] if 'task_token' in body else []
    if (not isinstance(tokens, list) or len(tokens) > 100 or
            any(not isinstance(token, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,128}' if historical else r'[A-Za-z0-9_-]{16,128}', token) for token in tokens) or
            (('task_tokens' in body or 'task_token' in body) and not tokens)):
        raise HTTPException(400, '翻译任务编号无效，请重新打开已完成的译文')
    tokens = list(dict.fromkeys(tokens))
    if 'task_token' in body and body['task_token'] not in tokens:
        raise HTTPException(400, '翻译任务编号与重试任务列表不一致')
    if historical and (len(tokens) != 1 or 'task_tokens' in body):
        raise HTTPException(400, '历史笔记只能关联当前结果所属的一个批次')
    result_id = body['history_result_id'] if historical else ''
    creation_token = body.get('creation_token')
    if tokens and creation_token is not None:
        raise HTTPException(400, '任务笔记请使用任务编号，不混用普通创建编号')
    if not tokens and (not isinstance(creation_token, str) or not re.fullmatch(r'[A-Za-z0-9_-]{16,128}', creation_token)):
        raise HTTPException(400, '新笔记需要有效的创建编号；重试请保留原草稿编号')
    payload_hash = hashlib.sha256(json.dumps({k: v for k, v in values.items()
        if k not in {'id', 'created', 'updated', 'sort_order'}}, sort_keys=True, ensure_ascii=False).encode()).hexdigest()
    if c is None:
        with C['LOCK'], C['connect']() as c:
            c.execute('BEGIN IMMEDIATE')
            return store_note(c, p, values, tokens, creation_token, payload_hash, historical, provenance, result_id)
    return store_note(c, p, values, tokens, creation_token, payload_hash, historical, provenance, result_id)


def store_note(c, p, values, tokens, creation_token, payload_hash, historical, provenance, result_id):
    if creation_token:
        receipt = c.execute('SELECT * FROM note_creation_receipts WHERE token=?', (creation_token,)).fetchone()
        if receipt:
            if receipt['paper_id'] != p['id'] or receipt['payload_hash'] != payload_hash:
                raise HTTPException(409, '该创建编号已保存其他内容，请保留草稿并核对原笔记')
            if not c.execute('SELECT 1 FROM notes WHERE id=? AND paper_id=?', (receipt['note_id'], p['id'])).fetchone():
                raise HTTPException(409, '该草稿保存的笔记已删除，不会重复创建')
            return {'id': receipt['note_id'], 'reused': True}
    if tokens:
        # Keep identities independent of notes: deletion must not make a
        # repeated or delayed save recreate this logical translation task.
        placeholders = ','.join('?' for _ in tokens)
        prior = c.execute('SELECT * FROM translation_task_note_members WHERE task_token IN (' + placeholders + ') AND result_id=?', tokens + [result_id]).fetchall()
        if historical and not prior:
            # The live selection card may already have saved this task as
            # one note. History must reopen that identity, not duplicate it.
            prior = c.execute("SELECT * FROM translation_task_note_members WHERE task_token=? AND result_id=''", (tokens[0],)).fetchall()
        if prior:
            if any(row['paper_id'] != p['id'] for row in prior):
                raise HTTPException(400, '翻译任务不属于这篇论文')
            note_ids = {row['note_id'] for row in prior}
            if len(note_ids) != 1:
                raise HTTPException(409, '这些翻译任务已经分别保存为笔记，不能重新合并')
            note_id = next(iter(note_ids))
            if not c.execute('SELECT 1 FROM notes WHERE id=? AND paper_id=?', (note_id, p['id'])).fetchone():
                raise HTTPException(409, '该任务保存的笔记已删除，不会重复创建；可重新翻译后保存')
            bound = {row[0] for row in c.execute('SELECT task_token FROM translation_task_note_members WHERE note_id=?', (note_id,))}
            if not set(tokens).issubset(bound):
                raise HTTPException(409, '该任务已保存，新增任务不能覆盖原笔记')
            return {'id': note_id, 'reused': True}
        if not historical:
            provenance = completed_translation_chain(c, p, values, tokens)
    c.execute('INSERT INTO notes(' + ','.join(values) + ') VALUES(' + ','.join('?' for _ in values) + ')', list(values.values()))
    if creation_token:
        c.execute('INSERT INTO note_creation_receipts VALUES(?,?,?,?,?)',
                  (creation_token, p['id'], values['id'], payload_hash, values['created']))
    if provenance:
        c.execute('INSERT INTO translation_task_notes(task_token,paper_id,note_id,provider,target,model,created,result_id) VALUES(?,?,?,?,?,?,?,?)',
                  (tokens[0], p['id'], values['id'], provenance.get('source_provider', provenance.get('provider', '')) if historical else provenance['provider'], provenance['target'], provenance['model'], time.time(), result_id))
        c.executemany('INSERT INTO translation_task_note_members(task_token,paper_id,note_id,result_id) VALUES(?,?,?,?)', [(token, p['id'], values['id'], result_id) for token in tokens])
    record(c, p['id'], [], snapshot(c, [values['id']]))
    return {'id': values['id']}


def tags(value):
    if not isinstance(value, list) or not all(isinstance(t, str) for t in value):
        raise HTTPException(400, '标签格式无效')
    result, seen = [], set()
    for supplied in value:
        tag = supplied.strip().lstrip('#').strip()[:60]
        if tag and tag.casefold() not in seen:
            result.append(tag)
            seen.add(tag.casefold())
    return result[:30]


def update_note(nid, body, c=None):
    """Edit one note in place. With c, run inside the caller's open write transaction (MCP ledger)."""
    if c is None:
        with C['LOCK'], C['connect']() as c:
            c.execute('BEGIN IMMEDIATE')
            return update_note(nid, body, c)
    before = snapshot(c, [nid])
    if not before:
        raise HTTPException(404, '笔记不存在')
    n = before[0]
    editable = {'content', 'tags', 'color', 'page'}
    if set(body) - editable - {'expected_fields'}:
        raise HTTPException(400, '只能修改笔记正文、标签、颜色或自由笔记页码')
    changed = set(body) & editable
    if not changed:
        return {'ok': True}
    if ('content' in body and not isinstance(body['content'], str)) or ('color' in body and not isinstance(body['color'], str)):
        raise HTTPException(400, '只能修改笔记正文、标签、颜色或自由笔记页码')
    expected = body.get('expected_fields')
    if not isinstance(expected, dict) or set(expected) != changed:
        raise HTTPException(400, '请为实际修改的笔记字段提供编辑基线')
    if any((key == 'page' and type(value) is not int) or (key == 'tags' and not isinstance(value, list)) or
           (key in {'content', 'color'} and not isinstance(value, str)) for key, value in expected.items()):
        raise HTTPException(400, '请为实际修改的笔记字段提供编辑基线')
    conflicts = [key for key in sorted(changed) if expected[key] != (json.loads(n[key]) if key == 'tags' else n[key])]
    if conflicts:
        raise HTTPException(409, '笔记已被其他入口修改，请保留草稿并重新核对：' + '、'.join(conflicts))
    values = {}
    if 'content' in body:
        values['content'] = note_content(body['content'])
    if 'tags' in body:
        values['tags'] = json.dumps(tags(body['tags']), ensure_ascii=False)
    if 'color' in body:
        if not isinstance(body['color'], str) or body['color'] not in COLORS:
            raise HTTPException(400, '标注颜色无效')
        values['color'] = body['color']
    if 'page' in body:
        p = C['paper'](n['paper_id'])
        requested = body['page']
        if type(requested) != int or not (1 <= requested <= max(1, p['pages']) or requested == 0 and n['page'] == 0):
            raise HTTPException(400, '页码无效')
        # Editors may resend the current value while changing content.
        # Only a different value is a move; preserving unknown (0) must
        # never manufacture a PDF anchor, even when the original is empty.
        if requested != n['page']:
            if n['page'] == 0:
                raise HTTPException(400, '来源页码未知的笔记不能补配 PDF 页码')
            if n['quote'] or json.loads(n['rects']) or json.loads(n['segments']) or json.loads(n['geometry']):
                raise HTTPException(400, '锚定原文的笔记不能移动到其他页')
            values['page'] = requested
    values['updated'] = time.time()
    c.execute('UPDATE notes SET ' + ','.join(k + '=?' for k in values) + ' WHERE id=?', list(values.values()) + [nid])
    record(c, n['paper_id'], before, snapshot(c, [nid]))
    return {'ok': True}


def delete_note(nid, c=None):
    """Delete one note into the paper's undo history. With c, use the caller's open write transaction."""
    if c is None:
        with C['LOCK'], C['connect']() as c:
            c.execute('BEGIN IMMEDIATE')
            return delete_note(nid, c)
    before = snapshot(c, [nid])
    if not before:
        raise HTTPException(404, '笔记不存在')
    c.execute('DELETE FROM notes WHERE id=?', (nid,))
    seq = record(c, before[0]['paper_id'], before, [])
    return {'ok': True, 'history_seq': seq, 'note_id': nid, 'paper_id': before[0]['paper_id']}


def replay_history(c, pid, action, expected_seq=None):
    """Undo/redo the newest applicable step of one paper's shared 60-step note history inside c.

    Returns the affected note IDs. Web and MCP share this one stack."""
    h = c.execute('SELECT * FROM note_history WHERE paper_id=? AND undone=? ORDER BY seq ' + ('DESC' if action == 'undo' else 'ASC') + ' LIMIT 1', (pid, int(action == 'redo'))).fetchone()
    if not h:
        raise HTTPException(409, '没有可' + ('撤销' if action == 'undo' else '重做') + '的操作')
    if expected_seq is not None and h['seq'] != expected_seq:
        raise HTTPException(409, '之后已有其他笔记操作，不能撤销另一项修改')
    before, after = json.loads(h['before_json']), json.loads(h['after_json'])
    affected = sorted({n['id'] for n in before + after})
    for nid in affected:
        c.execute('DELETE FROM notes WHERE id=? AND paper_id=?', (nid, pid))
    for n in before if action == 'undo' else after:
        c.execute('INSERT INTO notes(' + ','.join(n) + ') VALUES(' + ','.join('?' for _ in n) + ')', list(n.values()))
    c.execute('UPDATE note_history SET undone=? WHERE seq=?', (int(action == 'undo'), h['seq']))
    return affected


def update_folder(c, fid, body):
    """Rename/move one folder inside c (same rules as the web folder editor)."""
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
    if name != row['name']:
        library_folders.check_name(c, name, parent, fid)
        c.execute('UPDATE folders SET name=? WHERE id=?', (name, fid))
    if parent != (row['parent_id'] or None):
        library_folders.move(c, fid, parent)  # the same placement rules as dragging; the end of the new parent


EXPORT_REASONS = {
    'unknown_page': '来源页码未知，未猜测页面',
    'no_content': '没有可写入的区域或正文',
    'failed': '无法生成此批注',
    'partial_segments': '部分片段来源页无效，只写入有效页',
    'markdown': 'Markdown 格式以源文本写入批注',
    'formula': '公式以 TeX 源文本写入批注',
    'image': '插图不能写入批注，只保留图片标记文字',
}


def annotate(doc, n):
    """Write one note into the export copy; return (status, reason codes) for PD-EXP-001.

    status is 'exported', 'simplified' or 'skipped'. Unknown pages are never guessed,
    and a note that fails part-way leaves no partial annotations behind."""
    created = []
    try:
        status, reasons, body = write_annotations(doc, n, created)
    except Exception:
        for annot in reversed(created):
            annot.parent.delete_annot(annot)
        return 'skipped', ['failed']
    if status == 'skipped':
        return status, reasons
    reasons += reading_exports.pdf_comment_simplifications(body) if body else []
    return ('simplified' if reasons else 'exported'), reasons


def write_annotations(doc, n, created):
    located = lambda number: type(number) is int and 1 <= number <= len(doc)
    color = tuple(int(COLORS.get(n['color'], '#facc15')[i:i+2], 16)/255 for i in (1, 3, 5))
    g = n.get('geometry', {})
    if g:
        if not located(n['page']):
            return 'skipped', ['unknown_page'], ''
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
        created.append(annot)
        if g['type'] != 'text':
            annot.set_colors(stroke=color)
            annot.set_border(width=2)
        annot.set_info(content=n['content'])
        annot.update()
        return 'exported', [], n['content']
    pieces = n.get('segments') or [{'page': n['page'], 'rects': n['rects']}]
    usable = [piece for piece in pieces if located(piece['page'])]
    reasons = ['partial_segments'] if len(usable) < len(pieces) else []
    for piece in usable:
        page = doc[piece['page']-1]
        for r in piece['rects']:
            rect = fitz.Rect(r[0]*page.rect.width, r[1]*page.rect.height, (r[0]+r[2])*page.rect.width, (r[1]+r[3])*page.rect.height)
            rect = extracted_rect(page, rect)
            annot = page.add_rect_annot(rect) if n['kind'] == 'screenshot' else page.add_highlight_annot(rect)
            created.append(annot)
            annot.set_colors(stroke=color)
            annot.set_info(content=n['content'] or n['quote'])
            annot.update()
    if not any(piece['rects'] for piece in pieces) and n['content']:
        if not located(n['page']):
            return 'skipped', ['unknown_page'], ''
        annot = doc[n['page']-1].add_text_annot((30, 30), n['content'])
        created.append(annot)
        annot.update()
    if not created:
        return 'skipped', ['unknown_page' if not usable else 'no_content'], ''
    return 'exported', reasons, n['content']


def annotation_export(doc, notes):
    """Annotate every note and report what was simplified or not written (PD-EXP-001)."""
    report = {'total': len(notes), 'exported': 0, 'simplified': [], 'skipped': []}
    for n in notes:
        status, reasons = annotate(doc, n)
        if status == 'exported':
            report['exported'] += 1
            continue
        report[status].append({
            'id': n['id'], 'kind': n['kind'], 'page': n['page'] if type(n['page']) is int and n['page'] > 0 else 0,
            'excerpt': ' '.join(str(n['content'] or n['quote'] or '').split())[:80],
            'in_notes_export': organized_note(n['kind'], n['content'], n['quote']),
            'reasons': [{'code': code, 'label': EXPORT_REASONS[code]} for code in reasons]})
    return report


def save_translation(pid, page, original, translated, provider, batch, partial=False,
                     target='', source_provider=None, model='', source_quote='', source_page=0, mode='', source_segments=None, source_pages=None, skipped_pages=None,
                     result_id=None, c=None):
    """One result row plus its batch provenance; inside the caller's transaction when c is given (MCP tasks)."""
    if c is None:
        with C['connect']() as c:
            return save_translation(pid, page, original, translated, provider, batch, partial, target, source_provider, model, source_quote,
                                    source_page, mode, source_segments, source_pages, skipped_pages, result_id, c)
    c.execute('INSERT INTO translations VALUES(?,?,?,?,?,?,?,?)', (result_id or uuid.uuid4().hex, pid, page, original, translated, provider, batch, time.time()))
    c.execute('''INSERT OR REPLACE INTO translation_batches(
        batch,paper_id,partial,completed,total,provider,target,model,source_quote,source_page,mode,source_segments,source_pages,completeness_known,classification_basis,skipped_pages)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)''',
        (batch, pid, int(partial), 0 if partial else 1, 1, source_provider or provider, target, model, source_quote, source_page, mode, json.dumps(source_segments or [], ensure_ascii=False), json.dumps(source_pages if source_pages is not None else list(dict.fromkeys(s['page'] for s in source_segments or [])) or [source_page or page]), 1, 'task_snapshot', json.dumps(skipped_pages or [])))


def install(app, context):
    C.update(context)

    @app.get('/api/papers/{pid}/history')
    def history(pid: str):
        C['paper'](pid)
        with C['connect']() as c:
            return {'undo': c.execute('SELECT count(*) FROM note_history WHERE paper_id=? AND undone=0', (pid,)).fetchone()[0], 'redo': c.execute('SELECT count(*) FROM note_history WHERE paper_id=? AND undone=1', (pid,)).fetchone()[0]}

    @app.post('/api/papers/{pid}/history/{action}')
    def replay(pid: str, action: str, body: dict = None):
        if action not in {'undo', 'redo'}:
            raise HTTPException(400, '操作无效')
        body = {} if body is None else body
        if set(body) - {'expected_seq'} or ('expected_seq' in body and (type(body['expected_seq']) is not int or body['expected_seq'] <= 0)):
            raise HTTPException(400, '撤销操作编号无效')
        with C['LOCK'], C['connect']() as c:
            c.execute('BEGIN IMMEDIATE')
            replay_history(c, pid, action, body.get('expected_seq'))
        return history(pid)

    @app.post('/api/papers/{pid}/reorder')
    def reorder(pid: str, body: dict):
        ids = body.get('ids', [])
        if (set(body) - {'ids', 'target_page', 'moving_id'} or not isinstance(ids, list) or not ids
                or not all(isinstance(nid, str) for nid in ids) or len(ids) != len(set(ids))):
            raise HTTPException(400, '排序列表无效')
        with C['LOCK'], C['connect']() as c:
            c.execute('BEGIN IMMEDIATE')
            before = snapshot(c, ids)
            if len(before) != len(ids) or any(n['paper_id'] != pid for n in before):
                raise HTTPException(400, '只能排序当前文献中的笔记')
            explicit = 'target_page' in body or 'moving_id' in body
            if explicit:
                target, moving_id = body.get('target_page'), body.get('moving_id')
                p = c.execute('SELECT pages FROM papers WHERE id=?', (pid,)).fetchone()
                if type(target) is not int or not p or not 1 <= target <= max(1, p['pages']) or moving_id not in ids:
                    raise HTTPException(400, '移动目标页或笔记无效')
                moving = next(n for n in before if n['id'] == moving_id)
                if any(n['page'] != target for n in before if n['id'] != moving_id):
                    raise HTTPException(400, '目标列表只能包含该页笔记')
                if moving['page'] != target:
                    if moving['page'] < 1:
                        raise HTTPException(400, '来源页码未知的笔记不能补配 PDF 页码')
                    try:
                        anchored = moving['quote'] or any(json.loads(moving.get(field) or empty) for field, empty in [('rects', '[]'), ('segments', '[]'), ('geometry', '{}')])
                    except (ValueError, TypeError):
                        raise HTTPException(400, '笔记来源无法确认，原记录未修改')
                    if anchored:
                        raise HTTPException(400, '锚定笔记不能跨页移动，请保留原文来源')
                    c.execute('UPDATE notes SET page=? WHERE id=?', (target, moving_id))
            elif len({n['page'] for n in before}) != 1:
                raise HTTPException(400, '只能在同一文献的同一页内调整顺序；自由笔记请先修改页码')
            for order, nid in enumerate(ids):
                c.execute('UPDATE notes SET sort_order=? WHERE id=?', (order+1, nid))
            record(c, pid, before, snapshot(c, ids))
        return {'ok': True}

    @app.get('/api/papers/{pid}/translations')
    def translations(pid: str):
        p = C['paper'](pid)
        with C['connect']() as c:
            return translation_history.history(c, p['id'], p['pages'])

    @app.get('/api/papers/{pid}/attachments')
    def attachments(pid: str):
        C['paper'](pid)
        with C['connect']() as c:
            return [dict(r) for r in c.execute('SELECT id,name,size,created FROM attachments WHERE paper_id=? ORDER BY created DESC,id ASC', (pid,))]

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

    @app.patch('/api/attachments/{aid}')
    def rename_attachment(aid: str, body: dict):
        if set(body) != {'name', 'expected_name'} or not isinstance(body.get('name'), str) or not isinstance(body.get('expected_name'), str):
            raise HTTPException(400, '请提交附件名称及编辑前名称')
        name = body['name'].strip()
        if not name or len(name) > 200 or '/' in name or '\\' in name or any(unicodedata.category(char) == 'Cc' for char in name):
            raise HTTPException(400, '附件名称需为1至200个字符，不能含路径分隔符或控制字符')
        with C['LOCK'], C['connect']() as c:
            c.execute('BEGIN IMMEDIATE')
            row = c.execute('SELECT id,paper_id,name,size,created FROM attachments WHERE id=?', (aid,)).fetchone()
            if not row:
                raise HTTPException(404, '附件已不存在，请保留草稿后刷新列表')
            if row['name'] != body['expected_name']:
                raise HTTPException(409, '附件已被其他入口改名，请保留草稿后核对最新名称')
            c.execute('UPDATE attachments SET name=? WHERE id=?', (name, aid))
            duplicate = bool(c.execute('SELECT 1 FROM attachments WHERE paper_id=? AND id!=? AND name=?', (row['paper_id'], aid, name)).fetchone())
            return {**dict(row), 'name': name, 'duplicate_name': duplicate}

    @app.delete('/api/attachments/{aid}')
    def delete_attachment(aid: str):
        with C['connect']() as c:
            c.execute('DELETE FROM attachments WHERE id=?', (aid,))
        return {'ok': True}

    @app.patch('/api/folders/{fid}')
    def folder_update(fid: str, body: dict):
        with C['LOCK'], C['connect']() as c:
            update_folder(c, fid, body)
        return {'ok': True}

    @app.post('/api/papers/bulk-update')
    def bulk(body: dict):
        ids = body.get('ids', [])
        if not isinstance(ids, list) or len(ids) > 10000 or not ids or not all(isinstance(i, str) for i in ids):
            raise HTTPException(400, '请选择文献')
        ids = list(dict.fromkeys(ids))
        values = body.get('values', {})
        if set(values) - {'status', 'folder_ids', 'add_tags'}:
            raise HTTPException(400, '不支持此批量操作')
        with C['LOCK'], C['connect']() as c:
            papers = []
            for pid in ids:
                p = c.execute('SELECT id,tags FROM papers WHERE id=?', (pid,)).fetchone()
                if p is None:
                    raise HTTPException(404, '文献不存在，批量操作未应用')
                papers.append(dict(p))
            if 'status' in values and values['status'] not in {'unread', 'reading', 'done'}:
                raise HTTPException(400, '阅读状态无效')
            from backend.library_folders import replace, validate
            folder_ids = validate(c, values['folder_ids']) if 'folder_ids' in values else None
            added = tags(values.get('add_tags', []))
            for p in papers:
                fields = {k:v for k,v in values.items() if k not in {'add_tags', 'folder_ids'}}
                if 'add_tags' in values:
                    fields['tags'] = json.dumps(tags(json.loads(p['tags']) + added), ensure_ascii=False)
                fields['updated'] = time.time()
                if folder_ids is not None:
                    replace(c, p['id'], folder_ids)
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

    @app.delete('/api/papers/{pid}/versions/{other_id}')
    def unlink_version(pid: str, other_id: str, body: dict):
        if set(body) != {'expected_group'} or not isinstance(body.get('expected_group'), str) or not body['expected_group'] or pid == other_id:
            raise HTTPException(400, '解除版本前请核对当前关系')
        with C['LOCK'], C['connect']() as c:
            c.execute('BEGIN IMMEDIATE')
            rows = {r['id']: dict(r) for r in c.execute('SELECT id,version_group FROM papers WHERE id IN (?,?)', (pid, other_id))}
            if len(rows) != 2:
                raise HTTPException(404, '版本记录已不存在')
            group = body['expected_group']
            if rows[pid]['version_group'] != group or rows[other_id]['version_group'] != group:
                raise HTTPException(409, '版本关系已变化，请刷新后重新核对')
            c.execute("UPDATE papers SET version_group='' WHERE id=?", (other_id,))
            if c.execute('SELECT count(*) FROM papers WHERE version_group=?', (group,)).fetchone()[0] == 1:
                c.execute("UPDATE papers SET version_group='' WHERE version_group=?", (group,))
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
            lines = ['TY  - JOUR', 'TI  - '+p['title']]+['AU  - '+a for a in paper_authors.names(p['authors'])]+['PY  - '+p['year'], 'JO  - '+p['journal'], 'DO  - '+p['doi']]+['KW  - '+k for k in paper_terms.values(p.get('keywords'))]+['AD  - '+a for a in paper_terms.values(p.get('affiliations'))]+['ER  - ']
            return Response('\n'.join(lines)+'\n', media_type='application/x-research-info-systems', headers={'Content-Disposition':'attachment; filename="reference.ris"'})
        return {'text': '. '.join(v for v in [', '.join(paper_authors.names(p['authors'])), '('+p['year']+')' if p['year'] else '', p['title'], p['journal'], 'https://doi.org/'+p['doi'] if p['doi'] else ''] if v)+'.', 'format': '简式引用（基于已保存元数据）'}
