"""Notes use cases: create, edit, delete, reorder and the shared 60-step undo history, plus attachments.

Every entry (web routes, MCP writes) calls these functions. Dependencies are explicit: the `AppContext`
of the data directory, or the caller's open write transaction `c` (MCP ledger) which then commits or rolls
back with the caller. Without `c`, a write takes `ctx.lock` and runs in its own BEGIN IMMEDIATE transaction.
Rule violations from `notes.rules` and the checks here are domain errors (`backend.shared.errors`).
"""
import hashlib
import json
import re
import time
import unicodedata
import uuid

from backend.shared.errors import Conflict, InvalidInput, NotFound
from backend.library.records import unpack
from backend.notes import rules
from backend.notes import origins as note_origins
from backend.storage import library_identity
from backend.notes.rules import COLORS, KINDS, note_content, tags
from backend.reading import rules as reading_rules
from backend.reading.rules import rects, segments
from backend.translation import service as translation_service


def translation_note_source(c, p, values, tokens):
    batches, completed, whole_rows = [], [], []
    for token in tokens:
        batch = c.execute('SELECT * FROM translation_batches WHERE batch=? AND paper_id=?', (token, p['id'])).fetchone()
        rows = c.execute('SELECT * FROM translations WHERE batch=? AND paper_id=? ORDER BY created,id', (token, p['id'])).fetchall()
        if not batch or not rows:
            raise InvalidInput('翻译任务尚未执行或不属于这篇论文')
        if batch['mode'] not in {'translate_selection', 'dictionary'} or not batch['source_quote'] or batch['source_page'] < 1:
            raise InvalidInput('这批译文没有可验证的选区来源，请重新准备选区翻译')
        batches.append(batch)
        if batch['total'] < 1 or len(rows) > batch['total'] or (not (batch['partial'] and batch['model']) and batch['completed'] != len(rows)):
            raise Conflict('翻译任务仍在处理中，请完成后再保存摘录')
        completed.extend(rows)
        if not (batch['partial'] and batch['model']):
            whole_rows.extend(rows)
    if not any(str(row['translated'] or '').strip() for row in completed):
        raise InvalidInput('还没有可保存的结果')
    first = dict(batches[0])
    if any((b['provider'], b['target'], b['model'], b['mode']) !=
           (first['provider'], first['target'], first['model'], first['mode']) for b in batches):
        raise InvalidInput('重试任务的服务、语言或类型不同，请分别保存')
    if values['kind'] not in {'excerpt', 'vocabulary'} or values['quote'].strip() != first['source_quote'].strip() or values['page'] != first['source_page']:
        raise InvalidInput('笔记来源与已完成的翻译任务不一致')
    expected = json.loads(first['source_segments'])
    supplied = json.loads(values['segments'])
    if expected and '\n\n'.join(s['quote'] for s in expected).strip() != first['source_quote'].strip():
        raise InvalidInput('翻译任务的选文与片段不一致，请重新选择')
    if expected and (supplied != expected or json.loads(values['rects']) != expected[0]['rects']):
        raise InvalidInput('笔记片段或坐标与翻译任务不一致')
    if not expected:
        expected = [{'page': first['source_page'], 'quote': first['source_quote']}]
        if supplied and (len(supplied) != 1 or supplied[0]['page'] != first['source_page'] or supplied[0]['quote'].strip() != first['source_quote'].strip()):
            raise InvalidInput('笔记片段与翻译任务不一致')
    for batch in batches[1:]:
        if batch['source_quote'] == first['source_quote'] and batch['source_page'] == first['source_page']:
            continue
        retry_parts = json.loads(batch['source_segments']) or [{'page': batch['source_page'], 'quote': batch['source_quote']}]
        if any(not part['quote'] or not any(part['page'] == s['page'] and part['quote'] in s['quote'] for s in expected) for part in retry_parts):
            raise InvalidInput('重试任务不属于原选区，不能合并保存')
    # A complete model request can cover the full selection in one returned row,
    # including a multi-page selection whose history is labelled page=0.
    # Translation stores the text actually sent; compare against that same
    # normalized snapshot while keeping the original quote and coordinates.
    comparable = reading_rules.send_text if first['mode'] == 'translate_selection' else lambda text: text
    def whole_selection(row):
        return row['original'] == comparable(first['source_quote']) and (
            (len(expected) == 1 and row['page'] == first['source_page']) or (bool(first['model']) and row['page'] == 0))
    if any(not whole_selection(row) and not any(row['page'] == s['page'] and row['original'] in comparable(s['quote']) for s in expected) for row in completed):
        raise InvalidInput('重试结果包含其他来源，不能合并保存')
    first['saved_result_ids'] = [row['id'] for row in completed]
    first['task_tokens'] = tokens
    if any(whole_selection(r) for r in whole_rows):
        return {**first, 'partial': False, 'completeness_known': True}
    unused = list(whole_rows)
    for segment in expected:
        remaining = comparable(segment['quote'])
        while remaining:
            candidates = [r for r in unused if r['page'] == segment['page'] and r['original'] and remaining.startswith(r['original'])]
            if not candidates:
                return {**first, 'partial': True, 'completeness_known': True}
            row = max(candidates, key=lambda r: len(r['original']))
            unused.remove(row)
            remaining = remaining[len(row['original']):]
    return {**first, 'partial': False, 'completeness_known': True}


def translation_source_snapshot(provenance, tokens, result_id):
    # Save-time facts, independent of later task progress and user body edits.
    def array(value):
        return json.loads(value) if isinstance(value, str) else value or []
    return json.dumps({
        'mode': provenance.get('mode') or 'unknown',
        'partial': bool(provenance.get('partial')),
        'completeness_known': bool(provenance.get('completeness_known')),
        'source_pages': array(provenance.get('source_pages')),
        'task_tokens': tokens,
        'result_ids': provenance.get('saved_result_ids') or ([result_id] if result_id else []),
    }, ensure_ascii=False)


