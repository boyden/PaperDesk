"""Explicit model connectivity uses one fixed request, fake HTTP only, and no library reads/writes."""
import asyncio
from copy import deepcopy
from datetime import datetime
import json
from types import SimpleNamespace
from unittest.mock import patch

import httpx
import pytest

from backend.shared.errors import Conflict, InvalidInput, UpstreamFailed, UpstreamTimeout
from backend.translation import connection_test as connection, service
from backend.translation.transports import MODEL_SERVICES


def configuration(provider='compatible'):
    preset = MODEL_SERVICES[provider]
    return {'provider': provider, 'base_url': preset['url'] or 'https://model.example/v1',
            'model': preset.get('model') or 'custom-model', 'api_key': 'synthetic-private-key',
            'reasoning_effort': '', 'settings_revision': 'revision-one', 'context_window': 0,
            'ai_instructions': 'PRIVATE CUSTOM INSTRUCTION', 'paper': 'PRIVATE PAPER',
            'notes': 'PRIVATE NOTE', 'history': ['PRIVATE HISTORY']}


def identity(saved):
    return {'expected_revision': saved['settings_revision'],
            'expected_fields': {name: saved[name] for name in connection.FIELDS}}


def answer(provider='compatible'):
    if provider == 'claude':
        return {'content': [{'type': 'text', 'text': 'OK'}], 'stop_reason': 'end_turn'}
    return {'choices': [{'message': {'content': 'OK'}, 'finish_reason': 'stop'}]}


def execute(saved, body=None, *, data=None, status=200, failure=None, mutate=None):
    requests = []

    def handler(request):
        requests.append(request)
        if mutate:
            mutate()
        if failure:
            raise failure
        return httpx.Response(status, json=answer(saved['provider']) if data is None else data)

    def client(kind, timeout=None):
        assert kind == 'model_single' and timeout == 30
        return httpx.AsyncClient(transport=httpx.MockTransport(handler), trust_env=False, timeout=timeout)

    # No connect(), settings path, paper service, or task registry exists on this context.
    ctx = SimpleNamespace(get_settings=lambda: deepcopy(saved))
    with patch.object(service, 'provider_client', side_effect=client):
        result = asyncio.run(connection.test_connection(ctx, body or identity(saved)))
    return result, requests


@pytest.mark.parametrize('provider', ['deepseek', 'openai', 'claude', 'ollama', 'compatible'])
def test_one_real_protocol_request_and_no_private_payload_or_state(provider):
    saved = configuration(provider)
    before = deepcopy(saved)
    result, requests = execute(saved)
    assert saved == before
    assert len(requests) == 1 and requests[0].method == 'POST'
    request = requests[0]
    assert request.url == saved['base_url'] + ('/messages' if provider == 'claude' else '/chat/completions')
    payload = json.loads(request.content)
    assert payload['model'] == saved['model']
    if provider == 'claude':
        assert payload['system'] == connection.SYSTEM
        assert payload['messages'] == [{'role': 'user', 'content': connection.PROMPT}]
        assert request.headers['x-api-key'] == saved['api_key']
    else:
        assert payload['messages'] == [{'role': 'system', 'content': connection.SYSTEM},
                                       {'role': 'user', 'content': connection.PROMPT}]
        assert request.headers['authorization'] == 'Bearer ' + saved['api_key']
    assert 'tools' not in payload and 'stream' not in payload and 'reasoning_effort' not in payload
    assert (payload.get('max_tokens') or payload.get('max_completion_tokens')) == 1024
    assert 'PRIVATE' not in request.content.decode() and saved['api_key'] not in request.content.decode()
    assert result['ok'] is True
    assert result['provider'] == provider and result['model'] == saved['model']
    assert datetime.fromisoformat(result['tested_at']).utcoffset().total_seconds() == 0
    assert set(result) == {'ok', 'provider', 'model', 'base_url', 'tested_at'}
    assert saved['api_key'] not in json.dumps(result)


@pytest.mark.parametrize('field', ['provider', 'base_url', 'model', 'reasoning_effort', 'settings_revision'])
def test_any_configuration_identity_change_sends_nothing(field):
    saved = configuration()
    expected = identity(saved)
    saved[field] = 'changed'
    with patch.object(service, 'provider_client') as transport:
        with pytest.raises(Conflict):
            asyncio.run(connection.test_connection(SimpleNamespace(get_settings=lambda: saved), expected))
        transport.assert_not_called()


