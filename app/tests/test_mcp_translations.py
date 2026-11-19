"""MCP translation tasks (PD-MCP-008/009 as corrected 2026-11-19) against an isolated synthetic library.

Every provider is an in-process stand-in (httpx.MockTransport): the local model and the remote services are never
reached, and the stand-in counts every request it would have received."""
import json
import threading
import time

import httpx
import pytest

from backend import mcp_tasks
from test_mcp_access import pair
from test_mcp_tasks import failed, mcp, ok, tools  # noqa: F401  (mcp is the shared isolated-library fixture)

TRANSLATION_TOOLS = {'paperdesk_prepare_translation', 'paperdesk_execute_translation', 'paperdesk_retry_translation'}
BASE = {'provider': 'ollama', 'base_url': 'http://127.0.0.1:11434/v1', 'model': 'stand-in-model', 'api_key': '', 'context_chars': 24000,
        'translation_provider': 'microsoft', 'translation_target': 'zh', 'dictionary_provider': 'microsoft', 'translation_keys': {}}


class Provider:
    """Stand-in for every translation service: answers in order from a script, else with a synthetic translation."""

    def __init__(self):
        self.calls, self.script, self.lock = [], [], threading.Lock()

    def __call__(self, request):
        with self.lock:
            self.calls.append(request)
            action = self.script.pop(0) if self.script else None
        if callable(action):
            action = action(request)
        if isinstance(action, Exception):
            raise action
        if isinstance(action, httpx.Response):
            return action
        body = json.loads(request.content or b'null')
        if isinstance(body, list):  # Microsoft translator: [text]
            return httpx.Response(200, json=[{'translations': [{'text': '译文:' + body[0][:30]}]}])
        if isinstance(body, dict) and 'messages' in body:  # OpenAI-compatible model
            return httpx.Response(200, json={'choices': [{'message': {'content': '模型译文:' + body['messages'][-1]['content'][:30]}, 'finish_reason': 'stop'}]})
        return httpx.Response(500, json={'error': 'unexpected request'})

    @property
    def count(self):
        return len(self.calls)


def model_reply(content='模型译文', finish='stop'):
    return httpx.Response(200, json={'choices': [{'message': {'content': content}, 'finish_reason': finish}]})


@pytest.fixture
def tx(mcp, monkeypatch):
    settings = mcp.data / 'settings.json'
    monkeypatch.setattr(mcp.backend.ctx, 'settings_path', settings)
    provider = Provider()
    monkeypatch.setattr(mcp.access.tasks.translations, 'transport', httpx.MockTransport(provider))
    monkeypatch.setattr(mcp.access.tasks.translations, 'snapshots', {})

    def configure(**values):
        settings.write_text(json.dumps(BASE | values))

    def allow(value=True, target=None, permission='organize'):
        target = target or mcp.connection
        current = next(c for c in mcp.access._load()['connections'] if c['id'] == target['id'])
        return mcp.client.patch('/api/mcp/connections/' + target['id'], headers=mcp.client.admin_headers,
                                json={'name': current['name'], 'permission': permission, 'expected_revision': current['scope_revision'], 'allow_translation': value})

    def page_ref(page):
        data = ok(mcp.call('read_pages', {'paper_id': mcp.pid, 'start_page': page}))
        return data['pages'][0]['ref'], data['pages'][0]['text']

    def word(page, text):
        ref, full = page_ref(page)
        start = full.index(text)
        return {'ref': ref, 'start': start, 'end': start + len(text)}

    def operation(operation_id, headers=None):
        return ok(mcp.call('get_operation', {'operation_id': operation_id}, headers or mcp.auth))

    def run(args, request_id, headers=None):
        prepared = ok(mcp.call('prepare_translation', {'paper_id': mcp.pid} | args, headers or mcp.auth))
        started = mcp.call('execute_translation', {'request_id': request_id, 'snapshot_token': prepared['snapshot_token']}, headers or mcp.auth)
        assert started.get('operation_id'), started
        return prepared, started, mcp.finished(started['operation_id'], headers or mcp.auth)

    def history():
        return mcp.client.get(f'/api/papers/{mcp.pid}/translations').json()

    configure()
    assert allow().status_code == 200

    class Fixture:
        pass
    fixture = Fixture()
    fixture.__dict__.update(mcp=mcp, provider=provider, configure=configure, allow=allow, page_ref=page_ref, word=word,
                            operation=operation, run=run, history=history, call=mcp.call)
    return fixture