def record(c, pid, before, after):
    for note in after:
        note_origins.ensure(c, note)
    c.execute('DELETE FROM note_history WHERE paper_id=? AND undone=1', (pid,))
    seq = c.execute('INSERT INTO note_history(paper_id,before_json,after_json) VALUES(?,?,?)', (pid, json.dumps(before), json.dumps(after))).lastrowid
    c.execute('DELETE FROM note_history WHERE paper_id=? AND seq NOT IN (SELECT seq FROM note_history WHERE paper_id=? ORDER BY seq DESC LIMIT 60)', (pid, pid))
    return seq


def snapshot(c, ids):
    return [dict(r) | {'_origins': note_origins.ensure(c, dict(r))}
            for nid in ids for r in c.execute('SELECT * FROM notes WHERE id=?', (nid,))]


def history_note_source(c, p, body):
    token, rid = body.get('task_token'), body.get('history_result_id')
    if not isinstance(token, str) or not token or not isinstance(rid, str) or not rid:
        raise InvalidInput('历史结果编号无效')
    rows, meta = translation_service.task(c, p['id'], token, p['pages'])
    row = next((r for r in rows if r['id'] == rid), None)
    if not row:
        raise InvalidInput('结果不属于这批翻译任务')
    # A result of a replaced PDF keeps its old page as history and its note is marked as an old-file anchor.
    meta = {**meta, 'result_anchor_sha': row['anchor_sha'] if row['old_file'] else None}
    kind = body.get('kind')
    if kind not in {'vocabulary', 'excerpt', 'summary'}:
        raise InvalidInput('请选择单词、摘录或普通总结笔记')
    page = row['page'] if row['page'] in meta['source_pages'] else 0
    parts = []
    source_quote = meta.get('source_quote')
    sent_whole = source_quote is not None and meta['mode'] == 'translate_selection' and row['original'] == reading_rules.send_text(source_quote)
    # The sent text is the cleaned snapshot; the note keeps the original selection and coordinates (PD-STC-003).
    own_segment = [s for s in meta['source_segments'] if s['page'] == row['page'] and reading_rules.send_text(s['quote']) == row['original']] if meta['mode'] == 'translate_selection' else []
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
        raise InvalidInput('未关联可靠页码的结果只能保存为无锚点普通总结')
    if page and meta['mode'] == 'dictionary' and kind != 'vocabulary':
        raise InvalidInput('查词结果请保存为生词笔记')
    if page and meta['mode'] not in {'unknown', 'dictionary'} and kind == 'vocabulary':
        raise InvalidInput('翻译结果请保存为摘录或普通总结')
    source = {'page': page, 'quote': row['original'], 'rects': parts[0].get('rects', []) if parts else [], 'segments': parts}
    for key, expected in source.items():
        if key in body and body[key] != expected:
            raise InvalidInput('历史笔记来源与服务端保存的结果不一致：' + key)
    if not str(row['translated'] or '').strip():
        raise InvalidInput('还没有可保存的结果')
    content = note_content(body.get('content', ''))
    return {**body, **source, 'content': content}, meta


