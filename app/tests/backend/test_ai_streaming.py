"""HOF-20261122-024 (PD-AI-001 回答流式显示): a watched question's final answer is streamed from OpenAI, DeepSeek, Claude
and local Ollama; the run collects the text for the reader's polls, thinking is a state only, the answer is saved once
when the stream ends the documented way, and a stop or a break mid-stream saves the text received as an unfinished
answer that never enters later context. No request is ever repeated.

Mocked transports only (httpx.MockTransport with chunked bodies); synthetic keys; nothing reaches a network."""
import asyncio
import json
from unittest.mock import patch

import httpx
import pytest

from test_core_api import client, connect
from test_ai_full_text_budget import ask, paper, settings_file  # noqa: F401 (fixtures)
from test_reader_details import clean_added_records  # noqa: F401 (autouse fixture)
from test_cloud_services_and_direct_ask import CLAUDE, CLAUDE_KEY, OPENAI_KEY, write
from test_ai_compaction import pages_text
from backend import app as backend
from backend.shared.errors import Conflict
from backend.translation import asking, assistant, budget, streaming

OPENAI = 'https://api.openai.com/v1'
DEEPSEEK = 'https://api.deepseek.com'
OLLAMA = 'http://127.0.0.1:11434'
REAL_CLIENT = httpx.AsyncClient


def openai(settings_file):
    write(settings_file, provider='openai', base_url=OPENAI, model='gpt-6.1-terra', api_key=OPENAI_KEY, reasoning_effort='medium')


def deepseek(settings_file):
    write(settings_file, provider='deepseek', base_url=DEEPSEEK, model='deepseek-flash', api_key='sk-synthetic-deepseek', reasoning_effort='high')


def claude(settings_file):
    write(settings_file, provider='claude', base_url=CLAUDE, model='claude-sonnet-5-5', api_key=CLAUDE_KEY, reasoning_effort='medium')


def ollama(settings_file, window=16384):
    write(settings_file, provider='ollama', base_url=OLLAMA + '/v1', model='qwen3-vl:4b', context_window=window)


class Service:
    """A mocked model service: `reply(request_json)` returns (content_type, list of byte chunks or an async iterator)."""

    def __init__(self, reply):
        self.reply, self.requests = reply, []

    async def handle(self, request):
        body = json.loads(request.content)
        self.requests.append({'url': str(request.url), 'json': body, 'headers': dict(request.headers)})
        status, kind, chunks = self.reply(body)

        async def stream():
            if hasattr(chunks, '__aiter__'):
                async for chunk in chunks:
                    yield chunk
            else:
                for chunk in chunks:
                    yield chunk
        return httpx.Response(status, headers={'content-type': kind}, content=stream())

    def patch(self):
        transport = httpx.MockTransport(self.handle)
        return patch.object(httpx, 'AsyncClient', lambda **kw: REAL_CLIENT(transport=transport, **{k: v for k, v in kw.items() if k != 'transport'}))


def sse(*events):
    """SSE bytes of (event, data) pairs (event '' for data-only events); data dicts are JSON-encoded."""
    out = ''
    for event, data in events:
        out += ('event: %s\n' % event if event else '') + 'data: %s\n\n' % (data if isinstance(data, str) else json.dumps(data, ensure_ascii=False))
    return out.encode()


def split_bytes(data, size=7):
    """Chunks of `size` bytes: multi-byte characters are split across chunks."""
    return [data[i:i + size] for i in range(0, len(data), size)]


def chunk(content=None, reasoning=None, finish=None):
    delta = {**({'content': content} if content is not None else {}), **({'reasoning_content': reasoning} if reasoning else {})}
    return {'id': 'c1', 'object': 'chat.completion.chunk', 'choices': [{'index': 0, 'delta': delta, 'finish_reason': finish}]}


def run_with(token, service, run_id):
    with service.patch():
        return client.post('/api/ai/run', json={'token': token, 'action': 'ask', 'run_id': run_id})


def chats(paper):
    with connect() as c:
        return [dict(r) for r in c.execute('SELECT role,content,kind FROM chats WHERE paper_id=? ORDER BY created', (paper['id'],))]


# Providers -----------------------------------------------------------------------------------------------------------