FULL = {'mode': 'translate_full'}


def test_translation_tools_need_organize_and_the_explicit_connection_setting(tx):
    mcp = tx.mcp
    assert TRANSLATION_TOOLS <= set(tools(mcp, mcp.auth))
    assert ok(mcp.call('get_status'))['limitations']['translation']['available'] is True
    assert tx.allow(False).status_code == 200
    assert not TRANSLATION_TOOLS & set(tools(mcp, mcp.auth))
    assert ok(mcp.call('get_status'))['limitations']['translation']['available'] is False
    failed(mcp.call('prepare_translation', {'paper_id': mcp.pid} | FULL), 'PERMISSION_DENIED')
    failed(mcp.call('execute_translation', {'request_id': 'no-permission-1', 'snapshot_token': 'x'}), 'PERMISSION_DENIED')
    # The setting is a strict boolean, kept when an edit does not send it, and only "organize" connections use it.
    assert tx.allow('yes').status_code == 400
    assert tx.allow(True).status_code == 200
    current = mcp.access._load()['connections'][0]
    kept = mcp.client.patch('/api/mcp/connections/' + current['id'], headers=mcp.client.admin_headers,
                            json={'name': current['name'], 'permission': 'organize', 'expected_revision': current['scope_revision']})
    assert kept.status_code == 200 and kept.json()['allow_translation'] is True
    assert tx.allow(True, permission='read').status_code == 200
    assert not TRANSLATION_TOOLS & set(tools(mcp, mcp.auth))
    failed(mcp.call('prepare_translation', {'paper_id': mcp.pid} | FULL), 'PERMISSION_DENIED')
    created = mcp.client.post('/api/mcp/connections', headers=mcp.client.admin_headers, json={'name': 'Reader only', 'permission': 'read', 'allow_translation': True})
    assert created.status_code == 200 and created.json()['allow_translation'] is True
    assert mcp.client.post('/api/mcp/connections', headers=mcp.client.admin_headers, json={'name': 'Bad', 'permission': 'organize', 'allow_translation': 1}).status_code == 400
    assert tx.provider.count == 0


def test_saved_connections_get_the_setting_once_with_a_recovery_copy(tx):
    access = tx.mcp.access
    state = json.loads(access.path.read_text())
    for c in state['connections']:
        c.pop('allow_translation')
    old = json.dumps(state)
    access.path.write_text(old)
    assert all(c['allow_translation'] is False for c in access._load()['connections'])
    recovery = list(access.path.parent.glob('mcp-connections.before-upgrade-*.json'))
    assert len(recovery) == 1 and recovery[0].read_text() == old and recovery[0].stat().st_mode & 0o777 == 0o600
    assert all(c['allow_translation'] is False for c in json.loads(access.path.read_text())['connections'])
    access._load()
    assert len(list(access.path.parent.glob('mcp-connections.before-upgrade-*.json'))) == 1


