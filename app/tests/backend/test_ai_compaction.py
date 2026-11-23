"""HOF-20261122-003 (PD-AI-001 自动 compact / 压缩失败与边界): a question that does not fit the selected model's window is
compacted automatically — earlier conversation first, then the paper text in page segments (map) and one final
request from the summaries (reduce) — with accurate coverage, a progress phase, cancel, one retry after a clear
"too long" rejection, no resend after an unknown result, and no web tools on compaction requests.

Synthetic PDFs, temporary settings files and mocked model transports only; no real key, nothing reaches a network."""
import asyncio
import json
from unittest.mock import AsyncMock, patch

import httpx
import pytest

from test_core_api import client, connect
from test_ai_full_text_budget import ask, paper, settings_file  # noqa: F401 (fixtures)
from test_reader_details import clean_added_records  # noqa: F401 (autouse fixture)
from test_cloud_services_and_direct_ask import OLLAMA, write
from backend import app as backend
from backend.shared.errors import Conflict
from backend.translation import asking, assistant, compaction


from backend.translation import budget as _budget
SHIPPED_FILL_RATIO = _budget.FILL_RATIO


@pytest.fixture(autouse=True)
def full_window_arithmetic(monkeypatch):
    """The algorithm tests below size their windows to exact boundaries; they plan against the whole window. The shipped
    90% fill threshold is checked on its own (test_compaction_starts_at_ninety_percent_of_the_window)."""
    monkeypatch.setattr(_budget, 'FILL_RATIO', 1.0)

MODEL = 'https://model.example/v1'


def compatible(settings_file, window, **extra):
    return write(settings_file, provider='compatible', base_url=MODEL, model='small-model', api_key='synthetic-key', context_window=window, **extra)


def reply(content, finish='stop', status=200, error=None):
    request = httpx.Request('POST', MODEL + '/chat/completions')
    if status != 200:
        return httpx.Response(status, request=request, json={'error': {'message': error, 'type': 'invalid_request_error'}})
    return httpx.Response(200, request=request, json={'choices': [{'message': {'content': content}, 'finish_reason': finish}]})


def run(token, responses, run_id=None):
    with patch.object(httpx, 'AsyncClient') as transport:
        session = AsyncMock()
        session.post.side_effect = responses
        transport.return_value.__aenter__.return_value = session
        result = client.post('/api/ai/run', json={'token': token, 'action': 'ask', **({'run_id': run_id} if run_id else {})})
    return result, session


def bodies(session):
    return [call.kwargs['json'] for call in session.post.call_args_list]


def pages_text(paper, words, pages=(1, 2, 3, 5, 6)):
    with connect() as c:
        for page in pages:
            c.execute('UPDATE page_text SET text=? WHERE paper_id=? AND page=?', (('evidence%d ' % page) * words + 'END%d' % page, paper['id'], page))


