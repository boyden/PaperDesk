"""HOF-20261122-007 (PD-AI-001 compact 后继续对话) and HOF-20261122-006 (压缩结果显示): after one compaction, later
questions send the saved conversation summary plus the newer turns and compact again only when that no longer fits;
paper segment summaries are reused per PDF version and scope; deletion, replacement and scope changes invalidate;
failures, cancels and concurrent submits never damage or overwrite a newer snapshot.

Synthetic PDFs, temporary settings files and mocked model transports only; no real key, nothing reaches a network.
Every test records the requests it sent (`bodies`) and asserts their number and content."""
import asyncio
import json
import time
import uuid
from unittest.mock import AsyncMock, patch

import httpx
import pymupdf
import pytest

from test_core_api import client, connect
from test_ai_full_text_budget import ask, paper, settings_file  # noqa: F401 (fixtures)
from test_reader_details import clean_added_records  # noqa: F401 (autouse fixture)
from test_ai_compaction import MODEL, add_history, bodies, compatible, pages_text, reply, run
from test_cloud_services_and_direct_ask import write
from backend import app as backend
from backend.context import AppContext
from backend.shared.errors import Conflict
from backend.translation import asking, assistant, budget, compaction, context_memory


@pytest.fixture(autouse=True)
def full_window_arithmetic(monkeypatch):
    """Windows below are sized to exact boundaries against the whole window (as in test_ai_compaction.py)."""
    monkeypatch.setattr(budget, 'FILL_RATIO', 1.0)


def snapshot(paper):
    with connect() as c:
        return context_memory.snapshot(c, paper['id'])


def paper_summaries(paper):
    with connect() as c:
        return c.execute('SELECT COUNT(*) FROM ai_paper_summaries WHERE paper_id=?', (paper['id'],)).fetchone()[0]


def summary_calls(sent):
    return [b for b in sent if b['messages'][0]['content'] == compaction.COMPACT_SYSTEM]