def test_prepare_returns_the_complete_text_and_sends_nothing(tx):
    mcp = tx.mcp
    with mcp.backend.ctx.connect() as c:
        texts = {row['page']: row['text'] for row in c.execute('SELECT page,text FROM page_text WHERE paper_id=?', (mcp.pid,))}
    operations = mcp.count('mcp_operations')
    page = ok(mcp.call('prepare_translation', {'paper_id': mcp.paper['short_id'], 'mode': 'translate_page', 'page_range': {'start': 2, 'end': 2}}))
    assert page['executed'] is False and page['service']['id'] == 'microsoft' and page['service']['remote'] is True
    assert page['source_pages'] == [2] and page['requests_total'] == 1 and page['requests'][0]['text'] == texts[2]
    assert page['target_language'] == 'zh' and page['instructions'] is None and page['snapshot_token']
    full = ok(mcp.call('prepare_translation', {'paper_id': mcp.pid, 'mode': 'translate_full', 'target_language': 'ja'}))
    assert full['source_pages'] == [1, 2, 3] and full['skipped_pages'] == [] and ''.join(r['text'] for r in full['requests']) == ''.join(texts[n] for n in (1, 2, 3))
    assert full['target_language'] == 'ja'
    with mcp.backend.ctx.connect() as c:
        c.execute("UPDATE page_text SET text='' WHERE paper_id=? AND page=2", (mcp.pid,))
    assert ok(mcp.call('prepare_translation', {'paper_id': mcp.pid} | FULL))['skipped_pages'] == [2]
    # A local model is reported as local, with its fixed instructions and the exact text of each request.
    tx.configure(translation_provider='model')
    local = ok(mcp.call('prepare_translation', {'paper_id': mcp.pid, 'mode': 'translate_page', 'page_range': {'start': 1, 'end': 1}}))
    assert local['service']['remote'] is False and local['service']['id'] == 'model' and local['instructions']
    assert texts[1][:200] in local['requests'][0]['text']
    assert tx.provider.count == 0 and mcp.count('mcp_operations') == operations and tx.history() == []


@pytest.mark.parametrize('args,field', [
    ({'mode': 'translate_page', 'page_range': {'start': 1, 'end': 2}}, 'page_range'),
    ({'mode': 'translate_page', 'page_range': {'start': 4, 'end': 4}}, 'page_range'),
    ({'mode': 'translate_page'}, 'page_range'),
    ({'mode': 'translate_full', 'page_range': {'start': 1, 'end': 1}}, 'page_range'),
    ({'mode': 'translate_selection'}, 'source_refs'),
    ({'mode': 'dictionary', 'page_range': {'start': 1, 'end': 1}}, 'source_refs'),
    ({'mode': 'chat'}, 'mode'),
    ({'mode': 'translate_full', 'service': 'youdao_dict'}, 'service'),
    ({'mode': 'translate_full', 'target_language': 'zh_CN!'}, 'target_language'),
])
def test_invalid_modes_and_ranges_are_rejected_before_anything_is_prepared(tx, args, field):
    error = failed(tx.call('prepare_translation', {'paper_id': tx.mcp.pid} | args), 'VALIDATION_ERROR')
    assert error['details']['field'] == field
    assert tx.provider.count == 0


def test_dictionary_takes_one_short_phrase_and_selection_cleans_line_breaks(tx):
    mcp = tx.mcp
    ref, text = tx.page_ref(1)
    sentence = text.index('Your')
    long = {'ref': ref, 'start': sentence, 'end': sentence + 120}
    failed(mcp.call('prepare_translation', {'paper_id': mcp.pid, 'mode': 'dictionary', 'source_refs': [long]}), 'VALIDATION_ERROR')
    failed(mcp.call('prepare_translation', {'paper_id': mcp.pid, 'mode': 'dictionary', 'source_refs': [tx.word(1, 'calmer'), tx.word(2, 'idea')]}), 'VALIDATION_ERROR')
    failed(mcp.call('prepare_translation', {'paper_id': mcp.pid, 'mode': 'translate_full', 'source_refs': [ref]}), 'VALIDATION_ERROR')
    failed(mcp.call('prepare_translation', {'paper_id': mcp.pid, 'mode': 'translate_selection', 'source_refs': [ref[:-4] + 'beef']}), 'CONFLICT')
    _, started, task = tx.run({'mode': 'dictionary', 'source_refs': [tx.word(1, 'calmer')]}, 'dictionary-1')
    assert task['status'] == 'succeeded' and tx.provider.count == 1
    assert json.loads(tx.provider.calls[0].content) == ['calmer']
    saved = next(row for row in tx.history() if row['batch'] == task['result']['batch'])
    assert saved['mode'] == 'dictionary' and saved['original'] == 'calmer' and saved['translated'] == '译文:calmer'
    # A selection across a line break is sent as one line (PD-STC-003), through the local model.
    tx.configure(translation_provider='model')
    across = {'ref': ref, 'start': 0, 'end': text.index('A calmer') + 8}
    prepared, _, task = tx.run({'mode': 'translate_selection', 'source_refs': [across, tx.word(2, 'idea')]}, 'selection-1')
    sent = json.loads(tx.provider.calls[-1].content)['messages'][-1]['content']
    assert '\n' not in sent and sent == prepared['requests'][0]['text'] and prepared['service']['remote'] is False
    assert task['status'] == 'succeeded' and task['result']['source_pages'] == [1, 2]
    saved = next(row for row in tx.history() if row['batch'] == task['result']['batch'])
    assert saved['mode'] == 'translate_selection' and saved['source_pages'] == [1, 2] and saved['translated'].startswith('模型译文:')


