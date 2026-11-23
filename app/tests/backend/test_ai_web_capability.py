"""HOF-20261123-002 (PD-AI-001 所有支持联网的模型): 联网搜索 for every model the capability table confirms
(transports.WEB_SEARCH_MODELS, official model pages and tool guides read 2026-11-23; DeepSeek for every model on the
user's statement), per service, interface and model: an account model outside the presets is offered web search when
confirmed, a model confirmed without it says so, and an unconfirmed (unknown) model is never claimed. The picker and
the request check agree; nothing switches the model, level, service or settings; web answers of newly enabled models
stream through the same paths.

Synthetic PDFs, temporary settings files and mocked model transports only; no real key, nothing reaches a network."""
import json

import httpx
import pytest

from test_ai_full_text_budget import DEEPSEEK, ask, paper, settings_file  # noqa: F401 (fixtures)
from test_reader_details import clean_added_records  # noqa: F401 (autouse fixture)
from test_cloud_services_and_direct_ask import CLAUDE, CLAUDE_KEY, OPENAI, OPENAI_KEY, run, write
from test_ai_streaming import Service, chats, run_with
from test_ai_web_search import citation, message, responses_reply, search_call
from test_ai_web_streaming import openai_search_events, watched
from backend.translation import model_choice, streaming
from backend.translation.transports import (CLAUDE_WEB_DYNAMIC, MODEL_SERVICES, WEB_SEARCH_MODELS, model_request, web_search_capability,
                                           web_search_reason, web_tools)

UNSUPPORTED = '当前模型不支持联网搜索'
UNKNOWN = '未确认此模型支持联网搜索'
ADVICE = '请关闭联网搜索或换用支持联网搜索的模型'


def openai_account(settings_file, model, **overrides):
    """OpenAI selected with an account model outside the presets (the window is the user's, as the settings ask)."""
    return write(settings_file, **{'provider': 'openai', 'base_url': OPENAI, 'model': model, 'api_key': OPENAI_KEY,
                                   'context_window': 400000, 'reasoning_effort': '', **overrides})


def entry(entries, provider, model):
    return next(e for e in entries if e['provider'] == provider and e['model'] == model)


# The table ----------------------------------------------------------------------------------------------------------

def test_table_classifies_each_service_and_model_without_guessing_from_names():
    for provider, model in [('openai', 'gpt-6.1-terra'), ('openai', 'gpt-5.5'), ('openai', 'gpt-5.5-2026-04-23'), ('openai', 'gpt-5.6'),
                            ('openai', 'gpt-5.4-pro'), ('openai', 'gpt-4o-mini'), ('claude', 'claude-opus-5-5'),
                            ('claude', 'claude-haiku-4-5'), ('claude', 'claude-sonnet-4-5-20250929'), ('claude', 'claude-fable-5-2'),
                            ('deepseek', 'deepseek-flash'), ('deepseek', 'deepseek-v4-pro'), ('deepseek', 'deepseek-account-model')]:
        assert web_search_capability(provider, model) == 'supported' and web_search_reason(provider, model) == '', (provider, model)
    for provider, model in [('openai', 'gpt-4.1-nano'), ('openai', 'o4-mini'), ('ollama', 'qwen3-vl:4b'), ('compatible', 'gpt-6.1-terra'),
                            ('ollama', 'deepseek-flash')]:
        assert web_search_capability(provider, model) == 'unsupported' and web_search_reason(provider, model) == UNSUPPORTED, (provider, model)
    # Unknown: not in the table, even when the name looks like a supported one (no prefix or family matching).
    for provider, model in [('openai', 'gpt-6.1-terra-2027-01-01'), ('openai', 'gpt-5.5-preview'), ('openai', 'ft:gpt-5.5:org::x'),
                            ('openai', 'gpt-4.1-nano-mini'), ('claude', 'claude-opus-4-1'), ('claude', 'claude-next')]:
        assert web_search_capability(provider, model) == 'unknown' and web_search_reason(provider, model) == UNKNOWN, (provider, model)
    # Every preset of a web service is confirmed; the lists never overlap.
    for provider in ('openai', 'claude', 'deepseek'):
        assert all(web_search_capability(provider, m) == 'supported' for m in MODEL_SERVICES[provider]['offered'])
    assert not any(t['supported'] & t['unsupported'] for t in WEB_SEARCH_MODELS.values())
    assert CLAUDE_WEB_DYNAMIC <= WEB_SEARCH_MODELS['claude']['supported']


