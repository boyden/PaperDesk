"""HOF-20261121-012 r1-r3 (service names; OpenAI and Claude as their own services with preset address, models and
keys; DeepSeek's several models) and HOF-20261121-013 r1 (an ordinary AI question runs on its one explicit send),
PD-AI-001 / PD-NET-001 / PD-NET-003.

Synthetic PDFs, temporary settings files and mocked model transports only; no real key, nothing reaches a network."""
import json
from unittest.mock import AsyncMock, patch

import httpx
import pytest

from test_core_api import client
from test_ai_full_text_budget import DEEPSEEK, ask, paper, save, settings_file  # noqa: F401 (fixtures)
from test_reader_details import clean_added_records  # noqa: F401 (autouse fixture)
from backend import app as backend
from backend.translation import budget, model_choice, service
from backend.translation.transports import ANTHROPIC_VERSION, MODEL_SERVICES, ModelRefused, model_answer

OPENAI = 'https://api.openai.com/v1'
CLAUDE = 'https://api.anthropic.com/v1'
OLLAMA = 'http://127.0.0.1:11434/v1'
CLAUDE_KEY = 'sk-ant-synthetic-claude-key'
OPENAI_KEY = 'sk-synthetic-openai-key'


def base_settings(**overrides):
    data = {'provider': 'deepseek', 'base_url': DEEPSEEK, 'model': 'deepseek-flash', 'api_key': '', 'context_window': 0,
            'model_profiles': {}, 'translation_provider': 'microsoft', 'translation_url': 'https://edge.microsoft.com/translate/translatetext',
            'translation_keys': {}, 'translation_target': 'zh', 'dictionary_provider': 'microsoft', 'selection_action': 'translate',
            'settings_revision': 'rev-1'}
    data.update(overrides)
    return data


def write(settings_file, **overrides):
    data = base_settings(**overrides)
    settings_file.write_text(json.dumps(data))
    return data


def claude_selected(settings_file, **overrides):
    return write(settings_file, provider='claude', base_url=CLAUDE, model='claude-opus-5-5', api_key=CLAUDE_KEY, **overrides)


def claude_response(blocks, stop='end_turn', status=200, **extra):
    request = httpx.Request('POST', CLAUDE + '/messages')
    if status != 200:
        return httpx.Response(status, request=request, json=extra['error'])
    return httpx.Response(200, request=request, json={'id': 'msg_1', 'type': 'message', 'role': 'assistant', 'content': blocks,
                                                       'stop_reason': stop, **extra})


def run(token, responses):
    with patch.object(httpx, 'AsyncClient') as transport:
        session = AsyncMock()
        session.post.side_effect = responses
        transport.return_value.__aenter__.return_value = session
        result = client.post('/api/ai/run', json={'token': token, 'action': 'ask'})
    return result, session, transport


# Service names, presets and models (r1-r3).

def test_services_are_named_plainly_in_order_with_official_addresses_and_verified_models(settings_file):
    services = client.get('/api/settings').json()['model_services']
    assert [(k, v['name']) for k, v in services.items()] == [('deepseek', 'DeepSeek'), ('openai', 'OpenAI'), ('claude', 'Claude'),
                                                              ('ollama', 'Ollama'), ('compatible', '其他服务')]
    assert not any('compatible' in v['name'].lower() or '兼容' in v['name'] for v in services.values())
    # A first pick of each cloud service starts at its preset model and effort (HOF-20261122-018/019).
    assert services['openai']['url'] == OPENAI and services['openai']['model'] == 'gpt-6.1-terra' and services['openai']['fixed_url']
    assert (services['openai']['effort'], services['claude']['effort'], services['deepseek']['effort']) == ('medium', 'medium', 'high')
    assert services['openai']['models'] == ['gpt-6.2-astra', 'gpt-6.2-sol', 'gpt-6.1-terra', 'gpt-6-luna']
    assert set(services['openai']['windows'].values()) == {922000} and services['openai']['output_tokens'] == 25000
    assert services['claude']['url'] == CLAUDE and services['claude']['model'] == 'claude-sonnet-5-5' and services['claude']['protocol'] == 'anthropic'
    assert services['claude']['windows'] == {'claude-opus-5-5': 1000000, 'claude-sonnet-5-5': 1000000, 'claude-haiku-5-5': 1000000}
    assert services['deepseek']['model'] == 'deepseek-flash' and services['deepseek']['offered'] == ['deepseek-flash', 'deepseek-v4-pro']
    assert services['compatible']['url'] == '' and not services['compatible'].get('fixed_url')


