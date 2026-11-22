"""PD-NET-003 / HOF-20261120-009: DeepSeek as a selectable AI model service, with per-service configuration.

Settings files are temporary; every model request goes to a mocked transport, nothing reaches DeepSeek or any network."""
import json
from unittest.mock import AsyncMock, patch

import httpx
import pytest

from test_core_api import client
from test_reader_details import paper, clean_added_records
from backend import app as backend
from backend.translation.transports import MODEL_SERVICES

DEEPSEEK = 'https://api.deepseek.com'


@pytest.fixture
def settings_file(tmp_path, monkeypatch):
    path = tmp_path / 'settings.json'
    monkeypatch.setattr(backend.ctx, 'settings_path', path)
    return path


def save(values, **extra):
    """One settings-page save against the current public baseline; credentials carry the revision."""
    baseline = client.get('/api/settings').json()
    body = {**values, 'expected_fields': {key: baseline[key] for key in values}, **extra}
    if any(key in extra for key in ('api_key', 'clear_key')):
        body['expected_revision'] = baseline['settings_revision']
    return client.put('/api/settings', json=body)


def stored(settings_file):
    return json.loads(settings_file.read_text())


def test_settings_list_the_services_and_selecting_deepseek_uses_its_official_address_and_model(settings_file):
    public = client.get('/api/settings').json()
    # HOF-20261121-012: DeepSeek, OpenAI, Claude, Ollama and 其他服务 (the stored id stays `compatible`), in that order.
    assert list(public['model_services']) == ['deepseek', 'openai', 'claude', 'ollama', 'compatible']
    assert public['model_services']['deepseek']['url'] == DEEPSEEK and public['model_profiles'] == {}
    # A new data directory starts on OpenAI GPT-6.1 Terra · Medium (HOF-20261122-018); a first pick of DeepSeek is
    # DeepSeek Flash · High (HOF-20261122-019); going to Ollama and back keeps each service's own values.
    assert (public['provider'], public['model'], public['reasoning_effort'], public['has_key']) == ('openai', 'gpt-6.1-terra', 'medium', False)
    first = save({'provider': 'deepseek'}).json()
    assert (first['provider'], first['base_url'], first['model'], first['reasoning_effort']) == ('deepseek', DEEPSEEK, 'deepseek-flash', 'high')
    assert first['model_profiles']['openai']['reasoning_effort'] == 'medium'
    assert save({'provider': 'ollama'}).status_code == 200
    assert client.get('/api/settings').json()['reasoning_effort'] == '', 'Ollama has no effort control'
    result = save({'provider': 'deepseek'})
    assert result.status_code == 200, result.text
    data = result.json()
    assert (data['provider'], data['base_url'], data['model'], data['reasoning_effort'], data['has_key']) == ('deepseek', DEEPSEEK, 'deepseek-flash', 'high', False)
    assert data['model_profiles']['ollama'] == {'base_url': 'http://127.0.0.1:11434/v1', 'model': 'qwen3-vl:4b', 'has_key': False}


def test_deepseek_address_is_fixed_and_unknown_services_are_refused(settings_file):
    assert save({'provider': 'deepseek', 'base_url': 'https://proxy.example/v1'}).status_code == 400
    assert save({'provider': 'mystery'}).status_code == 400
    assert not settings_file.exists()


