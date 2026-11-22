"""One selection protocol: reviewed snapshots, explicit engines and single-use execution."""
from copy import deepcopy
from unittest.mock import AsyncMock, patch

import httpx
import pytest
from api_contract_helpers import update_settings
from test_core_api import client, connect
from test_reader_details import paper, clean_added_records
from backend import app as backend
from backend.translation.plans import SELECTION_TRANSLATION_SYSTEM
from backend.translation.transports import ENGINES

REAL_GET_SETTINGS = backend.ctx.get_settings


@pytest.fixture(autouse=True)
def settings():
    value = REAL_GET_SETTINGS()
    value.update(provider='ollama', base_url='http://127.0.0.1:11434/v1', model='local-test', api_key='', context_window=32768,
                 translation_provider='microsoft', translation_url=ENGINES['microsoft']['url'], translation_key='',
                 dictionary_provider='microsoft', selection_action='translate')
    with patch.object(backend.ctx, 'get_settings', side_effect=lambda: deepcopy(value)):
        yield value


def preview(paper, **values):
    body = {'paper_id': paper['id'], 'mode': 'translate_selection',
            'page': 1, 'selection': 'This selected passage should be translated faithfully.'}
    body.update(values)
    return client.post('/api/translation/preview', json=body)


def transport_result(value):
    return httpx.Response(200, json=value, request=httpx.Request('POST', 'https://mock.invalid/translation'))


def test_new_settings_defaults_validation_and_persistence_use_only_a_temporary_file(tmp_path):
    with patch.object(backend.ctx, 'settings_path', tmp_path / 'settings.json'), patch.object(backend.ctx, 'get_settings', REAL_GET_SETTINGS):
        current = client.get('/api/settings').json()
        assert current['dictionary_provider'] == 'youdao_dict' and current['selection_action'] == 'translate'
        changed = update_settings(client, {'dictionary_provider': 'microsoft', 'selection_action': 'toolbar'})
        assert changed.status_code == 200
        assert client.get('/api/settings').json()['dictionary_provider'] == 'microsoft'
        assert client.get('/api/settings').json()['selection_action'] == 'toolbar'
        assert update_settings(client, {'dictionary_provider': 'arbitrary'}).status_code == 400
        assert update_settings(client, {'selection_action': 'everything'}).status_code == 400


@pytest.mark.parametrize('provider', ['microsoft', 'youdao_dict'])
def test_dictionary_provider_only_sends_selected_word_and_lookup_is_single_use(paper, settings, provider):
    settings['dictionary_provider'] = provider
    response = preview(paper, mode='dictionary', selection='evidence',
                       segments=[{'page': 2, 'quote': 'HIDDEN BACKGROUND WORDS', 'rects': []}], question='HIDDEN QUESTION')
    assert response.status_code == 200, response.text
    item = response.json()
    assert item['review']['kind'] == 'dictionary' and item['review']['query'] == 'evidence'
    assert item['pages'] == [1] and item['engine'] == 'translation'
    request = item['payload']['requests'][0]
    assert (request['json'] == ['evidence']) if provider == 'microsoft' else (request['params']['q'] == 'evidence')
    value = [{'translations': [{'text': '证据'}]}] if provider == 'microsoft' else {'ec': {'word': [{'trs': [{'pos': 'n.', 'tran': '证据'}]}]}}
    with patch.object(httpx, 'AsyncClient') as transport:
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
    result = preview(paper, mode='dictionary', selection=value)
    assert result.status_code == 400
    assert '单词或短语' in result.json()['detail']


@pytest.mark.parametrize('provider', ['microsoft', 'model'])
def test_selection_limit_page_and_nontext_validation(paper, settings, provider):
    settings['translation_provider'] = provider
    for value in ['', ' ', 'x' * 20001, None, 24]:
        assert preview(paper, selection=value).status_code == 400
    assert preview(paper, selection='x' * 20000).status_code == 200
    for number in [0, 4, -1, True, '1']:
        assert preview(paper, page=number).status_code == 400
    assert preview(paper, figure={'page': 1, 'rect': [.1, .1, .2, .2]}).status_code == 400