def test_openai_streams_split_utf8_keepalives_usage_chunk_and_ignores_events_after_done(settings_file, paper):
    openai(settings_file)
    preview = ask(paper).json()
    seen = []
    body = (b': keep-alive\n\n' + sse(('', chunk(content='')), ('', chunk(content='论文的主要')), ('', chunk(content='结论见 [第 1 页]。')),
                                      ('', chunk(finish='stop')), ('', {'id': 'c1', 'choices': [], 'usage': {'total_tokens': 9}}), ('', '[DONE]'))
            + sse(('', chunk(content='重复的事件')), ('', '[DONE]')))

    async def slow():
        for piece in split_bytes(body):
            yield piece
            view = asking.progress(backend.ctx, 'run-openai-1', 0)
            if view:
                seen.append(view['text'])
    service = Service(lambda request: (200, 'text/event-stream', slow()))
    result = run_with(preview['token'], service, 'run-openai-1')
    assert result.status_code == 200, result.text
    assert len(service.requests) == 1, 'one request, never repeated'
    sent = service.requests[0]
    assert sent['url'] == OPENAI + '/chat/completions' and sent['json'] == {**preview['payload'], 'stream': True}
    assert sent['json']['reasoning_effort'] == 'medium' and 'stream_options' not in sent['json']
    assert result.json()['content'].startswith('论文的主要结论见 [第 1 页]。\n\n> 回答依据：GPT-6.1 Terra · Medium · ')
    assert '重复的事件' not in result.json()['content']
    # The text grew while it streamed, never with a broken character, and ended as the whole answer.
    assert seen[-1] == '论文的主要结论见 [第 1 页]。' and any(0 < len(t) < len(seen[-1]) for t in seen)
    assert all('�' not in t and seen[-1].startswith(t) for t in seen)
    rows = chats(paper)
    assert [(r['role'], r['kind']) for r in rows] == [('user', 'ai'), ('assistant', 'ai')], 'exactly one stored result'
    assert client.get('/api/ai/runs/run-openai-1').status_code == 404


def test_deepseek_reasoning_is_a_thinking_state_and_never_answer_text(settings_file, paper):
    deepseek(settings_file)
    preview = ask(paper).json()
    states = []

    async def stream():
        for piece in [chunk(reasoning='先想一想'), chunk(reasoning='……'), chunk(content='答'), chunk(content='案'), chunk(finish='stop')]:
            yield sse(('', piece))
            view = asking.progress(backend.ctx, 'run-deepseek-1', 0)
            states.append((view['thinking'], view['text']))
        yield sse(('', '[DONE]'))
    service = Service(lambda request: (200, 'text/event-stream; charset=utf-8', stream()))
    result = run_with(preview['token'], service, 'run-deepseek-1')
    assert result.status_code == 200, result.text
    assert states == [(True, ''), (True, ''), (False, '答'), (False, '答案'), (False, '答案')]
    assert service.requests[0]['json']['thinking'] == {'type': 'enabled'} and service.requests[0]['json']['stream'] is True
    content = result.json()['content']
    assert content.startswith('答案\n\n> 回答依据：') and '先想一想' not in content


def test_claude_stream_events_thinking_blocks_ping_and_text(settings_file, paper):
    claude(settings_file)
    preview = ask(paper).json()
    events = sse(('message_start', {'type': 'message_start', 'message': {'id': 'msg_1', 'content': [], 'stop_reason': None}}),
                 ('ping', {'type': 'ping'}),
                 ('content_block_start', {'type': 'content_block_start', 'index': 0, 'content_block': {'type': 'thinking', 'thinking': ''}}),
                 ('content_block_delta', {'type': 'content_block_delta', 'index': 0, 'delta': {'type': 'thinking_delta', 'thinking': '内部推理'}}),
                 ('content_block_delta', {'type': 'content_block_delta', 'index': 0, 'delta': {'type': 'signature_delta', 'signature': 'sig'}}),
                 ('content_block_stop', {'type': 'content_block_stop', 'index': 0}),
                 ('content_block_start', {'type': 'content_block_start', 'index': 1, 'content_block': {'type': 'text', 'text': ''}}),
                 ('content_block_delta', {'type': 'content_block_delta', 'index': 1, 'delta': {'type': 'text_delta', 'text': 'Claude 的'}}),
                 ('content_block_delta', {'type': 'content_block_delta', 'index': 1, 'delta': {'type': 'text_delta', 'text': '回答'}}),
                 ('content_block_stop', {'type': 'content_block_stop', 'index': 1}),
                 ('message_delta', {'type': 'message_delta', 'delta': {'stop_reason': 'end_turn'}, 'usage': {'output_tokens': 12}}),
                 ('message_stop', {'type': 'message_stop'}))
    service = Service(lambda request: (200, 'text/event-stream', split_bytes(events, 5)))
    result = run_with(preview['token'], service, 'run-claude-1')
    assert result.status_code == 200, result.text
    sent = service.requests[0]
    assert sent['url'] == CLAUDE + '/messages' and sent['json'] == {**preview['payload'], 'stream': True}
    assert sent['headers']['x-api-key'] == CLAUDE_KEY
    assert result.json()['content'].startswith('Claude 的回答\n\n> 回答依据：Claude Sonnet 5.5 · Medium')
    assert '内部推理' not in result.json()['content']


