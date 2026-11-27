"""Save an AI answer from its authoritative result identity, without a client-composed source.

The durable answer-to-note association outlives ephemeral creation receipts and deleted chats. A deleted
note requires a separate explicit recreation decision bound to the deleted note ID, so delayed retries
cannot resurrect it. Each saved note has its own question/answer/source copy and inline portable figure.
"""
import hashlib
import json
import time
import uuid

from backend.shared.errors import Conflict, InvalidInput
from backend.translation import chat_records
from backend.notes import service
from backend.notes.rules import note_content

BACKUP_TABLES = ('ai_answer_notes', 'ai_note_sources')


def migrate(c):
    c.execute('''CREATE TABLE IF NOT EXISTS ai_answer_notes(
        answer_id TEXT PRIMARY KEY, paper_id TEXT NOT NULL, note_id TEXT NOT NULL,
        generation INTEGER NOT NULL DEFAULT 0, created REAL NOT NULL,
        FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE)''')
    c.execute('''CREATE TABLE IF NOT EXISTS ai_note_sources(
        note_id TEXT PRIMARY KEY, answer_id TEXT NOT NULL, paper_id TEXT NOT NULL,
        question TEXT NOT NULL, answer TEXT NOT NULL, source_json TEXT NOT NULL, created REAL NOT NULL,
        FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE)''')
    c.execute('CREATE INDEX IF NOT EXISTS ai_note_sources_paper ON ai_note_sources(paper_id)')


def _state(c, answer_id):
    row = c.execute('SELECT * FROM ai_answer_notes WHERE answer_id=?', (answer_id,)).fetchone()
    if not row:
        return {'status': 'unsaved', 'answer_id': answer_id, 'note_id': None}
    exists = c.execute('SELECT 1 FROM notes WHERE id=? AND paper_id=?', (row['note_id'], row['paper_id'])).fetchone()
    return {'status': 'saved' if exists else 'deleted', 'answer_id': answer_id,
            'note_id': row['note_id'], 'generation': row['generation']}


def note_state(ctx, answer_id):
    with ctx.connect() as c:
        state = _state(c, answer_id)
        if state['status'] == 'unsaved':
            chat_records.answer_snapshot(c, answer_id)  # Validate even when nothing is saved yet.
        return state


def source_content(result, edited_content=None):
    """Render a portable document from the retained source, never an editable stored body."""
    source = result['source']
    parts = ['## 问题', result['question'] or '历史问题未知；未按相邻聊天猜测。',
             '## 笔记内容（基于 AI 回答编辑）' if edited_content is not None else '## AI 回答',
             edited_content if edited_content is not None else result['content'], '## 来源']
    if source.get('status') != 'known':
        parts.append('来源未知：历史回答缺少可靠的原问题、PDF 版本或页码，未关联当前页面。')
    else:
        parts += [str(source.get('paper_title') or result['paper_id']),
                  'PDF SHA-256: ' + (source.get('pdf_sha256') or '未知'),
                  '来源页码: ' + ', '.join(str(p) for p in source.get('pages', []))]
        for segment in source.get('segments', []):
            parts.append('### 第 %s 页选区\n\n%s' % (segment['page'], segment.get('quote', '')))
        for figure in source.get('figures', []):
            parts.append('### 第 %s 页图表%s\n\n区域: %s\n\n![发送时的图表](%s)' % (
                figure['page'], (' · ' + figure['label']) if figure.get('label') else '',
                json.dumps(figure['rect']), figure['image']))
    parts += ['模型: %s · %s · %s' % (source.get('provider') or '未知', source.get('model') or '未知', source.get('service_host') or '未知'),
              '发送时间: %s；回答时间: %s；完整性: %s' % (source.get('sent_at', '未知'), source.get('answered_at', '未知'), source.get('state', 'unknown')),
              'AI 回答 ID: ' + result['answer_id']]
    return '\n\n'.join(parts)


def reading_projection(note, saved_source):
    """Expose reliable provenance without rewriting any saved body.

    Older AI saves embedded our entire generated document in content. Only the
    exact generated header and authoritative source suffix can be separated for
    reading/editing; a user-modified header/source stays verbatim. No association
    is inferred from the note kind, quote, headings or nearby chat messages.
    """
    source = {'answer_id': saved_source['answer_id'], 'question': saved_source['question'],
              'answer': saved_source['answer'], 'source': json.loads(saved_source['source_json'])}
    result = {'answer_id': source['answer_id'], 'paper_id': note['paper_id'],
              'question': source['question'], 'content': source['answer'], 'source': source['source']}
    content = note['content']
    for edited in (None, ''):
        # Empty-body templates yield the exact boundary, including all original
        # source fields and images. They cannot consume an arbitrary "## 来源".
        template = source_content({**result, 'content': ''}, edited)
        heading = '## 笔记内容（基于 AI 回答编辑）' if edited is not None else '## AI 回答'
        prefix = '## 问题\n\n' + (result['question'] or '历史问题未知；未按相邻聊天猜测。') + '\n\n' + heading + '\n\n'
        suffix = template[len(prefix):]
        if content.startswith(prefix) and content.endswith(suffix) and len(content) >= len(prefix) + len(suffix):
            content = content[len(prefix):len(content)-len(suffix)]
            break
    return {**note, 'ai_source': source, 'personal_content': content}