def test_each_protocol_gets_its_own_tool_and_claude_its_documented_version():
    assert web_tools({'provider': 'openai', 'model': 'gpt-5.5'}) == [{'type': 'web_search'}]
    assert web_tools({'provider': 'deepseek', 'model': 'deepseek-v4-pro'}) == [{'type': 'deepseek_web_search'}, {'type': 'deepseek_read_url'}]
    kinds = {m: web_tools({'provider': 'claude', 'model': m})[0]['type']
             for m in ('claude-opus-5-5', 'claude-sonnet-5-5', 'claude-fable-5-2', 'claude-opus-4-6', 'claude-sonnet-4-6',
                       'claude-haiku-5-5', 'claude-haiku-4-5', 'claude-opus-4-5-20251101', 'claude-sonnet-4-5')}
    assert {m for m, k in kinds.items() if k == 'web_search_20260209'} == {'claude-opus-5-5', 'claude-sonnet-5-5', 'claude-fable-5-2',
                                                                         'claude-opus-4-6', 'claude-sonnet-4-6'}
    assert {m for m, k in kinds.items() if k == 'web_search_20250305'} == {'claude-haiku-5-5', 'claude-haiku-4-5', 'claude-opus-4-5-20251101',
                                                                         'claude-sonnet-4-5'}
    # The request builder refuses with the same reason the picker shows.
    for model, reason in [('gpt-4.1-nano', UNSUPPORTED), ('gpt-next-x', UNKNOWN)]:
        with pytest.raises(Exception) as refused:
            model_request({'provider': 'openai', 'base_url': OPENAI, 'model': model}, 's', 't', 10, web=True)
        assert str(refused.value.args[0]) == reason


# Same service, different models: request and picker agree ------------------------------------------------------------

def test_openai_account_model_outside_the_presets_searches_through_the_responses_api(settings_file, paper):
    openai_account(settings_file, 'gpt-5.5')
    plain = ask(paper).json()
    assert plain['endpoint'] == OPENAI + '/chat/completions' and 'tools' not in plain['payload'], 'off: unchanged'
    on = ask(paper, web=True).json()
    assert on['endpoint'] == OPENAI + '/responses' and on['payload']['model'] == 'gpt-5.5'
    assert on['payload']['tools'] == [{'type': 'web_search'}] and 'reasoning' not in on['payload'], 'no level control: nothing sent'
    assert on['budget']['window'] == 128000, 'the documented 128k web search window applies'
    entries = model_choice.choices(json.loads(settings_file.read_text()))
    assert entry(entries, 'openai', 'gpt-5.5')['web_search'] is True and entry(entries, 'openai', 'gpt-6.1-terra')['web_search'] is True
    # The saved answer keeps its sources and the search count.
    done = message('结论见 [第 1 页]。', [citation('https://found.example/', 'Found')])
    result, session, _ = run(on['token'], [responses_reply([search_call(query='q'), done])])
    assert result.status_code == 200, result.text
    assert session.post.call_args.kwargs['json'] == on['payload']
    assert '1. [Found](https://found.example/)' in result.json()['content'] and ' · 联网搜索 1 次' in result.json()['content']


@pytest.mark.parametrize('model,reason', [('gpt-4.1-nano', UNSUPPORTED), ('gpt-next-account-model', UNKNOWN)])
def test_openai_unsupported_and_unknown_models_are_refused_with_their_reason_and_nothing_changes(settings_file, paper, model, reason):
    openai_account(settings_file, model)
    before = settings_file.read_text()
    refused = ask(paper, web=True)
    assert refused.status_code == 400 and refused.json()['detail'] == reason + '，' + ADVICE
    assert ask(paper).status_code == 200, 'web off: the same model is asked as before'
    entries = model_choice.choices(json.loads(before))
    saved = entry(entries, 'openai', model)
    assert saved['web_search'] is False and saved['web_search_reason'] == reason and saved['default'] is True
    assert all(entry(entries, 'openai', m)['web_search'] for m in MODEL_SERVICES['openai']['offered']), 'presets stay offered'
    # Picking a supported preset for this question is the user's choice; it does not change what is stored.
    picked = ask(paper, web=True, model_choice={'provider': 'openai', 'model': 'gpt-6.2-astra', 'effort': 'medium'}).json()
    assert picked['payload']['model'] == 'gpt-6.2-astra' and picked['endpoint'] == OPENAI + '/responses'
    assert settings_file.read_text() == before, 'stored model, level and settings unchanged'
    assert chats(paper) == [], 'a refused or previewed question writes nothing'