def test_claude_max_tokens_mid_stream_is_a_saved_truncated_answer_and_refusal_is_a_refusal(settings_file, paper):
    claude(settings_file)

    def stream(stop, details=None):
        return sse(('content_block_start', {'type': 'content_block_start', 'index': 0, 'content_block': {'type': 'text', 'text': ''}}),
                   ('content_block_delta', {'type': 'content_block_delta', 'index': 0, 'delta': {'type': 'text_delta', 'text': '一半'}}),
                   ('message_delta', {'type': 'message_delta', 'delta': {'stop_reason': stop, **({'stop_details': details} if details else {})}}),
                   ('message_stop', {'type': 'message_stop'}))
    result = run_with(ask(paper).json()['token'], Service(lambda r: (200, 'text/event-stream', [stream('max_tokens')])), 'run-claude-2')
    assert result.status_code == 200 and result.json()['partial'] is True and '模型输出达到长度限制' in result.json()['content']
    assert [r['kind'] for r in chats(paper)] == ['ai', 'ai'], 'a truncated answer is complete as far as the service goes'
    refused = run_with(ask(paper).json()['token'], Service(lambda r: (200, 'text/event-stream', [stream('refusal', {'category': 'cyber'})])), 'run-claude-3')
    assert refused.status_code == 502 and 'Claude 拒绝了这个请求（类别：cyber）' in refused.json()['detail']


def test_ollama_native_ndjson_with_thinking_and_lines_split_across_chunks(settings_file, paper):
    ollama(settings_file)
    preview = ask(paper).json()
    assert preview['endpoint'] == OLLAMA + '/api/chat' and preview['payload']['stream'] is False
    lines = ''.join(json.dumps(line, ensure_ascii=False) + '\n' for line in [
        {'message': {'role': 'assistant', 'content': '', 'thinking': '想'}, 'done': False},
        {'message': {'role': 'assistant', 'content': '本机'}, 'done': False},
        {'message': {'role': 'assistant', 'content': '回答'}, 'done': False},
        {'message': {'role': 'assistant', 'content': ''}, 'done': True, 'done_reason': 'stop', 'eval_count': 3}]).encode()
    service = Service(lambda request: (200, 'application/x-ndjson', split_bytes(lines, 11)))
    result = run_with(preview['token'], service, 'run-ollama-1')
    assert result.status_code == 200, result.text
    assert service.requests[0]['url'] == OLLAMA + '/api/chat' and service.requests[0]['json'] == {**preview['payload'], 'stream': True}
    assert result.json()['content'].startswith('本机回答\n\n> 回答依据：')


def test_a_service_answering_a_stream_request_with_one_json_body_is_read_whole(settings_file, paper):
    openai(settings_file)
    body = json.dumps({'choices': [{'message': {'content': '整段回答'}, 'finish_reason': 'stop'}]}).encode()
    result = run_with(ask(paper).json()['token'], Service(lambda r: (200, 'application/json', [body])), 'run-json-1')
    assert result.status_code == 200 and result.json()['content'].startswith('整段回答')


# What is not streamed --------------------------------------------------------------------------------------------------