@pytest.mark.parametrize('endpoint', ['/api/ai/preview', '/api/translation/preview'])
@pytest.mark.parametrize('field', ['automatic_selection', 'direct_selection', 'require_approval'])
@pytest.mark.parametrize('value', [True, False])
def test_removed_preview_protocol_flags_are_rejected_before_transport(paper, endpoint, field, value):
    with patch.object(httpx, 'AsyncClient') as transport:
        response = client.post(endpoint, json={'paper_id': paper['id'], 'mode': 'translate_selection',
                                               'page': 1, 'selection': 'Source text.', field: value})
        assert response.status_code == 400, response.text
        transport.assert_not_called()


def test_reviewed_cross_page_translation_executes_only_immutable_source_chunks(paper):
    segments = [{'page': 1, 'quote': 'First source.\n' * 400, 'rects': []},
                {'page': 2, 'quote': 'Second source.', 'rects': []}]
    item = preview(paper, selection='First and second sources.', segments=segments).json()
    assert item['engine'] == 'translation' and item['pages'] == [1, 2]
    # Each segment is cleaned on its own (PD-STC-003): line breaks become spaces, segments stay separate.
    expected = ''.join(' '.join(segment['quote'].split('\n')).strip() for segment in segments)
    assert ''.join(section['text'] for section in item['review']['sections']) == expected
    with patch.object(httpx, 'AsyncClient') as transport:
        session = AsyncMock()
        session.request.return_value = transport_result([{'translations': [{'text': '段落译文'}]}])
        transport.return_value.__aenter__.return_value = session
        assert client.post('/api/translation/run', json={'token': item['token']}).status_code == 403
        transport.assert_not_called()
        response = client.post('/api/translation/run', json={'token': item['token'], 'action': 'translate_selection',
                                                              'selection': 'THIS MUST NOT CHANGE THE SNAPSHOT'})
        assert response.status_code == 200, response.text
        assert ''.join(call.kwargs['json'][0] for call in session.request.call_args_list) == expected
        calls = session.request.call_count
        assert client.post('/api/translation/run', json={'token': item['token'], 'action': 'translate_selection'}).status_code == 400
        assert session.request.call_count == calls
    rows = [row for row in client.get('/api/papers/' + paper['id'] + '/translations').json()
            if row['batch'] == item['token']]
    assert ''.join(row['original'] for row in rows) == expected
    assert {row['page'] for row in rows} == {1, 2}


@pytest.mark.parametrize('provider,endpoint', [('microsoft', '/api/translation/run'), ('model', '/api/ai/run')])
def test_changed_settings_revoke_the_snapshot_but_toolbar_mode_allows_new_explicit_request(paper, settings, provider, endpoint):
    settings['translation_provider'] = provider
    item = preview(paper).json()
    settings['selection_action'] = 'toolbar'
    with patch.object(httpx, 'AsyncClient') as transport:
        assert client.post(endpoint, json={'token': item['token'], 'approval': 'Send'}).status_code == 403
        settings['selection_action'] = 'translate'
        assert client.post(endpoint, json={'token': item['token'], 'approval': 'Send'}).status_code == 400
        transport.assert_not_called()
    settings['selection_action'] = 'toolbar'
    assert preview(paper).status_code == 200


def test_old_actions_and_dictionary_action_cannot_execute_other_modes(paper, settings):
    settings.update(provider='compatible', base_url='https://model.example/v1')
    cases = []
    for mode in ['translate_page', 'translate_full', 'translate_selection']:
        response = preview(paper, mode=mode, selection='Source text.' if mode == 'translate_selection' else '')
        assert response.status_code == 200, response.text
        cases.append(('/api/translation/run', response.json()))
    ai = client.post('/api/ai/preview', json={'paper_id': paper['id'], 'mode': 'chat', 'question': 'Explain the paper'}).json()
    cases.append(('/api/ai/run', ai))
    with patch.object(httpx, 'AsyncClient') as transport:
        for endpoint, item in cases:
            actions = ['translate_selected', 'lookup', 'unknown']
            if backend.ctx.previews[item['token']]['mode'] != 'translate_selection':
                actions.append('translate_selection')
            for action in actions:
                result = client.post(endpoint, json={'token': item['token'], 'action': action, 'approval': 'Send'})
                assert result.status_code == 403, result.text
            assert client.post(endpoint, json={'token': item['token']}).status_code == 403
        transport.assert_not_called()