def test_execute_runs_once_without_a_reader_page_or_send_and_lands_in_history(tx):
    mcp = tx.mcp
    assert mcp.access.readers.readers == {}  # no reader page is open
    chats = mcp.count('chats')
    prepared, started, task = tx.run(FULL, 'full-run-1')
    assert prepared['service']['remote'] is True and task['status'] == 'succeeded'
    assert task['progress'] == {'done': 3, 'total': 3, 'cancel_requested': False} and tx.provider.count == 3
    assert [item['status'] for item in task['result']['items']] == ['succeeded'] * 3 and task['revision']
    batch = task['result']['batch']
    rows = [row for row in tx.history() if row['batch'] == batch]
    assert [row['page'] for row in rows] == [1, 2, 3] and {row['mode'] for row in rows} == {'translate_full'}
    assert rows[0]['completed'] == 3 and rows[0]['total'] == 3 and rows[0]['partial'] is False and rows[0]['source_pages'] == [1, 2, 3]
    assert {row['id'] for row in rows} == {item['result_id'] for item in task['result']['items']}
    assert mcp.count('chats') == chats + 2
    # Retrying the same request_id, re-executing the snapshot, listing and reading never call the service again.
    replay = mcp.call('execute_translation', {'request_id': 'full-run-1', 'snapshot_token': prepared['snapshot_token']})
    assert replay['operation_id'] == started['operation_id'] and replay['data']['replayed'] is True
    again = failed(mcp.call('execute_translation', {'request_id': 'full-run-2', 'snapshot_token': prepared['snapshot_token']}), 'CONFLICT')
    assert again['details']['reason'] == 'SNAPSHOT_ALREADY_EXECUTED' and again['details']['operation_id'] == started['operation_id']
    listed = ok(mcp.call('list_translations', {'paper_id': mcp.pid}))
    assert {item['batch'] for item in listed['items']} == {batch}
    ok(mcp.call('get_translation', {'paper_id': mcp.pid, 'result_id': rows[0]['id']}))
    ok(mcp.call('get_operation', {'operation_id': started['operation_id'], 'refresh': True}))
    assert tx.provider.count == 3
    # Unknown, foreign or expired snapshots never execute.
    failed(mcp.call('execute_translation', {'request_id': 'full-run-3', 'snapshot_token': 'made-up-token'}), 'SNAPSHOT_EXPIRED')
    _, other = pair(mcp.client, 'organize', name='Other client', enable=False)
    other_id = next(c for c in mcp.access._load()['connections'] if c['name'] == 'Other client')
    assert tx.allow(True, target=other_id).status_code == 200
    token = ok(mcp.call('prepare_translation', {'paper_id': mcp.pid} | FULL))['snapshot_token']
    failed(mcp.call('execute_translation', {'request_id': 'foreign-run-1', 'snapshot_token': token}, other), 'SNAPSHOT_EXPIRED')
    tx.mcp.access.tasks.translations.snapshots[token]['item']['expires'] = time.time() - 1
    failed(mcp.call('execute_translation', {'request_id': 'expired-run-1', 'snapshot_token': token}), 'SNAPSHOT_EXPIRED')
    assert tx.provider.count == 3


