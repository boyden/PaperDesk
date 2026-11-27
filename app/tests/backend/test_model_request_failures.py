"""HOF-20261122-012 (PD-NET-003 连接失败提示): a failed model request is told from the service that very request was
bound to and the error's real category. A cloud service that cannot be reached is named and never told to start
Ollama; only a request to local Ollama is told to check it. Connection failure, timeout, authentication, balance or
quota and rate limit stay distinct; nothing is resent.

Synthetic PDFs, temporary settings files and mocked model transports only; no real key, nothing reaches a network."""
import json
from unittest.mock import AsyncMock, patch

import httpx
import pytest

from test_core_api import client
from test_ai_full_text_budget import DEEPSEEK, ask, paper, send, settings_file  # noqa: F401 (fixtures)
from test_reader_details import clean_added_records  # noqa: F401 (autouse fixture)
from test_cloud_services_and_direct_ask import CLAUDE, CLAUDE_KEY, OPENAI, OPENAI_KEY, write
from backend.translation.execution import failure
from translation_contract_helpers import run_reviewed_translation
from backend.translation import service

LOCAL_OLLAMA = 'http://127.0.0.1:11434/v1'
OTHER = 'https://llm.example.org/v1'
DEEPSEEK_KEY = 'sk-synthetic-deepseek-key'

# provider -> (settings overrides, the name the message must carry)
SERVICES = {
    'deepseek': (dict(provider='deepseek', base_url=DEEPSEEK, model='deepseek-flash', api_key=DEEPSEEK_KEY), 'DeepSeek'),
    'openai': (dict(provider='openai', base_url=OPENAI, model='gpt-6.2-astra', api_key=OPENAI_KEY), 'OpenAI'),
    'claude': (dict(provider='claude', base_url=CLAUDE, model='claude-opus-5-5', api_key=CLAUDE_KEY), 'Claude'),
    'compatible': (dict(provider='compatible', base_url=OTHER, model='custom-model', api_key='synthetic-key', context_window=32768),
                   '其他服务（llm.example.org）'),
    'remote-ollama': (dict(provider='ollama', base_url='https://ollama.example/v1', model='qwen3-vl:4b', context_window=32768), 'Ollama'),
}
CLOUD = ('deepseek', 'openai', 'claude')


def request(url=DEEPSEEK):
    return httpx.Request('POST', url + '/chat/completions')


def status_error(status, message, url=DEEPSEEK):
    return httpx.Response(status, request=request(url), json={'error': {'message': message, 'type': 'error'}})


def asked(settings_file, paper, failure, key='deepseek', **body):
    """Ask one ordinary question with the given service selected; the transport fails with `failure`."""
    write(settings_file, **SERVICES[key][0])
    preview = ask(paper, **body)
    assert preview.status_code == 200, preview.text
    result, session = send(preview.json()['token'], [failure])
    return result, session


# The connection failure names the request's own service.

@pytest.mark.parametrize('key', list(SERVICES))
def test_an_unreachable_service_is_named_and_never_told_to_start_ollama(settings_file, paper, key):
    result, session = asked(settings_file, paper, httpx.ConnectError('[Errno 8] nodename nor servname provided'), key)
    detail, name = result.json()['detail'], SERVICES[key][1]
    assert result.status_code == 502 and detail.startswith('无法连接 %s。' % name), detail
    assert '请检查网络' in detail and '请求未送达' in detail
    assert '启动' not in detail and '本机' not in detail and '正在运行' not in detail
    if key != 'remote-ollama':
        assert 'Ollama' not in detail
    assert session.post.call_count == 1, 'never resent'


def test_only_a_request_to_local_ollama_is_told_to_check_ollama(settings_file, paper):
    write(settings_file, provider='ollama', base_url=LOCAL_OLLAMA, model='qwen3-vl:4b', api_key='', context_window=32768)
    preview = ask(paper).json()
    result, session = send(preview['token'], [httpx.ConnectError('Connection refused')])
    detail = result.json()['detail']
    assert result.status_code == 502 and detail == service.LOCAL_OLLAMA_UNREACHABLE
    assert '本机 Ollama' in detail and session.post.call_count == 1


def test_a_connect_timeout_is_a_connection_failure_not_an_uncertain_timeout(settings_file, paper):
    result, _ = asked(settings_file, paper, httpx.ConnectTimeout('connect timed out'))
    assert result.status_code == 502 and result.json()['detail'].startswith('无法连接 DeepSeek。')


