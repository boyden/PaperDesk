"""Durable AI turn identities and immutable source snapshots, owned by translation.

Sources are captured from the validated prepared request before its first outbound call. Legacy rows are
explicitly unknown: chronology, a neighbour question and the current PDF are never provenance evidence.
"""
import base64
import json
import math
import re
import time
import uuid

from backend.shared.errors import Conflict, InvalidInput, NotFound
from backend.translation import chat_kinds

BACKUP_TABLES = ('ai_turns',)


def migrate(c):
    c.execute('''CREATE TABLE IF NOT EXISTS ai_turns(
        id TEXT PRIMARY KEY, paper_id TEXT NOT NULL, question_id TEXT NOT NULL UNIQUE,
        answer_id TEXT NOT NULL UNIQUE, question TEXT NOT NULL, source_json TEXT NOT NULL,
        answer TEXT, state TEXT NOT NULL, created REAL NOT NULL, answered REAL,
        FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE)''')
    c.execute('CREATE INDEX IF NOT EXISTS ai_turns_paper ON ai_turns(paper_id,created)')
    # Startup never replays an interrupted model call. Its source remains available for explicit recovery.
    c.execute("UPDATE ai_turns SET state='interrupted' WHERE state='sending' AND answer IS NULL")


def begin_turn(ctx, item):
    """Called once at the explicit send boundary, never during preview. Internal context retries reuse it."""
    if item.get('ai_turn_id'):
        return item['ai_turn_id']
    source = dict(item.get('source_snapshot') or {})
    # Older prepared requests cannot safely acquire sources from the page open at send time.
    source.setdefault('status', 'unknown')
    source['sent_at'] = time.time()
    validate_source_json(json.dumps(source))
    turn, question_id, answer_id = (uuid.uuid4().hex for _ in range(3))
    with ctx.lock, ctx.connect() as c:
        c.execute('INSERT INTO ai_turns VALUES(?,?,?,?,?,?,NULL,?,?,NULL)',
                  (turn, item['pid'], question_id, answer_id, item['question'],
                   json.dumps(source, ensure_ascii=False), 'sending', source['sent_at']))
    item['ai_turn_id'], item['answer_id'] = turn, answer_id
    return turn


def record_chat(c, pid, question, content, kind, turn_id=None, partial=False):
    """The single current chats writer. Returns the stable assistant ID for structured AI turns."""
    if kind not in {chat_kinds.AI, chat_kinds.LOOKUP, chat_kinds.TRANSLATION, chat_kinds.UNFINISHED}:
        raise RuntimeError('Every chat writer must specify its kind')
    now = time.time()
    turn = c.execute('SELECT * FROM ai_turns WHERE id=?', (turn_id,)).fetchone() if turn_id else None
    if turn_id and not turn:
        raise InvalidInput('AI 回答身份不存在')
    if turn:
        if turn['state'] == 'deleted':
            raise Conflict('该 AI 回答已删除，不会由迟到结果恢复')
        if turn['paper_id'] != pid or turn['question'] != question:
            raise Conflict('AI 回答与发送时的问题不一致')
        if turn['answer'] is not None:
            if turn['answer'] != content:
                raise Conflict('该 AI 回答已经完成，不可覆盖')
            return turn['answer_id']
        qid, aid = turn['question_id'], turn['answer_id']
        # Chat chronology is commit order so a late completion remains newer than a context snapshot boundary.
        # The immutable sent_at is separately retained in the turn source.
        updated = c.execute("UPDATE ai_turns SET answer=?,state=?,answered=? WHERE id=? AND answer IS NULL AND state<>'deleted'",
                            (content, 'unfinished' if kind == chat_kinds.UNFINISHED else 'partial' if partial else 'complete', time.time(), turn_id)).rowcount
        if not updated:
            prior = c.execute('SELECT answer,state FROM ai_turns WHERE id=?', (turn_id,)).fetchone()
            if prior and prior['answer'] == content and prior['state'] != 'deleted':
                return aid
            raise Conflict('该 AI 回答已完成或删除，不会由迟到结果覆盖')
    else:
        qid, aid = uuid.uuid4().hex, uuid.uuid4().hex
    c.executemany('INSERT INTO chats(id,paper_id,role,content,created,kind) VALUES(?,?,?,?,?,?)',
                  [(qid, pid, 'user', question, now, kind), (aid, pid, 'assistant', content, now + .001, kind)])
    return aid


def _source(turn):
    source = json.loads(turn['source_json'])
    return {**source, 'turn_id': turn['id'], 'answer_id': turn['answer_id'],
            'question': turn['question'], 'state': turn['state'], 'answered_at': turn['answered']}


def chats(ctx, pid):
    with ctx.connect() as c:
        turns = list(c.execute('SELECT * FROM ai_turns WHERE paper_id=?', (pid,)))
        by_message = {mid: turn for turn in turns for mid in (turn['question_id'], turn['answer_id'])}
        rows = [dict(r) for r in c.execute('SELECT * FROM chats WHERE paper_id=? AND ' + chat_kinds.SHOWN + ' ORDER BY created,id', (pid,))]
        for row in rows:
            turn = by_message.get(row['id'])
            row['answer_id'] = turn['answer_id'] if turn else row['id'] if row['role'] == 'assistant' else None
            row['provenance'] = _source(turn) if turn else {'status': 'unknown', 'state': 'unknown'}
        return rows



