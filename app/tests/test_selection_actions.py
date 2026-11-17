"""Automatic actions are scoped to an immutable selected string, never hidden context."""
from copy import deepcopy
from unittest.mock import AsyncMock, patch

import httpx
import pytest
from test_workflows import client, connect
from test_reader_details import paper, clean_added_records
from backend import app as backend

REAL_GET_SETTINGS = backend.get_settings


@pytest.fixture(autouse=True)
def settings():
    value = REAL_GET_SETTINGS()
    value.update(provider='ollama', base_url='http://127.0.0.1:11434/v1', model='local-test', api_key='', context_chars=24000,
                 translation_provider='microsoft', translation_url=backend.ENGINES['microsoft']['url'], translation_key='',
                 dictionary_provider='microsoft', selection_action='translate')
    with patch.object(backend, 'get_settings', side_effect=lambda: deepcopy(value)):
        yield value


def preview(paper, **values):
    body = {'paper_id': paper['id'], 'mode': 'translate_selection', 'automatic_selection': True,
            'page': 1, 'selection': 'This selected passage should be translated faithfully.'}
    body.update(values)
    return client.post('/api/translation/preview', json=body)


def transport_result(value):
    return httpx.Response(200, json=value, request=httpx.Request('POST', 'https://mock.invalid/translation'))


def test_new_settings_defaults_validation_and_persistence_use_only_a_temporary_file(tmp_path):
    with patch.object(backend, 'SETTINGS', tmp_path / 'settings.json'), patch.object(backend, 'get_settings', REAL_GET_SETTINGS):
        current = client.get('/api/settings').json()
        assert current['dictionary_provider'] == 'youdao_dict' and current['selection_action'] == 'translate'
        changed = client.put('/api/settings', json={'dictionary_provider': 'youdao_dict', 'selection_action': 'toolbar'})
        assert changed.status_code == 200
        assert client.get('/api/settings').json()['dictionary_provider'] == 'youdao_dict'
        assert client.get('/api/settings').json()['selection_action'] == 'toolbar'
        assert client.put('/api/settings', json={'dictionary_provider': 'arbitrary'}).status_code == 400
        assert client.put('/api/settings', json={'selection_action': 'everything'}).status_code == 400


@pytest.mark.parametrize('provider', ['microsoft', 'youdao_dict'])
def test_dictionary_provider_only_sends_selected_word_and_lookup_is_single_use(paper, settings, provider):
    settings['dictionary_provider'] = provider
    response = preview(paper, mode='dictionary', automatic_selection=False, selection='evidence',
                       segments=[{'page': 2, 'quote': 'HIDDEN BACKGROUND WORDS', 'rects': []}], question='HIDDEN QUESTION')
    assert response.status_code == 200, response.text
    item = response.json()
    assert item['review']['kind'] == 'dictionary' and item['review']['query'] == 'evidence'
    assert item['pages'] == [1] and item['selection_action'] is False
    request = item['payload']['requests'][0]
    assert (request['json'] == ['evidence']) if provider == 'microsoft' else (request['params']['q'] == 'evidence')
    value = [{'translations': [{'text': '证据'}]}] if provider == 'microsoft' else {'ec': {'word': [{'trs': [{'pos': 'n.', 'tran': '证据'}]}]}}
    with patch.object(backend.httpx, 'AsyncClient') as transport:
        session = AsyncMock();session.request.return_value = transport_result(value)
        transport.return_value.__aenter__.return_value = session
        result = client.post('/api/translation/run', json={'token': item['token'], 'action': 'lookup', 'selection': 'DO NOT SEND THIS'})
        assert result.status_code == 200, result.text
        assert session.request.call_count == 1
        sent = session.request.call_args.kwargs
        assert (sent['json'] == ['evidence']) if provider == 'microsoft' else (sent['params']['q'] == 'evidence')
        assert client.post('/api/translation/run', json={'token': item['token'], 'action': 'lookup'}).status_code == 400
        assert session.request.call_count == 1
    stored = client.get('/api/papers/' + paper['id'] + '/translations').json()
    assert any(row['batch'] == item['token'] and row['original'] == 'evidence' and '证据' in row['translated'] for row in stored)


@pytest.mark.parametrize('value', ['', '   ', 'x'*201, 'one two three four five six seven eight nine', None, 123])
def test_dictionary_boundaries_apply_to_default_microsoft(paper, value):
    result = preview(paper, mode='dictionary', automatic_selection=False, selection=value)
    assert result.status_code == 400
    assert '单词或短语' in result.json()['detail']