def export_content(note):
    """Keep the complete original source in offline exports after chat deletion."""
    saved = note.get('ai_source')
    if not saved:
        return note['content']
    return source_content({'answer_id': saved['answer_id'], 'paper_id': note['paper_id'],
                           'question': saved['question'], 'content': saved['answer'], 'source': saved['source']},
                          None if note['personal_content'] == saved['answer'] else note['personal_content'])


def save_answer(ctx, answer_id, body):
    if set(body) - {'recreate', 'deleted_note_id', 'edited_content'} or ('recreate' in body and type(body['recreate']) is not bool):
        raise InvalidInput('AI 笔记只能从服务端回答快照保存，不接受客户端来源或页码')
    if 'edited_content' in body and not isinstance(body['edited_content'], str):
        raise InvalidInput('编辑后的笔记内容无效')
    with ctx.lock, ctx.connect() as c:
        c.execute('BEGIN IMMEDIATE')
        prior = _state(c, answer_id)
        if prior['status'] == 'saved':
            return {**prior, 'id': prior['note_id'], 'reused': True}
        if prior['status'] == 'deleted' and not (body.get('recreate') is True and body.get('deleted_note_id') == prior['note_id']):
            raise Conflict('原笔记已删除；只有明确选择重新保存才会创建新笔记')
        if prior['status'] == 'unsaved' and (body.get('recreate') or body.get('deleted_note_id')):
            raise InvalidInput('没有已删除的原笔记可重新保存')
        # A previously saved answer remains a usable source even after its chat is removed.
        saved_source = c.execute('SELECT * FROM ai_note_sources WHERE note_id=?', (prior['note_id'],)).fetchone() if prior['note_id'] else None
        result = ({'answer_id': answer_id, 'paper_id': saved_source['paper_id'], 'question': saved_source['question'],
                   'content': saved_source['answer'], 'source': json.loads(saved_source['source_json'])} if saved_source
                  else chat_records.answer_snapshot(c, answer_id))
        p, source = ctx.paper(result['paper_id']), result['source']
        sha = source.get('pdf_sha256') or ''
        anchored = source.get('status') == 'known' and len(sha) == 64
        parts = source.get('segments', []) if anchored else []
        figures = source.get('figures', []) if anchored else []
        pages = source.get('pages', []) if anchored else []
        page = parts[0]['page'] if parts else figures[0]['page'] if figures else pages[0] if pages else 0
        now, nid = time.time(), uuid.uuid4().hex
        values = {'id': nid, 'paper_id': p['id'], 'page': page, 'kind': 'summary',
                  'content': note_content(body.get('edited_content', result['content'])), 'quote': '\n\n'.join(part.get('quote', '') for part in parts),
                  'rects': json.dumps(parts[0].get('rects', []) if parts else []),
                  'segments': json.dumps(parts, ensure_ascii=False), 'geometry': '{}', 'color': 'yellow',
                  'created': now, 'updated': now, 'sort_order': now, 'tags': '[]'}
        if anchored and page:
            values['anchor_sha'] = sha  # Always the original file, even after PDF replacement.
        generation = prior.get('generation', -1) + 1
        token = 'aianswer_' + hashlib.sha256(answer_id.encode()).hexdigest() + '_' + str(generation)
        digest = hashlib.sha256(values['content'].encode()).hexdigest()
        service.store_note(c, p, values, [], token, digest, False, None, '')
        c.execute('INSERT INTO ai_note_sources VALUES(?,?,?,?,?,?,?)',
                  (nid, answer_id, p['id'], result['question'], result['content'], json.dumps(source, ensure_ascii=False), now))
        c.execute('INSERT INTO ai_answer_notes VALUES(?,?,?,?,?) ON CONFLICT(answer_id) DO UPDATE SET note_id=excluded.note_id,generation=excluded.generation,created=excluded.created',
                  (answer_id, p['id'], nid, generation, now))
        return {'status': 'saved', 'answer_id': answer_id, 'note_id': nid, 'id': nid, 'generation': generation, 'reused': False}


def merge_backup_rows(c, table, cols, rows, note_ids=None):
    """Notes owner supplies portable-origin note-ID remapping; existing decisions always win."""
    if table not in BACKUP_TABLES:
        raise RuntimeError('not an AI note backup table: ' + table)
    counts = {'new': 0, 'existing': 0}
    for row in rows:
        values = dict(row)
        if table == 'ai_note_sources':
            chat_records.validate_source_json(values['source_json'])
        if note_ids:
            values['note_id'] = note_ids.get(values['note_id'], values['note_id'])
        added = c.execute('INSERT OR IGNORE INTO ' + table + '(' + ','.join(cols) + ') VALUES(' + ','.join('?' for _ in cols) + ')', [values[k] for k in cols]).rowcount
        counts['new' if added else 'existing'] += 1
    return counts