def test_settings_changed_after_prepare_sends_nothing(tx):
    token = ok(tx.call('prepare_translation', {'paper_id': tx.mcp.pid} | FULL))['snapshot_token']
    tx.configure(translation_target='ja')
    error = failed(tx.call('execute_translation', {'request_id': 'changed-run-1', 'snapshot_token': token}), 'CONFLICT')
    assert error['details']['reason'] == 'SERVICE_CHANGED' and tx.provider.count == 0
    tx.configure(translation_provider='deepl')
    error = failed(tx.call('prepare_translation', {'paper_id': tx.mcp.pid} | FULL), 'SERVICE_UNAVAILABLE')
    assert error['details']['service'] == 'deepl' and tx.provider.count == 0


def test_partial_failure_then_retry_failed_units_reuses_the_successful_unit(tx):
    mcp = tx.mcp
    tx.provider.script = [None, httpx.Response(500, json={'error': 'synthetic'})]
    _, started, task = tx.run(FULL, 'partial-run-1')
    assert task['status'] == 'failed' and task['error']['code'] == 'PROVIDER_ERROR' and task['error']['retryable'] is True
    assert [item['status'] for item in task['result']['items']] == ['succeeded', 'failed', 'not_started']
    assert task['progress']['done'] == 1 and tx.provider.count == 2
    batch = task['result']['batch']
    first = [row for row in tx.history() if row['batch'] == batch]
    assert len(first) == 1 and first[0]['partial'] is True and first[0]['completed'] == 1 and first[0]['total'] == 3
    error = failed(mcp.call('retry_translation', {'request_id': 'partial-retry-0', 'operation_id': started['operation_id'], 'expected_revision': 'stale', 'scope': 'failed_units'}), 'CONFLICT')
    assert error['details']['latest_revision'] == task['revision'] and tx.provider.count == 2
    args = {'request_id': 'partial-retry-1', 'operation_id': started['operation_id'], 'expected_revision': task['revision'], 'scope': 'failed_units'}
    retried = mcp.call('retry_translation', args)
    assert retried['operation_id'] != started['operation_id'] and retried['data']['retry_of'] == started['operation_id']
    second = mcp.finished(retried['operation_id'])
    assert second['status'] == 'succeeded' and [item['status'] for item in second['result']['items']] == ['reused', 'succeeded', 'succeeded']
    assert second['result']['batch'] == batch and second['result']['items'][0]['result_id'] == task['result']['items'][0]['result_id']
    assert tx.provider.count == 4  # only the failed and the not-started unit were sent
    rows = [row for row in tx.history() if row['batch'] == batch]
    assert [row['page'] for row in rows] == [1, 2, 3] and rows[0]['completed'] == 3 and rows[0]['partial'] is False
    # Same request_id: same operation, nothing sent. The retried operation cannot be retried again.
    assert mcp.call('retry_translation', args)['operation_id'] == retried['operation_id'] and tx.provider.count == 4
    old = tx.operation(started['operation_id'])
    assert old['result']['retried_by'] == retried['operation_id'] and old['revision'] != task['revision']
    error = failed(mcp.call('retry_translation', args | {'request_id': 'partial-retry-2', 'expected_revision': old['revision']}), 'CONFLICT')
    assert error['details']['reason'] == 'ALREADY_RETRIED'
    error = failed(mcp.call('retry_translation', {'request_id': 'partial-retry-3', 'operation_id': retried['operation_id'], 'expected_revision': second['revision'], 'scope': 'failed_units'}), 'CONFLICT')
    assert error['details']['reason'] == 'NOTHING_TO_RETRY'
    # whole_request is an explicit new translation of the same snapshot into a new batch.
    whole = mcp.call('retry_translation', {'request_id': 'partial-retry-4', 'operation_id': retried['operation_id'], 'expected_revision': second['revision'], 'scope': 'whole_request'})
    third = mcp.finished(whole['operation_id'])
    assert third['status'] == 'succeeded' and third['result']['batch'] != batch and third['result']['retry_of'] == retried['operation_id']
    assert tx.provider.count == 7
    # A retry never changes the service: changed settings refuse it before anything is sent.
    tx.configure(translation_target='ja')
    error = failed(mcp.call('retry_translation', {'request_id': 'partial-retry-5', 'operation_id': whole['operation_id'], 'expected_revision': third['revision'], 'scope': 'whole_request'}), 'CONFLICT')
    assert error['details']['reason'] == 'SERVICE_CHANGED' and tx.provider.count == 7