def test_new_install_defaults_to_openai_terra_medium(settings_file):
    public = client.get('/api/settings').json()
    assert (public['provider'], public['base_url'], public['model'], public['reasoning_effort'], public['has_key']) == (
        'openai', OPENAI, 'gpt-6.1-terra', 'medium', False)


def test_the_users_ollama_setup_and_an_old_compatible_openai_address_are_unchanged_on_upgrade(settings_file):
    # The user's real setup: Ollama qwen3-vl:4b at 127.0.0.1:11434/v1 with the pre-r1 character limit; no provider change.
    original = {'provider': 'ollama', 'base_url': OLLAMA, 'model': 'qwen3-vl:4b', 'api_key': '', 'context_chars': 24000,
                'translation_provider': 'microsoft', 'translation_url': 'https://edge.microsoft.com/translate/translatetext',
                'translation_keys': {}}
    settings_file.write_text(json.dumps(original))
    s = backend.ctx.get_settings()
    assert (s['provider'], s['base_url'], s['model'], s['api_key']) == ('ollama', OLLAMA, 'qwen3-vl:4b', '')
    models = client.get('/api/settings').json()['ai_models']
    assert [(m['provider'], m['model'], m['short'], m['default']) for m in models] == [('ollama', 'qwen3-vl:4b', 'Ollama', True)]
    assert json.loads(settings_file.read_text()) == original, 'reading never rewrites the file'
    # A compatible service pointed at OpenAI's address stays "其他服务" with its own key and window.
    write(settings_file, provider='compatible', base_url=OPENAI, model='my-model', api_key='sk-old-compatible', context_window=64000)
    public = client.get('/api/settings').json()
    assert (public['provider'], public['base_url'], public['model'], public['context_window'], public['has_key']) == ('compatible', OPENAI, 'my-model', 64000, True)


def test_each_service_keeps_its_own_key_and_switching_sends_nothing(settings_file):
    with patch.object(httpx, 'AsyncClient') as transport, patch.object(httpx, 'Client') as sync:
        assert save({'provider': 'openai'}).status_code == 200
        assert save({}, api_key=OPENAI_KEY).status_code == 200
        result = save({'provider': 'claude'})
        # A first pick of Claude: Claude Sonnet 5.5 · Medium (HOF-20261122-019).
        assert result.status_code == 200 and (result.json()['base_url'], result.json()['model'], result.json()['reasoning_effort'],
                                              result.json()['has_key']) == (CLAUDE, 'claude-sonnet-5-5', 'medium', False)
        assert save({}, api_key=CLAUDE_KEY).status_code == 200
        back = save({'provider': 'openai'}).json()
        transport.assert_not_called(); sync.assert_not_called()
    assert (back['base_url'], back['model'], back['reasoning_effort'], back['has_key']) == (OPENAI, 'gpt-6.1-terra', 'medium', True)
    stored = json.loads(settings_file.read_text())
    assert stored['api_key'] == OPENAI_KEY and stored['model_profiles']['claude']['key'] == CLAUDE_KEY
    assert stored['model_profiles']['claude']['reasoning_effort'] == 'medium' and 'deepseek' not in stored['model_profiles']
    public = client.get('/api/settings')
    assert OPENAI_KEY not in public.text and CLAUDE_KEY not in public.text
    assert public.json()['model_profiles']['claude']['has_key'] is True
    # The official address of OpenAI and Claude is fixed.
    assert save({'base_url': 'https://proxy.example/v1'}).status_code == 400


def test_picker_lists_openai_and_claude_models_once_each_has_its_key(settings_file):
    write(settings_file, model_profiles={'claude': {'base_url': CLAUDE, 'model': 'claude-opus-5-5', 'key': CLAUDE_KEY},
                                         'openai': {'base_url': OPENAI, 'model': 'gpt-6.2-astra', 'key': ''}})
    models = client.get('/api/settings').json()['ai_models']
    names = [(m['provider'], m['short']) for m in models]
    assert ('deepseek', 'DeepSeek') in names and not any(p == 'openai' for p, _ in names), 'no key: OpenAI is not offered'
    assert [s for p, s in names if p == 'claude'] == ['Claude Opus 5.5', 'Claude Sonnet 5.5', 'Claude Haiku 5.5']
    write(settings_file, provider='openai', base_url=OPENAI, model='gpt-6.2-astra', api_key=OPENAI_KEY)
    models = client.get('/api/settings').json()['ai_models']
    assert [m['short'] for m in models] == ['GPT-6.2 Astra', 'GPT-6.2 Sol', 'GPT-6.1 Terra', 'GPT-6 Luna']
    assert [m['default'] for m in models] == [True, False, False, False]
    # A model name without a verified window needs a window first; with one it is offered under its id.
    write(settings_file, provider='openai', base_url=OPENAI, model='gpt-custom', api_key=OPENAI_KEY)
    first = client.get('/api/settings').json()['ai_models'][0]
    assert first['default'] and not first['available'] and first['reason'] == '需要在设置中填写模型窗口'


