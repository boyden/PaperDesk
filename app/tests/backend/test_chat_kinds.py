"""HOF-20261122-019 r1 (PD-AI-001, PD-AI-007): chats rows carry an explicit kind. The AI page and the conversation
sent as context hold only AI questions/answers (a one-word AI question included) and old rows of unknown kind;
lookups and translations stay in the translation history. Old rows are classified once, by PaperDesk's own stored
questions only; nothing is deleted.

Synthetic PDFs, temporary settings and databases, mocked transports only; nothing reaches a network."""
import json
import sqlite3
from unittest.mock import AsyncMock, patch

import httpx
import pytest

from test_core_api import client, connect
from test_ai_full_text_budget import answer, ask, deepseek_with_key, paper, send, settings_file  # noqa: F401 (fixtures)
from test_reader_details import clean_added_records  # noqa: F401 (autouse fixture)
from backend.translation import chat_kinds, chat_records, service


def engine_run(paper, mode, selection, response_json):
    preview = client.post('/api/translation/preview', json={'paper_id': paper['id'], 'page': 1, 'mode': mode, 'selection': selection})
    assert preview.status_code == 200, preview.text
    preview = preview.json()
    with patch.object(httpx, 'AsyncClient') as transport:
        session = AsyncMock()
        session.request.return_value = session.post.return_value = session.get.return_value = httpx.Response(
            200, request=httpx.Request('POST', 'https://mock.invalid'), json=response_json)
        transport.return_value.__aenter__.return_value = session
        result = client.post('/api/translation/run', json={'token': preview['token'],
                                                            'action': 'lookup' if mode == 'dictionary' else mode})
    assert result.status_code == 200, result.text
    return result.json()


def test_every_writer_sets_the_kind_and_the_ai_page_and_context_show_only_the_conversation(settings_file, paper):
    deepseek_with_key()
    engine_run(paper, 'dictionary', 'entropy', {'ec': {'word': [{'trs': [{'pos': 'n.', 'tran': '熵'}]}]}})
    engine_run(paper, 'translate_selection', 'Budget evidence sentence.', [{'translations': [{'text': '预算证据句。'}]}])
    # The user asks the AI about a single word: it is an AI question, whatever its length.
    preview = ask(paper, question='entropy').json()
    result, _ = send(preview['token'], [answer('熵是… [第 1 页]')])
    assert result.status_code == 200, result.text

    with connect() as c:
        kinds = [(r['role'], r['kind']) for r in c.execute('SELECT role,kind FROM chats WHERE paper_id=? ORDER BY created', (paper['id'],))]
    assert kinds == [('user', 'lookup'), ('assistant', 'lookup'), ('user', 'translation'), ('assistant', 'translation'),
                     ('user', 'ai'), ('assistant', 'ai')]

    shown = client.get('/api/papers/%s/chats' % paper['id']).json()
    assert [(m['role'], m['kind']) for m in shown] == [('user', 'ai'), ('assistant', 'ai')]
    assert shown[0]['content'] == 'entropy' and not any('查询所选内容' in m['content'] for m in shown)

    follow = ask(paper, question='继续说明').json()
    assert [h['text'] for h in follow['history']][0] == 'entropy' and len(follow['history']) == 2
    assert not any('查询所选内容' in h['text'] or '熵' == h['text'] for h in follow['history'])

    # Lookup and translation stay in the translation panel's history (translations tables, not chats).
    history = client.get('/api/papers/%s/translations' % paper['id']).json()
    assert {row['mode'] for row in history} >= {'dictionary', 'translate_selection'}


def test_chat_kind_follows_the_task_mode_and_record_chat_refuses_an_unknown_kind():
    assert service.chat_kind('dictionary') == 'lookup'
    assert {service.chat_kind(m) for m in ('translate_selection', 'translate_page', 'translate_full')} == {'translation'}
    assert service.chat_kind('chat') == service.chat_kind(None) == 'ai'
    with pytest.raises(RuntimeError):
        chat_records.record_chat(None, 'p', 'q', 'a', None)


LOOKUP_ANSWER = '### 第 2 页\n\n**原文**\n\nentropy\n\n**释义**\n\nn. 熵'
TRANSLATION_ANSWER = '### 第 2 页\n\n**原文**\n\nA sentence.\n\n**译文**\n\n一句话。'