def test_the_picked_model_is_the_service_in_the_message(settings_file, paper):
    """The saved default is local Ollama and the reader picked DeepSeek Flash: the failure is DeepSeek's (and the
    other way round), so the message always matches the model the picker showed."""
    write(settings_file, provider='ollama', base_url=LOCAL_OLLAMA, model='qwen3-vl:4b', api_key='', context_window=32768,
          model_profiles={'deepseek': {'base_url': DEEPSEEK, 'model': 'deepseek-flash', 'key': DEEPSEEK_KEY}})
    preview = ask(paper, model_choice={'provider': 'deepseek', 'model': 'deepseek-flash'}).json()
    result, session = send(preview['token'], [httpx.ConnectError('unreachable')])
    assert session.post.call_args.args[0] == DEEPSEEK + '/chat/completions'
    assert result.json()['detail'].startswith('无法连接 DeepSeek。') and 'Ollama' not in result.json()['detail']
    write(settings_file, **SERVICES['deepseek'][0],
          model_profiles={'ollama': {'base_url': LOCAL_OLLAMA, 'model': 'qwen3-vl:4b', 'key': '', 'context_window': 32768}})
    preview = ask(paper, model_choice={'provider': 'ollama', 'model': 'qwen3-vl:4b'}).json()
    result, session = send(preview['token'], [httpx.ConnectError('refused')])
    assert session.post.call_args.args[0] == 'http://127.0.0.1:11434/api/chat'
    assert result.json()['detail'] == service.LOCAL_OLLAMA_UNREACHABLE


# Timeout and a dropped connection: uncertain, named, never resent.

@pytest.mark.parametrize('key', CLOUD)
def test_a_read_timeout_is_an_uncertain_timeout_of_that_service(settings_file, paper, key):
    result, session = asked(settings_file, paper, httpx.ReadTimeout('read timed out'), key)
    detail = result.json()['detail']
    assert result.status_code == 504 and detail.startswith('%s 响应超时（等待 ' % SERVICES[key][1]) and '秒）' in detail
    assert 'Ollama' not in detail and session.post.call_count == 1


def test_a_connection_dropped_mid_answer_is_not_guessed(settings_file, paper):
    result, session = asked(settings_file, paper, httpx.RemoteProtocolError('Server disconnected without sending a response.'), 'claude')
    detail = result.json()['detail']
    assert result.status_code == 502 and detail == 'Claude 在回答完成前断开了连接；无法确认是否已处理，未自动重发。'
    assert '内存' not in detail and '重启' not in detail and session.post.call_count == 1


# HTTP categories: authentication, balance or quota, rate limit.

@pytest.mark.parametrize('status,message,expected,absent', [
    (401, 'Authentication Fails, Your api key: %s is invalid' % DEEPSEEK_KEY, '检查 API 密钥', '额度'),
    (402, 'Insufficient Balance', '余额或额度不足', '限流'),
    (429, 'Rate limit reached for requests', '限流', '额度'),
    (429, 'You exceeded your current quota, please check your plan and billing details.', '余额或额度不足', '限流'),
    (400, 'Your credit balance is too low to access the Anthropic API.', '余额或额度不足', '限流'),
])
def test_http_failures_keep_their_real_category_and_mask_the_key(settings_file, paper, status, message, expected, absent):
    result, session = asked(settings_file, paper, status_error(status, message))
    detail = result.json()['detail']
    assert result.status_code == 502 and ('HTTP %d' % status) in detail and expected in detail and absent not in detail, detail
    assert DEEPSEEK_KEY not in detail and 'Ollama' not in detail and session.post.call_count == 1


# Model translations: a selection and the page/full batch.

def test_selection_translation_names_its_service_and_category(settings_file, paper):
    write(settings_file, **SERVICES['claude'][0], translation_provider='model', translation_url='')
    body = {'paper_id': paper['id'], 'mode': 'translate_selection', 'selection': 'Evidence sentence', 'page': 1}
    for failure, expected in ((httpx.ConnectError('down'), '无法连接 Claude。'),
                              (status_error(401, 'invalid x-api-key', CLAUDE), '模型服务返回 HTTP 401：invalid x-api-key。请在 设置 → AI 模型 中检查 API 密钥。')):
        preview = client.post('/api/ai/preview', json=body).json()
        with patch.object(httpx, 'AsyncClient') as transport:
            session = AsyncMock()
            session.post.side_effect = [failure]
            transport.return_value.__aenter__.return_value = session
            result = client.post('/api/ai/run', json={'token': preview['token'], 'action': 'translate_selection'})
        assert result.status_code == 502 and result.json()['detail'].startswith(expected), result.json()['detail']
        assert 'Ollama' not in result.json()['detail'] and session.post.call_count == 1