def test_colliding_names_get_the_service_as_the_one_distinction():
    s = base_settings(provider='compatible', base_url='https://a.example/v1', model='m', api_key='', context_window=32768,
                      model_profiles={'ollama': {'base_url': OLLAMA, 'model': 'm', 'key': '', 'context_window': 32768}})
    original = MODEL_SERVICES['compatible']['short']
    try:
        MODEL_SERVICES['compatible']['short'] = 'Ollama'
        assert [e['short'] for e in model_choice.choices(s)] == ['Ollama · 其他服务', 'Ollama · 本机 Ollama']
    finally:
        MODEL_SERVICES['compatible']['short'] = original
    entries = model_choice.choices(s)
    assert [e['short'] for e in entries] == ['其他服务', 'Ollama'], 'distinct names are left alone'


# Claude over plain HTTP (r3).

def test_claude_question_uses_the_messages_api_shape_headers_and_no_sampling_parameters(settings_file, paper):
    claude_selected(settings_file)
    preview = ask(paper).json()
    assert preview['token'] and preview['direct'] is True and preview['endpoint'] == CLAUDE + '/messages'
    payload = preview['payload']
    assert set(payload) == {'model', 'max_tokens', 'system', 'messages'} and payload['model'] == 'claude-opus-5-5'
    # Thinking is adaptive and counts toward max_tokens: room for it (budget.answer_reserve); no effort is sent for a
    # saved Claude without one (service default).
    assert payload['max_tokens'] == budget.CLAUDE_RESERVE == 32000 and isinstance(payload['system'], str) and payload['system']
    assert [m['role'] for m in payload['messages']] == ['user'] and isinstance(payload['messages'][0]['content'], str)
    assert not {'temperature', 'top_p', 'top_k'} & set(payload)
    assert preview['budget']['window'] == 1000000 and 'Claude' in preview['budget']['method']
    assert CLAUDE_KEY not in json.dumps(preview)
    thinking = {'type': 'thinking', 'thinking': '', 'signature': 'sig'}
    result, session, transport = run(preview['token'], [claude_response([thinking, {'type': 'text', 'text': '回答'}, {'type': 'text', 'text': ' [第 1 页]'}])])
    assert result.status_code == 200, result.text
    call = session.post.call_args
    assert call.args[0] == CLAUDE + '/messages' and call.kwargs['json'] == payload
    assert call.kwargs['headers'] == {'x-api-key': CLAUDE_KEY, 'anthropic-version': ANTHROPIC_VERSION, 'content-type': 'application/json'}
    assert ANTHROPIC_VERSION == '2026-10-21'
    content = result.json()['content']
    assert content.startswith('回答 [第 1 页]') and 'sig' not in content and content.endswith('\n\n> 回答依据：Claude Opus 5.5 · 已发送 5/6 页，第 4 页无可提取文字')
    assert transport.call_args.kwargs['timeout'] == service.remote_model_timeout(preview['budget']['input_tokens'])


def test_claude_figure_puts_the_image_block_before_the_text():
    from backend.translation.transports import model_request
    payload, endpoint = model_request({'provider': 'claude', 'base_url': CLAUDE, 'model': 'claude-sonnet-5-5'}, 'SYS', 'Q', 8192, 'QUJD')
    assert endpoint == CLAUDE + '/messages'
    assert payload['messages'][0]['content'] == [{'type': 'image', 'source': {'type': 'base64', 'media_type': 'image/png', 'data': 'QUJD'}},
                                                 {'type': 'text', 'text': 'Q'}]