def test_automatic_selection_ignores_background_segments_and_saves_exact_chunks(paper):
    selected = ('Only the selected passage.\n' * 300).strip()
    result = preview(paper, selection=selected, segments=[{'page': 2, 'quote': 'MUST STAY LOCAL', 'rects': []}], question='IGNORE THIS HIDDEN QUESTION')
    assert result.status_code == 200, result.text
    item = result.json()
    assert item['selection_action'] is True and item['pages'] == [1]
    assert ''.join(section['text'] for section in item['review']['sections']) == selected
    assert 'MUST STAY LOCAL' not in str(item['payload'])
    with patch.object(backend.httpx, 'AsyncClient') as transport:
        session = AsyncMock();session.request.return_value = transport_result([{'translations': [{'text': '所选段落的译文'}]}])
        transport.return_value.__aenter__.return_value = session
        result = client.post('/api/translation/run', json={'token': item['token'], 'action': 'translate_selection', 'selection': 'not selected'})
        assert result.status_code == 200, result.text
        sent = ''.join(call.kwargs['json'][0] for call in session.request.call_args_list)
        assert sent == selected
        completed_calls = session.request.call_count
        assert client.post('/api/translation/run', json={'token': item['token'], 'action': 'translate_selection'}).status_code == 400
        assert session.request.call_count == completed_calls
    rows = [row for row in client.get('/api/papers/' + paper['id'] + '/translations').json() if row['batch'] == item['token']]
    assert ''.join(row['original'] for row in rows) == selected and all(row['page'] == 1 for row in rows)


@pytest.mark.parametrize('mode', ['translate_page', 'translate_full', 'chat', 'dictionary'])
def test_automatic_flag_cannot_create_a_broader_scope(paper, mode):
    assert preview(paper, mode=mode).status_code == 400


@pytest.mark.parametrize('value', ['', ' ', 'x'*20001, None, 24])
def test_automatic_selection_rejects_empty_oversized_and_nontext_input(paper, value):
    assert preview(paper, selection=value).status_code == 400


def test_automatic_exact_limit_and_source_page_validation(paper):
    assert preview(paper, selection='x'*20000).status_code == 200
    for number in [0, 4, -1, True, '1']:
        assert preview(paper, page=number).status_code == 400
    assert preview(paper, figure={'page': 1, 'rect': [.1,.1,.2,.2]}).status_code == 400


@pytest.mark.parametrize('provider,endpoint', [('microsoft','/api/translation/run'),('model','/api/ai/run')])
def test_disabling_automatic_action_revokes_a_prepared_token(paper, settings, provider, endpoint):
    settings['translation_provider'] = provider
    item = preview(paper).json()
    assert item['selection_action'] is True
    settings['selection_action'] = 'toolbar'
    with patch.object(backend.httpx, 'AsyncClient') as transport:
        assert client.post(endpoint, json={'token': item['token'], 'action': 'translate_selection'}).status_code == 403
        assert client.post(endpoint, json={'token': item['token'], 'approval': 'Send'}).status_code == 403
        assert preview(paper).status_code == 403
        transport.assert_not_called()


def test_action_flag_cannot_reuse_manual_full_page_chat_or_dictionary_tokens(paper, settings):
    settings.update(provider='compatible', base_url='https://model.example/v1')
    cases = []
    for mode in ['translate_page', 'translate_full', 'translate_selection', 'dictionary']:
        response = preview(paper, mode=mode, automatic_selection=False)
        assert response.status_code == 200, response.text
        cases.append(('/api/translation/run', response.json()))
    ai = client.post('/api/ai/preview', json={'paper_id': paper['id'], 'mode': 'chat', 'question': 'Explain the complete paper', 'automatic_selection': True, 'selection': 'evidence'}).json()
    cases.append(('/api/ai/run', ai))
    with patch.object(backend.httpx, 'AsyncClient') as transport:
        for endpoint, item in cases:
            result = client.post(endpoint, json={'token': item['token'], 'action': 'translate_selection', 'selection_action': True, 'approval': 'Send'})
            assert result.status_code == 403, result.text
        assert client.post('/api/ai/run', json={'token': ai['token']}).status_code == 403
        transport.assert_not_called()