def test_no_stream_without_a_run_for_web_search_and_for_other_services(settings_file, paper):
    def whole(request):
        assert 'stream' not in request or request['stream'] is False
        return 200, 'application/json', [json.dumps({'choices': [{'message': {'content': '整段'}, 'finish_reason': 'stop'}]}).encode()]
    openai(settings_file)
    service = Service(whole)
    with service.patch():
        assert client.post('/api/ai/run', json={'token': ask(paper).json()['token'], 'action': 'ask'}).status_code == 200
    # A web-search question without a run (no one watches it) is read whole too.
    deepseek(settings_file)
    with service.patch():
        assert client.post('/api/ai/run', json={'token': ask(paper, web=True).json()['token'], 'action': 'ask'}).status_code == 200
    write(settings_file, provider='compatible', base_url='https://model.example/v1', model='m', api_key='k', context_window=65536)
    assert run_with(ask(paper).json()['token'], service, 'run-compatible-1').status_code == 200
    assert len(service.requests) == 3 and not any(r['json'].get('stream') for r in service.requests)
    # Web answers stream from the three services with web tools (DeepSeek too since its web tools guide was read).
    assert all(streaming.can_stream({'provider': p}, {'kind': 'model_single'}, web=True) for p in ('openai', 'claude', 'deepseek'))
    assert not streaming.can_stream({'provider': 'compatible'}, {'kind': 'model_single'}, web=True)


# Errors, breaks and stop ---------------------------------------------------------------------------------------------

def test_an_http_error_before_the_stream_is_the_categorised_failure_and_saves_nothing(settings_file, paper):
    openai(settings_file)
    body = json.dumps({'error': {'message': 'Rate limit reached', 'type': 'rate_limit'}}).encode()
    result = run_with(ask(paper).json()['token'], Service(lambda r: (429, 'application/json', [body])), 'run-status-429')
    assert result.status_code == 502 and 'HTTP 429：Rate limit reached' in result.json()['detail'] and '限流' in result.json()['detail']
    assert chats(paper) == []


@pytest.mark.parametrize('ending,expected', [
    ('lost', '在回答完成前断开了连接'),
    ('early', '在回答完成前断开了连接'),
    ('error', '模型服务在生成回答时返回错误：Overloaded'),
])
def test_a_break_mid_stream_keeps_the_text_as_an_unfinished_answer_outside_later_context(settings_file, paper, ending, expected):
    claude(settings_file)
    start = sse(('content_block_start', {'type': 'content_block_start', 'index': 0, 'content_block': {'type': 'text', 'text': ''}}),
                ('content_block_delta', {'type': 'content_block_delta', 'index': 0, 'delta': {'type': 'text_delta', 'text': '已经说到 [第 2 页]'}}))

    async def stream():
        yield start
        if ending == 'lost':
            raise httpx.ReadError('connection reset')
        if ending == 'error':
            yield sse(('error', {'type': 'error', 'error': {'type': 'overloaded_error', 'message': 'Overloaded'}}))
    service = Service(lambda request: (200, 'text/event-stream', stream()))
    result = run_with(ask(paper).json()['token'], service, 'run-break-1')
    assert result.status_code == 502 and expected in result.json()['detail'] and '未自动重发' in result.json()['detail']
    assert len(service.requests) == 1
    rows = chats(paper)
    assert [(r['role'], r['kind']) for r in rows] == [('user', 'ai_unfinished'), ('assistant', 'ai_unfinished')]
    answer = rows[1]['content']
    assert answer.startswith('已经说到 [第 2 页]\n\n> 回答未完成：') and expected in answer
    assert '\n\n> 回答依据：Claude Sonnet 5.5 · Medium · ' in answer, 'the footer names the model and scope as usual'
    # Shown on the AI page with its kind, deletable, never sent as context.
    shown = client.get('/api/papers/%s/chats' % paper['id']).json()
    assert [m['kind'] for m in shown] == ['ai_unfinished', 'ai_unfinished']
    preview = ask(paper).json()
    ok = Service(lambda r: (200, 'text/event-stream', [sse(('content_block_start', {'type': 'content_block_start', 'index': 0, 'content_block': {'type': 'text', 'text': ''}}),
                                                           ('content_block_delta', {'type': 'content_block_delta', 'index': 0, 'delta': {'type': 'text_delta', 'text': '新回答'}}),
                                                           ('message_delta', {'type': 'message_delta', 'delta': {'stop_reason': 'end_turn'}}),
                                                           ('message_stop', {'type': 'message_stop'}))]))
    assert run_with(preview['token'], ok, 'run-break-2').status_code == 200
    sent = ok.requests[0]['json']['messages'][0]['content']
    assert '已经说到' not in sent and '回答未完成' not in sent, 'the unfinished answer is not context'
    assert client.delete('/api/papers/%s/chats/%s' % (paper['id'], shown[1]['id'])).status_code == 200


