"""PD-NET-003 推理强度与默认 (HOF-20261122-017/018/019): reasoning effort per model in each provider's own protocol,
new-install and first-pick defaults, existing settings kept, reader-local choice, and the on-demand model list.

Synthetic PDFs, temporary settings files and mocked model transports only; no real key, nothing reaches a network."""
import json
from unittest.mock import AsyncMock, patch

import httpx
import pytest

from test_core_api import client
from test_ai_full_text_budget import DEEPSEEK, ask, paper, save, settings_file  # noqa: F401 (fixtures)
from test_reader_details import clean_added_records  # noqa: F401 (autouse fixture)
from test_cloud_services_and_direct_ask import CLAUDE, CLAUDE_KEY, OPENAI, OPENAI_KEY, claude_response, run, write
from backend.shared.errors import InvalidInput
from backend.translation import assistant, budget, service
from backend.translation.transports import effort_fields, model_efforts, model_request

DEEPSEEK_KEY = 'sk-synthetic-deepseek-key'


def openai_answer(content='回答 [第 1 页]', finish='stop'):
    request = httpx.Request('POST', OPENAI + '/chat/completions')
    return httpx.Response(200, request=request, json={'choices': [{'message': {'content': content}, 'finish_reason': finish}]})


# Documented levels and request fields per provider.

def test_each_model_offers_only_its_documented_levels():
    assert model_efforts('openai', 'gpt-6.1-terra') == ['none', 'low', 'medium', 'high', 'xhigh', 'max']
    assert model_efforts('openai', 'gpt-6-luna') == ['none', 'low', 'medium', 'high', 'xhigh', 'max']
    assert model_efforts('openai', 'gpt-6.2-astra') == model_efforts('openai', 'gpt-6.2-sol') == ['low', 'medium', 'high'], 'Astra/Sol reject none'
    for model in ('claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'):
        assert model_efforts('claude', model) == ['low', 'medium', 'high', 'xhigh', 'max']
    # DeepSeek: medium and xhigh map to high, so only the real levels are offered.
    assert model_efforts('deepseek', 'deepseek-flash') == model_efforts('deepseek', 'deepseek-v4-pro') == ['none', 'low', 'high', 'max']
    assert model_efforts('deepseek', 'deepseek-chat') == [] and model_efforts('ollama', 'qwen3-vl:4b') == []
    assert model_efforts('compatible', 'gpt-6.1-terra') == [] and model_efforts('openai', 'gpt-custom') == []


def test_request_fields_follow_each_protocol_and_nothing_is_sent_for_the_service_default():
    assert effort_fields('openai', 'gpt-6.1-terra', 'medium') == {'reasoning_effort': 'medium'}
    assert effort_fields('openai', 'gpt-6.1-terra', 'none') == {'reasoning_effort': 'none'}
    assert effort_fields('claude', 'claude-sonnet-5-5', 'xhigh') == {'output_config': {'effort': 'xhigh'}}
    assert effort_fields('deepseek', 'deepseek-flash', 'high') == {'thinking': {'type': 'enabled'}, 'reasoning_effort': 'high'}
    assert effort_fields('deepseek', 'deepseek-flash', 'none') == {'thinking': {'type': 'disabled'}}
    for provider, model in (('openai', 'gpt-6.1-terra'), ('claude', 'claude-opus-5-5'), ('deepseek', 'deepseek-flash'), ('ollama', 'm')):
        assert effort_fields(provider, model, '') == {}
    for provider, model, effort in (('openai', 'gpt-6.2-sol', 'none'), ('deepseek', 'deepseek-flash', 'medium'),
                                    ('ollama', 'qwen3-vl:4b', 'low'), ('compatible', 'x', 'high'), ('claude', 'claude-opus-5-5', 'none')):
        with pytest.raises(InvalidInput):
            effort_fields(provider, model, effort)
    # Translation never passes an effort: its payload is exactly as before.
    s = {'provider': 'openai', 'base_url': OPENAI, 'model': 'gpt-6.1-terra', 'reasoning_effort': 'max'}
    payload, _ = model_request(s, 'sys', 'text', 100)
    assert 'reasoning_effort' not in payload and payload['max_completion_tokens'] == 100