def test_local_ollama_automatic_selection_contains_no_title_history_question_or_geometry(paper, settings):
    settings['translation_provider'] = 'model'
    with connect() as c:
        c.execute('INSERT INTO chats VALUES(?,?,?,?,?)', ('history-'+paper['id'], paper['id'], 'user', 'PRIVATE CHAT HISTORY', 1))
    selected = 'The selected text is the only document content allowed.'
    response = preview(paper, selection=selected, question='PRIVATE QUESTION', segments=[{'page': 3, 'quote': 'PRIVATE SEGMENT', 'rects': []}])
    assert response.status_code == 200, response.text
    item = response.json()
    assert item['selection_action'] is True and item['remote'] is False
    assert item['payload']['messages'] == [{'role':'system','content':backend.SELECTION_TRANSLATION_SYSTEM},{'role':'user','content':selected}]
    assert 'PRIVATE' not in str(item['payload']) and paper['title'] not in str(item['payload'])
    with patch.object(backend.httpx, 'AsyncClient') as transport:
        session = AsyncMock();session.post.return_value = transport_result({'choices':[{'message':{'content':'仅翻译选中文字。'},'finish_reason':'stop'}]})
        transport.return_value.__aenter__.return_value = session
        result = client.post('/api/ai/run', json={'token': item['token'], 'action': 'translate_selection'})
        assert result.status_code == 200, result.text
        assert session.post.call_args.kwargs['json'] == item['payload']
        assert client.post('/api/ai/run', json={'token': item['token'], 'action': 'translate_selection'}).status_code == 400
        assert session.post.call_count == 1
    rows = client.get('/api/papers/' + paper['id'] + '/translations').json()
    assert any(row['batch']==item['token'] and row['original']==selected and row['translated']=='仅翻译选中文字。' for row in rows)


def test_remote_compatible_model_cannot_be_used_for_automatic_selection(paper, settings):
    settings.update(translation_provider='model', provider='compatible', base_url='https://model.example/v1')
    with patch.object(backend.httpx, 'AsyncClient') as transport:
        assert preview(paper).status_code == 400
        transport.assert_not_called()


def test_automatic_token_cannot_be_reused_as_dictionary_or_normal_send(paper):
    item = preview(paper).json()
    with patch.object(backend.httpx, 'AsyncClient') as transport:
        for body in [{'action':'lookup'}, {'approval':'Send'}, {}]:
            assert client.post('/api/translation/run', json={'token':item['token'], **body}).status_code == 403
        transport.assert_not_called()


@pytest.mark.parametrize('finish,partial', [('stop', False), ('length', True)])
def test_local_automatic_result_reports_truncation_for_safe_note_saving(paper, settings, finish, partial):
    settings['translation_provider'] = 'model'
    item = preview(paper).json()
    with patch.object(backend.httpx, 'AsyncClient') as transport:
        session = AsyncMock();session.post.return_value = transport_result({'choices':[{'message':{'content':'本机返回的译文。'},'finish_reason':finish}]})
        transport.return_value.__aenter__.return_value = session
        result = client.post('/api/ai/run', json={'token':item['token'], 'action':'translate_selection'})
        assert result.status_code == 200, result.text
        assert result.json()['partial'] is partial
        if partial:
            assert '可能不完整' in result.json()['content']

@pytest.mark.parametrize('provider', ['microsoft', 'model'])
def test_explicit_selected_translation_runs_directly_without_send(paper, settings, provider):
    settings.update(translation_provider=provider, provider='compatible', base_url='https://model.example/v1', selection_action='toolbar')
    item = preview(paper, automatic_selection=False, selection='Only this explicitly selected text.', question='Translate this selection.').json()
    assert item['direct_selection'] is True
    endpoint = '/api/ai/run' if provider == 'model' else '/api/translation/run'
    value = {'choices': [{'message': {'content': '所选文字。'}, 'finish_reason': 'stop'}]} if provider == 'model' else [{'translations': [{'text': '所选文字。'}]}]
    with patch.object(backend.httpx, 'AsyncClient') as transport:
        session = AsyncMock();session.request.return_value = transport_result(value);session.post.return_value = transport_result(value)
        transport.return_value.__aenter__.return_value = session
        result = client.post(endpoint, json={'token': item['token'], 'action': 'translate_selected'})
        assert result.status_code == 200, result.text
        assert session.request.call_count + session.post.call_count == 1
        assert client.post(endpoint, json={'token': item['token'], 'action': 'translate_selected'}).status_code == 400


@pytest.mark.parametrize('mode', ['translate_page', 'translate_full', 'chat'])
def test_direct_selection_action_cannot_bypass_other_remote_requests(paper, settings, mode):
    settings.update(provider='compatible', base_url='https://model.example/v1')
    item = preview(paper, automatic_selection=False, mode=mode, selection='').json() if mode != 'chat' else client.post('/api/ai/preview', json={'paper_id': paper['id'], 'mode': mode, 'question': 'Explain the paper'}).json()
    endpoint = '/api/ai/run' if mode == 'chat' else '/api/translation/run'
    with patch.object(backend.httpx, 'AsyncClient') as transport:
        assert client.post(endpoint, json={'token': item['token'], 'action': 'translate_selected', 'direct_selection': True}).status_code == 403
        transport.assert_not_called()