async def _stop_scenario(item, token, run_id, chunks, wait_for):
    gate = asyncio.Event()

    async def stream():
        for piece in chunks:
            yield piece
        await gate.wait()
    service = Service(lambda request: (200, 'text/event-stream', stream()))
    with service.patch():
        task = asyncio.ensure_future(asking.run_question(backend.ctx, item, token, run_id))
        for _ in range(300):
            await asyncio.sleep(0.01)
            view = asking.progress(backend.ctx, run_id, 0)
            if view and wait_for(view):
                break
        assert asking.cancel(backend.ctx, run_id) is not None
        with pytest.raises(Conflict) as raised:
            await task
    return str(raised.value), service


def test_stop_keeps_the_shown_text_as_unfinished_and_stop_before_text_saves_nothing(settings_file, paper):
    deepseek(settings_file)
    preview = ask(paper).json()
    item = backend.ctx.previews.pop(preview['token'])
    message, service = asyncio.run(_stop_scenario(item, preview['token'], 'run-stop-1', [sse(('', chunk(content='停止前的')), ('', chunk(content='内容')))],
                                                  lambda view: view['text'] == '停止前的内容'))
    assert '已停止：已显示的部分已保存并标为未完成' in message and len(service.requests) == 1
    rows = chats(paper)
    assert [r['kind'] for r in rows] == ['ai_unfinished', 'ai_unfinished']
    assert rows[1]['content'].startswith('停止前的内容\n\n> 回答未完成：已停止生成，未自动重发。以上是停止前已收到的部分')
    assert 'run-stop-1' not in backend.ctx.ai_runs
    # Only thinking so far: nothing to keep, nothing saved, the honest "may still be billed" message.
    preview = ask(paper).json()
    item = backend.ctx.previews.pop(preview['token'])
    message, _ = asyncio.run(_stop_scenario(item, preview['token'], 'run-stop-2', [sse(('', chunk(reasoning='思考')))],
                                            lambda view: view['thinking']))
    assert '已取消等待：问题已发给模型' in message and len(chats(paper)) == 2


def test_a_reopened_reader_finds_the_running_question_of_its_paper(settings_file, paper):
    deepseek(settings_file)
    preview = ask(paper).json()
    item = backend.ctx.previews.pop(preview['token'])
    found = {}

    async def scenario():
        gate = asyncio.Event()

        async def stream():
            yield sse(('', chunk(content='部分')))
            found['runs'] = asking.paper_runs(backend.ctx, paper['id'])
            found['other'] = asking.paper_runs(backend.ctx, 'another-paper')
            gate.set()
            yield sse(('', chunk(finish='stop')), ('', '[DONE]'))
        with Service(lambda request: (200, 'text/event-stream', stream())).patch():
            return await asking.run_question(backend.ctx, item, preview['token'], 'run-resume-1')
    result = asyncio.run(scenario())
    assert result['content'].startswith('部分')
    assert [(r['run_id'], r['question'], r['text']) for r in found['runs']] == [('run-resume-1', 'What is the main result?', '部分')]
    assert found['other'] == [] and asking.paper_runs(backend.ctx, paper['id']) == []
    assert client.get('/api/papers/%s/ai-runs' % paper['id']).json() == []


def test_progress_returns_text_from_an_offset(settings_file, paper):
    run = asking.Run('p', None, 'q')
    run.on_text('第一段')
    run.on_text('，第二段')
    assert run.view(3)['text'] == '，第二段' and run.view(3)['start'] == 3 and run.view(3)['length'] == 7
    assert run.view(99)['text'] == '' and run.view(99)['start'] == 7 and run.view(-5)['start'] == 0
    assert client.get('/api/ai/runs/unknown-run?from=2').status_code == 404
    assert client.get('/api/ai/runs/unknown-run?from=-1').status_code == 422


# Compaction + streaming --------------------------------------------------------------------------------------------------