def test_key_saved_per_service_never_returned_and_kept_across_switches(settings_file):
    compatible = save({'provider': 'compatible', 'base_url': 'https://model.example/v1', 'model': 'custom-model'}, api_key='synthetic-compatible-key')
    assert compatible.status_code == 200 and compatible.json()['has_key'] and 'synthetic-compatible-key' not in compatible.text
    deepseek = save({'provider': 'deepseek', 'base_url': DEEPSEEK, 'model': 'deepseek-reasoner'}, api_key='synthetic-deepseek-key')
    assert deepseek.status_code == 200, deepseek.text
    data = deepseek.json()
    assert data['has_key'] and data['model'] == 'deepseek-reasoner'
    assert data['model_profiles']['compatible'] == {'base_url': 'https://model.example/v1', 'model': 'custom-model', 'has_key': True}
    assert 'synthetic' not in deepseek.text and 'synthetic' not in client.get('/api/settings').text
    file = stored(settings_file)
    assert file['api_key'] == 'synthetic-deepseek-key' and file['model_profiles']['compatible']['key'] == 'synthetic-compatible-key'
    # Back to the custom service: its own address, model and key return; DeepSeek's are kept, not overwritten.
    back = save({'provider': 'compatible'}).json()
    assert (back['base_url'], back['model'], back['has_key']) == ('https://model.example/v1', 'custom-model', True)
    assert back['model_profiles']['deepseek'] == {'base_url': DEEPSEEK, 'model': 'deepseek-reasoner', 'has_key': True}
    file = stored(settings_file)
    assert file['api_key'] == 'synthetic-compatible-key' and file['model_profiles']['deepseek']['key'] == 'synthetic-deepseek-key'
    assert 'compatible' not in file['model_profiles'], 'the selected service lives only in the active fields'
    again = save({'provider': 'deepseek'}).json()
    assert (again['base_url'], again['model'], again['has_key']) == (DEEPSEEK, 'deepseek-reasoner', True)
    # Saving another field does not touch any key; an empty key keeps the stored one.
    assert save({'context_window': 30000}, api_key='').json()['has_key']
    assert stored(settings_file)['api_key'] == 'synthetic-deepseek-key'


def test_replace_and_clear_a_key_only_for_the_selected_service(settings_file):
    save({'provider': 'compatible', 'base_url': 'https://model.example/v1', 'model': 'm'}, api_key='synthetic-compatible-key')
    save({'provider': 'deepseek', 'base_url': DEEPSEEK, 'model': 'deepseek-chat'}, api_key='synthetic-old')
    assert save({}, api_key='synthetic-new').json()['has_key']
    assert stored(settings_file)['api_key'] == 'synthetic-new'
    cleared = save({}, clear_key=True).json()
    assert cleared['has_key'] is False and cleared['model_profiles']['compatible']['has_key'] is True
    assert stored(settings_file)['model_profiles']['compatible']['key'] == 'synthetic-compatible-key'
    # A key typed together with a switch belongs to the newly selected service.
    switched = save({'provider': 'compatible'}, api_key='synthetic-replacement').json()
    assert switched['has_key'] and stored(settings_file)['api_key'] == 'synthetic-replacement'
    assert stored(settings_file)['model_profiles']['deepseek'] == {'base_url': DEEPSEEK, 'model': 'deepseek-chat', 'key': ''}


def test_existing_single_service_settings_keep_working_without_rewrite(settings_file):
    """The settings shape before PD-NET-003 (one flat service, no model_profiles) is the same shape with no stored
    other services: it reads and saves as is, and switching starts the profiles."""
    legacy = {'provider': 'compatible', 'base_url': 'https://legacy.example/v1', 'model': 'legacy-model', 'api_key': 'synthetic-legacy',
              'context_chars': 24000, 'translation_provider': 'model', 'translation_url': 'https://edge.microsoft.com/translate/translatetext', 'translation_keys': {},
              'translation_target': 'zh', 'dictionary_provider': 'microsoft', 'selection_action': 'translate', 'settings_revision': 'old'}
    settings_file.write_text(json.dumps(legacy))
    public = client.get('/api/settings').json()
    assert (public['provider'], public['base_url'], public['model'], public['has_key']) == ('compatible', 'https://legacy.example/v1', 'legacy-model', True)
    assert public['model_profiles'] == {}
    assert public['translation_engines']['model']['available'] is True
    assert save({'provider': 'deepseek'}).status_code == 200
    file = stored(settings_file)
    assert file['model_profiles'] == {'compatible': {'base_url': 'https://legacy.example/v1', 'model': 'legacy-model', 'key': 'synthetic-legacy'}}


def test_deepseek_without_a_key_is_not_an_available_translation_source(settings_file):
    save({'provider': 'deepseek'})
    engine = client.get('/api/settings').json()['translation_engines']['model']
    assert engine['available'] is False and engine['disabled_reason'] == '当前模型服务尚未配置 API 密钥'
    save({}, api_key='synthetic-deepseek-key')
    engine = client.get('/api/settings').json()['translation_engines']['model']
    assert engine['available'] is True and engine['remote'] is True


def answer(content='模拟回答 [第 1 页]'):
    return httpx.Response(200, request=httpx.Request('POST', DEEPSEEK + '/chat/completions'),
                          json={'choices': [{'message': {'content': content}, 'finish_reason': 'stop'}]})