def legacy_library(path):
    """A library from before chats.kind: lookups/translations recorded as chats beside real AI questions."""
    c = sqlite3.connect(path)
    c.row_factory = sqlite3.Row
    c.execute('CREATE TABLE chats(id TEXT PRIMARY KEY, paper_id TEXT NOT NULL, role TEXT, content TEXT, created REAL)')
    rows = [
        ('q1', 'p1', 'user', '使用 有道单词查询 查询所选内容', 10.0), ('a1', 'p1', 'assistant', LOOKUP_ANSWER, 10.001),
        ('q2', 'p1', 'user', '使用 微软翻译 · 默认 查询所选内容', 20.0), ('a2', 'p1', 'assistant', TRANSLATION_ANSWER, 20.001),
        # An old Microsoft lookup: the engine name does not decide, the answer's own label does.
        ('q3', 'p1', 'user', '使用 微软翻译 · 默认 查询所选内容', 30.0), ('a3', 'p1', 'assistant', LOOKUP_ANSWER, 30.001),
        ('q4', 'p1', 'user', '翻译第 3 页', 40.0), ('a4', 'p1', 'assistant', '### 第 3 页 …', 40.001),
        # An old page translation with no copy in the translation history: kept on the AI page (user decision).
        ('q5', 'p1', 'user', '完整翻译当前页面。', 50.0), ('a5', 'p1', 'assistant', '译文…', 50.001),
        # Real AI questions, a one-word one included, and a question that only resembles a translation request.
        ('q6', 'p1', 'user', 'entropy', 60.0), ('a6', 'p1', 'assistant', '熵是…', 60.001),
        ('q7', 'p1', 'user', '完整翻译这一节并解释', 70.0), ('a7', 'p1', 'assistant', '这一节…', 70.001),
        # A lookup question whose answer is gone: its kind cannot be read, so it stays unknown.
        ('q8', 'p2', 'user', '使用 微软翻译 · 默认 查询所选内容', 80.0), ('q9', 'p2', 'user', 'Why?', 90.0),
        # An answer not written with the question (a later row) is not taken as its result.
        ('q10', 'p2', 'user', '翻译所选文字', 100.0), ('a10', 'p2', 'assistant', 'later text', 105.0),
    ]
    c.executemany('INSERT INTO chats VALUES(?,?,?,?,?)', rows)
    c.commit()
    return c, rows


def test_upgrade_classifies_only_paperdesks_own_records_keeps_unknown_rows_deletes_nothing_and_runs_once(tmp_path):
    c, rows = legacy_library(tmp_path / 'library.sqlite3')
    with c:
        report = chat_kinds.migrate(c)
    kinds = {r['id']: r['kind'] for r in c.execute('SELECT id,kind FROM chats')}
    assert {i for i, k in kinds.items() if k == 'lookup'} == {'q1', 'a1', 'q3', 'a3'}
    assert {i for i, k in kinds.items() if k == 'translation'} == {'q2', 'a2', 'q4', 'a4', 'q10'}
    assert {i for i, k in kinds.items() if k is None} == {'q5', 'a5', 'q6', 'a6', 'q7', 'a7', 'q8', 'q9', 'a10'}
    assert [tuple(r) for r in c.execute('SELECT id,paper_id,role,content,created FROM chats ORDER BY created')] == rows
    assert report['deleted'] == 0 and report['counts'] == {'lookup': 4, 'translation': 5}
    assert report['unknown_kept'] == {'user': 5, 'assistant': 4}
    logged = json.loads(c.execute("SELECT report FROM translation_history_upgrades WHERE version='chat-kind-r1'").fetchone()[0])
    assert sorted(logged['classified']['lookup'] + logged['classified']['translation']) == sorted(i for i, k in kinds.items() if k)

    # Idempotent: a second start changes nothing, even after a row was reset by hand.
    c.execute("UPDATE chats SET kind=NULL WHERE id='q1'")
    with c:
        assert chat_kinds.migrate(c) is None
    assert c.execute("SELECT kind FROM chats WHERE id='q1'").fetchone()[0] is None

    # Reversible: the logged ids put every classified row back to unknown.
    ids = logged['classified']['lookup'] + logged['classified']['translation']
    c.execute('UPDATE chats SET kind=NULL WHERE id IN (SELECT value FROM json_each(?))', (json.dumps(ids),))
    assert c.execute('SELECT COUNT(*) FROM chats WHERE kind IS NOT NULL').fetchone()[0] == 0
    assert c.execute('SELECT COUNT(*) FROM chats').fetchone()[0] == len(rows)


def test_conversation_rows_are_ai_and_unknown_never_lookups_or_translations(tmp_path):
    c, _ = legacy_library(tmp_path / 'library.sqlite3')
    with c:
        chat_kinds.migrate(c)
    shown = [r[0] for r in c.execute("SELECT id FROM chats WHERE paper_id='p1' AND " + chat_kinds.CONVERSATION + ' ORDER BY created')]
    assert shown == ['q5', 'a5', 'q6', 'a6', 'q7', 'a7']


def test_a_restored_backup_from_before_kinds_is_classified_by_the_same_rules_existing_rows_untouched(tmp_path):
    c, _ = legacy_library(tmp_path / 'library.sqlite3')
    with c:
        chat_kinds.migrate(c)
    cols = ['id', 'paper_id', 'role', 'content', 'created']
    backup = [dict(zip(cols, r)) for r in [
        ('b1', 'p1', 'user', '使用 有道单词查询 查询所选内容', 200.0), ('b2', 'p1', 'assistant', LOOKUP_ANSWER, 200.001),
        ('b3', 'p1', 'user', 'entropy', 210.0), ('b4', 'p1', 'assistant', '熵…', 210.001),
        ('q6', 'p1', 'user', 'entropy', 60.0)]]
    counts = service.merge_backup_rows(c, 'chats', cols, backup)
    assert counts == {'new': 4, 'existing': 1}
    kinds = {r['id']: r['kind'] for r in c.execute('SELECT id,kind FROM chats')}
    assert (kinds['b1'], kinds['b2'], kinds['b3'], kinds['b4'], kinds['q6']) == ('lookup', 'lookup', None, None, None)