def create_note(ctx, body, c=None):
    """Create one note. With c, run inside the caller's open write transaction (MCP ledger)."""
    p = ctx.paper(str(body.get('paper_id', '')))
    historical = 'history_result_id' in body
    provenance = None
    if historical:
        if c is None:
            with ctx.connect() as reader:
                body, provenance = history_note_source(reader, p, body)
        else:
            body, provenance = history_note_source(c, p, body)
    page = body.get('page', 1)
    # A note saved from the history of a replaced PDF keeps that file's pages (PD-REF-003 翻译历史与旧来源).
    old_anchor = provenance.get('result_anchor_sha') if historical else None
    pages = translation_service.OLD_FILE_PAGES if old_anchor else max(1, p['pages'])
    # Page 0 means "source page unknown": only an unanchored summary may carry it; it never becomes a PDF anchor.
    unanchored = not body.get('quote') and not body.get('rects') and not body.get('segments') and not body.get('geometry')
    if type(page) != int or not (1 <= page <= pages or page == 0 and body.get('kind') == 'summary' and (historical or unanchored)):
        raise InvalidInput('笔记页码无效')
    kind = body.get('kind', 'excerpt')
    if kind not in KINDS:
        raise InvalidInput('笔记类型无效')
    color = body.get('color', 'yellow')
    if color not in COLORS:
        raise InvalidInput('标注颜色无效')
    values = {'id': uuid.uuid4().hex, 'paper_id': p['id'], 'page': page, 'kind': kind,
              'content': note_content(body.get('content', '')), 'quote': str(body.get('quote', '')) if historical else str(body.get('quote', ''))[:40000],
              'rects': json.dumps(rects(body.get('rects', []))), 'color': color,
              'segments': json.dumps(segments(body.get('segments', []), {**p, 'pages': pages})),
              'geometry': json.dumps(rules.geometry(body.get('geometry', {}), kind)),
              'created': time.time(), 'updated': time.time(), 'sort_order': time.time()}
    values['tags'] = json.dumps(tags(body.get('tags', [])), ensure_ascii=False)
    if old_anchor and page:
        values['anchor_sha'] = old_anchor
    tokens = body.get('task_tokens')
    if tokens is None and 'task_tokens' not in body:
        tokens = [body['task_token']] if 'task_token' in body else []
    if (not isinstance(tokens, list) or len(tokens) > 100 or
            any(not isinstance(token, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,128}' if historical else r'[A-Za-z0-9_-]{16,128}', token) for token in tokens) or
            (('task_tokens' in body or 'task_token' in body) and not tokens)):
        raise InvalidInput('翻译任务编号无效，请重新打开已完成的译文')
    tokens = list(dict.fromkeys(tokens))
    if 'task_token' in body and body['task_token'] not in tokens:
        raise InvalidInput('翻译任务编号与重试任务列表不一致')
    if historical and (len(tokens) != 1 or 'task_tokens' in body):
        raise InvalidInput('历史笔记只能关联当前结果所属的一个批次')
    result_id = body['history_result_id'] if historical else ''
    recreate = body.get('recreate', False)
    deleted_note_id = body.get('deleted_note_id')
    if type(recreate) is not bool or (recreate and (not tokens or not isinstance(deleted_note_id, str) or not deleted_note_id)) or (deleted_note_id is not None and not recreate):
        raise InvalidInput('重新保存的笔记编号无效')
    creation_token = body.get('creation_token')
    # The reader sends the SHA-256 of the PDF it has open; a reader still showing a replaced PDF must not anchor a
    # note into the new file (PD-REF-003). Entries without it (MCP, history saves) take their source from the server.
    pdf_sha256 = body.get('pdf_sha256')
    if pdf_sha256 is not None and not isinstance(pdf_sha256, str):
        raise InvalidInput('PDF 版本无效')
    if tokens and creation_token is not None:
        raise InvalidInput('任务笔记请使用任务编号，不混用普通创建编号')
    if not tokens and (not isinstance(creation_token, str) or not re.fullmatch(r'[A-Za-z0-9_-]{16,128}', creation_token)):
        raise InvalidInput('新笔记需要有效的创建编号；重试请保留原草稿编号')
    payload_hash = hashlib.sha256(json.dumps({k: v for k, v in values.items()
        if k not in {'id', 'created', 'updated', 'sort_order'}}, sort_keys=True, ensure_ascii=False).encode()).hexdigest()
    if c is None:
        with ctx.lock, ctx.connect() as c:
            c.execute('BEGIN IMMEDIATE')
            return store_note(c, p, values, tokens, creation_token, payload_hash, historical, provenance, result_id, pdf_sha256, recreate, deleted_note_id)
    return store_note(c, p, values, tokens, creation_token, payload_hash, historical, provenance, result_id, pdf_sha256, recreate, deleted_note_id)


def selection_note_members(c, pid, tokens):
    marks = ','.join('?' for _ in tokens)
    prior = c.execute("SELECT * FROM translation_task_note_members WHERE task_token IN (" + marks + ") AND result_id=''", tokens).fetchall()
    for token in tokens:
        rows = c.execute('SELECT id FROM translations WHERE batch=? AND paper_id=?', (token,pid)).fetchall()
        if len(rows) == 1:
            prior.extend(c.execute('SELECT * FROM translation_task_note_members WHERE task_token=? AND result_id=?', (token,rows[0]['id'])).fetchall())
    return prior


def link_translation_tasks(ctx, nid, body):
    """Associate retry results with an existing note, never create or rewrite saved content."""
    tokens = body.get('task_tokens')
    if (set(body) - {'task_tokens','pdf_sha256'} or not isinstance(tokens,list) or not 1 <= len(tokens) <= 100
            or any(not isinstance(t,str) or not re.fullmatch(r'[A-Za-z0-9_-]{16,128}',t) for t in tokens)):
        raise InvalidInput('翻译任务编号无效，请重新打开已完成的译文')
    tokens = list(dict.fromkeys(tokens))
    with ctx.lock, ctx.connect() as c:
        c.execute('BEGIN IMMEDIATE')
        saved = c.execute('SELECT * FROM notes WHERE id=?', (nid,)).fetchone()
        if not saved:
            raise NotFound('笔记已删除，不能关联新的译文')
        p = c.execute('SELECT * FROM papers WHERE id=?', (saved['paper_id'],)).fetchone()
        if body.get('pdf_sha256') != p['sha256'] or saved['anchor_sha'] and saved['anchor_sha'] != p['sha256']:
            raise Conflict(PDF_REPLACED)
        prior = selection_note_members(c,p['id'],tokens)
        if not prior or any(r['note_id'] != nid or r['paper_id'] != p['id'] for r in prior):
            raise Conflict('已保存笔记的关联已变化，请重新读取结果')
        translation_note_source(c,p,dict(saved),tokens)
        bound = {r[0] for r in c.execute('SELECT task_token FROM translation_task_note_members WHERE note_id=?',(nid,))}
        c.executemany("INSERT INTO translation_task_note_members(task_token,paper_id,note_id,result_id) VALUES(?,?,?,'')",
                      [(t,p['id'],nid) for t in tokens if t not in bound])
        return {'id':nid,'reused':True}


def store_note(c, p, values, tokens, creation_token, payload_hash, historical, provenance, result_id, pdf_sha256=None, recreate=False, deleted_note_id=None):
    if pdf_sha256 is not None:
        current = c.execute('SELECT sha256 FROM papers WHERE id=?', (p['id'],)).fetchone()
        if current is None or (current['sha256'] or '') != pdf_sha256:
            raise Conflict(PDF_REPLACED)
    if creation_token:
        receipt = c.execute('SELECT * FROM note_creation_receipts WHERE token=?', (creation_token,)).fetchone()
        if receipt:
            if receipt['paper_id'] != p['id'] or receipt['payload_hash'] != payload_hash:
                raise Conflict('该创建编号已保存其他内容，请保留草稿并核对原笔记')
            if not c.execute('SELECT 1 FROM notes WHERE id=? AND paper_id=?', (receipt['note_id'], p['id'])).fetchone():
                raise Conflict('该草稿保存的笔记已删除，不会重复创建')
            return {'id': receipt['note_id'], 'reused': True}
    replacing = None
    if tokens:
        # Keep identities independent of notes: deletion must not make a
        # repeated or delayed save recreate this logical translation task.
        placeholders = ','.join('?' for _ in tokens)
        prior = c.execute('SELECT * FROM translation_task_note_members WHERE task_token IN (' + placeholders + ') AND result_id=?', tokens + [result_id]).fetchall() if historical else selection_note_members(c,p['id'],tokens)
        if historical and not prior:
            # The live selection card may already have saved this task as
            # one note. History must reopen that identity, not duplicate it.
            prior = c.execute("SELECT * FROM translation_task_note_members WHERE task_token=? AND result_id=''", (tokens[0],)).fetchall()
        if prior:
            if any(row['paper_id'] != p['id'] for row in prior):
                raise InvalidInput('翻译任务不属于这篇论文')
            note_ids = {row['note_id'] for row in prior}
            if len(note_ids) != 1:
                raise Conflict('这些翻译任务已经分别保存为笔记，不能重新合并')
            note_id = next(iter(note_ids))
            if c.execute('SELECT 1 FROM notes WHERE id=? AND paper_id=?', (note_id, p['id'])).fetchone():
                bound = {row[0] for row in c.execute('SELECT task_token FROM translation_task_note_members WHERE note_id=?', (note_id,))}
                if not set(tokens).issubset(bound):
                    if historical:
                        raise Conflict('该任务已保存，新增任务不能覆盖原笔记')
                    translation_note_source(c, p, values, tokens)
                    c.executemany('INSERT INTO translation_task_note_members(task_token,paper_id,note_id,result_id) VALUES(?,?,?,?)', [(token,p['id'],note_id,result_id) for token in tokens if token not in bound])
                return {'id': note_id, 'reused': True}
            if not recreate or deleted_note_id != note_id:
                raise Conflict('该任务保存的笔记已删除，请主动存为笔记')
            replacing = note_id
        elif recreate:
            raise Conflict('已删除笔记的关联已变化，请重新读取结果')
        if not historical:
            provenance = translation_note_source(c, p, values, tokens)
    if historical and values.get('page') and values.get('anchor_sha') != translation_service.result_anchor(c, p['id'], result_id):
        # The PDF was replaced between reading the history result and this write: its file is no longer the one read.
        raise Conflict(PDF_REPLACED)
    c.execute('INSERT INTO notes(' + ','.join(values) + ') VALUES(' + ','.join('?' for _ in values) + ')', list(values.values()))
    if creation_token:
        c.execute('INSERT INTO note_creation_receipts VALUES(?,?,?,?,?)',
                  (creation_token, p['id'], values['id'], payload_hash, values['created']))
    if provenance:
        source_json = translation_source_snapshot(provenance, tokens, result_id)
        if replacing:
            # Rebind the existing logical result, including selection retry aliases.
            owner = c.execute('SELECT task_token,result_id FROM translation_task_notes WHERE note_id=? AND paper_id=?', (replacing,p['id'])).fetchone()
            if owner:
                c.execute('UPDATE translation_task_notes SET note_id=?,provider=?,target=?,model=?,created=?,source_json=? WHERE note_id=? AND paper_id=?',
                    (values['id'],provenance.get('source_provider', provenance.get('provider','')),provenance['target'],provenance['model'],time.time(),source_json,replacing,p['id']))
                c.execute('UPDATE translation_task_note_members SET note_id=? WHERE note_id=? AND paper_id=?', (values['id'],replacing,p['id']))
                bound={r[0] for r in c.execute('SELECT task_token FROM translation_task_note_members WHERE note_id=?',(values['id'],))}
                c.executemany('INSERT INTO translation_task_note_members(task_token,paper_id,note_id,result_id) VALUES(?,?,?,?)',
                              [(t,p['id'],values['id'],result_id) for t in tokens if t not in bound])
            else:
                raise Conflict('已删除笔记的关联已变化，请重新读取结果')
        else:
            c.execute('INSERT INTO translation_task_notes(task_token,paper_id,note_id,provider,target,model,created,result_id,source_json) VALUES(?,?,?,?,?,?,?,?,?)',
                      (tokens[0], p['id'], values['id'], provenance.get('source_provider', provenance.get('provider', '')), provenance['target'], provenance['model'], time.time(), result_id,source_json))
            c.executemany('INSERT INTO translation_task_note_members(task_token,paper_id,note_id,result_id) VALUES(?,?,?,?)', [(token, p['id'], values['id'], result_id) for token in tokens])
    record(c, p['id'], [], snapshot(c, [values['id']]))
    return {'id': values['id']}


def update_note(ctx, nid, body, c=None):
    """Edit one note in place. With c, run inside the caller's open write transaction (MCP ledger)."""
    if c is None:
        with ctx.lock, ctx.connect() as c:
            c.execute('BEGIN IMMEDIATE')
            return update_note(ctx, nid, body, c)
    before = snapshot(c, [nid])
    if not before:
        raise NotFound('笔记不存在')
    n = before[0]
    editable = {'content', 'tags', 'color', 'page'}
    if set(body) - editable - {'expected_fields'}:
        raise InvalidInput('只能修改笔记正文、标签、颜色或自由笔记页码')
    changed = set(body) & editable
    if not changed:
        return {'ok': True}
    if ('content' in body and not isinstance(body['content'], str)) or ('color' in body and not isinstance(body['color'], str)):
        raise InvalidInput('只能修改笔记正文、标签、颜色或自由笔记页码')
    expected = body.get('expected_fields')
    if not isinstance(expected, dict) or set(expected) != changed:
        raise InvalidInput('请为实际修改的笔记字段提供编辑基线')
    if any((key == 'page' and type(value) is not int) or (key == 'tags' and not isinstance(value, list)) or
           (key in {'content', 'color'} and not isinstance(value, str)) for key, value in expected.items()):
        raise InvalidInput('请为实际修改的笔记字段提供编辑基线')
    conflicts = [key for key in sorted(changed) if expected[key] != (json.loads(n[key]) if key == 'tags' else n[key])]
    if conflicts:
        raise Conflict('笔记已被其他入口修改，请保留草稿并重新核对：' + '、'.join(conflicts))
    values = {}
    if 'content' in body:
        values['content'] = note_content(body['content'])
    if 'tags' in body:
        values['tags'] = json.dumps(tags(body['tags']), ensure_ascii=False)
    if 'color' in body:
        if not isinstance(body['color'], str) or body['color'] not in COLORS:
            raise InvalidInput('标注颜色无效')
        values['color'] = body['color']
    if 'page' in body:
        p = ctx.paper(n['paper_id'])
        requested = body['page']
        # Resending the stored page is no move, even when it lies beyond a replacing PDF's last page.
        if type(requested) != int or requested != n['page'] and not 1 <= requested <= max(1, p['pages']):
            raise InvalidInput('页码无效')
        # Editors may resend the current value while changing content.
        # Only a different value is a move; preserving unknown (0) must
        # never manufacture a PDF anchor, even when the original is empty.
        if requested != n['page']:
            if n['page'] == 0:
                raise InvalidInput('来源页码未知的笔记不能补配 PDF 页码')
            if (n['quote'] or json.loads(n['rects']) or json.loads(n['segments']) or json.loads(n['geometry']) or
                    c.execute('SELECT 1 FROM ai_note_sources WHERE note_id=? AND paper_id=?', (nid, n['paper_id'])).fetchone()):
                raise InvalidInput('锚定原文的笔记不能移动到其他页')
            values['page'] = requested
            # An explicitly chosen page belongs to the current PDF, also for a note from a replaced one.
            values['anchor_sha'] = None
    values['updated'] = time.time()
    c.execute('UPDATE notes SET ' + ','.join(k + '=?' for k in values) + ' WHERE id=?', list(values.values()) + [nid])
    record(c, n['paper_id'], before, snapshot(c, [nid]))
    return {'ok': True}


def delete_note(ctx, nid, c=None):
    """Delete one note into the paper's undo history. With c, use the caller's open write transaction."""
    if c is None:
        with ctx.lock, ctx.connect() as c:
            c.execute('BEGIN IMMEDIATE')
            return delete_note(ctx, nid, c)
    before = snapshot(c, [nid])
    if not before:
        raise NotFound('笔记不存在')
    c.execute('DELETE FROM notes WHERE id=?', (nid,))
    seq = record(c, before[0]['paper_id'], before, [])
    return {'ok': True, 'history_seq': seq, 'note_id': nid, 'paper_id': before[0]['paper_id']}


def replay_history(c, pid, action, expected_seq=None):
    """Undo/redo the newest applicable step of one paper's shared 60-step note history inside c.

    Returns the affected note IDs. Web and MCP share this one stack."""
    h = c.execute('SELECT * FROM note_history WHERE paper_id=? AND undone=? ORDER BY seq ' + ('DESC' if action == 'undo' else 'ASC') + ' LIMIT 1', (pid, int(action == 'redo'))).fetchone()
    if not h:
        raise Conflict('没有可' + ('撤销' if action == 'undo' else '重做') + '的操作')
    if expected_seq is not None and h['seq'] != expected_seq:
        raise Conflict('之后已有其他笔记操作，不能撤销另一项修改')
    before, after = json.loads(h['before_json']), json.loads(h['after_json'])
    affected = sorted({n['id'] for n in before + after})
    current_origins = {nid: note_origins.for_note(c, nid) for nid in affected}
    for nid in affected:
        c.execute('DELETE FROM notes WHERE id=? AND paper_id=?', (nid, pid))
    for snapshot in before if action == 'undo' else after:
        n = {k: v for k, v in snapshot.items() if k != '_origins'}
        c.execute('INSERT INTO notes(' + ','.join(n) + ') VALUES(' + ','.join('?' for _ in n) + ')', list(n.values()))
        for origin in snapshot.get('_origins') or current_origins.get(n['id'], []):
            note_origins.bind(c, origin, n['id'], pid)
        note_origins.ensure(c, n)
    c.execute('UPDATE note_history SET undone=? WHERE seq=?', (int(action == 'undo'), h['seq']))
    return affected


def history_state(ctx, pid):
    """Undo and redo step counts of one paper."""
    ctx.paper(pid)
    with ctx.connect() as c:
        return {'undo': c.execute('SELECT count(*) FROM note_history WHERE paper_id=? AND undone=0', (pid,)).fetchone()[0], 'redo': c.execute('SELECT count(*) FROM note_history WHERE paper_id=? AND undone=1', (pid,)).fetchone()[0]}


def replay(ctx, pid, action, expected_seq=None):
    """Web undo/redo: one step in its own write transaction, then the new counts."""
    with ctx.lock, ctx.connect() as c:
        c.execute('BEGIN IMMEDIATE')
        replay_history(c, pid, action, expected_seq)
    return history_state(ctx, pid)


def reorder(ctx, pid, body):
    """Reorder notes within one page, or move one unanchored note to a target page, as one history step."""
    ids = body.get('ids', [])
    if (set(body) - {'ids', 'target_page', 'moving_id'} or not isinstance(ids, list) or not ids
            or not all(isinstance(nid, str) for nid in ids) or len(ids) != len(set(ids))):
        raise InvalidInput('排序列表无效')
    with ctx.lock, ctx.connect() as c:
        c.execute('BEGIN IMMEDIATE')
        before = snapshot(c, ids)
        if len(before) != len(ids) or any(n['paper_id'] != pid for n in before):
            raise InvalidInput('只能排序当前文献中的笔记')
        explicit = 'target_page' in body or 'moving_id' in body
        if explicit:
            target, moving_id = body.get('target_page'), body.get('moving_id')
            p = c.execute('SELECT pages FROM papers WHERE id=?', (pid,)).fetchone()
            if type(target) is not int or not p or not 1 <= target <= max(1, p['pages']) or moving_id not in ids:
                raise InvalidInput('移动目标页或笔记无效')
            moving = next(n for n in before if n['id'] == moving_id)
            if any(n['page'] != target for n in before if n['id'] != moving_id):
                raise InvalidInput('目标列表只能包含该页笔记')
            if moving['page'] != target:
                if moving['page'] < 1:
                    raise InvalidInput('来源页码未知的笔记不能补配 PDF 页码')
                try:
                    anchored = moving['quote'] or any(json.loads(moving.get(field) or empty) for field, empty in [('rects', '[]'), ('segments', '[]'), ('geometry', '{}')])
                except (ValueError, TypeError):
                    raise InvalidInput('笔记来源无法确认，原记录未修改')
                if anchored or c.execute('SELECT 1 FROM ai_note_sources WHERE note_id=? AND paper_id=?', (moving_id, pid)).fetchone():
                    raise InvalidInput('锚定笔记不能跨页移动，请保留原文来源')
                c.execute('UPDATE notes SET page=?,anchor_sha=NULL WHERE id=?', (target, moving_id))
        elif len({n['page'] for n in before}) != 1:
            raise InvalidInput('只能在同一文献的同一页内调整顺序；自由笔记请先修改页码')
        for order, nid in enumerate(ids):
            c.execute('UPDATE notes SET sort_order=? WHERE id=?', (order+1, nid))
        record(c, pid, before, snapshot(c, ids))
    return {'ok': True}


def attachments(ctx, pid):
    ctx.paper(pid)
    with ctx.connect() as c:
        return attachment_rows(c, pid)


def attachment_rows(c, pid):
    """id, name, size and created of the paper's attachments, newest first."""
    return [dict(r) for r in c.execute('SELECT id,name,size,created FROM attachments WHERE paper_id=? ORDER BY created DESC,id ASC', (pid,))]


def add_attachment(ctx, pid, filename, content):
    """Store one uploaded file (already size-checked) with the paper."""
    aid = uuid.uuid4().hex
    name = (filename or 'attachment').replace('\\', '/').split('/')[-1][:200]
    with ctx.lock, ctx.connect() as c:
        c.execute('BEGIN IMMEDIATE')
        # Reading the multipart body can outlive the route's initial paper check.
        if c.execute('SELECT 1 FROM papers WHERE id=?', (pid,)).fetchone() is None:
            raise NotFound('文献不存在')
        c.execute('INSERT INTO attachments VALUES(?,?,?,?,?,?)', (aid, pid, name, len(content), content, time.time()))
    return {'id': aid}


def attachment(ctx, aid):
    with ctx.connect() as c:
        row = c.execute('SELECT * FROM attachments WHERE id=?', (aid,)).fetchone()
    if not row:
        raise NotFound('附件不存在')
    return row


def rename_attachment(ctx, aid, body):
    if set(body) != {'name', 'expected_name'} or not isinstance(body.get('name'), str) or not isinstance(body.get('expected_name'), str):
        raise InvalidInput('请提交附件名称及编辑前名称')
    name = body['name'].strip()
    if not name or len(name) > 200 or '/' in name or '\\' in name or any(unicodedata.category(char) == 'Cc' for char in name):
        raise InvalidInput('附件名称需为1至200个字符，不能含路径分隔符或控制字符')
    with ctx.lock, ctx.connect() as c:
        c.execute('BEGIN IMMEDIATE')
        row = c.execute('SELECT id,paper_id,name,size,created FROM attachments WHERE id=?', (aid,)).fetchone()
        if not row:
            raise NotFound('附件已不存在，请保留草稿后刷新列表')
        if row['name'] != body['expected_name']:
            raise Conflict('附件已被其他入口改名，请保留草稿后核对最新名称')
        c.execute('UPDATE attachments SET name=? WHERE id=?', (name, aid))
        duplicate = bool(c.execute('SELECT 1 FROM attachments WHERE paper_id=? AND id!=? AND name=?', (row['paper_id'], aid, name)).fetchone())
        return {**dict(row), 'name': name, 'duplicate_name': duplicate}


def delete_attachment(ctx, aid):
    with ctx.lock, ctx.connect() as c:
        c.execute('BEGIN IMMEDIATE')
        c.execute('DELETE FROM attachments WHERE id=?', (aid,))
    return {'ok': True}


def organized_count(c):
    """Number of organized notes in the library (the sidebar's note total)."""
    return c.execute('SELECT COUNT(*) FROM notes WHERE organized_note(kind,content,quote)=1').fetchone()[0]


def recent_organized_count(c, start, end, excluded):
    """Organized notes created in [start, end] except the (paper_id, note_id) pairs that excluded(c) returns.

    The count and excluded(c) are read in one snapshot (BEGIN first); errors from excluded propagate."""
    c.execute('BEGIN')
    skip = excluded(c)
    return sum((row['paper_id'], row['id']) not in skip for row in c.execute(
        'SELECT id,paper_id FROM notes WHERE created>=? AND created<=? AND organized_note(kind,content,quote)=1',
        (start, end)))


# ---------------------------------------------------------------- note reads (web list, exports, MCP, ReadPaper report)
# A note with its paper title and the translation task it came from; rows go through records.unpack.
NOTE_VIEW = '''SELECT n.*,p.title paper_title,COALESCE(t.task_token,'') task_token,
    (n.anchor_sha IS NOT NULL AND n.anchor_sha IS NOT p.sha256) old_file_anchor,
    COALESCE(t.provider,'') source_provider,COALESCE(t.target,'') translation_target,
    COALESCE(t.model,'') translation_model,COALESCE(t.source_json,'{}') translation_source FROM notes n JOIN papers p ON p.id=n.paper_id
    LEFT JOIN translation_task_notes t ON t.note_id=n.id AND t.paper_id=n.paper_id'''
HISTORY_VIEW = 'SELECT seq,paper_id,before_json,after_json,undone FROM note_history'


def paper_notes(ctx, paper_id=''):
    """NOTE_VIEW rows of one paper (or of every paper when paper_id is empty), newest first, unpacked.
    A paper that does not exist raises NotFound; an existing paper without notes answers [] (PD-NTE-004)."""
    with ctx.connect() as c:
        c.execute('BEGIN')  # Body and its reliable source association share one read snapshot.
        if paper_id and not c.execute('SELECT 1 FROM papers WHERE id=?', (paper_id,)).fetchone():
            raise NotFound('文献不存在')
        rows = c.execute(NOTE_VIEW + (' WHERE n.paper_id=?' if paper_id else '') + ' ORDER BY n.created DESC', (paper_id,) if paper_id else ()).fetchall()
        sources = {row['note_id']: row for row in c.execute('''SELECT a.* FROM ai_note_sources a
            JOIN notes n ON n.id=a.note_id AND n.paper_id=a.paper_id''' +
            (' WHERE n.paper_id=?' if paper_id else ''), (paper_id,) if paper_id else ())}
    # Local import avoids the save-use-case's dependency on this note service.
    from backend.notes import ai_results
    notes = [unpack(r) | {'old_file_anchor': bool(r['old_file_anchor'])} for r in rows]
    return [ai_results.reading_projection(note, sources[note['id']]) if note['id'] in sources else note for note in notes]


def note_views(c, nid=None):
    """NOTE_VIEW rows of one note (a list of at most one) or, with nid None, of every note, ordered by id."""
    if nid is None:
        return c.execute(NOTE_VIEW + ' ORDER BY n.id').fetchall()
    return c.execute(NOTE_VIEW + ' WHERE n.id=? ORDER BY n.id', (nid,)).fetchall()


def note_view(c, nid):
    """The NOTE_VIEW row of one note, or None."""
    return c.execute(NOTE_VIEW + ' WHERE n.id=?', (nid,)).fetchone()


def history_rows(c, pid=None):
    """seq, paper_id, before/after snapshots and undone of the paper's history steps (every paper's with pid None), oldest first."""
    if pid is None:
        return [dict(row) for row in c.execute(HISTORY_VIEW + ' ORDER BY seq')]
    return [dict(row) for row in c.execute(HISTORY_VIEW + ' WHERE paper_id=? ORDER BY seq', (pid,))]


def history_snapshots(c, pid):
    """The paper's before/after snapshots, newest step first (a cursor; callers may stop early)."""
    return c.execute('SELECT before_json,after_json FROM note_history WHERE paper_id=? ORDER BY seq DESC', (pid,))


def exists(c, nid):
    """The note's row marker, or None."""
    return c.execute('SELECT 1 FROM notes WHERE id=?', (nid,)).fetchone()


def anchor(c, nid, pid):
    """id, paper_id, page, rects and segments of the note when it belongs to the paper, or None."""
    return c.execute('SELECT id,paper_id,page,rects,segments FROM notes WHERE id=? AND paper_id=?',(nid,pid)).fetchone()


def insert_converted(c, values):
    """Store one note converted from an archived external source unless its id exists; no history step is recorded.

    values: (id, paper_id, page, kind, content, quote, rects, color, tags, created, updated, segments, sort_order)."""
    c.execute('''INSERT OR IGNORE INTO notes(id,paper_id,page,kind,content,quote,rects,color,tags,created,updated,segments,sort_order)
                            VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)''', values)


PDF_REPLACED = 'PDF 已被替换，请重新打开论文；本次修改未保存'


def _has_file_anchor(n):
    """Whether a note row or snapshot points into its PDF: a page, quoted text or coordinates (PD-REF-003)."""
    try:
        return bool((type(n.get('page')) is int and n['page'] > 0) or n.get('quote') or
                    any(json.loads(n.get(field) or empty) for field, empty in (('rects', '[]'), ('segments', '[]'), ('geometry', '{}'))))
    except (ValueError, TypeError):
        return True  # unreadable coordinates are never trusted on another file


def mark_old_file_anchors(c, pid, sha):
    """Inside the caller's transaction, mark the paper's notes anchored to its current PDF as anchored to the PDF with
    `sha`, which is being replaced. The undo history snapshots get the same mark, so undo/redo never brings an old
    anchor back as one on the new file. Content, quotes and coordinates are kept. Returns the marked note IDs."""
    rows = c.execute('SELECT id,page,quote,rects,segments,geometry FROM notes WHERE paper_id=? AND anchor_sha IS NULL', (pid,)).fetchall()
    ids = [r['id'] for r in rows if _has_file_anchor(dict(r))]
    c.executemany('UPDATE notes SET anchor_sha=? WHERE id=?', [(sha, nid) for nid in ids])
    for h in c.execute('SELECT seq,before_json,after_json FROM note_history WHERE paper_id=?', (pid,)).fetchall():
        sides = [json.loads(h['before_json']), json.loads(h['after_json'])]
        changed = False
        for n in (n for side in sides for n in side):
            if not n.get('anchor_sha') and _has_file_anchor(n):
                n['anchor_sha'] = sha
                changed = True
        if changed:
            c.execute('UPDATE note_history SET before_json=?,after_json=? WHERE seq=?', (json.dumps(sides[0]), json.dumps(sides[1]), h['seq']))
    return ids


# The notes part of a backup restore (settings/restore.py), inside the restore's transaction `c`.

# Notes tables whose backup rows are merged after the papers; existing rows win.
BACKUP_TABLES = ('notes', 'note_creation_receipts', 'translation_task_notes', 'translation_task_note_members', 'attachments',
                 'ai_answer_notes', 'ai_note_sources')


def portable_backup_rows(c, table, cols):
    if table != 'ai_note_sources':
        raise RuntimeError('not a notes portable projection')
    return c.execute('SELECT ' + ','.join('s.' + col for col in cols) +
                     ' FROM ai_note_sources s WHERE EXISTS(SELECT 1 FROM notes n WHERE n.id=s.note_id)')
# Tag of a conflict copy: the backup's version of a note or attachment whose id exists here with other content (PD-DAT-004/005).
CONFLICT_TAG = 'restore-conflict'
# What a note says: two versions of one note id differ when any of these differ (created/updated/sort order do not count).
NOTE_CONTENT = ('paper_id', 'page', 'kind', 'content', 'quote', 'rects', 'color', 'tags', 'segments', 'geometry', 'anchor_sha')


def _conflict_id(source_id, digest):
    """The id of a backup version's conflict copy, the same on every restore of that version, so a repeat adds nothing."""
    return hashlib.sha256(('restore-conflict\0' + source_id + '\0' + digest).encode()).hexdigest()[:32]



def _insert(c, table, cols, d):
    return c.execute('INSERT OR IGNORE INTO ' + table + '(' + ','.join(cols) + ') VALUES(' + ','.join('?' for _ in cols) + ')', [d[k] for k in cols]).rowcount


def _merge_notes(c, cols, rows, source=None):
    """Merge current content by portable origin; missing notes are restored normally."""
    source = source or {'library_id': library_identity.read(c), 'origins': {}}
    source.setdefault('note_ids', {})
    result = {'new': 0, 'existing': 0, 'conflicts': [], 'added': [], 'papers': set()}
    compared = [k for k in NOTE_CONTENT if k in cols]
    for d in rows:
        origins = source.get('origins', {}).get(d['id']) or [{
            'source_library_id': source['library_id'], 'source_note_id': d['id'], 'variant': '', 'provenance': 'backup'}]
        canonical = origins[0]
        local_id = next((note_origins.local(c, o) for o in origins if note_origins.local(c, o)), None)
        source['note_ids'][d['id']] = local_id or d['id']
        local = c.execute('SELECT * FROM notes WHERE id=?', (local_id,)).fetchone() if local_id else None
        if local is None:
            nid = local_id or d['id']
            if c.execute('SELECT 1 FROM notes WHERE id=?', (nid,)).fetchone():
                nid = _conflict_id(canonical['source_library_id'] + ':' + canonical['source_note_id'], canonical.get('variant', ''))
            copy = {**d, 'id': nid}
            source['note_ids'][d['id']] = nid
            _insert(c, 'notes', cols, copy)
            for origin in origins:
                note_origins.bind(c, origin, nid, d['paper_id'])
            result['new'] += 1
            result['added'].append(d['id'])
            result['papers'].add(d['paper_id'])
            continue
        if all(local[k] == d[k] for k in compared):
            for origin in origins:
                note_origins.bind(c, origin, local['id'], d['paper_id'])
            result['existing'] += 1
            continue
        digest = hashlib.sha256(json.dumps([d[k] for k in compared], ensure_ascii=False, default=str).encode()).hexdigest()
        origin = {**canonical, 'variant': digest}
        nid = note_origins.local(c, origin) or _conflict_id(canonical['source_library_id'] + ':' + canonical['source_note_id'], digest)
        copy = {**d, 'id': nid}
        source['note_ids'][d['id']] = nid
        if 'tags' in cols:
            try:
                previous = json.loads(d['tags'] or '[]')
            except (ValueError, TypeError):
                previous = []
            copy['tags'] = json.dumps(list(previous) + ([CONFLICT_TAG] if CONFLICT_TAG not in previous else []), ensure_ascii=False)
        if _insert(c, 'notes', cols, copy):
            note_origins.bind(c, origin, nid, d['paper_id'])
            result['added'].append(copy['id'])
            result['papers'].add(d['paper_id'])
            result['conflicts'].append({'note_id': d['id'], 'copy_id': copy['id'], 'paper_id': d['paper_id'], 'page': d.get('page')})
        else:
            result['existing'] += 1
    return result


def backup_provenance(old, tables, library_id):
    origins = {}
    if 'note_origins' in tables:
        for row in old.execute('SELECT o.* FROM note_origins o JOIN notes n ON n.id=o.local_note_id ORDER BY o.source_library_id,o.source_note_id,o.variant'):
            d = dict(row)
            if (not re.fullmatch(r'[a-f0-9]{32}', str(d['source_library_id']))
                    or not re.fullmatch(r'[a-f0-9]{32}', str(d['source_note_id']))
                    or d['variant'] and not re.fullmatch(r'[a-f0-9]{64}', str(d['variant']))):
                raise InvalidInput('笔记来源身份或副本版本无效')
            origins.setdefault(d['local_note_id'], []).append(d)
    return {'library_id': library_id, 'origins': origins}


def _merge_attachments(c, cols, rows):
    """Attachments by owning paper and content hash (PD-DAT-005): the same bytes on the same paper are already here;
    an id here with other bytes keeps both, the backup's under a conflict-copy id."""
    result = {'new': 0, 'existing': 0, 'conflicts': []}
    for d in rows:
        digest = hashlib.sha256(d.get('content') or b'').hexdigest()
        same = [r for r in c.execute('SELECT id,content FROM attachments WHERE paper_id=?', (d['paper_id'],))
                if hashlib.sha256(r['content'] or b'').hexdigest() == digest]
        if same:
            result['existing'] += 1
            continue
        if c.execute('SELECT 1 FROM attachments WHERE id=?', (d['id'],)).fetchone():
            copy = {**d, 'id': _conflict_id(d['id'], digest)}
            if _insert(c, 'attachments', cols, copy):
                result['conflicts'].append({'attachment_id': d['id'], 'copy_id': copy['id'], 'paper_id': d['paper_id'], 'name': d.get('name')})
            else:
                result['existing'] += 1
            continue
        _insert(c, 'attachments', cols, d)
        result['new'] += 1
    return result


def merge_backup_rows(c, table, cols, rows, source=None):
    """Merge the backup rows (dicts) of one notes table, columns `cols`, in order; nothing here is overwritten.

    Returns {'new', 'existing'} counts; notes add 'conflicts', 'added' (note ids written) and 'papers'
    (paper ids whose notes changed), attachments add 'conflicts'. Receipts and task-note links are kept by key."""
    if table not in BACKUP_TABLES:
        raise RuntimeError('not a notes backup table: ' + table)
    if table == 'notes':
        return _merge_notes(c, cols, rows, source)
    if table == 'attachments':
        return _merge_attachments(c, cols, rows)
    if table in {'ai_answer_notes', 'ai_note_sources'}:
        from backend.notes import ai_results
        return ai_results.merge_backup_rows(c, table, cols, rows, (source or {}).get('note_ids'))
    counts = {'new': 0, 'existing': 0}
    for d in rows:
        if table == 'translation_task_notes' and 'source_json' in d:
            try:
                saved = json.loads(d['source_json'])
                if (not isinstance(saved, dict) or set(saved) - {'mode','partial','completeness_known','source_pages','task_tokens','result_ids'}
                        or any(key in saved and type(saved[key]) is not bool for key in ('partial','completeness_known'))
                        or 'mode' in saved and saved['mode'] not in translation_service.MODES | {'unknown'}):
                    raise ValueError()
                for key in ('source_pages','task_tokens','result_ids'):
                    if key not in saved:continue
                    if not isinstance(saved[key],list) or len(saved[key]) > 2000:raise ValueError()
                    if key=='source_pages':
                        if any(type(value) is not int or not 1<=value<=1500 for value in saved[key]):raise ValueError()
                    elif any(not isinstance(value,str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,128}',value) for value in saved[key]):raise ValueError()
            except (ValueError,TypeError):
                raise InvalidInput('备份中的译文笔记来源无效')
        counts['new' if _insert(c, table, cols, d) else 'existing'] += 1
    return counts


def reset_history(c, paper_ids):
    """Clear the undo/redo history of papers whose notes a restore changed, in the restore's transaction (PD-DAT-006)."""
    c.executemany('DELETE FROM note_history WHERE paper_id=?', [(pid,) for pid in sorted(paper_ids)])