def deepseek_with_key():
    assert save({'provider': 'deepseek'}).status_code == 200
    assert save({}, api_key='synthetic-deepseek-key').status_code == 200


def test_ai_question_goes_to_deepseek_with_its_key_only_after_send(settings_file, paper):
    save({'provider': 'compatible', 'base_url': 'https://model.example/v1', 'model': 'm'}, api_key='synthetic-compatible-key')
    deepseek_with_key()
    preview = client.post('/api/ai/preview', json={'paper_id': paper['id'], 'question': 'What is the evidence?', 'mode': 'chat'}).json()
    assert preview['remote'] is True and preview['endpoint'] == DEEPSEEK + '/chat/completions'
    assert preview['review']['host'] == 'api.deepseek.com' and preview['review']['model'] == 'deepseek-flash'
    assert 'synthetic' not in json.dumps(preview)
    with patch.object(httpx, 'AsyncClient') as transport:
        session = AsyncMock()
        session.post.return_value = answer()
        transport.return_value.__aenter__.return_value = session
        assert client.post('/api/ai/run', json={'token': preview['token']}).status_code == 403
        assert session.post.call_count == 0
        result = client.post('/api/ai/run', json={'token': preview['token'], 'action': 'ask'})
        assert result.status_code == 200, result.text
        assert session.post.call_count == 1
        call = session.post.call_args
        assert call.args[0] == DEEPSEEK + '/chat/completions'
        assert call.kwargs['headers'] == {'Authorization': 'Bearer synthetic-deepseek-key'}
        assert call.kwargs['json'] == preview['payload'] and call.kwargs['json']['model'] == 'deepseek-flash'


def test_current_ai_service_translation_uses_deepseek(settings_file, paper):
    deepseek_with_key()
    assert save({'translation_provider': 'model'}).status_code == 200
    body = {'paper_id': paper['id'], 'mode': 'translate_selection', 'page': 1, 'selection': 'Selected evidence.',
            'segments': [{'page': 1, 'quote': 'Selected evidence.', 'rects': [[.1, .1, .2, .03]]}]}
    preview = client.post('/api/translation/preview', json=body).json()
    assert preview['engine'] == 'ai' and preview['endpoint'] == DEEPSEEK + '/chat/completions'
    assert preview['payload']['model'] == 'deepseek-flash' and 'reasoning_effort' not in preview['payload']
    with patch.object(httpx, 'AsyncClient') as transport:
        session = AsyncMock()
        session.post.return_value = answer('模拟译文。')
        transport.return_value.__aenter__.return_value = session
        result = client.post('/api/ai/run', json={'token': preview['token'], 'action': 'translate_selection'})
        assert result.status_code == 200, result.text
        assert session.post.call_args.args[0] == DEEPSEEK + '/chat/completions'
        assert session.post.call_args.kwargs['headers'] == {'Authorization': 'Bearer synthetic-deepseek-key'}
    saved = [row for row in client.get(f"/api/papers/{paper['id']}/translations").json() if row['batch'] == preview['token']]
    assert saved and saved[0]['translated'] == '模拟译文。'


def test_deepseek_is_text_only_figure_questions_are_refused_before_any_request(settings_file, paper):
    assert MODEL_SERVICES['deepseek']['text_only']
    deepseek_with_key()
    with patch.object(httpx, 'AsyncClient') as transport:
        result = client.post('/api/ai/preview', json={'paper_id': paper['id'], 'mode': 'chat', 'question': 'Explain this figure',
                                                      'figure': {'page': 1, 'rect': [.1, .1, .3, .2]}})
        transport.assert_not_called()
    assert result.status_code == 400 and '文本' in result.json()['detail']


def test_a_preview_made_before_switching_service_is_not_sent_to_the_new_one(settings_file, paper):
    save({'provider': 'compatible', 'base_url': 'https://model.example/v1', 'model': 'm', 'context_window': 32768}, api_key='synthetic-compatible-key')
    preview = client.post('/api/ai/preview', json={'paper_id': paper['id'], 'question': 'Q', 'mode': 'chat'}).json()
    deepseek_with_key()
    with patch.object(httpx, 'AsyncClient') as transport:
        result = client.post('/api/ai/run', json={'token': preview['token'], 'action': 'ask'})
        transport.assert_not_called()
    assert result.status_code == 403 and '服务设置已变化' in result.json()['detail']