@pytest.mark.parametrize('response,code,retryable', [
    (httpx.Response(401, json={'error': 'bad key'}), 'AUTH_FAILED', False),
    (httpx.Response(429, json={'error': 'slow down'}), 'RATE_LIMITED', True),
    (lambda request: httpx.ConnectError('refused', request=request), 'PROVIDER_UNREACHABLE', True),
    (httpx.Response(200, content=b'not json'), 'INVALID_RESPONSE', True),
])
def test_provider_failures_are_reported_and_nothing_is_saved(tx, response, code, retryable):
    tx.provider.script = [response]
    _, _, task = tx.run({'mode': 'translate_page', 'page_range': {'start': 1, 'end': 1}}, 'failure-run-1')
    assert task['status'] == 'failed' and task['error']['code'] == code and task['error']['retryable'] is retryable
    assert task['result']['items'][0]['status'] == 'failed' and 'result_id' not in task['result']['items'][0]
    assert tx.history() == [] and tx.provider.count == 1


def test_local_model_truncation_is_never_counted_as_done(tx):
    tx.configure(translation_provider='model')
    tx.provider.script = [model_reply('半句', 'length')]
    _, _, task = tx.run({'mode': 'translate_page', 'page_range': {'start': 1, 'end': 1}}, 'truncated-page-1')
    assert task['status'] == 'failed' and task['error']['code'] == 'TRUNCATED' and tx.history() == []
    # A truncated selection keeps the incomplete text, marked partial, exactly like the web.
    tx.provider.script = [model_reply('半句', 'length')]
    _, _, task = tx.run({'mode': 'translate_selection', 'source_refs': [tx.word(1, 'A calmer way to read research')]}, 'truncated-selection-1')
    item = task['result']['items'][0]
    assert task['status'] == 'failed' and item['status'] == 'failed' and item['error']['code'] == 'TRUNCATED' and item['result_id']
    saved = next(row for row in tx.history() if row['id'] == item['result_id'])
    assert saved['partial'] is True and saved['translated'].startswith('半句') and '长度限制' in saved['translated']