def add_history(paper, turns, chars):
    with connect() as c:
        for i in range(turns):
            role = 'user' if i % 2 == 0 else 'assistant'
            c.execute('INSERT INTO chats(id,paper_id,role,content,created) VALUES(?,?,?,?,?)', ('h%d-%s' % (i, paper['id']), paper['id'], role, ('turn%d ' % i) * (chars // 6), 10 + i))


def chat_count(paper):
    with connect() as c:
        return c.execute('SELECT COUNT(*) FROM chats WHERE paper_id=?', (paper['id'],)).fetchone()[0]


def within_window(body, window):
    """Each request's estimated input plus what it asks for stays within the window."""
    system, user = body['messages'][0]['content'], body['messages'][1]['content']
    return compaction.request_tokens(system, user, 1.0) + body['max_tokens'] <= window


# Earlier conversation first ---------------------------------------------------------------------------------------

def test_history_is_compacted_first_and_the_paper_is_sent_as_is(settings_file, paper):
    pages_text(paper, 300)
    add_history(paper, 6, 3990)
    compatible(settings_file, 20000)
    preview = ask(paper).json()
    assert preview['budget']['fits'] is False and preview['token']
    plan = preview['compaction']
    assert plan['kind'] == 'history' and plan['segments'] == 0 and plan['history_requests'] == 1 and plan['requests'] == 2
    before = chat_count(paper)
    result, session = run(preview['token'], [reply('较早对话摘要：用户关心 [第 2 页]'), reply('最终回答 [第 1 页]')])
    assert result.status_code == 200, result.text
    first, final = bodies(session)
    assert first['messages'][0]['content'] == compaction.COMPACT_SYSTEM
    assert 'turn0 ' in first['messages'][1]['content'] and 'evidence1' not in first['messages'][1]['content'], 'only the earlier turns'
    user = final['messages'][1]['content']
    assert '较早对话摘要：用户关心' in user and 'turn5 ' in user and 'turn0 ' not in user, 'recent turns verbatim, earlier ones summarized'
    assert all('END%d' % n in user for n in (1, 2, 3, 5, 6)), 'the paper text is sent as is'
    assert all(within_window(body, 20000) for body in (first, final)) and 'tools' not in first
    content = result.json()['content']
    assert content.endswith('> 回答依据：small-model · 已发送 5/6 页，第 4 页无可提取文字 · 较早对话已摘要')
    assert '> 压缩详情：较早的 4 条对话由 small-model 摘要；论文内容按原文发送（本次共 2 次请求，其中整理 1 次）。' in content
    assert result.json()['compaction'] == {'kind': 'history', 'requests': 2, 'retried': False, 'unverifiable_pages': []}
    assert chat_count(paper) == before + 2, 'only the question and the answer are saved; summaries are not'
    # The note and the footer never go into later context.
    assert assistant.strip_answer_footer(content) == '最终回答 [第 1 页]'


def test_history_off_never_sends_or_compacts_turns(settings_file, paper):
    pages_text(paper, 1500)
    add_history(paper, 4, 3000)
    compatible(settings_file, 16000)
    preview = ask(paper, history_ids=[]).json()
    assert preview['compaction']['kind'] == 'paper' and preview['compaction']['history_requests'] == 0
    count = preview['compaction']['requests']
    result, session = run(preview['token'], [reply('摘要 [第 1 页]')] * (count - 1) + [reply('回答')])
    assert result.status_code == 200, result.text
    assert not any('turn' in body['messages'][1]['content'] for body in bodies(session))


# Paper text in segments -------------------------------------------------------------------------------------------

def test_full_text_is_summarized_in_page_segments_then_answered_with_accurate_coverage(settings_file, paper):
    pages_text(paper, 1500, pages=(1, 2, 3, 4, 5, 6))
    compatible(settings_file, 16000)
    with patch.object(httpx, 'AsyncClient') as transport:
        preview = ask(paper).json()
        transport.assert_not_called(), 'planning sends nothing'
    plan = preview['compaction']
    assert plan['kind'] == 'paper' and plan['segments'] >= 2 and plan['requests'] == plan['segments'] + 1
    item = backend.ctx.previews[preview['token']]['compaction']
    covered = [n for s in item['segments'] for n in s['pages']]
    assert covered == [1, 2, 3, 4, 5, 6], 'every page with text, in order, each once'
    summaries = [reply('段落摘要 %s：关键结果 [第 %d 页]' % (s['label'], s['pages'][0])) for s in item['segments']]
    result, session = run(preview['token'], summaries + [reply('最终回答 [第 1 页]，另见 [第 9 页]')])
    assert result.status_code == 200, result.text
    sent = bodies(session)
    assert len(sent) == plan['requests']
    for body, segment in zip(sent, item['segments']):
        user = body['messages'][1]['content']
        assert body['messages'][0]['content'] == compaction.COMPACT_SYSTEM and body['max_tokens'] == segment['max_tokens']
        assert all('END%d' % n in user for n in segment['pages']) and 'What is the main result?' not in user, 'question independent (reusable)'
        assert 'tools' not in body and within_window(body, 16000)
    final = sent[-1]
    assert final['messages'][0]['content'].endswith(compaction.FINAL_PAPER_NOTE) and within_window(final, 16000)
    assert final['max_tokens'] == 8192 and 'END1' not in final['messages'][1]['content'], 'the final request carries summaries, not the text'
    assert compaction.PAPER_INTRO in final['messages'][1]['content']
    assert all('[%s摘要]' % s['label'] in final['messages'][1]['content'] for s in item['segments'])
    content = result.json()['content']
    assert content.endswith('> 回答依据：small-model · 摘要覆盖 6/6 页')
    note = content.split('\n\n')[-2]
    assert note.startswith('> 压缩详情：论文正文分 %d 段由 small-model 摘要' % plan['segments'])
    assert '未直接读取全部原文' in note and '本次共 %d 次请求，其中整理 %d 次' % (plan['requests'], plan['segments']) in note
    assert '回答中的第 9 页不在摘要的页码标记中，无法核验。' in note, 'a cited page no summary marks is flagged'
    assert result.json()['compaction']['unverifiable_pages'] == [9]


def test_missing_pages_stay_listed_and_a_long_single_page_is_split_into_marked_parts(settings_file, paper):
    pages_text(paper, 5000, pages=(2,))
    pages_text(paper, 50, pages=(1, 3, 5, 6))
    compatible(settings_file, 16000)
    preview = ask(paper).json()
    item = backend.ctx.previews[preview['token']]
    segments = item['compaction']['segments']
    texts = '\n'.join(s['text'] for s in segments)
    assert '[第 2 页（第 1/' in texts and '[第 2 页（第 2/' in texts
    assert all(within_window({'messages': [{'content': compaction.COMPACT_SYSTEM}, {'content': s['text']}], 'max_tokens': s['max_tokens']}, 16000)
               for s in segments)
    system, user = compaction.final_request(item['material'], item['compaction'], [], ['摘要'] * len(segments))
    assert '[第 4 页：无可提取文字]' in user
    assert compaction.scope_label('已发送 5/6 页，第 4 页无可提取文字', item['compaction']) == '摘要覆盖 5/6 页，第 4 页无可提取文字'
    assert compaction.scope_label('第 3–5 页（2/6 页，第 4 页无可提取文字）', item['compaction']) == '第 3–5 页（摘要覆盖 2/6 页，第 4 页无可提取文字）'
    assert compaction.scope_label('全文 6/6 页', item['compaction'], incomplete=True) == '摘要覆盖 6/6 页 · 摘要可能不完整'


def test_a_long_selection_is_compacted_without_widening_to_the_paper(settings_file, paper):
    pages_text(paper, 50)
    compatible(settings_file, 12000)
    selection = 'selected words ' * 2500
    preview = ask(paper, selection=selection, page=2).json()
    assert preview['compaction']['kind'] == 'paper'
    count = preview['compaction']['requests']
    result, session = run(preview['token'], [reply('选区摘要 [第 2 页]')] * (count - 1) + [reply('回答 [第 2 页]')])
    assert result.status_code == 200, result.text
    assert not any('END1' in body['messages'][1]['content'] for body in bodies(session)), 'never other pages'
    assert result.json()['content'].endswith('> 回答依据：small-model · 选区摘要（第 2 页）')


def test_ollama_compaction_uses_its_native_endpoint_with_num_ctx_within_the_window(settings_file, paper):
    pages_text(paper, 1500)
    write(settings_file, provider='ollama', base_url=OLLAMA, model='qwen3-vl:4b', context_window=16000)
    preview = ask(paper).json()
    count = preview['compaction']['requests']
    ollama = lambda text: httpx.Response(200, request=httpx.Request('POST', 'http://127.0.0.1:11434/api/chat'),
                                          json={'message': {'content': text}, 'done_reason': 'stop'})
    result, session = run(preview['token'], [ollama('摘要 [第 1 页]')] * (count - 1) + [ollama('回答')])
    assert result.status_code == 200, result.text
    for call in session.post.call_args_list:
        assert call.args[0] == 'http://127.0.0.1:11434/api/chat'
        assert call.kwargs['json']['options']['num_ctx'] <= 16000
    assert not result.json()['content'].count('联网')


# Web search ------------------------------------------------------------------------------------------------------

def test_compaction_requests_never_use_web_tools_and_the_final_keeps_them(settings_file, paper):
    pages_text(paper, 1500)
    write(settings_file, provider='deepseek', base_url='https://api.deepseek.com', model='deepseek-small', api_key='sk-synthetic', context_window=16000)
    preview = ask(paper, web=True).json()
    assert preview['web'] is True and preview['compaction']['kind'] == 'paper'
    count = preview['compaction']['requests']
    result, session = run(preview['token'], [reply('摘要 [第 1 页]')] * (count - 1) + [reply('回答')])
    assert result.status_code == 200, result.text
    sent = bodies(session)
    assert all('tools' not in body and body.get('temperature') == 0.2 for body in sent[:-1])
    assert sent[-1]['tools'] == [{'type': 'deepseek_web_search'}, {'type': 'deepseek_read_url'}] and 'temperature' not in sent[-1]
    assert assistant.WEB_SYSTEM in sent[-1]['messages'][0]['content']
    assert '联网搜索 0 次' in result.json()['content'].splitlines()[-1]


# Limits, failures, retries, cancel ---------------------------------------------------------------------------------

def test_a_plan_that_cannot_fit_gets_no_token_and_says_why(settings_file, paper):
    pages_text(paper, 1500)
    compatible(settings_file, 8400)
    tiny = ask(paper).json()
    assert tiny['token'] is None and '窗口' in tiny['compaction_error'] and tiny['direct'] is True
    compatible(settings_file, 12000)
    with patch.object(compaction, 'MAX_SUMMARY_REQUESTS', 1):
        many = ask(paper).json()
    assert many['token'] is None and '超过每个问题 1 次的上限' in many['compaction_error']


def test_a_failed_summary_keeps_nothing_sends_no_final_and_is_not_resent(settings_file, paper):
    pages_text(paper, 1500)
    compatible(settings_file, 16000)
    before = chat_count(paper)
    preview = ask(paper).json()
    result, session = run(preview['token'], [reply('摘要'), httpx.ReadTimeout('slow')])
    assert result.status_code == 502 and session.post.call_count == 2
    detail = result.json()['detail']
    assert '整理上下文的第 2/' in detail and '响应超时' in detail and '未自动重发' in detail and detail.endswith('最终问题没有发送。')
    preview = ask(paper).json()
    result, session = run(preview['token'], [reply('x', status=500, error='overloaded')])
    assert result.status_code == 502 and session.post.call_count == 1 and '整理上下文的第 1/' in result.json()['detail']
    assert chat_count(paper) == before


def test_an_unreachable_service_during_compaction_is_named_and_not_told_to_start_ollama(settings_file, paper):
    # HOF-20261122-012 (PD-NET-003): the summary request's own service and the real category.
    pages_text(paper, 1500)
    compatible(settings_file, 16000)
    preview = ask(paper).json()
    result, session = run(preview['token'], [httpx.ConnectError('unreachable')])
    detail = result.json()['detail']
    assert result.status_code == 502 and session.post.call_count == 1
    assert '整理上下文的第 1/' in detail and '无法连接 其他服务（model.example）。' in detail and '请求未送达' in detail and detail.endswith('最终问题没有发送。')
    assert 'Ollama' not in detail


def test_an_unknown_final_result_is_uncertain_and_never_resent(settings_file, paper):
    pages_text(paper, 1500)
    compatible(settings_file, 16000)
    preview = ask(paper).json()
    count = preview['compaction']['requests']
    result, session = run(preview['token'], [reply('摘要')] * (count - 1) + [httpx.ReadTimeout('slow'), reply('never')])
    assert result.status_code == 504 and session.post.call_count == count and '未自动重发' in result.json()['detail']


def test_a_clear_too_long_rejection_is_compacted_and_retried_once(settings_file, paper):
    pages_text(paper, 1200)
    compatible(settings_file, 32768)
    preview = ask(paper).json()
    assert preview['budget']['fits'] is True and 'compaction' not in preview
    reason = "This model's maximum context length is 12000 tokens."
    item = backend.ctx.previews[preview['token']]
    retry_plan = compaction.plan(item['material'], int((item['budget']['input_tokens'] + 8192) * compaction.RETRY_SHRINK))
    responses = [reply('', status=400, error=reason)] + [reply('摘要 [第 1 页]')] * (retry_plan['requests'] - 1) + [reply('回答 [第 1 页]')]
    result, session = run(preview['token'], responses)
    assert result.status_code == 200, result.text
    assert session.post.call_count == 1 + retry_plan['requests']
    assert all(within_window(body, retry_plan['window']) for body in bodies(session)[1:])
    assert '包括超长后的一次自动重试' in result.json()['content'] and result.json()['compaction']['retried'] is True
    # A second "too long" after the retry ends the run: no third attempt.
    preview = ask(paper).json()
    responses = [reply('', status=400, error=reason)] + [reply('摘要')] * (retry_plan['requests'] - 1) + [reply('', status=400, error=reason), reply('never')]
    result, session = run(preview['token'], responses)
    assert result.status_code == 502 and '已自动压缩重试一次' in result.json()['detail'] and reason in result.json()['detail']
    assert session.post.call_count == 1 + retry_plan['requests']


def test_progress_reports_compaction_steps_then_the_answer_for_this_paper_only(settings_file, paper):
    pages_text(paper, 1500)
    compatible(settings_file, 16000)
    preview = ask(paper).json()
    count, seen = preview['compaction']['requests'], []

    def respond(*args, **kwargs):
        seen.append(client.get('/api/ai/runs/run-progress-1').json())
        return reply('回答' if len(seen) == count else '摘要 [第 1 页]')
    result, _ = run(preview['token'], respond, run_id='run-progress-1')
    assert result.status_code == 200, result.text
    assert [(v['phase'], v['done'], v['total']) for v in seen] == [('compact', i, count - 1) for i in range(count - 1)] + [('answer', count - 1, count - 1)]
    assert seen[0]['paper_id'] == paper['id'] and seen[0]['final_sent'] is False and seen[-1]['final_sent'] is True
    # No question or paper text; `text` is only the streamed answer (HOF-20261122-024), empty for this unstreamed service.
    assert set(seen[0]) == {'paper_id', 'phase', 'done', 'total', 'final_sent', 'retried', 'thinking', 'searching', 'streamed', 'start', 'text', 'length'}
    assert all(v['text'] == '' and v['length'] == 0 and v['searching'] is False for v in seen)
    # HOF-20261123-001: unknown while summarizing, then "not streamed" once this service's final request is sent.
    assert all(v['streamed'] is None for v in seen[:-1]) and seen[-1]['streamed'] is False
    assert client.get('/api/ai/runs/run-progress-1').status_code == 404, 'gone once finished'
    assert client.post('/api/ai/runs/run-progress-1/cancel').status_code == 404
    assert ask(paper).status_code == 200 and client.post('/api/ai/run', json={'token': 'x', 'action': 'ask', 'run_id': 'bad id'}).status_code == 400


@pytest.mark.parametrize('stop_at,expected', [(0, '最终问题没有发送'), ('final', '服务可能仍会处理并计费')])
def test_cancel_stops_the_run_saves_nothing_and_says_what_was_sent(settings_file, paper, stop_at, expected):
    pages_text(paper, 1500)
    compatible(settings_file, 16000)
    preview = ask(paper).json()
    count = preview['compaction']['requests']
    item = backend.ctx.previews.pop(preview['token'])
    before = chat_count(paper)

    async def scenario():
        calls = []

        async def post(*args, **kwargs):
            calls.append(1)
            if (stop_at == 'final' and len(calls) == count) or stop_at == len(calls) - 1:
                await asyncio.sleep(30)
            return reply('摘要')
        with patch.object(httpx, 'AsyncClient') as transport:
            session = AsyncMock()
            session.post.side_effect = post
            transport.return_value.__aenter__.return_value = session
            task = asyncio.ensure_future(asking.run_question(backend.ctx, item, preview['token'], 'run-cancel-12'))
            for _ in range(200):
                await asyncio.sleep(0.01)
                view = asking.progress(backend.ctx, 'run-cancel-12')
                if view and ((stop_at == 'final' and view['final_sent']) or (stop_at == 0 and calls)):
                    break
            assert asking.cancel(backend.ctx, 'run-cancel-12') is not None
            with pytest.raises(Conflict) as raised:
                await task
        return str(raised.value), len(calls)
    message, calls = asyncio.run(scenario())
    assert expected in message
    assert calls == (1 if stop_at == 0 else count)
    assert chat_count(paper) == before and 'run-cancel-12' not in backend.ctx.ai_runs


def test_cited_pages_and_unverifiable_pages():
    assert compaction.cited_pages('见 [第 3 页]、第 5–7 页 和 第12页') == {3, 5, 6, 7, 12}
    assert compaction.unverifiable_pages('[第 3 页] [第 40 页] [第 2 页]', ['摘要 [第 2–3 页]'], 30) == [40]
    assert assistant.strip_answer_footer('答\n\n> 上下文已自动压缩：x\n\n> 回答依据：m · 全文 1/1 页（分段压缩）') == '答', 'old form'
    assert assistant.strip_answer_footer('答\n\n> 压缩详情：x\n\n> 回答依据：m · 摘要覆盖 1/1 页') == '答'


def test_compaction_starts_at_ninety_percent_of_the_window():
    from backend.translation import budget
    assert SHIPPED_FILL_RATIO == 0.9
    budget.FILL_RATIO = SHIPPED_FILL_RATIO
    assert budget.planning_window(1_048_576) == 943_718
    assert budget.planning_window(262_144) == 235_929
    assert budget.planning_window(1000) == 2048  # never below a usable floor