def test_ollama_and_other_services_never_get_an_effort_and_local_ollama_uses_its_native_call():
    s = {'provider': 'ollama', 'base_url': 'http://127.0.0.1:11434/v1', 'model': 'qwen3-vl:4b', 'reasoning_effort': ''}
    native, _, kind = assistant.model_call(s, 'http://127.0.0.1:11434', 'sys', 'q', 8192, 32768, 1000)
    assert kind == 'ollama' and 'reasoning_effort' not in native and 'think' not in native
    other, _, _ = assistant.model_call({'provider': 'compatible', 'base_url': 'https://m.example/v1', 'model': 'm'}, None, 'sys', 'q', 8192, 32768, 1000)
    assert not {'reasoning_effort', 'thinking', 'output_config'} & set(other)


def test_compaction_summaries_and_the_final_answer_send_the_same_effort():
    s = {'provider': 'claude', 'base_url': CLAUDE, 'model': 'claude-sonnet-5-5', 'reasoning_effort': 'low'}
    summary, _, _ = assistant.model_call(s, None, 'compact', 'segment', 1500, 1000000, 5000)
    final, _, _ = assistant.model_call(s, None, 'system', 'question', 32000, 1000000, 50000, web=True)
    assert summary['output_config'] == final['output_config'] == {'effort': 'low'} and 'thinking' not in summary


def test_answer_reservation_leaves_room_for_reasoning():
    reserve = lambda **s: budget.answer_reserve(s)
    assert reserve(provider='openai', model='gpt-6.1-terra', reasoning_effort='medium') == 25000
    assert reserve(provider='openai', model='gpt-6.1-terra', reasoning_effort='max') == 64000
    assert reserve(provider='claude', model='claude-opus-5-5') == 32000 and reserve(provider='claude', model='claude-opus-5-5', reasoning_effort='xhigh') == 64000
    assert reserve(provider='deepseek', model='deepseek-flash') == 32768, 'thinking is on by default'
    assert reserve(provider='deepseek', model='deepseek-flash', reasoning_effort='none') == 8192
    assert reserve(provider='deepseek', model='deepseek-flash', reasoning_effort='max') == 65536
    assert reserve(provider='deepseek', model='deepseek-chat') == 8192 and reserve(provider='ollama', model='m') == 8192
    # Translation keeps its own reservation.
    assert budget.output_reserve({'provider': 'deepseek', 'model': 'deepseek-flash'}) == 8192


# New install, first picks and existing users.

def test_new_install_asks_terra_with_medium_sent_explicitly(settings_file, paper):
    assert save({}, api_key=OPENAI_KEY).status_code == 200
    preview = ask(paper).json()
    payload = preview['payload']
    assert payload['model'] == 'gpt-6.1-terra' and payload['reasoning_effort'] == 'medium' and payload['max_completion_tokens'] == 25000
    assert preview['model_choice'] == {'provider': 'openai', 'model': 'gpt-6.1-terra', 'effort': 'medium'}
    assert preview['review']['effort'] == 'medium' and OPENAI_KEY not in json.dumps(preview)
    result, session, _ = run(preview['token'], [openai_answer()])
    assert result.status_code == 200, result.text
    assert session.post.call_args.kwargs['json'] == payload
    assert '> 回答依据：GPT-6.1 Terra · Medium · ' in result.json()['content']
    stored = json.loads(settings_file.read_text())
    assert (stored['provider'], stored['model'], stored['reasoning_effort']) == ('openai', 'gpt-6.1-terra', 'medium')
    assert stored['translation_provider'] == 'microsoft', 'translation default unchanged'


def test_new_install_without_an_openai_key_sends_nothing(settings_file, paper):
    with patch.object(httpx, 'AsyncClient') as transport:
        refused = ask(paper)
        transport.assert_not_called()
    assert refused.status_code == 400 and 'OpenAI' in refused.json()['detail'] and not settings_file.exists()


