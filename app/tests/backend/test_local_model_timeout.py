"""A local Ollama answers a whole paper only after reading it, so its wait grows with the reviewed input; a dropped
connection is reported clearly and never resent. No network: the transport is mocked."""
import asyncio

import httpx
import pytest

from backend.shared.errors import UpstreamFailed
from backend.translation import service


def test_local_wait_grows_with_the_input_and_is_capped():
    assert service.local_model_timeout(0) == 420
    assert service.local_model_timeout(42000) == 120 + 1050 + 300
    assert service.local_model_timeout(10_000_000) == service.LOCAL_TIMEOUT_CAP
    assert service.local_model_timeout(None) >= service.MODEL_TIMEOUT


def _item():
    return {'engine': 'ai', 'pid': 'p', 'question': 'q', 'mode': 'chat', 'context': '', 'pages': [1],
            'payload': {'model': 'm', 'messages': [], 'stream': False}, 'endpoint': 'http://127.0.0.1:11434/api/chat',
            'transport': 'ollama', 'budget': {'input_tokens': 42000},
            'settings': {'provider': 'ollama', 'model': 'm', 'api_key': '', 'base_url': 'http://127.0.0.1:11434/v1'}}


def test_a_dropped_connection_is_a_clear_error_and_the_local_client_waits_longer(monkeypatch):
    seen = {}

    def client(kind, transport=None, timeout=None):
        seen['timeout'] = timeout

        def handler(request):
            raise httpx.RemoteProtocolError('Server disconnected without sending a response.', request=request)
        return httpx.AsyncClient(transport=httpx.MockTransport(handler))
    monkeypatch.setattr(service, 'provider_client', client)
    with pytest.raises(UpstreamFailed) as failure:
        asyncio.run(service.run_model_single(None, _item(), 't'))
    assert '断开' in str(failure.value) and '未自动重发' in str(failure.value)
    assert seen['timeout'] == service.local_model_timeout(42000)