def test_timeout_is_execution_unknown_and_never_resent_automatically(tx):
    mcp = tx.mcp
    tx.provider.script = [None, lambda request: httpx.ReadTimeout('no answer', request=request)]
    _, started, task = tx.run(FULL, 'timeout-run-1')
    assert task['status'] == 'execution_unknown' and task['committed'] is False
    assert [item['status'] for item in task['result']['items']] == ['succeeded', 'unknown', 'not_started']
    assert task['error']['code'] == 'EXECUTION_UNKNOWN' and task['error']['details'] == {'unknown_units': [1], 'cause': 'TIMEOUT'}
    assert tx.provider.count == 2
    whole = failed(mcp.call('retry_translation', {'request_id': 'timeout-retry-1', 'operation_id': started['operation_id'], 'expected_revision': task['revision'], 'scope': 'whole_request'}), 'CONFIRMATION_REQUIRED')
    assert whole['details']['unknown_units'] == [1]
    retried = mcp.call('retry_translation', {'request_id': 'timeout-retry-2', 'operation_id': started['operation_id'], 'expected_revision': task['revision'], 'scope': 'failed_units'})
    second = mcp.finished(retried['operation_id'])
    assert [item['status'] for item in second['result']['items']] == ['reused', 'unknown', 'succeeded']
    assert second['status'] == 'execution_unknown' and tx.provider.count == 3  # the unknown unit was not sent again
    only_unknown = failed(mcp.call('retry_translation', {'request_id': 'timeout-retry-3', 'operation_id': retried['operation_id'], 'expected_revision': second['revision'], 'scope': 'failed_units'}), 'EXECUTION_UNKNOWN')
    assert only_unknown['details']['unknown_units'] == [1]
    tool_view = mcp.call('retry_translation', {'request_id': 'timeout-retry-2', 'operation_id': started['operation_id'], 'expected_revision': task['revision'], 'scope': 'failed_units'})
    assert tool_view['ok'] is True and tool_view['status'] == 'execution_unknown' and tool_view['data']['unknown']['code'] == 'EXECUTION_UNKNOWN'
    cancel = ok(mcp.call('cancel_operation', {'operation_id': retried['operation_id']}))
    assert cancel['operation_status'] == 'execution_unknown' and not cancel['cancelled'] and 'not re-sent' in cancel['message']
    ok(mcp.call('get_operation', {'operation_id': retried['operation_id'], 'refresh': True}))
    assert tx.provider.count == 3


def blocking(provider, at):
    """Make the provider's request number `at` (1-based) wait until released."""
    entered, release = threading.Event(), threading.Event()

    def wait(request):
        entered.set()
        release.wait(5)
        return None
    provider.script = [None] * (at - 1) + [wait]
    return entered, release


def test_cancel_waits_for_the_unit_in_flight_and_keeps_its_result(tx):
    mcp = tx.mcp
    entered, release = blocking(tx.provider, 2)
    prepared = ok(mcp.call('prepare_translation', {'paper_id': mcp.pid} | FULL))
    started = mcp.call('execute_translation', {'request_id': 'cancel-run-1', 'snapshot_token': prepared['snapshot_token']})
    assert entered.wait(5)
    cancel = ok(mcp.call('cancel_operation', {'operation_id': started['operation_id']}))
    assert cancel['operation_status'] == 'cancelling' and cancel['stopping'] and not cancel['cancelled']
    state = tx.operation(started['operation_id'])
    assert state['status'] == 'cancelling' and state['progress']['cancel_requested'] is True
    release.set()
    task = mcp.finished(started['operation_id'])
    assert task['status'] == 'cancelled' and task['error']['code'] == 'CANCELLED'
    assert [item['status'] for item in task['result']['items']] == ['succeeded', 'succeeded', 'not_started'] and tx.provider.count == 2
    assert len([row for row in tx.history() if row['batch'] == task['result']['batch']]) == 2
    # If the unit in flight then has no confirmed answer, the task is execution_unknown, not "cancelled".
    entered, release = threading.Event(), threading.Event()

    def stalled(request):
        entered.set()
        release.wait(5)
        return httpx.ReadTimeout('no answer', request=request)
    tx.provider.script = [stalled]
    prepared = ok(mcp.call('prepare_translation', {'paper_id': mcp.pid} | FULL))
    started = mcp.call('execute_translation', {'request_id': 'cancel-run-2', 'snapshot_token': prepared['snapshot_token']})
    assert entered.wait(5)
    ok(mcp.call('cancel_operation', {'operation_id': started['operation_id']}))
    release.set()
    task = mcp.finished(started['operation_id'])
    assert task['status'] == 'execution_unknown' and [item['status'] for item in task['result']['items']] == ['unknown', 'not_started', 'not_started']


