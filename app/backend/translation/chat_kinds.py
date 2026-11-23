"""What each chats row is (HOF-20261122-019 r1, PD-AI-001, PD-AI-007): `chats.kind`.

Word lookups and selection/page/full translations are recorded in the same chats table as the AI reading
conversation. Every writer now sets `kind` (service.record_chat): 'ai' for an assistant question and its answer,
'lookup' for a dictionary lookup, 'translation' for a translation. The AI page (service.chats) and the conversation
sent as context (assistant.newer_turns/history_turns) read only CONVERSATION rows: 'ai', and NULL, a row recorded
before kinds existed that the upgrade below could not classify. Such an unknown row stays where it always was, in
the AI page and its conversation, so nothing is hidden by guessing. Lookups and translations stay viewable in the
translation panel's history, which reads the translations tables, not chats.

The one-time upgrade (`migrate`, version UPGRADE) classifies old rows only by the exact questions PaperDesk itself
wrote for its lookups and translations (LEGACY_QUESTIONS), plus the answer recorded with such a question (the next
row of the paper, written in the same insert 1 ms later). The kind of a "使用 <engine> 查询所选内容" question is
read from its answer's own section label (**释义** lookup, **译文** translation); without one it stays unknown. A user's
own question is never classified by its wording, length or being a single word. No row is deleted and no content or
time changes (checked before commit); the report in translation_history_upgrades lists every classified id, so
`UPDATE chats SET kind=NULL WHERE id IN (...)` with those ids restores the previous state. A backup restored from
before kinds existed is classified the same way, for its newly merged rows only (service.merge_backup_rows).
"""
import hashlib
import json
import re
import time

AI, LOOKUP, TRANSLATION = 'ai', 'lookup', 'translation'
# An AI question whose streamed answer was stopped or broken off (PD-AI-001 回答流式显示, HOF-20261122-024): the question
# and the text received, marked unfinished in its content (service.UNFINISHED_NOTE). Shown on the AI page and deletable,
# but never part of the conversation sent as context or compacted.
UNFINISHED = 'ai_unfinished'
# The rows of the AI reading conversation: AI questions and answers, and old rows of unknown kind.
CONVERSATION = "(kind IS NULL OR kind='ai')"
# The rows the AI page shows: the conversation and unfinished answers.
SHOWN = "(kind IS NULL OR kind IN ('ai','ai_unfinished'))"
UPGRADE = 'chat-kind-r1'

# Questions only PaperDesk wrote for a lookup or translation, as stored (full match), and the kind each records;
# None: the kind is read from the answer. Current: service.chat_question, plans.py. Earlier versions (git c382500,
# b0d52fd): the reader's fixed button questions and the model translation task line.
LEGACY_QUESTIONS = [
    (re.compile(r'使用 .+ 查询所选内容'), None),
    (re.compile(r'翻译所选文字|翻译全文|翻译第 \d+ 页'), TRANSLATION),
    (re.compile(r'完整翻译所提供原文为.+，保留页码、公式、数字与引用标号。', re.S), TRANSLATION),
    # '完整翻译当前页面。' is left out on purpose (user decision 2026-11-22): those old page translations have no copy in
    # the translation history, so they stay unknown and keep showing on the AI page.
    (re.compile(r'完整翻译所有页面，保留页码。|完整翻译所有提供的页面，保留页码。'
                r'|完整翻译所选文字，保留公式、数字和引用标号。|翻译以下选中内容，并解释其中的专业术语。'), TRANSLATION),
    (re.compile(r'查询单词或短语释义'), LOOKUP),
]
# The answer of such a question was inserted together with it, `created` 1 ms later.
ANSWER_GAP = 0.01


def _question_kind(content):
    """(matched, kind) of a stored question: matched when PaperDesk wrote it; kind None when the answer decides."""
    text = (content or '').strip()
    for pattern, kind in LEGACY_QUESTIONS:
        if pattern.fullmatch(text):
            return True, kind
    return False, None


def _answer_kind(content):
    """The kind an engine result names in its own section label ('### 第 N 页 … **释义**|**译文**'), else None."""
    text = content or ''
    if not text.startswith('### 第 '):
        return None
    lookup, translation = '\n\n**释义**\n\n' in text, '\n\n**译文**\n\n' in text
    return LOOKUP if lookup and not translation else TRANSLATION if translation and not lookup else None


