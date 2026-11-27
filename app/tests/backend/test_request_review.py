"""One-click dictionary lookup; translation and AI still review full submissions."""
import json
from copy import deepcopy
import pytest
from unittest.mock import AsyncMock, patch

import httpx
from api_contract_helpers import create_note
from test_core_api import client, connect
from test_reader_details import paper, clean_added_records
from backend import app as backend


@pytest.fixture(autouse=True)
def explicit_youdao_for_dictionary_format_tests():
    settings = backend.ctx.get_settings()
    settings['dictionary_provider'] = 'youdao_dict'
    with patch.object(backend.ctx, 'get_settings', side_effect=lambda: deepcopy(settings)):
        yield


def test_dictionary_review_contains_only_the_actual_query_and_service(paper):
    result = client.post('/api/translation/preview', json={'paper_id': paper['id'], 'page': 1, 'mode': 'dictionary', 'selection': 'contextual learning'})
    assert result.status_code == 200, result.text
    preview = result.json()
    review = preview['review']
    assert review['complete'] is True and review['kind'] == 'dictionary'
    assert review['query'] == 'contextual learning'
    assert [section['text'] for section in review['sections']] == ['contextual learning']
    assert review['service'] == '有道单词查询'
    assert preview['payload']['requests'][0]['params']['q'] == review['query']
    assert not any(key in review for key in ['authentication', 'headers', 'endpoint', 'payload'])
    assert client.post('/api/translation/run', json={'token': preview['token']}).status_code == 403


def test_dictionary_lookup_is_single_use_and_retains_real_pronunciation_and_meaning(paper):
    body = {'paper_id': paper['id'], 'page': 1, 'mode': 'dictionary', 'selection': 'evidence'}
    preview = client.post('/api/translation/preview', json=body).json()
    value = {'ec': {'word': [{'ukphone': 'ˈevɪdəns', 'trs': [{'pos': 'n.', 'tran': '证据；依据'}]}]}}
    response = httpx.Response(200, json=value, request=httpx.Request('GET', 'https://dict.youdao.com/jsonapi'))
    with patch.object(httpx, 'AsyncClient') as transport:
        session = AsyncMock()
        session.request.return_value = response
        transport.return_value.__aenter__.return_value = session
        result = client.post('/api/translation/run', json={'token': preview['token'], 'action': 'lookup'})
        assert result.status_code == 200, result.text
        assert session.request.call_count == 1
        assert session.request.call_args.kwargs['params']['q'] == 'evidence'
        assert client.post('/api/translation/run', json={'token': preview['token'], 'action': 'lookup'}).status_code == 400
        assert session.request.call_count == 1
    rows = client.get('/api/papers/' + paper['id'] + '/translations').json()
    saved = next(row for row in rows if row['batch'] == preview['token'])
    assert saved['original'] == 'evidence'
    assert '英 /ˈevɪdəns/' in saved['translated'] and 'n. 证据；依据' in saved['translated']
    rects = [[.1, .1, .2, .03]]
    note = create_note(client, {'paper_id': paper['id'], 'page': 1, 'kind': 'vocabulary',
                                         'quote': saved['original'], 'content': saved['translated'], 'rects': rects,
                                         'segments': [{'page': 1, 'quote': 'evidence', 'rects': rects}]})
    assert note.status_code == 200, note.text
    stored = next(row for row in client.get('/api/notes', params={'paper_id': paper['id']}).json() if row['id'] == note.json()['id'])
    assert stored['kind'] == 'vocabulary' and stored['quote'] == 'evidence'
    assert stored['content'] == saved['translated'] and stored['rects'] == rects
    assert stored['segments'][0]['page'] == 1
    renewed = client.post('/api/translation/preview', json=body).json()
    assert renewed['token'] != preview['token']
    assert client.post('/api/translation/run', json={'token': renewed['token']}).status_code == 403


def test_ai_readable_review_contains_all_history_instructions_and_current_content(paper):
    with connect() as c:
        c.execute('INSERT INTO chats(id,paper_id,role,content,created) VALUES(?,?,?,?,?)', ('review-user-' + paper['id'], paper['id'], 'user', 'Earlier question', 1))
        c.execute('INSERT INTO chats(id,paper_id,role,content,created) VALUES(?,?,?,?,?)', ('review-answer-' + paper['id'], paper['id'], 'assistant', 'Earlier answer', 2))
    settings = backend.ctx.get_settings()
    settings.update(provider='compatible', base_url='https://model.example/v1', model='review-model', api_key='not-in-readable-preview', context_window=32768, reasoning_effort='')
    with patch.object(backend.ctx, 'get_settings', return_value=settings):
        preview = client.post('/api/ai/preview', json={'paper_id': paper['id'], 'question': 'What is the evidence?', 'mode': 'chat'}).json()
    assert preview['review']['complete'] is True
    # The review lists the instructions, then every part of the one user message (title, pages, ticked history,
    # question) whose joined text is exactly what is sent (HOF-20261121-009: stable text first, question last).
    sections, messages = preview['review']['sections'], preview['payload']['messages']
    assert [m['role'] for m in messages] == ['system', 'user'] and sections[0]['text'] == messages[0]['content']
    assert '\n\n'.join(section['text'] for section in sections[1:]) == messages[1]['content']
    assert messages[1]['content'].index('[第 1 页]') < messages[1]['content'].index('Earlier question') < messages[1]['content'].index('What is the evidence?')
    text = json.dumps(preview['review'])
    assert 'Earlier question' in text and 'Earlier answer' in text and 'What is the evidence?' in text
    assert 'not-in-readable-preview' not in text
    assert preview['review']['host'] == 'model.example'
    assert client.post('/api/ai/run', json={'token': preview['token']}).status_code == 403