def test_existing_deepseek_user_keeps_service_model_key_and_sends_no_effort(settings_file, paper):
    original = write(settings_file, api_key=DEEPSEEK_KEY, translation_provider='model')
    public = client.get('/api/settings').json()
    assert (public['provider'], public['model'], public['reasoning_effort'], public['has_key']) == ('deepseek', 'deepseek-flash', '', True)
    payload = ask(paper).json()['payload']
    assert not {'reasoning_effort', 'thinking'} & set(payload) and payload['model'] == 'deepseek-flash'
    assert json.loads(settings_file.read_text()) == original, 'reading and asking never rewrite settings'
    # Saving an unrelated field keeps the effort unset (no invented value) and the translation source.
    assert save({'ai_instructions': '简短'}).status_code == 200
    stored = json.loads(settings_file.read_text())
    assert 'reasoning_effort' not in stored and stored['translation_provider'] == 'model' and stored['api_key'] == DEEPSEEK_KEY


def test_a_picked_effort_is_saved_validated_per_model_and_kept_per_service(settings_file):
    write(settings_file, api_key=DEEPSEEK_KEY)
    assert save({'reasoning_effort': 'max'}).json()['reasoning_effort'] == 'max'
    refused = save({'reasoning_effort': 'medium'})
    assert refused.status_code == 400 and '推理强度' in refused.json()['detail'], 'DeepSeek medium is high: not offered'
    # Moving to a model that does not support the saved level must name a supported one.
    assert save({'model': 'deepseek-chat'}).status_code == 400
    assert save({'model': 'deepseek-chat', 'reasoning_effort': ''}).status_code == 200
    # Claude first pick: Sonnet 5.5 · Medium; the DeepSeek profile keeps its own (here: service default '').
    claude = save({'provider': 'claude'}).json()
    assert (claude['model'], claude['reasoning_effort']) == ('claude-sonnet-5-5', 'medium')
    assert 'reasoning_effort' not in claude['model_profiles']['deepseek'] or claude['model_profiles']['deepseek']['reasoning_effort'] == ''
    back = save({'provider': 'deepseek'}).json()
    assert (back['model'], back['reasoning_effort']) == ('deepseek-chat', '')
    assert save({'provider': 'ollama', 'reasoning_effort': 'low'}).status_code == 400, 'Ollama has no effort control'


# Reader-local choice.

def deepseek_and_openai(settings_file, **openai):
    return write(settings_file, api_key=DEEPSEEK_KEY, reasoning_effort='high',
                 model_profiles={'openai': {'base_url': OPENAI, 'model': 'gpt-6.1-terra', 'key': OPENAI_KEY, **openai}})


def test_picker_entries_carry_levels_and_the_saved_level_of_the_saved_model_only(settings_file):
    deepseek_and_openai(settings_file, reasoning_effort='low')
    entries = {(e['provider'], e['model']): e for e in client.get('/api/settings').json()['ai_models']}
    assert entries[('deepseek', 'deepseek-flash')]['efforts'] == ['none', 'low', 'high', 'max'] and entries[('deepseek', 'deepseek-flash')]['effort'] == 'high'
    assert entries[('deepseek', 'deepseek-v4-pro')]['effort'] == '', 'another model starts at the service default'
    assert entries[('openai', 'gpt-6.1-terra')]['effort'] == 'low' and entries[('openai', 'gpt-6.2-astra')]['efforts'] == ['low', 'medium', 'high']