def test_changed_key_revision_prevents_testing_an_unseen_credential():
    saved = configuration('openai')
    expected = identity(saved)
    saved.update(api_key='replacement-secret', settings_revision='revision-two')
    with patch.object(service, 'provider_client') as transport:
        with pytest.raises(Conflict):
            asyncio.run(connection.test_connection(SimpleNamespace(get_settings=lambda: saved), expected))
        transport.assert_not_called()


@pytest.mark.parametrize('bad', [
    {}, {'expected_revision': 'revision-one'},
    {'expected_revision': 1, 'expected_fields': {}},
    {'expected_revision': 'revision-one', 'expected_fields': []},
    {'expected_revision': 'revision-one', 'expected_fields': {}, 'prompt': 'leak'},
])
def test_request_must_be_only_saved_identity_and_never_free_text(bad):
    ctx = SimpleNamespace(get_settings=lambda: pytest.fail('invalid body must not read settings'))
    with pytest.raises(InvalidInput):
        asyncio.run(connection.test_connection(ctx, bad))


@pytest.mark.parametrize('change', [
    {'provider': 'unknown'}, {'base_url': 'http://remote.example/v1'},
    {'base_url': 'https://user:password@model.example/v1'}, {'base_url': 'javascript:alert(1)'},
    {'model': ' '}, {'provider': 'openai', 'api_key': ''},
])
def test_missing_or_invalid_connection_configuration_never_sends(change):
    saved = {**configuration(), **change}
    with patch.object(service, 'provider_client') as transport:
        with pytest.raises(InvalidInput):
            asyncio.run(connection.test_connection(SimpleNamespace(get_settings=lambda: saved), identity(saved)))
        transport.assert_not_called()


@pytest.mark.parametrize('data', [
    {'choices': []}, {'error': {'message': 'upstream error'}},
    {'choices': [{'message': {'content': ' '}, 'finish_reason': 'stop'}]},
    {'choices': [{'message': {'content': 'partial'}, 'finish_reason': 'length'}]},
])
def test_empty_error_or_incomplete_response_does_not_report_success(data):
    with pytest.raises(UpstreamFailed):
        execute(configuration(), data=data)


@pytest.mark.parametrize('status', [401, 403, 429, 503])
def test_upstream_error_is_single_attempt_and_redacts_key(status):
    saved = configuration()
    captured = []

    def handler(request):
        captured.append(request)
        return httpx.Response(status, json={'error': {'message': 'bad ' + saved['api_key']}})

    with patch.object(service, 'provider_client', side_effect=lambda *a, **k: httpx.AsyncClient(
            transport=httpx.MockTransport(handler), trust_env=False)):
        with pytest.raises(UpstreamFailed) as error:
            asyncio.run(connection.test_connection(SimpleNamespace(get_settings=lambda: saved), identity(saved)))
    assert len(captured) == 1
    assert saved['api_key'] not in str(error.value) and str(status) in str(error.value)


def test_timeout_does_not_retry_or_claim_success():
    saved = configuration()
    count = []

    def handler(request):
        count.append(request)
        raise httpx.ReadTimeout('synthetic timeout')

    with patch.object(service, 'provider_client', side_effect=lambda *a, **k: httpx.AsyncClient(
            transport=httpx.MockTransport(handler), trust_env=False)):
        with pytest.raises(UpstreamTimeout):
            asyncio.run(connection.test_connection(SimpleNamespace(get_settings=lambda: saved), identity(saved)))
    assert len(count) == 1


def test_inflight_change_does_not_rebind_the_original_request():
    saved = configuration()
    original = deepcopy(saved)
    result, requests = execute(saved, mutate=lambda: saved.update(provider='openai', model='another-model', api_key='new-key'))
    assert result['provider'] == original['provider'] and result['model'] == original['model']
    assert requests[0].headers['authorization'] == 'Bearer ' + original['api_key']


def test_http_route_requires_identity_and_uses_the_same_fixed_transport():
    from test_core_api import client, ctx
    saved = configuration()
    with patch.object(ctx, 'get_settings', return_value=saved), patch.object(service, 'send_answer',
            return_value=('OK', False, None, False)) as send:
        result = client.post('/api/ai/connection-test', json=identity(saved))
        assert result.status_code == 200 and result.json()['ok'] is True
        assert send.call_count == 1
        assert client.post('/api/ai/connection-test', json={**identity(saved), 'text': 'private'}).status_code == 400
        assert send.call_count == 1