def test_claude_models_outside_the_presets_follow_the_table(settings_file, paper):
    write(settings_file, provider='claude', base_url=CLAUDE, model='claude-opus-4-6', api_key=CLAUDE_KEY, context_window=1000000)
    on = ask(paper, web=True).json()
    assert on['payload']['tools'] == [{'type': 'web_search_20260209', 'name': 'web_search', 'max_uses': 5}]
    write(settings_file, provider='claude', base_url=CLAUDE, model='claude-sonnet-4-5', api_key=CLAUDE_KEY, context_window=200000)
    assert ask(paper, web=True).json()['payload']['tools'][0]['type'] == 'web_search_20250305'
    write(settings_file, provider='claude', base_url=CLAUDE, model='claude-opus-4-1', api_key=CLAUDE_KEY, context_window=200000)
    refused = ask(paper, web=True)
    assert refused.status_code == 400 and refused.json()['detail'] == UNKNOWN + '，' + ADVICE
    entries = model_choice.choices(json.loads(settings_file.read_text()))
    assert entry(entries, 'claude', 'claude-opus-4-1')['web_search_reason'] == UNKNOWN
    assert entry(entries, 'claude', 'claude-haiku-5-5')['web_search'] is True


def test_deepseek_every_model_keeps_web_search(settings_file, paper):
    for model, window in [('deepseek-flash', 0), ('deepseek-v4-pro', 0), ('deepseek-account-model', 65536)]:
        write(settings_file, provider='deepseek', base_url=DEEPSEEK, model=model, api_key='sk-synthetic-deepseek', context_window=window)
        on = ask(paper, web=True).json()
        assert on['payload']['model'] == model and on['payload']['tools'] == [{'type': 'deepseek_web_search'}, {'type': 'deepseek_read_url'}]
        assert entry(model_choice.choices(json.loads(settings_file.read_text())), 'deepseek', model)['web_search'] is True


def test_a_picked_model_without_confirmed_web_is_refused_without_switching(settings_file, paper):
    # The selected service is web capable; the question picks an unknown account model of another stored service.
    data = write(settings_file, provider='deepseek', base_url=DEEPSEEK, model='deepseek-flash', api_key='sk-synthetic-deepseek',
                 model_profiles={'openai': {'base_url': OPENAI, 'model': 'gpt-next-account-model', 'key': OPENAI_KEY, 'context_window': 400000}})
    before = settings_file.read_text()
    picked = {'provider': 'openai', 'model': 'gpt-next-account-model', 'effort': ''}
    refused = ask(paper, web=True, model_choice=picked)
    assert refused.status_code == 400 and refused.json()['detail'] == UNKNOWN + '，' + ADVICE
    assert ask(paper, model_choice=picked).json()['payload']['model'] == 'gpt-next-account-model', 'web off: asked as picked'
    assert ask(paper, web=True).json()['payload']['model'] == 'deepseek-flash', 'the saved model is untouched'
    assert settings_file.read_text() == before
    assert entry(model_choice.choices(data), 'openai', 'gpt-next-account-model')['web_search_reason'] == UNKNOWN


def test_key_and_account_errors_are_unchanged(settings_file, paper):
    # A missing key is still the real reason (the web check never hides it).
    openai_account(settings_file, 'gpt-5.5', api_key='')
    entries = model_choice.choices(json.loads(settings_file.read_text()))
    assert entry(entries, 'openai', 'gpt-5.5')['reason'] == '尚未配置 API 密钥'
    # An account error from the service is shown as the service's error, not as a capability verdict.
    openai_account(settings_file, 'gpt-5.5')
    on = ask(paper, web=True).json()
    denied = httpx.Response(403, request=httpx.Request('POST', OPENAI + '/responses'),
                            json={'error': {'message': 'Project does not have access to model gpt-5.5', 'type': 'invalid_request_error',
                                            'code': 'model_not_found'}})
    result, _, _ = run(on['token'], [denied])
    assert result.status_code >= 400 and 'gpt-5.5' in result.text and UNKNOWN not in result.text and UNSUPPORTED not in result.text
    assert chats(paper) == []


# Streaming ------------------------------------------------------------------------------------------------------------

def test_newly_enabled_models_stream_web_answers_like_the_presets(settings_file, paper):
    for provider, model in [('openai', 'gpt-5.5'), ('openai', 'gpt-5.4-pro'), ('claude', 'claude-opus-4-6'), ('deepseek', 'deepseek-v4-pro')]:
        assert streaming.can_stream({'provider': provider, 'model': model}, {'kind': 'model_single'}, web=True)
    openai_account(settings_file, 'gpt-5.4-pro')
    preview = ask(paper, web=True).json()
    events, _ = openai_search_events()
    seen = []
    service_mock = Service(lambda request: (200, 'text/event-stream', watched(events, 'run-cap-1', seen)))
    result = run_with(preview['token'], service_mock, 'run-cap-1')
    assert result.status_code == 200, result.text
    sent = service_mock.requests[0]
    assert sent['url'] == OPENAI + '/responses' and sent['json'] == {**preview['payload'], 'stream': True}
    assert sent['json']['model'] == 'gpt-5.4-pro' and sent['json']['tools'] == [{'type': 'web_search'}]
    assert any(view.get('searching') for _, view in seen) and any(view['text'] for _, view in seen if view)
    assert '1. [DOI record](https://doi.org/10.1000/x)' in result.json()['content']