def test_model_selection_contains_no_title_history_question_or_unselected_geometry(paper, settings):
    settings['translation_provider'] = 'model'
    with connect() as c:
        c.execute('INSERT INTO chats(id,paper_id,role,content,created) VALUES(?,?,?,?,?)', ('history-' + paper['id'], paper['id'], 'user', 'PRIVATE CHAT HISTORY', 1))
    selected = 'The selected text is the only document content allowed.'
    response = preview(paper, selection=selected, question='PRIVATE QUESTION',
                       segments=[{'page': 3, 'quote': 'PRIVATE SEGMENT', 'rects': []}])
    assert response.status_code == 200, response.text
    item = response.json()
    assert item['engine'] == 'ai' and item['remote'] is False
    assert item['payload']['messages'] == [{'role': 'system', 'content': SELECTION_TRANSLATION_SYSTEM},
                                           {'role': 'user', 'content': selected}]
    assert 'PRIVATE' not in str(item['payload']) and paper['title'] not in str(item['payload'])
    with patch.object(httpx, 'AsyncClient') as transport:
        session = AsyncMock()
        session.post.return_value = transport_result({'choices': [{'message': {'content': '仅翻译选中文字。'}, 'finish_reason': 'stop'}]})
        transport.return_value.__aenter__.return_value = session
        result = client.post('/api/ai/run', json={'token': item['token'], 'action': 'translate_selection'})
        assert result.status_code == 200, result.text
        assert session.post.call_args.kwargs['json'] == item['payload']
        assert client.post('/api/ai/run', json={'token': item['token']}).status_code == 400
        assert session.post.call_count == 1


@pytest.mark.parametrize('finish,partial', [('stop', False), ('length', True)])
def test_model_result_and_persisted_history_report_the_same_completeness(paper, settings, finish, partial):
    settings['translation_provider'] = 'model'
    item = preview(paper).json()
    with patch.object(httpx, 'AsyncClient') as transport:
        session = AsyncMock()
        session.post.return_value = transport_result({'choices': [{'message': {'content': '本机返回的译文。'}, 'finish_reason': finish}]})
        transport.return_value.__aenter__.return_value = session
        result = client.post('/api/ai/run', json={'token': item['token'], 'action': 'translate_selection'})
        assert result.status_code == 200, result.text
        assert result.json()['partial'] is partial
        if partial:
            assert '可能不完整' in result.json()['content']
    saved = next(row for row in client.get('/api/papers/' + paper['id'] + '/translations').json()
                 if row['batch'] == item['token'])
    assert bool(saved['partial']) is partial


@pytest.mark.parametrize('provider', ['microsoft', 'model'])
def test_remote_selection_uses_the_current_review_protocol_and_runs_once(paper, settings, provider):
    settings.update(translation_provider=provider, provider='compatible', base_url='https://model.example/v1', selection_action='toolbar')
    item = preview(paper, selection='Only this explicitly selected text.').json()
    assert item['engine'] == ('ai' if provider == 'model' else 'translation')
    assert 'direct_selection' not in item and 'selection_action' not in item
    endpoint = '/api/ai/run' if provider == 'model' else '/api/translation/run'
    value = {'choices': [{'message': {'content': '所选文字。'}, 'finish_reason': 'stop'}]} if provider == 'model' else [{'translations': [{'text': '所选文字。'}]}]
    with patch.object(httpx, 'AsyncClient') as transport:
        session = AsyncMock()
        session.request.return_value = transport_result(value)
        session.post.return_value = transport_result(value)
        transport.return_value.__aenter__.return_value = session
        assert client.post(endpoint, json={'token': item['token'], 'action': 'translate_selected'}).status_code == 403
        assert client.post(endpoint, json={'token': item['token']}).status_code == 403
        transport.assert_not_called()
        result = client.post(endpoint, json={'token': item['token'], 'action': 'translate_selection'})
        assert result.status_code == 200, result.text
        assert session.request.call_count + session.post.call_count == 1
        assert client.post(endpoint, json={'token': item['token'], 'approval': 'Send'}).status_code == 400
        assert session.request.call_count + session.post.call_count == 1


def test_preview_engine_cannot_be_executed_by_the_other_executor(paper, settings):
    translation = preview(paper).json()
    settings['translation_provider'] = 'model'
    model = preview(paper).json()
    with patch.object(httpx, 'AsyncClient') as transport:
        assert client.post('/api/ai/run', json={'token': translation['token'], 'approval': 'Send'}).status_code == 400
        assert client.post('/api/translation/run', json={'token': model['token'], 'approval': 'Send'}).status_code == 400
        transport.assert_not_called()
