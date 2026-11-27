from translation_contract_helpers import run_reviewed_translation
"""PD-AI-004: model page/full translation is split into per-request chunks that are all reviewed and sent exactly.

Only synthetic PDFs and a mocked model transport are used; nothing reaches the network."""
from unittest.mock import AsyncMock, patch

import httpx
import pytest

from test_core_api import client, connect
from test_reader_details import paper, clean_added_records
from test_model_preview_and_write_limits import services, model_response
from backend import app as backend


def set_pages(paper, texts):
    with connect() as c:
        for page, text in texts.items():
            c.execute('UPDATE page_text SET text=? WHERE paper_id=? AND page=?', (text, paper['id'], page))


def words(prefix, count):
    return ' '.join('%s%04d' % (prefix, i) for i in range(count))


def prepare(paper, mode='translate_full', page=1):
    return client.post('/api/translation/preview', json={'paper_id': paper['id'], 'mode': mode, 'page': page})


def run(preview, responses):
    with patch.object(httpx, 'AsyncClient') as transport:
        session = AsyncMock()
        session.post.side_effect = responses
        transport.return_value.__aenter__.return_value = session
        result = run_reviewed_translation(client, '/api/ai/run', {'token': preview['token'], 'approval': 'Send'})
    return result, session


def failure(status):
    request = httpx.Request('POST', 'https://mock.invalid/v1/chat/completions')
    return httpx.Response(status, request=request, json={'error': 'synthetic'})


@pytest.fixture
def remote(services):
    # No model window entered: model translation keeps sizing its pieces by the stored pre-r1 character limit
    # (HOF-20261121-009: translation behaviour is not changed by the token budget of the assistant).
    services.update(provider='compatible', base_url='https://model.example/v1', context_window=0, legacy_context_chars=4000)
    return services


def batch(paper, token):
    with connect() as c:
        row = c.execute('SELECT partial,completed,total,skipped_pages FROM translation_batches WHERE batch=? AND paper_id=?', (token, paper['id'])).fetchone()
        saved = c.execute('SELECT page,original FROM translations WHERE batch=? ORDER BY rowid', (token,)).fetchall()
    return row, saved


def test_long_document_is_split_within_each_request_limit_and_fully_reviewed(paper, remote):
    texts = {1: words('alpha', 900), 2: '', 3: words('gamma', 300)}
    set_pages(paper, texts)
    with patch.object(httpx, 'AsyncClient') as transport:
        response = prepare(paper)
        transport.assert_not_called()
    assert response.status_code == 200, response.text
    preview = response.json()
    requests = preview['payload']['requests']
    assert len(requests) > 3 and preview['review']['requests'] == len(requests)
    assert preview['characters'] == len(texts[1]) + len(texts[3]) > remote['legacy_context_chars']
    snapshot = backend.ctx.previews[preview['token']]
    for planned, shown in zip(snapshot['requests'], requests):
        assert planned['json'] == shown['json'] and planned['page'] == shown['page']
        system, user = (m['content'] for m in shown['json']['messages'])
        # Instructions + this request's text + an equal output reservation fit the configured context.
        assert len(system) + len(user) + len(planned['original']) <= remote['legacy_context_chars']
    for page in (1, 3):
        assert ''.join(r['original'] for r in snapshot['requests'] if r['page'] == page) == texts[page]
    assert {r['page'] for r in requests} == {1, 3} and snapshot['skipped_pages'] == [2]
    sections = preview['review']['sections']
    assert len(sections) == len(requests) + 1
    assert all(r['json']['messages'][0]['content'] == sections[0]['text'] for r in requests)
    assert [s['text'] for s in sections[1:]] == [r['json']['messages'][1]['content'] for r in requests]
    assert sections[1]['label'] == '第 1 页 · 请求 1 / %d' % len(requests)

    result, session = run(preview, [model_response('stop') for _ in requests])
    assert result.status_code == 200, result.text
    assert [call.kwargs['json'] for call in session.post.call_args_list] == [r['json'] for r in requests]
    body = result.json()
    assert body['completed'] == body['total'] == len(requests) and not body['partial']
    row, saved = batch(paper, preview['token'])
    assert (row['partial'], row['completed'], row['total']) == (0, len(requests), len(requests)) and row['skipped_pages'] == '[2]'
    assert [(s['page'], s['original']) for s in saved] == [(r['page'], r['original']) for r in snapshot['requests']]
    # One use: the reviewed token cannot be sent again.
    again, session = run(preview, [])
    assert again.status_code == 400 and session.post.call_count == 0


def test_failed_chunk_stops_further_sending_and_keeps_completed_pieces(paper, remote):
    set_pages(paper, {1: words('alpha', 900), 2: '', 3: ''})
    preview = prepare(paper, mode='translate_page').json()
    total = len(preview['payload']['requests'])
    assert total >= 3 and {r['page'] for r in preview['payload']['requests']} == {1}
    result, session = run(preview, [model_response('stop'), failure(500), model_response('stop')])
    assert result.status_code == 200, result.text
    assert session.post.call_count == 2
    body = result.json()
    assert body['partial'] and body['completed'] == 1 and body['total'] == total
    assert '已完成 1 / %d 段' % total in body['content'] and 'HTTP 500' in body['content']
    row, saved = batch(paper, preview['token'])
    assert (row['partial'], row['completed'], row['total']) == (1, 1, total) and len(saved) == 1


def test_truncated_chunk_is_never_counted_complete(paper, remote):
    set_pages(paper, {1: words('alpha', 900)})
    first = prepare(paper, mode='translate_page').json()
    result, session = run(first, [model_response('length')])
    assert result.status_code == 200 and result.json()['partial'] and result.json()['completed'] == 0
    assert '截断' in result.json()['error'] and 'dispatch_token' not in result.json() and session.post.call_count == 1
    assert batch(paper, first['token']) == (None, [])
    later = prepare(paper, mode='translate_page').json()
    result, _ = run(later, [model_response('stop'), model_response('length')])
    assert result.status_code == 200 and result.json()['partial'] and result.json()['completed'] == 1
    assert batch(paper, later['token'])[0]['partial'] == 1


def test_limits_are_checked_before_any_transmission(paper, remote):
    with patch.object(httpx, 'AsyncClient') as transport:
        set_pages(paper, {1: 'x' * 100001, 2: 'y' * 100000})
        over = prepare(paper)
        assert over.status_code == 400 and '20 万' in over.json()['detail']
        set_pages(paper, {1: 'short text', 2: '', 3: ''})
        with connect() as c:
            c.execute('UPDATE papers SET title=? WHERE id=?', ('T' * 4000, paper['id']))
        tight = prepare(paper)
        assert tight.status_code == 400 and '模型窗口' in tight.json()['detail']
        set_pages(paper, {1: '', 2: '', 3: ''})
        blank = prepare(paper, mode='translate_page')
        assert blank.status_code == 400 and 'OCR' in blank.json()['detail']
        transport.assert_not_called()


def test_remote_chunks_still_require_send(paper, remote):
    set_pages(paper, {1: words('alpha', 900)})
    preview = prepare(paper, mode='translate_page').json()
    assert preview['remote'] is True
    with patch.object(httpx, 'AsyncClient') as transport:
        for body in [{}, {'approval': ''}, {'approval': 'send'}, {'action': 'translate_selection'}]:
            assert client.post('/api/ai/run', json={'token': preview['token'], **body}).status_code == 403
        transport.assert_not_called()
