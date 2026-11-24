"""HOF-20261124-001 r2: figure questions use the one ask action and the shared run lifecycle.

Synthetic PDF and keys; mocked transports only. Preparing a crop never calls a model. These checks compare the
actual image bytes, source page and selected model, not only the existence of a backend figure candidate.
"""
import asyncio
import base64
import json
import time
from unittest.mock import patch

import httpx
import pytest

from test_ai_full_text_budget import ask, paper, settings_file  # noqa: F401
from test_ai_streaming import (Service, _stop_scenario, chats, chunk, claude, ollama, openai, run_with, split_bytes, sse)
from test_cloud_services_and_direct_ask import write
from test_core_api import client, connect
from backend import app as backend
from backend.reading.pdf import crop_png
from test_reader_details import clean_added_records  # noqa: F401


FIGURE = {'page': 3, 'rect': [.05, .04, .65, .2]}


def figure_question(paper, **extra):
    return ask(paper, figure=FIGURE, question='Explain this crop', **extra)


@pytest.mark.parametrize('provider', ['openai', 'claude', 'ollama'])
def test_figure_send_keeps_the_exact_crop_page_and_model_and_streams_once(settings_file, paper, provider):
    {'openai': openai, 'claude': claude, 'ollama': ollama}[provider](settings_file)
    with patch.object(httpx, 'AsyncClient') as transport:
        response = figure_question(paper)
        transport.assert_not_called()
    assert response.status_code == 200, response.text
    preview = response.json()
    assert preview['direct'] is True and preview['has_image'] is True
    assert preview['pages'] == [3] and preview['coverage']['kind'] == 'figure'
    image = base64.b64encode(crop_png(backend.ctx.pdf, paper['id'], 3, *FIGURE['rect'])).decode()
    payload = preview['payload']
    if provider == 'claude':
        content = payload['messages'][0]['content']
        assert content[0] == {'type': 'image', 'source': {'type': 'base64', 'media_type': 'image/png', 'data': image}}
        sent_text = content[1]['text']
        chunks = [sse(('content_block_delta', {'type': 'content_block_delta', 'index': 0,
                                              'delta': {'type': 'text_delta', 'text': 'Figure evidence [第 3 页]'}}),
                      ('message_delta', {'type': 'message_delta', 'delta': {'stop_reason': 'end_turn'}}),
                      ('message_stop', {'type': 'message_stop'}))]
        kind = 'text/event-stream'
    elif provider == 'ollama':
        assert payload['messages'][1]['images'] == [image]
        sent_text = payload['messages'][1]['content']
        chunks = [''.join(json.dumps(row) + '\n' for row in [
            {'message': {'content': 'Figure evidence [第 3 页]'}, 'done': False},
            {'message': {'content': ''}, 'done': True, 'done_reason': 'stop'}]).encode()]
        kind = 'application/x-ndjson'
    else:
        content = payload['messages'][1]['content']
        assert content[1] == {'type': 'image_url', 'image_url': {'url': 'data:image/png;base64,' + image}}
        sent_text = content[0]['text']
        chunks = [sse(('', chunk(content='Figure evidence [第 3 页]')), ('', chunk(finish='stop')), ('', '[DONE]'))]
        kind = 'text/event-stream'
    assert '[第 3 页]' in sent_text and 'Budget page 3 ' in sent_text
    assert all('Budget page %d ' % n not in sent_text for n in [1, 2, 5, 6])
    seen = []

    async def stream():
        for piece in split_bytes(b"".join(chunks)):
            yield piece
            view = backend.ctx.ai_runs.get('run-figure-source')
            if view:
                seen.append(view.view())

    service = Service(lambda body: (200, kind, stream()))
    result = run_with(preview['token'], service, 'run-figure-source')
    assert result.status_code == 200, result.text
    assert len(service.requests) == 1
    assert service.requests[0]['json'] == {**payload, 'stream': True}
    assert any(view['final_sent'] and view['text'] == 'Figure evidence [第 3 页]' for view in seen)
    assert '第 3 页图表' in result.json()['content']
    assert len(chats(paper)) == 2
    assert client.post('/api/ai/run', json={'token': preview['token'], 'action': 'ask'}).status_code == 400


@pytest.mark.parametrize('change', ['settings', 'expired', 'pdf'])
def test_changed_or_expired_figure_snapshot_does_not_call_any_model(settings_file, paper, change):
    openai(settings_file)
    preview = figure_question(paper).json()
    if change == 'settings':
        settings = json.loads(settings_file.read_text())
        settings['reasoning_effort'] = 'high'
        settings_file.write_text(json.dumps(settings))
    elif change == 'expired':
        backend.ctx.previews[preview['token']]['expires'] = time.time() - 1
    else:
        with connect() as c:
            c.execute('UPDATE papers SET sha256=? WHERE id=?', ('changed-synthetic-pdf', paper['id']))
    with patch.object(httpx, 'AsyncClient') as transport:
        result = client.post('/api/ai/run', json={'token': preview['token'], 'action': 'ask', 'run_id': 'run-stale-crop'})
        transport.assert_not_called()
    assert result.status_code in {400, 403, 409}, result.text
    assert chats(paper) == []


@pytest.mark.parametrize('partial', [False, True])
def test_stopping_a_figure_question_keeps_only_actual_text_and_never_resends(settings_file, paper, partial):
    openai(settings_file)
    preview = figure_question(paper).json()
    item = backend.ctx.previews.pop(preview['token'])
    message, service = asyncio.run(_stop_scenario(
        item, preview['token'], 'run-stop-figure',
        [sse(('', chunk(content='A partial image answer' if partial else None, reasoning=None if partial else 'thinking')))],
        lambda view: bool(view['text']) if partial else view['thinking']))
    assert len(service.requests) == 1
    assert '未自动重发' in message
    rows = chats(paper)
    if partial:
        assert [row['kind'] for row in rows] == ['ai_unfinished', 'ai_unfinished']
        assert 'A partial image answer' in rows[1]['content'] and '第 3 页图表' in rows[1]['content']
    else:
        assert rows == []


def test_figure_stream_failure_saves_an_unfinished_answer_without_retry(settings_file, paper):
    openai(settings_file)
    preview = figure_question(paper).json()

    async def broken():
        yield sse(('', chunk(content='Visible image evidence')))
        raise httpx.ReadError('synthetic lost connection')

    service = Service(lambda body: (200, 'text/event-stream', broken()))
    result = run_with(preview['token'], service, 'run-broken-figure')
    assert result.status_code == 502 and '未自动重发' in result.json()['detail']
    assert len(service.requests) == 1
    assert [row['kind'] for row in chats(paper)] == ['ai_unfinished', 'ai_unfinished']


def test_text_only_model_and_web_figure_combination_are_refused_without_fallback(settings_file, paper):
    write(settings_file, provider='deepseek', base_url='https://api.deepseek.com', model='deepseek-flash', api_key='sk-synthetic')
    with patch.object(httpx, 'AsyncClient') as transport:
        result = figure_question(paper)
        assert result.status_code == 400 and '文本能力' in result.json()['detail']
        openai(settings_file)
        result = figure_question(paper, web=True)
        assert result.status_code == 400 and '联网搜索' in result.json()['detail']
        transport.assert_not_called()