def test_compacted_question_streams_only_its_final_answer_and_checks_its_pages(settings_file, paper, monkeypatch):
    monkeypatch.setattr(budget, 'FILL_RATIO', 1.0)
    pages_text(paper, 1500)
    ollama(settings_file, 16000)
    preview = ask(paper).json()
    count = preview['compaction']['requests']
    assert count >= 3

    def reply(request):
        if request.get('stream'):
            lines = [{'message': {'content': '最终回答 [第 1 页] 与 [第 40 页]'}, 'done': False}, {'message': {'content': ''}, 'done': True, 'done_reason': 'stop'}]
            return 200, 'application/x-ndjson', [''.join(json.dumps(x, ensure_ascii=False) + '\n' for x in lines).encode()]
        return 200, 'application/json', [json.dumps({'message': {'content': '摘要 [第 1 页]'}, 'done_reason': 'stop'}).encode()]
    service = Service(reply)
    result = run_with(preview['token'], service, 'run-compact-1')
    assert result.status_code == 200, result.text
    streamed = [r for r in service.requests if r['json'].get('stream')]
    assert len(service.requests) == count and len(streamed) == 1 and service.requests[-1] is streamed[0], 'summaries whole, final streamed'
    assert result.json()['compaction']['unverifiable_pages'] == [40]
    assert '回答中的第 40 页不在摘要的页码标记中' in result.json()['content']
    with connect() as c:
        saved = c.execute('SELECT COUNT(*) FROM ai_paper_summaries WHERE paper_id=?', (paper['id'],)).fetchone()[0]
    assert saved == 1 and [r['kind'] for r in chats(paper)] == ['ai', 'ai']


def test_a_compacted_answer_broken_off_saves_no_summary_and_keeps_its_details(settings_file, paper, monkeypatch):
    monkeypatch.setattr(budget, 'FILL_RATIO', 1.0)
    pages_text(paper, 1500)
    ollama(settings_file, 16000)
    preview = ask(paper).json()

    def reply(request):
        if request.get('stream'):
            return 200, 'application/x-ndjson', [(json.dumps({'message': {'content': '部分 [第 40 页]'}, 'done': False}) + '\n').encode(),
                                                 (json.dumps({'error': 'an error was encountered while running the model'}) + '\n').encode()]
        return 200, 'application/json', [json.dumps({'message': {'content': '摘要 [第 1 页]'}, 'done_reason': 'stop'}).encode()]
    result = run_with(preview['token'], Service(reply), 'run-compact-2')
    assert result.status_code == 502 and 'an error was encountered while running the model' in result.json()['detail']
    with connect() as c:
        assert c.execute('SELECT COUNT(*) FROM ai_paper_summaries WHERE paper_id=?', (paper['id'],)).fetchone()[0] == 0
    answer = chats(paper)[1]
    assert answer['kind'] == 'ai_unfinished' and '> 回答未完成：' in answer['content']
    assert '> 压缩详情：' in answer['content'] and '回答中的第 40 页不在摘要的页码标记中' in answer['content']
    assert assistant.strip_answer_footer(answer['content']).startswith('部分 [第 40 页]')


def test_a_request_that_goes_away_leaves_the_run_going_and_its_answer_saved_once(settings_file, paper):
    deepseek(settings_file)
    preview = ask(paper).json()
    item = backend.ctx.previews.pop(preview['token'])

    async def scenario():
        gate = asyncio.Event()

        async def stream():
            yield sse(('', chunk(content='离开后')))
            await gate.wait()
            yield sse(('', chunk(content='继续完成')), ('', chunk(finish='stop')), ('', '[DONE]'))
        with Service(lambda request: (200, 'text/event-stream', stream())).patch():
            request = asyncio.ensure_future(asking.run_question(backend.ctx, item, preview['token'], 'run-detached-1'))
            for _ in range(300):
                await asyncio.sleep(0.01)
                if (asking.progress(backend.ctx, 'run-detached-1', 0) or {}).get('text'):
                    break
            request.cancel()  # the page was left: the HTTP request is gone, not the run
            with pytest.raises(asyncio.CancelledError):
                await request
            assert 'run-detached-1' in backend.ctx.ai_runs
            gate.set()
            for _ in range(300):
                await asyncio.sleep(0.01)
                if 'run-detached-1' not in backend.ctx.ai_runs:
                    break
    asyncio.run(scenario())
    rows = chats(paper)
    assert [(r['role'], r['kind']) for r in rows] == [('user', 'ai'), ('assistant', 'ai')]
    assert rows[1]['content'].startswith('离开后继续完成\n\n> 回答依据：')