def classify_legacy(rows, candidates=None):
    """{id: kind} for the rows of unknown kind PaperDesk itself recorded as a lookup or translation. `rows` are dicts
    (id, paper_id, role, content, created, kind) of whole papers; only ids in `candidates` (default: all) change."""
    ordered = sorted(rows, key=lambda r: (r['paper_id'], r['created'] or 0, r['id']))
    open_row = lambda r: r.get('kind') is None and (candidates is None or r['id'] in candidates)
    found = {}
    for i, row in enumerate(ordered):
        if row['role'] != 'user' or not open_row(row):
            continue
        matched, kind = _question_kind(row['content'])
        if not matched:
            continue
        after = ordered[i + 1] if i + 1 < len(ordered) and ordered[i + 1]['paper_id'] == row['paper_id'] else None
        answer = after if (after is not None and after['role'] == 'assistant' and open_row(after)
                           and 0 < (after['created'] or 0) - (row['created'] or 0) <= ANSWER_GAP) else None
        if kind is None:
            kind = _answer_kind(answer['content']) if answer else None
        if kind is None:
            continue
        found[row['id']] = kind
        if answer:
            found[answer['id']] = kind
    return found


def _rows(c, pids=None):
    sql = 'SELECT id,paper_id,role,content,created,kind FROM chats'
    if pids is None:
        return [dict(r) for r in c.execute(sql)]
    return [dict(r) for r in c.execute(sql + ' WHERE paper_id IN (SELECT value FROM json_each(?))', (json.dumps(sorted(pids)),))]


def _apply(c, found):
    by_kind = {LOOKUP: sorted(i for i, k in found.items() if k == LOOKUP), TRANSLATION: sorted(i for i, k in found.items() if k == TRANSLATION)}
    for kind, ids in by_kind.items():
        c.execute('UPDATE chats SET kind=? WHERE kind IS NULL AND id IN (SELECT value FROM json_each(?))', (kind, json.dumps(ids)))
    return by_kind


def classify_merged(c, ids):
    """Classify chats rows just merged from a backup without kinds (`ids`), by the upgrade's rules; {kind: [ids]}."""
    ids = set(ids)
    if not ids:
        return {LOOKUP: [], TRANSLATION: []}
    pids = {r[0] for r in c.execute('SELECT DISTINCT paper_id FROM chats WHERE id IN (SELECT value FROM json_each(?))', (json.dumps(sorted(ids)),))}
    return _apply(c, classify_legacy(_rows(c, pids), ids))


def _digest(c):
    """Digest of every chats row except its kind: the upgrade must change nothing else and remove nothing."""
    digest, count = hashlib.sha256(), 0
    for row in c.execute('SELECT id,paper_id,role,content,created FROM chats ORDER BY id'):
        digest.update(json.dumps(list(row), ensure_ascii=False, default=str).encode())
        count += 1
    return count, digest.hexdigest()


def migrate(c):
    """Inside AppContext.initialize()'s schema transaction: add chats.kind, then classify old rows once (UPGRADE)."""
    if 'kind' not in {r[1] for r in c.execute('PRAGMA table_info(chats)')}:
        c.execute('ALTER TABLE chats ADD COLUMN kind TEXT DEFAULT NULL')
    c.execute('CREATE TABLE IF NOT EXISTS translation_history_upgrades(version TEXT PRIMARY KEY, report TEXT NOT NULL, created REAL)')
    if c.execute('SELECT 1 FROM translation_history_upgrades WHERE version=?', (UPGRADE,)).fetchone():
        return None
    before = _digest(c)
    classified = _apply(c, classify_legacy(_rows(c)))
    if _digest(c) != before:
        raise RuntimeError('chats changed beyond kind during the chat kind upgrade; rolled back')
    unknown = dict(c.execute("SELECT role, COUNT(*) FROM chats WHERE kind IS NULL GROUP BY role").fetchall())
    report = {'field': 'chats.kind', 'rows': before[0], 'classified': classified,
              'counts': {kind: len(ids) for kind, ids in classified.items()},
              'unknown_kept': {'user': unknown.get('user', 0), 'assistant': unknown.get('assistant', 0)},
              'deleted': 0, 'undo': 'UPDATE chats SET kind=NULL WHERE id IN (classified ids)'}
    c.execute('INSERT INTO translation_history_upgrades VALUES(?,?,?)', (UPGRADE, json.dumps(report, ensure_ascii=False), time.time()))
    return report