def test_claude_max_tokens_is_marked_truncated_and_a_refusal_is_explained_without_retry(settings_file, paper):
    assert model_answer('claude', {'content': [{'type': 'text', 'text': 'part'}], 'stop_reason': 'max_tokens'}) == ('part', True)
    with pytest.raises(ValueError):
        model_answer('claude', {'content': [{'type': 'thinking', 'thinking': ''}], 'stop_reason': 'end_turn'})
    with pytest.raises(ModelRefused):
        model_answer('claude', {'content': [], 'stop_reason': 'refusal', 'stop_details': {'category': 'cyber'}})
    claude_selected(settings_file)
    result, _, _ = run(ask(paper).json()['token'], [claude_response([{'type': 'text', 'text': 'partial'}], stop='max_tokens')])
    assert result.status_code == 200 and result.json()['partial'] is True and '长度限制' in result.json()['content']
    result, session, _ = run(ask(paper).json()['token'], [claude_response([], stop='refusal', stop_details={'type': 'refusal', 'category': 'cyber'})])
    assert result.status_code == 502 and 'Claude 拒绝了这个请求（类别：cyber）' in result.json()['detail'] and '未自动重试' in result.json()['detail']
    assert session.post.call_count == 1


@pytest.mark.parametrize('status,kind,hint', [(401, 'authentication_error', 'API 密钥'), (403, 'permission_error', '权限'),
                                              (413, 'request_too_large', '缩小页码范围'), (429, 'rate_limit_error', '稍后'),
                                              (529, 'overloaded_error', '过载')])
def test_claude_errors_show_the_message_masked_with_a_status_hint(settings_file, paper, status, kind, hint):
    claude_selected(settings_file)
    error = {'type': 'error', 'error': {'type': kind, 'message': 'Problem with key %s here' % CLAUDE_KEY}}
    result, session, _ = run(ask(paper).json()['token'], [claude_response([], status=status, error=error)])
    detail = result.json()['detail']
    assert result.status_code == 502 and ('HTTP %d' % status) in detail and hint in detail
    assert CLAUDE_KEY not in detail and 'Problem with key' in detail
    assert session.post.call_count == 1, 'never resent'


def test_translation_following_claude_uses_its_protocol_and_keeps_its_destination(settings_file, paper):
    claude_selected(settings_file, translation_provider='model', translation_url='')
    preview = client.post('/api/ai/preview', json={'paper_id': paper['id'], 'mode': 'translate_selection', 'selection': 'Evidence sentence', 'page': 1}).json()
    assert preview['endpoint'] == CLAUDE + '/messages' and 'reasoning_effort' not in preview['payload'] and 'temperature' not in preview['payload']
    assert preview['payload']['messages'] == [{'role': 'user', 'content': 'Evidence sentence'}]
    with patch.object(httpx, 'AsyncClient') as transport:
        session = AsyncMock()
        session.post.return_value = claude_response([{'type': 'text', 'text': '证据句'}])
        transport.return_value.__aenter__.return_value = session
        result = client.post('/api/ai/run', json={'token': preview['token'], 'action': 'translate_selection'})
    assert result.status_code == 200, result.text
    assert session.post.call_args.args[0] == CLAUDE + '/messages'
    stored = json.loads(settings_file.read_text())
    assert stored['translation_provider'] == 'model' and stored['provider'] == 'claude'


# OpenAI (r2).

def test_openai_question_uses_chat_completions_with_max_completion_tokens_and_its_reserve(settings_file, paper):
    write(settings_file, provider='openai', base_url=OPENAI, model='gpt-6.2-sol', api_key=OPENAI_KEY)
    preview = ask(paper).json()
    payload = preview['payload']
    assert preview['endpoint'] == OPENAI + '/chat/completions' and payload['max_completion_tokens'] == 25000
    assert not {'temperature', 'max_tokens', 'reasoning_effort'} & set(payload)
    assert preview['budget']['window'] == 922000 and preview['budget']['output_reserve'] == 25000
    response = httpx.Response(200, request=httpx.Request('POST', OPENAI), json={'choices': [{'message': {'content': 'OK [第 1 页]'}, 'finish_reason': 'stop'}]})
    result, session, _ = run(preview['token'], [response])
    assert result.status_code == 200, result.text
    assert session.post.call_args.kwargs['headers'] == {'Authorization': 'Bearer ' + OPENAI_KEY}
    assert '> 回答依据：GPT-6.2 Sol · ' in result.json()['content']


def test_a_missing_openai_or_claude_key_is_refused_before_any_request(settings_file, paper):
    for provider, url, model in (('openai', OPENAI, 'gpt-6.2-astra'), ('claude', CLAUDE, 'claude-opus-5-5')):
        write(settings_file, provider=provider, base_url=url, model=model, api_key='')
        with patch.object(httpx, 'AsyncClient') as transport:
            result = ask(paper)
            transport.assert_not_called()
        assert result.status_code == 400 and 'API 密钥' in result.json()['detail']