def turn_sources(ctx, pid, turn_ids):
    """Read the same durable provenance as saved chats for a reopened active question."""
    ids = list(dict.fromkeys(turn_ids))
    if not ids:
        return {}
    with ctx.connect() as c:
        rows = c.execute('SELECT * FROM ai_turns WHERE paper_id=? AND id IN (' +
                         ','.join('?' for _ in ids) + ')', (pid, *ids)).fetchall()
    return {row['id']: _source(row) for row in rows}

def answer_snapshot(c, answer_id):
    """Public immutable result projection consumed by notes, in the caller's write transaction."""
    turn = c.execute('SELECT * FROM ai_turns WHERE answer_id=?', (answer_id,)).fetchone()
    if turn:
        if turn['state'] == 'deleted':
            raise NotFound('AI 回答已删除')
        if turn['answer'] is None:
            raise Conflict('AI 回答尚未完成，不能保存为笔记')
        return {'answer_id': answer_id, 'paper_id': turn['paper_id'], 'question': turn['question'],
                'content': turn['answer'], 'source': _source(turn)}
    row = c.execute('SELECT * FROM chats WHERE id=? AND role=\'assistant\' AND ' + chat_kinds.SHOWN, (answer_id,)).fetchone()
    if not row:
        raise NotFound('AI 回答不存在')
    return {'answer_id': answer_id, 'paper_id': row['paper_id'], 'question': '', 'content': row['content'],
            'source': {'status': 'unknown', 'state': 'unknown', 'sent_at': row['created'],
                       'answer_id': answer_id, 'question': ''}}


def mark_deleted(c, pid, answer_id):
    # Keep the surviving question's immutable source, erase the deleted chat answer itself.
    c.execute("UPDATE ai_turns SET answer=NULL,state='deleted' WHERE paper_id=? AND answer_id=?", (pid, answer_id))


def finish_without_answer(ctx, item, state):
    with ctx.connect() as c:
        c.execute('UPDATE ai_turns SET state=? WHERE id=? AND answer IS NULL AND state<>?',
                  (state, item.get('ai_turn_id'), 'deleted'))


def validate_source_json(value):
    """Portable sources may contain local PNG snapshots, never remote URLs or active markup images."""
    try:
        source = json.loads(value)
        if not isinstance(source, dict):
            raise ValueError('not an object')
        if source.get('status') == 'known':
            pages = source['pages']
            if (not isinstance(source.get('paper_id'), str) or
                    not isinstance(source.get('pdf_sha256'), str) or
                    source['pdf_sha256'] and not re.fullmatch(r'[a-f0-9]{64}', source['pdf_sha256']) or
                    not isinstance(pages, list) or any(type(page) is not int or page < 1 for page in pages) or
                    type(source.get('total_pages')) is not int or source['total_pages'] < max(pages, default=0)):
                raise ValueError('invalid paper source')
            parts = source.get('segments', [])
            if not isinstance(parts, list):
                raise ValueError('invalid selection')
            for part in parts:
                if not isinstance(part, dict) or part.get('page') not in pages or not isinstance(part.get('quote'), str):
                    raise ValueError('invalid selection source')
                positions = part.get('rects', [])
                if not isinstance(positions, list):
                    raise ValueError('invalid selection positions')
                for rect in positions:
                    if not isinstance(rect, list) or len(rect) != 4 or any(type(v) not in (int, float) or not math.isfinite(v) or not 0 <= v <= 1 for v in rect):
                        raise ValueError('invalid selection position')
        for figure in source.get('figures', []):
            image = figure['image']
            if not isinstance(image, str) or not re.fullmatch(r'data:image/png;base64,[A-Za-z0-9+/=]+', image):
                raise ValueError('not a portable PNG')
            data = base64.b64decode(image.split(',', 1)[1], validate=True)
            if not data.startswith(b'\x89PNG\r\n\x1a\n'):
                raise ValueError('invalid PNG')
            rect = figure['rect']
            if (type(figure['page']) is not int or figure['page'] < 1 or not isinstance(rect, list) or len(rect) != 4 or
                    any(type(v) not in (int, float) or not math.isfinite(v) or not 0 <= v <= 1 for v in rect) or rect[2] <= 0 or rect[3] <= 0):
                raise ValueError('invalid figure position')
        return source
    except (ValueError, TypeError, KeyError) as error:
        raise InvalidInput('AI 来源快照或图片格式无效') from error


def merge_backup_rows(c, table, cols, rows):
    if table not in BACKUP_TABLES:
        raise RuntimeError('not an AI turn backup table: ' + table)
    counts = {'new': 0, 'existing': 0}
    for row in rows:
        values = dict(row)
        validate_source_json(values['source_json'])
        if values['state'] == 'sending':
            values['state'] = 'interrupted'
        added = c.execute('INSERT OR IGNORE INTO ai_turns(' + ','.join(cols) + ') VALUES(' + ','.join('?' for _ in cols) + ')', [values[k] for k in cols]).rowcount
        counts['new' if added else 'existing'] += 1
    return counts


def portable_backup_rows(c, table, cols):
    """Current question sources remain user data even when only their assistant answer was deleted."""
    if table not in BACKUP_TABLES:
        raise RuntimeError('not an AI turn backup table: ' + table)
    result = []
    for row in c.execute('SELECT * FROM ai_turns ORDER BY id'):
        values = dict(row)
        question_exists = c.execute("SELECT 1 FROM chats WHERE id=? AND role='user'", (values['question_id'],)).fetchone()
        if values['state'] == 'deleted':
            values['answer'] = None
            if not question_exists:
                values['question'], values['source_json'] = '', '{"status":"deleted"}'
        if values['state'] == 'sending':
            values['state'] = 'interrupted'
        result.append([values[key] for key in cols])
    return result