def test_a_reader_choice_applies_its_effort_to_that_question_only(settings_file, paper):
    deepseek_and_openai(settings_file)
    before = settings_file.read_text()
    with patch.object(httpx, 'AsyncClient') as transport:
        default = ask(paper).json()
        off = ask(paper, model_choice={'provider': 'deepseek', 'model': 'deepseek-flash', 'effort': 'none'}).json()
        terra = ask(paper, model_choice={'provider': 'openai', 'model': 'gpt-6.1-terra', 'effort': 'xhigh'}).json()
        astra = ask(paper, model_choice={'provider': 'openai', 'model': 'gpt-6.2-astra'}).json()
        plain = ask(paper, model_choice={'provider': 'openai', 'model': 'gpt-6.1-terra', 'effort': ''}).json()
        wrong = ask(paper, model_choice={'provider': 'openai', 'model': 'gpt-6.2-astra', 'effort': 'none'})
        odd = ask(paper, model_choice={'provider': 'openai', 'model': 'gpt-6.2-astra', 'effort': 3})
        transport.assert_not_called()
    assert default['payload']['thinking'] == {'type': 'enabled'} and default['payload']['reasoning_effort'] == 'high'
    assert default['payload']['max_tokens'] == 32768
    assert off['payload']['thinking'] == {'type': 'disabled'} and 'reasoning_effort' not in off['payload'] and off['payload']['max_tokens'] == 8192
    assert off['model_choice'] == {'provider': 'deepseek', 'model': 'deepseek-flash', 'effort': 'none'}
    assert terra['payload']['reasoning_effort'] == 'xhigh' and terra['payload']['max_completion_tokens'] == 64000
    assert 'reasoning_effort' not in astra['payload'] and astra['model_choice']['effort'] == ''
    assert 'reasoning_effort' not in plain['payload']
    assert wrong.status_code == 400 and '推理强度' in wrong.json()['detail']
    assert odd.status_code == 400
    assert settings_file.read_text() == before, 'the global default is unchanged'


def test_deepseek_web_search_keeps_its_tools_with_the_thinking_fields(settings_file, paper):
    write(settings_file, api_key=DEEPSEEK_KEY, reasoning_effort='max')
    payload = ask(paper, web=True).json()['payload']
    assert payload['tools'] == [{'type': 'deepseek_web_search'}, {'type': 'deepseek_read_url'}]
    assert payload['thinking'] == {'type': 'enabled'} and payload['reasoning_effort'] == 'max' and payload['max_tokens'] == 65536


def test_claude_effort_goes_in_output_config_and_an_exhausted_limit_is_reported_as_such(settings_file, paper):
    write(settings_file, provider='claude', base_url=CLAUDE, model='claude-sonnet-5-5', api_key=CLAUDE_KEY, reasoning_effort='max')
    preview = ask(paper).json()
    payload = preview['payload']
    assert payload['output_config'] == {'effort': 'max'} and payload['max_tokens'] == 64000 and 'thinking' not in payload
    result, _, _ = run(preview['token'], [claude_response([{'type': 'thinking', 'thinking': '', 'signature': 's'}], stop='max_tokens')])
    assert result.status_code == 502 and '输出上限' in result.json()['detail'] and '推理' in result.json()['detail']


def test_an_answer_cut_by_the_limit_says_so(settings_file, paper):
    write(settings_file, provider='openai', base_url=OPENAI, model='gpt-6.1-terra', api_key=OPENAI_KEY, reasoning_effort='low')
    preview = ask(paper).json()
    result, _, _ = run(preview['token'], [openai_answer('部分回答', finish='length')])
    assert result.status_code == 200 and result.json()['partial'] is True
    empty, _, _ = run(ask(paper).json()['token'], [openai_answer('', finish='length')])
    assert empty.status_code == 502 and '输出上限' in empty.json()['detail']


def test_high_effort_waits_longer_within_the_caps():
    plain = service.answer_timeout({'settings': {'reasoning_effort': 'medium'}}, 1000)
    high = service.answer_timeout({'settings': {'reasoning_effort': 'max'}}, 1000)
    assert high == plain + service.HIGH_EFFORT_EXTRA_TIMEOUT
    assert service.answer_timeout({'settings': {'reasoning_effort': 'max'}}, 10 ** 7) == service.REMOTE_TIMEOUT_CAP


# 刷新模型列表 (HOF-20261122-017).

def list_response(url, rows, status=200):
    request = httpx.Request('GET', url)
    if status != 200:
        return httpx.Response(status, request=request, json={'error': {'message': 'Incorrect API key provided: sk-synth***'}})
    return httpx.Response(200, request=request, json={'object': 'list', 'data': rows})