def test_a_task_cancelled_before_it_starts_sends_nothing(tx):
    mcp = tx.mcp
    entered, release = threading.Event(), threading.Event()
    waiting = []

    def hold(request):
        waiting.append(request)
        if len(waiting) == 2:
            entered.set()
        release.wait(5)
        return None
    tx.provider.script = [hold, hold]
    started = []
    for n in range(3):  # two workers are busy, so the third task stays pending
        token = ok(mcp.call('prepare_translation', {'paper_id': mcp.pid, 'mode': 'translate_page', 'page_range': {'start': 1, 'end': 1}}))['snapshot_token']
        started.append(mcp.call('execute_translation', {'request_id': 'pending-run-%d' % n, 'snapshot_token': token}))
        if n == 1:
            assert entered.wait(5)
    assert tx.operation(started[2]['operation_id'])['status'] == 'pending'
    cancel = ok(mcp.call('cancel_operation', {'operation_id': started[2]['operation_id']}))
    assert cancel['cancelled'] and cancel['operation_status'] == 'cancelled'
    release.set()
    for item in started[:2]:
        assert mcp.finished(item['operation_id'])['status'] == 'succeeded'
    for _ in range(100):
        task = tx.operation(started[2]['operation_id'])
        if task['result']['items'][0]['status'] != 'pending':
            break
        time.sleep(.02)
    assert task['status'] == 'cancelled' and task['result']['items'][0]['status'] == 'not_started'
    assert tx.provider.count == 2


def test_narrowing_the_setting_stops_units_not_yet_started(tx):
    mcp = tx.mcp
    entered, release = blocking(tx.provider, 1)
    prepared = ok(mcp.call('prepare_translation', {'paper_id': mcp.pid} | FULL))
    started = mcp.call('execute_translation', {'request_id': 'narrow-run-1', 'snapshot_token': prepared['snapshot_token']})
    assert entered.wait(5)
    assert tx.allow(False).status_code == 200
    release.set()
    for _ in range(400):
        with mcp.backend.ctx.connect() as c:
            row = c.execute('SELECT status,result_json FROM mcp_tasks WHERE operation_id=?', (started['operation_id'],)).fetchone()
        if row['status'] not in mcp_tasks.ACTIVE:
            break
        time.sleep(.02)
    assert row['status'] == 'cancelled' and [item['status'] for item in json.loads(row['result_json'])['items']] == ['succeeded', 'not_started', 'not_started']
    assert tx.provider.count == 1
    failed(mcp.call('prepare_translation', {'paper_id': mcp.pid} | FULL), 'PERMISSION_DENIED')


def test_a_restart_reports_the_unit_in_flight_as_unknown_and_polling_still_works(tx):
    mcp = tx.mcp
    entered, release = blocking(tx.provider, 2)
    prepared = ok(mcp.call('prepare_translation', {'paper_id': mcp.pid} | FULL))
    started = mcp.call('execute_translation', {'request_id': 'restart-run-1', 'snapshot_token': prepared['snapshot_token']})
    assert entered.wait(5)
    # Copy the state of the running task as a stopped process would leave it, then restart on that copy.
    with mcp.backend.ctx.connect() as c:
        snapshot = {table: [dict(row) for row in c.execute(f'SELECT * FROM {table} WHERE operation_id=?', (started['operation_id'],))]
                    for table in ('mcp_tasks', 'mcp_translation_units')}
    release.set()
    mcp.finished(started['operation_id'])
    with mcp.backend.ctx.connect() as c:
        for table, rows in snapshot.items():
            c.execute(f'DELETE FROM {table} WHERE operation_id=?', (started['operation_id'],))
            for row in rows:
                c.execute(f'INSERT INTO {table}({",".join(row)}) VALUES({",".join("?" * len(row))})', tuple(row.values()))
    sent = tx.provider.count
    mcp.backend.ctx.initialize()
    task = tx.operation(started['operation_id'])
    assert task['status'] == 'execution_unknown' and task['error']['details']['reason'] == 'INTERRUPTED'
    assert [item['status'] for item in task['result']['items']] == ['succeeded', 'unknown', 'not_started']
    time.sleep(.1)
    assert tx.provider.count == sent  # nothing is resumed or re-sent after a restart