@pytest.mark.parametrize('failure,expected,status', [
    (httpx.ConnectError('unreachable'), '第 1 页（请求 1 / 1）无法连接 DeepSeek。', 502),
    (httpx.ReadTimeout('slow'), '第 1 页（请求 1 / 1）DeepSeek 响应超时（等待 180 秒）', 504),
    (status_error(429, 'Rate limit reached'), '第 1 页（请求 1 / 1）模型服务返回 HTTP 429：Rate limit reached。请求过于频繁（限流）', 502),
])
def test_page_translation_batch_names_its_service_and_category(settings_file, paper, failure, expected, status):
    write(settings_file, **SERVICES['deepseek'][0], translation_provider='model', translation_url='')
    preview = client.post('/api/translation/preview', json={'paper_id': paper['id'], 'mode': 'translate_page', 'page': 1})
    assert preview.status_code == 200, preview.text
    with patch.object(httpx, 'AsyncClient') as transport:
        session = AsyncMock()
        session.post.side_effect = [failure]
        transport.return_value.__aenter__.return_value = session
        result = run_reviewed_translation(client, '/api/ai/run', {'token': preview.json()['token'], 'approval': 'Send'})
    assert result.status_code == 200, result.text
    outcome = result.json()
    detail = outcome['error']
    assert detail.startswith(expected), detail
    assert outcome['partial'] and outcome['completed'] == 0 and 'dispatch_token' not in outcome
    assert outcome['units'][0]['status'] == ('unknown' if status == 504 else 'error')
    assert 'Ollama' not in detail and session.post.call_count == 1


# The message helper itself, also used by local page-by-page jobs and the compaction summaries.

def test_request_failure_maps_service_and_category():
    deepseek = SERVICES['deepseek'][0]
    job = {'provider': 'ollama', 'base_url': 'http://127.0.0.1:11434/v1/chat/completions'}
    assert service.service_label(deepseek) == 'DeepSeek' and service.service_label(job) == '本机 Ollama'
    assert service.service_label({'provider': 'compatible', 'base_url': ''}) == '其他服务'
    assert service.request_failure(job, httpx.ConnectError('refused')).message == service.LOCAL_OLLAMA_UNREACHABLE
    assert service.request_failure(job, httpx.ReadTimeout('slow')).message == '本机 Ollama 响应超时；可缩小范围或更换模型，未自动重发。'
    timeout = service.request_failure(deepseek, httpx.ReadTimeout('slow'), 60)
    assert isinstance(timeout, service.UpstreamTimeout) and timeout.message == 'DeepSeek 响应超时（等待 60 秒）；可缩小范围或更换模型，未自动重发。'
    assert isinstance(service.request_failure(deepseek, httpx.PoolTimeout('pool')), service.UpstreamFailed)


def test_mcp_tasks_name_the_unreachable_service_and_tell_quota_from_rate_limit():
    deepseek = {**SERVICES['deepseek'][0], 'translation_url': 'https://edge.microsoft.com/translate/translatetext'}
    code, message, unknown = failure(httpx.ConnectError('down'), deepseek, 'model_request')
    assert code == 'PROVIDER_UNREACHABLE' and 'api.deepseek.com' in message and 'Ollama' not in message and not unknown
    code, message, unknown = failure(httpx.ConnectError('down'), deepseek, 'engine')
    assert code == 'PROVIDER_UNREACHABLE' and 'edge.microsoft.com' in message and 'Ollama' not in message and not unknown
    code, message, unknown = failure(httpx.ConnectError('refused'), {'provider': 'ollama', 'base_url': LOCAL_OLLAMA}, 'model_single')
    assert code == 'PROVIDER_UNREACHABLE' and '本机 Ollama' in message and '正在运行' in message and not unknown
    # A remote Ollama model and an engine request must never inherit local-model startup advice.
    remote = {'provider': 'ollama', 'base_url': 'https://ollama.example/v1', 'translation_url': 'https://engine.example/translate'}
    assert 'ollama.example' in failure(httpx.ConnectError('down'), remote, 'model_request')[1]
    assert '正在运行' not in failure(httpx.ConnectError('down'), remote, 'model_request')[1]
    assert 'engine.example' in failure(httpx.ConnectError('down'), remote, 'engine')[1]
    assert 'Ollama' not in failure(httpx.ConnectError('down'), remote, 'engine')[1]
    quota = status_error(429, 'You exceeded your current quota, please check your plan and billing details.', OPENAI)
    assert failure(httpx.HTTPStatusError('429', request=quota.request, response=quota), deepseek, 'model_request')[0] == 'QUOTA_EXHAUSTED'
    limited = status_error(429, 'Rate limit reached for requests', OPENAI)
    assert failure(httpx.HTTPStatusError('429', request=limited.request, response=limited), deepseek, 'model_request')[0] == 'RATE_LIMITED'
    balance = status_error(402, 'Insufficient Balance')
    assert failure(httpx.HTTPStatusError('402', request=balance.request, response=balance), deepseek, 'model_request')[0] == 'QUOTA_EXHAUSTED'


def test_settings_are_untouched_by_a_failure(settings_file, paper):
    asked(settings_file, paper, httpx.ConnectError('down'), 'openai')
    stored = json.loads(settings_file.read_text())
    assert stored['provider'] == 'openai' and stored['model'] == 'gpt-6.2-astra', 'no silent switch of service'