def test_translation_readable_sections_preserve_every_chunk_exactly(paper):
    settings = backend.ctx.get_settings()
    settings.update(translation_provider='microsoft', translation_url='https://edge.microsoft.com/translate/translatetext', translation_key='')
    text = 'Full source line.\n' * 500
    with patch.object(backend.ctx, 'get_settings', return_value=settings):
        response = client.post('/api/translation/preview', json={'paper_id': paper['id'], 'page': 1, 'mode': 'translate_selection', 'selection': text})
    assert response.status_code == 200, response.text
    preview = response.json()
    visible = [section['text'] for section in preview['review']['sections']]
    sent = [request['json'][0] for request in preview['payload']['requests']]
    assert visible == sent and ''.join(visible) == ' '.join(['Full source line.'] * 500)
    assert all('\n' not in part for part in sent)


def test_image_question_review_has_the_same_image_and_all_text_as_request(paper):
    settings = backend.ctx.get_settings()
    settings.update(provider='ollama', base_url='http://127.0.0.1:11434/v1', model='vision-model', api_key='', context_window=32768)
    with patch.object(backend.ctx, 'get_settings', return_value=settings):
        preview = client.post('/api/ai/preview', json={'paper_id': paper['id'], 'mode': 'chat', 'question': 'Explain this figure', 'figure': {'page': 1, 'rect': [.1, .1, .3, .2]}}).json()
    message = preview['payload']['messages'][-1]
    sections = preview['review']['sections']
    assert '\n\n'.join(section['text'] for section in sections[1:]) == message['content']
    visible = sections[-1]
    assert visible['images'][0]['src'] == 'data:image/png;base64,' + message['images'][0]
    assert visible['images'][0]['src'].startswith('data:image/png;base64,')


def test_dictionary_uses_only_the_chosen_phrase_not_background_segments(paper):
    preview = client.post('/api/translation/preview', json={
        'paper_id': paper['id'], 'mode': 'dictionary', 'page': 1, 'selection': 'aligns',
        'segments': [{'page': 2, 'quote': 'Unrelated paragraph that must stay local', 'rects': []}],
    }).json()
    assert preview['review']['query'] == 'aligns'
    assert preview['pages'] == [1]
    assert len(preview['payload']['requests']) == 1
    assert preview['payload']['requests'][0]['params']['q'] == 'aligns'


def test_dictionary_action_does_not_start_other_remote_requests(paper):
    settings = backend.ctx.get_settings()
    settings.update(translation_provider='microsoft', translation_url='https://edge.microsoft.com/translate/translatetext', translation_key='',
                    provider='compatible', base_url='https://model.example/v1', model='review-model', context_window=32768, reasoning_effort='')
    with patch.object(backend.ctx, 'get_settings', return_value=settings):
        translation = client.post('/api/translation/preview', json={'paper_id': paper['id'], 'mode': 'translate_selection', 'selection': 'Evidence'}).json()
        model = client.post('/api/ai/preview', json={'paper_id': paper['id'], 'mode': 'chat', 'question': 'Explain evidence'}).json()
    with patch.object(httpx, 'AsyncClient') as transport:
        for preview, endpoint in [(translation, '/api/translation/run'), (model, '/api/ai/run')]:
            assert client.post(endpoint, json={'token': preview['token'], 'action': 'lookup', 'dictionary_action': True}).status_code == 403
        transport.assert_not_called()


def test_failed_dictionary_lookup_can_retry_once_with_a_fresh_token(paper):
    body = {'paper_id': paper['id'], 'page': 1, 'mode': 'dictionary', 'selection': 'aligns'}
    preview = client.post('/api/translation/preview', json=body).json()
    with patch.object(httpx, 'AsyncClient') as transport:
        session = AsyncMock()
        session.request.side_effect = httpx.ConnectError('Unavailable')
        transport.return_value.__aenter__.return_value = session
        failed = client.post('/api/translation/run', json={'token': preview['token'], 'action': 'lookup'})
        assert failed.status_code == 502 and '重试' in failed.json()['detail']
        assert client.post('/api/translation/run', json={'token': preview['token'], 'action': 'lookup'}).status_code == 400
        renewed = client.post('/api/translation/preview', json=body).json()
        session.request.side_effect = None
        session.request.return_value = httpx.Response(200, json={'ec': {'word': [{'trs': [{'pos': 'v.', 'tran': '对齐；使一致'}]}]}}, request=httpx.Request('GET','https://dict.youdao.com/jsonapi'))
        retried = client.post('/api/translation/run', json={'token': renewed['token'], 'action': 'lookup'})
        assert retried.status_code == 200
        assert session.request.call_count == 2