def turn_text(i, chars=3990):
    return ('turn%d ' % i) * (chars // 6)


def first_compaction(paper, settings_file):
    """Six long turns; the paper fits but the turns do not: the earlier four are summarized (1 summary + 1 answer)."""
    pages_text(paper, 300)
    add_history(paper, 6, 3990)
    compatible(settings_file, 20000)
    preview = ask(paper).json()
    assert preview['compaction']['kind'] == 'history' and preview['compaction']['history_requests'] == 1
    result, session = run(preview['token'], [reply('SUMMARY-ONE：用户关心方法 [第 2 页]'), reply('回答一 [第 1 页]')])
    assert result.status_code == 200, result.text
    assert len(summary_calls(bodies(session))) == 1
    saved = snapshot(paper)
    assert saved['valid'] and saved['version'] == 1 and saved['summary'] == 'SUMMARY-ONE：用户关心方法 [第 2 页]'
    assert saved['covered'] == ['h%d-%s' % (i, paper['id']) for i in range(4)] and saved['boundary'] == 13
    return saved


def ask_plain(paper, answer='后续回答 [第 1 页]', **body):
    """One question that must fit with the snapshot: no compaction planned, exactly one request (the answer)."""
    preview = ask(paper, **body).json()
    assert preview['token'] and 'compaction' not in preview, preview.get('compaction')
    result, session = run(preview['token'], [reply(answer)])
    assert result.status_code == 200, result.text
    sent = bodies(session)
    assert len(sent) == 1 and not summary_calls(sent)
    return result.json()['content'], sent[0]['messages'][1]['content']


# Reuse after the first compaction ------------------------------------------------------------------------------------

def test_later_questions_send_the_snapshot_plus_new_turns_without_new_summaries(settings_file, paper):
    first_compaction(paper, settings_file)
    total_summary_requests = 1
    expected_turns = ['此前的问题：' + turn_text(4), '此前的回答：' + turn_text(5), '此前的问题：What is the main result?', '此前的回答：回答一 [第 1 页]']
    for n in range(3):
        content, user = ask_plain(paper, answer='后续回答%d [第 1 页]' % n)
        # Exactly: paper header and pages, then the saved summary, then every turn after its boundary, then the task.
        tail = '\n\n'.join([compaction.HISTORY_INTRO + '\nSUMMARY-ONE：用户关心方法 [第 2 页]'] + expected_turns + ['任务：What is the main result?'])
        assert user.endswith('\n\n' + tail), user[-600:]
        assert all('END%d' % page in user for page in (1, 2, 3, 5, 6)) and 'turn0 ' not in user and 'turn3 ' not in user
        # The answer says the earlier conversation reached it as a summary, details on demand, no new request.
        assert content.endswith('> 回答依据：small-model · 已发送 5/6 页，第 4 页无可提取文字 · 较早对话已摘要')
        assert '> 压缩详情：沿用已保存的对话摘要（由 small-model 生成，覆盖较早的 4 条消息），之后的对话按原文发送（本次共 1 次请求，其中整理 0 次）。' in content
        expected_turns += ['此前的问题：What is the main result?', '此前的回答：后续回答%d [第 1 页]' % n]
    assert total_summary_requests == 1 and snapshot(paper)['version'] == 1


def test_exceeding_again_makes_exactly_one_incremental_update(settings_file, paper):
    saved = first_compaction(paper, settings_file)
    # Long answers (each sent without a summary request) make the snapshot plus the newer turns exceed the window again.
    preview = incremental_preview(paper)
    plan = preview['compaction']
    assert plan == {**plan, 'kind': 'history', 'history_requests': 1, 'requests': 2, 'reused_conversation': True}
    result, session = run(preview['token'], [reply('SUMMARY-TWO：合并后的摘要 [第 3 页]'), reply('回答 [第 1 页]')])
    assert result.status_code == 200, result.text
    sent = bodies(session)
    assert len(summary_calls(sent)) == 1, 'exactly one incremental compaction'
    merge = sent[0]['messages'][1]['content']
    assert compaction.PREFIX_TURN + 'SUMMARY-ONE' in merge and 'turn4 ' in merge, 'the old summary plus the turns that no longer fit'
    final = sent[1]['messages'][1]['content']
    assert 'SUMMARY-TWO' in final and 'SUMMARY-ONE' not in final and 'turn4 ' not in final
    updated = snapshot(paper)
    assert updated['version'] == 2 and updated['summary'] == 'SUMMARY-TWO：合并后的摘要 [第 3 页]'
    assert updated['covered'][:4] == saved['covered'] and len(set(updated['covered'])) == len(updated['covered']) > 4
    assert updated['boundary'] > saved['boundary']
    content = result.json()['content']
    assert '已保存的对话摘要（由 small-model 生成，覆盖较早的 4 条消息）与之后' in content and '本次共 2 次请求，其中整理 1 次' in content
    # And the next question reuses the new snapshot with no summary request.
    _, user = ask_plain(paper)
    assert 'SUMMARY-TWO' in user and 'SUMMARY-ONE' not in user


def test_a_restart_reuses_the_saved_snapshot(settings_file, paper):
    first_compaction(paper, settings_file)
    restarted = AppContext(backend.ctx.root, backend.ctx.data)
    restarted.initialize()
    restarted.settings_path = settings_file
    assert restarted.previews == {} and restarted.ai_runs == {}
    item, response = assistant.question_preview(restarted, {'paper_id': paper['id'], 'mode': 'chat', 'question': 'Again?'}, restarted.get_settings())
    assert item['material']['prefix'] == 'SUMMARY-ONE：用户关心方法 [第 2 页]' and item['compaction'] is None
    assert response['budget']['fits'] is True and 'SUMMARY-ONE' in item['payload']['messages'][1]['content']


# Failure, cancel, deletion ---------------------------------------------------------------------------------------------

def incremental_preview(paper):
    """A preview that needs an incremental compaction of the current snapshot."""
    for n in range(6):
        preview = ask(paper).json()
        if 'compaction' in preview:
            return preview
        result, session = run(preview['token'], [reply(('LONG-%d ' % n) * 600)])
        assert result.status_code == 200 and session.post.call_count == 1, 'no summary request while it fits'
    raise AssertionError('never exceeded')


def test_a_failed_or_cancelled_incremental_compaction_keeps_the_old_snapshot(settings_file, paper):
    first_compaction(paper, settings_file)
    before = snapshot(paper)
    preview = incremental_preview(paper)
    result, session = run(preview['token'], [reply('SUMMARY-LOST'), reply('x', status=500, error='overloaded')])
    assert result.status_code == 502 and session.post.call_count == 2
    assert snapshot(paper) == before, 'a failed final request saves nothing'
    preview = ask(paper).json()
    item = backend.ctx.previews.pop(preview['token'])

    async def cancelled():
        calls = []

        async def post(*args, **kwargs):
            calls.append(1)
            if len(calls) == 2:
                await asyncio.sleep(30)
            return reply('SUMMARY-CANCELLED')
        with patch.object(httpx, 'AsyncClient') as transport:
            session = AsyncMock()
            session.post.side_effect = post
            transport.return_value.__aenter__.return_value = session
            task = asyncio.ensure_future(asking.run_question(backend.ctx, item, preview['token'], 'run-reuse-cancel'))
            for _ in range(200):
                await asyncio.sleep(0.01)
                view = asking.progress(backend.ctx, 'run-reuse-cancel')
                if view and view['final_sent']:
                    break
            asking.cancel(backend.ctx, 'run-reuse-cancel')
            with pytest.raises(Conflict):
                await task
        return len(calls)
    assert asyncio.run(cancelled()) == 2
    assert snapshot(paper) == before, 'a cancelled run saves nothing'


def test_deleting_a_summarized_answer_invalidates_the_snapshot_and_its_previews(settings_file, paper):
    first_compaction(paper, settings_file)
    pending = ask(paper).json()
    assert backend.ctx.previews[pending['token']]['material']['prefix']
    deleted = 'h1-' + paper['id']
    assert client.delete('/api/papers/%s/chats/%s' % (paper['id'], deleted)).status_code == 200
    assert snapshot(paper) is None, 'the summary that covers it is removed with it'
    stale, session = run(pending['token'], [reply('never')])
    assert stale.status_code == 400 and session.post.call_count == 0, 'a preview carrying the old summary is not sent'
    preview = ask(paper).json()
    item = backend.ctx.previews[preview['token']]
    assert item['material']['prefix'] is None and deleted not in item['history_ids']
    count = (preview.get('compaction') or {}).get('requests', 1)
    result, session = run(preview['token'], [reply('REBUILT-SUMMARY')] * (count - 1) + [reply('回答')])
    assert result.status_code == 200
    assert not any('SUMMARY-ONE' in b['messages'][1]['content'] or 'turn1 ' in b['messages'][1]['content'] for b in bodies(session))


def test_a_snapshot_covering_a_message_deleted_by_other_means_is_not_used_or_saved_over(settings_file, paper):
    first_compaction(paper, settings_file)
    with connect() as c:
        c.execute('DELETE FROM chats WHERE id=?', ('h3-' + paper['id'],))
    assert snapshot(paper)['valid'] is False
    preview = ask(paper).json()
    item = backend.ctx.previews[preview['token']]
    assert item['material']['prefix'] is None and 'SUMMARY-ONE' not in item['payload']['messages'][1]['content']
    with connect() as c:
        assert not context_memory.save_snapshot(c, paper['id'], 1, 'x', ['h3-' + paper['id']], 13, 'm'), 'never covers a missing message'


def test_history_off_sends_no_conversation_and_leaves_the_snapshot(settings_file, paper):
    before = first_compaction(paper, settings_file)
    _, user = ask_plain(paper, history_ids=[])
    assert compaction.HISTORY_INTRO not in user and 'SUMMARY-ONE' not in user and '此前的' not in user
    assert snapshot(paper) == before


# Model switch, isolation, concurrency ------------------------------------------------------------------------------

def test_a_model_switch_rebudgets_first_and_compacts_only_when_needed(settings_file, paper):
    first_compaction(paper, settings_file)
    # A larger window: the snapshot plus the newer turns fit; no summary request, the new model answers.
    write(settings_file, provider='compatible', base_url=MODEL, model='bigger-model', api_key='synthetic-key', context_window=64000)
    content, user = ask_plain(paper)
    assert 'SUMMARY-ONE' in user and content.endswith('> 回答依据：bigger-model · 已发送 5/6 页，第 4 页无可提取文字 · 较早对话已摘要')
    # A smaller window: the budget of that model decides, and the plan merges the saved summary (no full rebuild).
    write(settings_file, provider='compatible', base_url=MODEL, model='smaller-model', api_key='synthetic-key', context_window=15000)
    preview = ask(paper).json()
    assert preview['compaction']['reused_conversation'] is True
    item = backend.ctx.previews[preview['token']]
    assert item['material']['window'] == 15000 and compaction.PREFIX_TURN + 'SUMMARY-ONE' in item['compaction']['history_steps'][0]['text']


def test_snapshots_are_per_paper(settings_file, paper):
    first_compaction(paper, settings_file)
    doc = pymupdf.open()
    doc.new_page().insert_text((50, 70), 'Other paper %s' % uuid.uuid4().hex)
    other = client.post('/api/import', files={'file': ('other.pdf', doc.tobytes(), 'application/pdf')}).json()['paper']
    preview = ask(other).json()
    item = backend.ctx.previews[preview['token']]
    assert item['material']['prefix'] is None and 'SUMMARY-ONE' not in item['payload']['messages'][1]['content']
    assert snapshot(other) is None
    client.delete('/api/papers/' + paper['id'])
    with connect() as c:
        assert c.execute('SELECT COUNT(*) FROM ai_context_snapshots WHERE paper_id=?', (paper['id'],)).fetchone()[0] == 0, 'deleted with the paper'


def test_two_concurrent_compactions_never_overwrite_or_double_count(settings_file, paper):
    first_compaction(paper, settings_file)
    first = incremental_preview(paper)
    second = ask(paper).json()
    assert second['compaction']['reused_conversation'] is True
    items = [backend.ctx.previews.pop(first['token']), backend.ctx.previews.pop(second['token'])]
    chats_before = len(client.get('/api/papers/%s/chats' % paper['id']).json())

    async def both():
        async def post(*args, **kwargs):
            await asyncio.sleep(0.01)
            system = kwargs['json']['messages'][0]['content']
            return reply('CONCURRENT-SUMMARY' if system == compaction.COMPACT_SYSTEM else '并发回答')
        with patch.object(httpx, 'AsyncClient') as transport:
            session = AsyncMock()
            session.post.side_effect = post
            transport.return_value.__aenter__.return_value = session
            return await asyncio.gather(*(asking.run_question(backend.ctx, item, 'tok%d' % i) for i, item in enumerate(items)))
    results = asyncio.run(both())
    assert all(r['content'] for r in results)
    saved = snapshot(paper)
    assert saved['version'] == 2, 'the second run did not overwrite the first one\'s snapshot'
    assert len(saved['covered']) == len(set(saved['covered']))
    assert len(client.get('/api/papers/%s/chats' % paper['id']).json()) == chats_before + 4
    # The next question sends each newer turn once: both new answers, after the boundary, exactly once.
    _, user = ask_plain(paper)
    assert user.count('此前的回答：并发回答') == 2


def test_the_first_snapshot_of_two_concurrent_runs_is_inserted_once(settings_file, paper):
    pages_text(paper, 300)
    add_history(paper, 6, 3990)
    compatible(settings_file, 20000)
    previews = [ask(paper).json() for _ in range(2)]
    assert all(p['compaction']['kind'] == 'history' for p in previews)
    items = [backend.ctx.previews.pop(p['token']) for p in previews]

    async def both():
        async def post(*args, **kwargs):
            await asyncio.sleep(0.01)
            first = kwargs['json']['messages'][0]['content'] == compaction.COMPACT_SYSTEM
            return reply('FIRST-SUMMARY' if first else '回答')
        with patch.object(httpx, 'AsyncClient') as transport:
            session = AsyncMock()
            session.post.side_effect = post
            transport.return_value.__aenter__.return_value = session
            return await asyncio.gather(*(asking.run_question(backend.ctx, item, 'tok%d' % i) for i, item in enumerate(items)))
    asyncio.run(both())
    saved = snapshot(paper)
    assert saved['version'] == 1 and saved['covered'] == ['h%d-%s' % (i, paper['id']) for i in range(4)]


# Paper summaries -----------------------------------------------------------------------------------------------------

def paper_compaction(paper, settings_file):
    pages_text(paper, 1500, pages=(1, 2, 3, 4, 5, 6))
    compatible(settings_file, 16000)
    preview = ask(paper).json()
    plan = preview['compaction']
    assert plan['kind'] == 'paper' and plan['segments'] >= 2 and plan['reused_segments'] == 0
    item = backend.ctx.previews[preview['token']]
    summaries = [reply('PAPER-SUMMARY %s [第 %d 页]' % (s['label'], s['pages'][0])) for s in item['compaction']['segments']]
    result, session = run(preview['token'], summaries + [reply('回答 [第 1 页]')])
    assert result.status_code == 200, result.text
    assert len(summary_calls(bodies(session))) == plan['segments'] and paper_summaries(paper) == 1
    return plan


def test_paper_summaries_are_reused_for_the_same_pdf_and_scope(settings_file, paper):
    plan = paper_compaction(paper, settings_file)
    for _ in range(2):
        preview = ask(paper, question='Another question?').json()
        assert preview['compaction'] == {**preview['compaction'], 'kind': 'paper', 'segments': 0, 'reused_segments': plan['segments'], 'requests': 1}
        result, session = run(preview['token'], [reply('复用回答 [第 1 页] [第 40 页]')])
        assert result.status_code == 200, result.text
        sent = bodies(session)
        assert len(sent) == 1 and not summary_calls(sent), 'no summary request'
        user = sent[0]['messages'][1]['content']
        assert user.count('PAPER-SUMMARY') == plan['segments'] and 'END1' not in user and compaction.PAPER_INTRO in user
        content = result.json()['content']
        assert content.endswith('> 回答依据：small-model · 摘要覆盖 6/6 页')
        assert '沿用已保存的论文摘要（%d 段，由 small-model 生成，对应同一 PDF 版本与范围）' % plan['segments'] in content
        assert '回答中的第 40 页不在摘要的页码标记中，无法核验。' in content


def test_changed_text_scope_or_pdf_never_reuses_a_paper_summary(settings_file, paper):
    paper_compaction(paper, settings_file)
    # Another scope.
    preview = ask(paper, scope={'kind': 'pages', 'from': 1, 'to': 5}).json()
    assert preview['compaction']['reused_segments'] == 0 and preview['compaction']['segments'] >= 1
    # Changed page text (re-extraction): the key changes.
    with connect() as c:
        c.execute("UPDATE page_text SET text=text||' CHANGED' WHERE paper_id=? AND page=2", (paper['id'],))
    preview = ask(paper).json()
    assert preview['compaction']['reused_segments'] == 0
    with connect() as c:
        c.execute("UPDATE page_text SET text=replace(text,' CHANGED','') WHERE paper_id=? AND page=2", (paper['id'],))
    assert ask(paper).json()['compaction']['reused_segments'] > 0, 'same text and PDF: reused again'
    # A replaced PDF (same page text restored afterwards): the PDF version is part of the key.
    texts = None
    with connect() as c:
        texts = {r['page']: r['text'] for r in c.execute('SELECT page,text FROM page_text WHERE paper_id=?', (paper['id'],))}
    doc = pymupdf.open()
    for i in range(6):
        doc.new_page().insert_text((50, 70), 'Replacement page %d %s' % (i + 1, uuid.uuid4().hex))
    replaced = client.post('/api/papers/%s/pdf' % paper['id'], files={'file': ('new.pdf', doc.tobytes(), 'application/pdf')})
    assert replaced.status_code == 200 and replaced.json()['replaced'] is True, replaced.text
    with connect() as c:
        c.executemany('UPDATE page_text SET text=? WHERE paper_id=? AND page=?', [(t, paper['id'], n) for n, t in texts.items()])
    preview = ask(paper).json()
    assert preview['compaction']['reused_segments'] == 0 and preview['compaction']['segments'] >= 2
    count = preview['compaction']['requests']
    result, session = run(preview['token'], [reply('NEW-PDF-SUMMARY [第 1 页]')] * (count - 1) + [reply('回答')])
    assert result.status_code == 200
    assert not any('PAPER-SUMMARY' in b['messages'][1]['content'] for b in bodies(session))
    assert paper_summaries(paper) == 1, 'rows of the replaced PDF are dropped when the new one is saved'


def test_paper_summaries_are_per_paper(settings_file, paper):
    paper_compaction(paper, settings_file)
    with connect() as c:
        texts = [(r['page'], r['text']) for r in c.execute('SELECT page,text FROM page_text WHERE paper_id=? ORDER BY page', (paper['id'],))]
    doc = pymupdf.open()
    for i in range(6):
        doc.new_page().insert_text((50, 70), 'Twin page %d %s' % (i + 1, uuid.uuid4().hex))
    twin = client.post('/api/import', files={'file': ('twin.pdf', doc.tobytes(), 'application/pdf')}).json()['paper']
    with connect() as c:
        c.executemany('UPDATE page_text SET text=? WHERE paper_id=? AND page=?', [(t, twin['id'], n) for n, t in texts])
    preview = ask(twin).json()
    assert preview['compaction']['reused_segments'] == 0, 'the same text in another paper is never reused'


def test_a_truncated_saved_summary_keeps_its_incomplete_status(settings_file, paper):
    pages_text(paper, 1500, pages=(1, 2, 3, 4, 5, 6))
    compatible(settings_file, 16000)
    preview = ask(paper).json()
    count = preview['compaction']['requests']
    result, _ = run(preview['token'], [reply('CUT [第 1 页]', finish='length')] + [reply('OK [第 3 页]')] * (count - 2) + [reply('回答')])
    assert result.status_code == 200
    assert result.json()['content'].endswith(' · 摘要可能不完整')
    preview = ask(paper).json()
    assert preview['compaction']['reused_segments'] == count - 1
    result, _ = run(preview['token'], [reply('复用回答')])
    content = result.json()['content']
    assert content.endswith('> 回答依据：small-model · 摘要覆盖 6/6 页 · 摘要可能不完整') and '的摘要达到长度上限，可能不完整。' in content