# HOF-20261124-001 r2: every question, including a crop, uses one explicit ask action.

def test_an_ordinary_question_runs_only_on_its_ask_action_once(settings_file, paper):
    claude_selected(settings_file)
    preview = ask(paper).json()
    with patch.object(httpx, 'AsyncClient') as transport:
        for body in ({}, {'approval': 'Send'}, {'action': 'translate_selection'}, {'action': 'ask', 'approval': 'Send'}):
            assert client.post('/api/ai/run', json={'token': preview['token'], **body}).status_code == 403
        transport.assert_not_called()
    result, session, _ = run(preview['token'], [claude_response([{'type': 'text', 'text': 'A'}])])
    assert result.status_code == 200 and session.post.call_count == 1
    assert client.post('/api/ai/run', json={'token': preview['token'], 'action': 'ask'}).status_code == 400, 'one use'


def test_an_over_budget_question_has_no_token_and_a_narrowed_scope_runs(settings_file, paper):
    # 90% of 9400 leaves room for the 8192-token answer and page 1, but not the six-page fixture.
    # 8400 could not even fit the answer reservation, so reducing the page range could never help.
    write(settings_file, provider='compatible', base_url='https://model.example/v1', model='tiny', api_key='k', context_window=9400)
    with patch.object(httpx, 'AsyncClient') as transport:
        prepared = ask(paper)
        assert prepared.status_code == 200, prepared.text
        over = prepared.json()
        assert over['token'] is None and over['direct'] is True and over['budget']['fits'] is False
        assert over['total_pages'] == 6 and [c['title'] for c in over['chapters']] == ['Introduction', 'Methods', 'Results']
        prepared = ask(paper, scope={'kind': 'pages', 'from': 1, 'to': 1})
        assert prepared.status_code == 200, prepared.text
        narrowed = prepared.json()
        assert narrowed['token'] and narrowed['budget']['fits'] is True
        assert narrowed['coverage']['note'] == '已发送 1/6 页' and narrowed['direct'] is True
        assert narrowed['pages'] == [1]
        transport.assert_not_called()
    response = httpx.Response(200, request=httpx.Request('POST', 'https://model.example/v1/chat/completions'),
                              json={'choices': [{'message': {'content': 'Scoped answer [第 1 页]'}, 'finish_reason': 'stop'}]})
    result, session, _ = run(narrowed['token'], [response])
    assert result.status_code == 200, result.text
    assert session.post.call_count == 1
    payload = session.post.call_args.kwargs['json']
    assert payload == narrowed['payload']
    sent = '\n'.join(message['content'] for message in payload['messages'])
    assert 'Budget page 1 ' in sent
    assert all('Budget page %d ' % page not in sent for page in range(2, 7))


def test_a_figure_question_uses_the_same_single_ask_action(settings_file, paper):
    claude_selected(settings_file)
    preview = client.post('/api/ai/preview', json={'paper_id': paper['id'], 'mode': 'chat', 'question': 'Explain this figure',
                                                  'figure': {'page': 1, 'rect': [.1, .1, .5, .4]}}).json()
    assert preview['direct'] is True and preview['has_image']
    assert preview['payload']['messages'][0]['content'][0]['type'] == 'image'
    with patch.object(httpx, 'AsyncClient') as transport:
        for body in ({}, {'approval': 'Send'}, {'action': 'ask', 'approval': 'Send'}, {'action': 'lookup'}):
            assert client.post('/api/ai/run', json={'token': preview['token'], **body}).status_code == 403
        transport.assert_not_called()
    result, session, _ = run(preview['token'], [claude_response([{'type': 'text', 'text': 'Figure answer'}])])
    assert result.status_code == 200 and session.post.call_count == 1, result.text
    assert client.post('/api/ai/run', json={'token': preview['token'], 'action': 'ask'}).status_code == 400


def test_remote_wait_grows_with_the_input_and_has_a_cap():
    assert service.remote_model_timeout(0) == 300
    assert service.remote_model_timeout(200_000) == 500
    assert service.remote_model_timeout(5_000_000) == service.REMOTE_TIMEOUT_CAP == 1200


def test_claude_estimate_is_scaled_up_and_openai_reserve_is_its_own():
    assert budget.estimate_scale({'provider': 'claude'}) == 1.25 and budget.estimate_scale({'provider': 'deepseek'}) == 1.0
    assert budget.output_reserve({'provider': 'openai'}) == 25000 and budget.output_reserve({'provider': 'claude'}) == budget.OUTPUT_RESERVE == 8192