def refresh(provider, response):
    with patch.object(httpx, 'AsyncClient') as transport:
        session = AsyncMock()
        session.get.return_value = response
        transport.return_value.__aenter__.return_value = session
        result = client.post('/api/ai/models/refresh', json={'provider': provider})
    return result, session, transport


def test_model_list_is_requested_only_on_refresh_with_the_saved_key_and_merged_with_presets(settings_file):
    write(settings_file, provider='openai', base_url=OPENAI, model='gpt-6.1-terra', api_key=OPENAI_KEY)
    with patch.object(httpx, 'AsyncClient') as transport, patch.object(httpx, 'Client') as sync:
        client.get('/api/settings')
        transport.assert_not_called(); sync.assert_not_called()
    rows = [{'id': 'gpt-6.1-terra'}, {'id': 'gpt-6.2-astra'}, {'id': 'gpt-5.5'}, {'id': 'gpt-image-2.6-flare'}, {'id': 'gpt-realtime-2.1'}]
    result, session, transport = refresh('openai', list_response(OPENAI + '/models', rows))
    assert result.status_code == 200, result.text
    call = session.get.call_args
    assert call.args[0] == OPENAI + '/models' and call.kwargs['headers'] == {'Authorization': 'Bearer ' + OPENAI_KEY}
    assert transport.call_args.kwargs['trust_env'] is False
    data = result.json()
    assert [(m['id'], m['preset'], m['account']) for m in data['models']] == [
        ('gpt-6.2-astra', True, True), ('gpt-6.2-sol', True, False), ('gpt-6.1-terra', True, True), ('gpt-6-luna', True, False),
        ('gpt-5.5', False, True)]
    assert data['account_count'] == 3 and OPENAI_KEY not in result.text
    assert json.loads(settings_file.read_text())['model'] == 'gpt-6.1-terra', 'refreshing never changes the saved model'


def test_claude_and_deepseek_lists_use_their_own_endpoints_and_headers(settings_file):
    write(settings_file, provider='claude', base_url=CLAUDE, model='claude-sonnet-5-5', api_key=CLAUDE_KEY,
          model_profiles={'deepseek': {'base_url': DEEPSEEK, 'model': 'deepseek-flash', 'key': DEEPSEEK_KEY}})
    result, session, _ = refresh('claude', list_response(CLAUDE + '/models', [{'id': 'claude-fable-5-2', 'display_name': 'Claude Fable 5.2'}]))
    call = session.get.call_args
    assert call.args[0] == CLAUDE + '/models' and call.kwargs['headers']['x-api-key'] == CLAUDE_KEY and call.kwargs['params'] == {'limit': 1000}
    assert result.json()['models'][-1] == {'id': 'claude-fable-5-2', 'name': 'Claude Fable 5.2', 'preset': False, 'account': True}
    result, session, _ = refresh('deepseek', list_response(DEEPSEEK + '/models', [{'id': 'deepseek-flash'}, {'id': 'deepseek-v4-pro'}]))
    assert session.get.call_args.args[0] == DEEPSEEK + '/models' and session.get.call_args.kwargs['headers'] == {'Authorization': 'Bearer ' + DEEPSEEK_KEY}
    assert result.json()['account_count'] == 2


def test_refresh_failures_show_the_real_error_and_need_a_saved_key(settings_file):
    write(settings_file, provider='openai', base_url=OPENAI, model='gpt-6.1-terra', api_key=OPENAI_KEY)
    failed, _, _ = refresh('openai', list_response(OPENAI + '/models', [], status=401))
    assert failed.status_code == 502 and 'HTTP 401' in failed.json()['detail'] and OPENAI_KEY not in failed.text
    empty, _, _ = refresh('openai', list_response(OPENAI + '/models', []))
    assert empty.status_code == 200 and empty.json()['account_count'] == 0 and len(empty.json()['models']) == 4
    with patch.object(httpx, 'AsyncClient') as transport:
        for provider in ('claude', 'ollama', 'compatible', 'mystery', None):
            assert client.post('/api/ai/models/refresh', json={'provider': provider}).status_code == 400
        transport.assert_not_called()
