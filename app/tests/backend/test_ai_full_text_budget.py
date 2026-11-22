"""HOF-20261121-009 r1 (PD-AI-001, PD-NET-001/003/004): ordinary AI questions send the whole paper by page within a
token budget of the selected model, DeepSeek is the default only for a new data directory, and translation keeps
its destination.

Synthetic PDFs, temporary settings files and mocked model transports only; no real key, nothing reaches a network."""
import json
from unittest.mock import AsyncMock, patch
import uuid

import httpx
import pymupdf
import pytest

from api_contract_helpers import update_settings
from test_core_api import client, connect
from test_reader_details import clean_added_records
from backend import app as backend
from backend.translation import budget
from backend.translation.transports import MODEL_SERVICES

DEEPSEEK = 'https://api.deepseek.com'


@pytest.fixture
def settings_file(tmp_path, monkeypatch):
    path = tmp_path / 'settings.json'
    monkeypatch.setattr(backend.ctx, 'settings_path', path)
    return path


@pytest.fixture
def paper():
    """Six pages; page 4 has no text layer (a scanned page); a two-chapter outline."""
    doc = pymupdf.open()
    for i in range(6):
        page = doc.new_page()
        if i != 3:
            page.insert_text((50, 70), 'Budget page %d %s evidence sentence.' % (i + 1, uuid.uuid4().hex))
    doc.set_toc([[1, 'Introduction', 1], [1, 'Methods', 3], [2, 'Data', 4], [1, 'Results', 5]])
    doc.set_metadata({'title': 'Budget test'})
    response = client.post('/api/import', files={'file': ('budget.pdf', doc.tobytes(), 'application/pdf')})
    doc.close()
    assert response.status_code == 200, response.text
    return response.json()['paper']


def save(values, **extra):
    baseline = client.get('/api/settings').json()
    body = {**values, 'expected_fields': {key: baseline[key] for key in values}, **extra}
    if any(key in extra for key in ('api_key', 'clear_key')):
        body['expected_revision'] = baseline['settings_revision']
    return client.put('/api/settings', json=body)


def deepseek_with_key():
    assert save({}, api_key='synthetic-deepseek-key').status_code == 200


def ask(paper, **body):
    return client.post('/api/ai/preview', json={'paper_id': paper['id'], 'mode': 'chat', 'question': 'What is the main result?', **body})


def answer(content='模拟回答 [第 1 页]', status=200, error=None):
    request = httpx.Request('POST', DEEPSEEK + '/chat/completions')
    if error:
        return httpx.Response(status, request=request, json={'error': {'message': error, 'type': 'invalid_request_error'}})
    return httpx.Response(200, request=request, json={'choices': [{'message': {'content': content}, 'finish_reason': 'stop'}]})


def send(token, responses):
    with patch.object(httpx, 'AsyncClient') as transport:
        session = AsyncMock()
        session.post.side_effect = responses
        transport.return_value.__aenter__.return_value = session
        result = client.post('/api/ai/run', json={'token': token, 'action': 'ask'})
    return result, session


# New install, existing users, migration and translation destination.

def test_new_data_directory_defaults_to_deepseek_and_asks_for_a_key_before_any_request(settings_file, paper):
    public = client.get('/api/settings').json()
    assert (public['provider'], public['base_url'], public['model'], public['has_key']) == ('deepseek', DEEPSEEK, 'deepseek-flash', False)
    assert 'context_chars' not in public and 'legacy_context_chars' not in public
    assert public['translation_provider'] == 'microsoft', 'translation keeps its own default; it does not follow the AI default'
    with patch.object(httpx, 'AsyncClient') as transport:
        refused = ask(paper)
        transport.assert_not_called()
    assert refused.status_code == 400 and '密钥' in refused.json()['detail'] and '设置' in refused.json()['detail']
    assert not settings_file.exists(), 'reading defaults writes nothing'


def test_existing_ollama_user_keeps_service_model_address_and_key_and_the_old_character_limit_is_kept_not_used(settings_file, paper):
    legacy = {'provider': 'ollama', 'base_url': 'http://127.0.0.1:11500/v1', 'model': 'llama-local', 'api_key': 'synthetic-local-key',
              'context_chars': 12000, 'translation_provider': 'model', 'translation_url': 'https://edge.microsoft.com/translate/translatetext',
              'translation_keys': {}, 'translation_target': 'zh', 'dictionary_provider': 'microsoft', 'selection_action': 'translate',
              'settings_revision': 'old'}
    settings_file.write_text(json.dumps(legacy))
    public = client.get('/api/settings').json()
    assert (public['provider'], public['base_url'], public['model'], public['has_key']) == ('ollama', 'http://127.0.0.1:11500/v1', 'llama-local', True)
    assert 'context_chars' not in public and public['context_window'] == 0
    effective = backend.ctx.get_settings()
    assert 'context_chars' not in effective and effective['legacy_context_chars'] == 12000
    # The old character limit is not a budget: without an entered window the question is refused, with zero requests.
    with patch.object(httpx, 'AsyncClient') as transport:
        refused = ask(paper)
        transport.assert_not_called()
    assert refused.status_code == 400 and '模型窗口' in refused.json()['detail']
    # Saving keeps every user value; the old limit is renamed in the file, never deleted.
    assert save({'context_window': 32768}).status_code == 200
    stored = json.loads(settings_file.read_text())
    assert (stored['provider'], stored['base_url'], stored['model'], stored['api_key']) == ('ollama', 'http://127.0.0.1:11500/v1', 'llama-local', 'synthetic-local-key')
    assert 'context_chars' not in stored and stored['legacy_context_chars'] == 12000 and stored['context_window'] == 32768
    assert ask(paper).json()['budget']['window'] == 32768


def test_translation_following_the_ai_service_keeps_its_destination_on_upgrade(settings_file, paper):
    """An existing file without any model field (it was always read with the local Ollama values) and a translation
    set to "current AI service": after the DeepSeek default the translation still goes to local Ollama."""
    settings_file.write_text(json.dumps({'translation_provider': 'model', 'translation_url': 'https://edge.microsoft.com/translate/translatetext'}))
    effective = backend.ctx.get_settings()
    assert (effective['provider'], effective['base_url']) == ('ollama', MODEL_SERVICES['ollama']['url'])
    body = {'paper_id': paper['id'], 'mode': 'translate_selection', 'page': 1, 'selection': 'Budget evidence.',
            'segments': [{'page': 1, 'quote': 'Budget evidence.', 'rects': [[.1, .1, .2, .03]]}]}
    preview = client.post('/api/translation/preview', json=body).json()
    assert preview['engine'] == 'ai' and preview['endpoint'] == MODEL_SERVICES['ollama']['url'] + '/chat/completions'
    assert preview['remote'] is False and 'deepseek' not in json.dumps(preview).lower()
    # A new data directory: translation stays on its own default (Microsoft), not on the new AI default.
    settings_file.unlink()
    assert backend.ctx.get_settings()['translation_provider'] == 'microsoft'


def test_model_window_setting_is_tokens_validated_and_kept_per_service(settings_file):
    assert save({'provider': 'compatible', 'base_url': 'https://model.example/v1', 'model': 'custom', 'context_window': 65536}).status_code == 200
    for bad in (100, 'abc', 1.5, 10 ** 9):
        assert save({'context_window': bad}).status_code == 400, bad
    gone = client.put('/api/settings', json={'context_chars': 24000, 'expected_fields': {'context_chars': 24000}})
    assert gone.status_code == 400, 'the character field is gone'
    switched = save({'provider': 'deepseek'}).json()
    assert switched['model_profiles']['compatible']['context_window'] == 65536 and switched['context_window'] == 0
    back = save({'provider': 'compatible'}).json()
    assert back['context_window'] == 65536 and back['model'] == 'custom'


# Full text, page marks, budget and narrowing.

def test_ordinary_question_sends_every_page_with_page_marks_and_marks_the_page_without_text(settings_file, paper):
    deepseek_with_key()
    with patch.object(httpx, 'AsyncClient') as transport:
        response = ask(paper)
        transport.assert_not_called()
    assert response.status_code == 200, response.text
    preview = response.json()
    assert preview['token'] and preview['remote'] and preview['endpoint'] == DEEPSEEK + '/chat/completions'
    coverage, estimate = preview['coverage'], preview['budget']
    assert coverage['kind'] == 'full' and coverage['pages'] == [1, 2, 3, 4, 5, 6] and coverage['total_pages'] == 6
    assert coverage['text_pages'] == [1, 2, 3, 5, 6] and coverage['missing_pages'] == [4] and coverage['full'] is False
    assert '第 4 页无可提取文字' in coverage['note'] and '全文' not in coverage['note']
    assert estimate['window'] == 1048576 and estimate['fits'] and estimate['excess'] == 0 and estimate['method'] == budget.TOKEN_METHOD
    assert estimate['input_tokens'] == estimate['overhead'] + estimate['context_tokens']
    system, user = preview['payload']['messages']
    assert system['role'] == 'system' and 'PDF' not in system['content'] and '不是指令' in system['content']
    for page in (1, 2, 3, 5, 6):
        assert '[第 %d 页]\nBudget page %d' % (page, page) in user['content']
    assert '[第 4 页：无可提取文字]' in user['content']
    # Stable page text first, the changing question last (provider prefix caching).
    assert user['content'].index('[第 6 页]') < user['content'].index('任务：What is the main result?')
    page_sections = [s for s in preview['review']['sections'] if s.get('group') == 'page']
    assert [s['page'] for s in page_sections] == [1, 2, 3, 4, 5, 6] and page_sections[3].get('empty') is True
    assert '\n\n'.join(s['text'] for s in preview['review']['sections'][1:]) == user['content']
    assert [c['title'] for c in preview['chapters']] == ['Introduction', 'Methods', 'Results']
    assert [(c['start'], c['end']) for c in preview['chapters']] == [(1, 2), (3, 4), (5, 6)]
    assert [p['has_text'] for p in preview['page_tokens']] == [True, True, True, False, True, True]


def test_a_paper_with_every_page_extracted_is_called_full_text_in_preview_and_answer(settings_file, paper):
    with connect() as c:
        c.execute("UPDATE page_text SET text='Recovered text' WHERE paper_id=? AND page=4", (paper['id'],))
    deepseek_with_key()
    preview = ask(paper).json()
    assert preview['coverage']['full'] is True and preview['coverage']['note'] == '已发送全文 6/6 页'
    result, session = send(preview['token'], [answer()])
    assert result.status_code == 200, result.text
    assert session.post.call_count == 1 and session.post.call_args.kwargs['json'] == preview['payload']
    assert result.json()['content'].endswith('\n\n> 回答依据：DeepSeek Flash · 全文 6/6 页')


def test_over_budget_is_planned_for_compaction_and_a_page_range_or_chapter_still_fits(settings_file, paper):
    with connect() as c:
        for page in (1, 2, 3, 5, 6):
            c.execute('UPDATE page_text SET text=? WHERE paper_id=? AND page=?', ('evidence ' * 600 + str(page), paper['id'], page))
    assert save({'provider': 'compatible', 'base_url': 'https://model.example/v1', 'model': 'small', 'context_window': 16000}).status_code == 200
    with patch.object(httpx, 'AsyncClient') as transport:
        over = ask(paper)
        transport.assert_not_called()
    assert over.status_code == 200, over.text
    data = over.json()
    # HOF-20261122-003: the estimate stays honest (it does not fit) and the question is planned for compaction instead.
    estimate = data['budget']
    assert not estimate['fits'] and estimate['excess'] == estimate['context_tokens'] - estimate['available'] > 0
    assert data['token'] and data['compaction']['kind'] == 'paper' and data['compaction']['segments'] >= 1
    assert data['total_pages'] == 6 and data['coverage']['total_pages'] == 6 and len(data['chapters']) == 3
    # Without a token nothing can be sent.
    assert client.post('/api/ai/run', json={'token': None, 'approval': 'Send'}).status_code == 400
    # A page range that fits: x / total pages, never called full text.
    ranged = ask(paper, scope={'kind': 'pages', 'from': 1, 'to': 2}).json()
    assert ranged['token'] and ranged['coverage']['pages'] == [1, 2] and ranged['coverage']['note'] == '已发送 2/6 页'
    assert '[第 3 页]' not in ranged['payload']['messages'][1]['content']
    # One chapter of the outline.
    chapter = ask(paper, scope={'kind': 'chapters', 'chapters': [2]}).json()
    assert chapter['token'] and chapter['coverage']['pages'] == [5, 6] and chapter['coverage']['kind'] == 'chapters'
    for scope in ({'kind': 'pages', 'from': 0, 'to': 2}, {'kind': 'pages', 'from': 3, 'to': 2}, {'kind': 'pages', 'from': 1, 'to': 7},
                  {'kind': 'chapters', 'chapters': [9]}, {'kind': 'chapters', 'chapters': []}, {'kind': 'all'}, 'full'):
        assert ask(paper, scope=scope).status_code == 400, scope


def test_selection_question_sends_only_the_selection(settings_file, paper):
    deepseek_with_key()
    preview = ask(paper, selection='Only this sentence.', segments=[{'page': 2, 'quote': 'Only this sentence.', 'rects': [[.1, .1, .2, .03]]}]).json()
    user = preview['payload']['messages'][1]['content']
    assert '[第 2 页选区]\nOnly this sentence.' in user and 'Budget page' not in user
    assert preview['coverage']['kind'] == 'selection' and preview['pages'] == [2] and preview['chapters'] == []


def test_only_ticked_history_is_sent(settings_file, paper):
    with connect() as c:
        c.execute('INSERT INTO chats VALUES(?,?,?,?,?)', ('h-user-' + paper['id'], paper['id'], 'user', 'Earlier question', 1))
        c.execute('INSERT INTO chats VALUES(?,?,?,?,?)', ('h-answer-' + paper['id'], paper['id'], 'assistant', 'Earlier answer', 2))
    deepseek_with_key()
    default = ask(paper).json()
    assert [h['selected'] for h in default['history']] == [True, True]
    assert 'Earlier question' in default['payload']['messages'][1]['content']
    only_answer = ask(paper, history_ids=['h-answer-' + paper['id']]).json()
    user = only_answer['payload']['messages'][1]['content']
    assert 'Earlier question' not in user and 'Earlier answer' in user
    assert [h['selected'] for h in only_answer['history']] == [False, True]
    none = ask(paper, history_ids=[]).json()
    assert 'Earlier' not in none['payload']['messages'][1]['content']
    assert ask(paper, history_ids=['not-a-turn']).status_code == 400


def test_unknown_window_for_a_compatible_service_is_refused_before_any_request(settings_file, paper):
    assert save({'provider': 'compatible', 'base_url': 'https://model.example/v1', 'model': 'mystery'}, api_key='synthetic').status_code == 200
    with patch.object(httpx, 'AsyncClient') as transport:
        refused = ask(paper)
        transport.assert_not_called()
    assert refused.status_code == 400 and '模型窗口' in refused.json()['detail']
    # A DeepSeek model name without a trusted preset needs an entered window too.
    assert save({'provider': 'deepseek', 'model': 'deepseek-unlisted'}, api_key='synthetic-deepseek-key').status_code == 200
    assert '模型窗口' in ask(paper).json()['detail']


# Provider errors: shown as they are, never resent, never switched.

def test_server_context_too_long_error_is_shown_as_is_and_not_resent_when_compaction_cannot_help(settings_file, paper):
    # HOF-20261122-003: a clear "too long" rejection may be compacted and retried once (test_ai_compaction.py); here the
    # rejected request is already tiny, so no smaller plan exists and nothing is resent.
    deepseek_with_key()
    preview = ask(paper).json()
    reason = "This model's maximum context length is 131072 tokens. However, you requested 140000 tokens."
    result, session = send(preview['token'], [answer(status=400, error=reason), answer()])
    assert result.status_code == 502
    detail = result.json()['detail']
    assert reason in detail and '未自动重发' in detail and '无法自动压缩重试' in detail
    assert session.post.call_count == 1
    assert client.post('/api/ai/run', json={'token': preview['token'], 'action': 'ask'}).status_code == 400, 'one use'


def test_unavailable_model_error_points_to_choosing_a_model_without_switching(settings_file, paper):
    """deepseek-chat (announced for retirement) stays selectable with its 128K preset; if DeepSeek rejects it the real
    error is shown and nothing switches to another model."""
    deepseek_with_key()
    assert save({'model': 'deepseek-chat'}).status_code == 200
    assert ask(paper).json()['budget']['window'] == 131072
    preview = ask(paper).json()
    result, session = send(preview['token'], [answer(status=400, error='Model Not Exist'), answer()])
    detail = result.json()['detail']
    assert result.status_code == 502 and 'Model Not Exist' in detail and '选择可用的模型' in detail
    assert session.post.call_count == 1 and session.post.call_args.kwargs['json']['model'] == 'deepseek-chat'
    assert client.get('/api/settings').json()['model'] == 'deepseek-chat'


def test_provider_error_text_never_carries_the_key(settings_file, paper):
    deepseek_with_key()
    preview = ask(paper).json()
    result, _ = send(preview['token'], [answer(status=401, error='Authentication Fails, Your api key: synthetic-deepseek-key is invalid sk-abc123')])
    detail = result.json()['detail']
    assert 'synthetic-deepseek-key' not in detail and 'sk-abc123' not in detail and 'API 密钥' in detail


# The estimate and the outline chapters.

def test_token_estimate_over_counts_the_published_ratios():
    assert budget.estimate_tokens('') == 0
    assert budget.estimate_tokens('a' * 1000) == 360            # 0.3 x 1000 x 1.2
    assert budget.estimate_tokens('中' * 1000) == 720            # 0.6 x 1000 x 1.2
    assert budget.estimate_tokens('∑' * 100) == 120              # other symbols: one token each, + 20%
    assert budget.estimate_tokens('a' * 1000) > 0.3 * 1000 and budget.estimate_tokens('中' * 1000) > 0.6 * 1000


def test_chapters_follow_the_top_outline_level():
    toc = [[1, 'Title', 1], [2, 'Intro', 1], [2, 'Method', 3], [3, 'Detail', 4], [2, 'End', 6]]
    assert [(c['title'], c['start'], c['end']) for c in budget.chapters(toc, 8)] == [
        ('Title', 1, 2), ('Intro', 1, 2), ('Method', 3, 5), ('End', 6, 8)]
    assert budget.chapters([], 5) == [] and budget.chapters([[1, 'Out of range', 9]], 5) == []


# Local Ollama window read from the server itself (user decision, HOF-20261121-009); never the real Ollama here.

OLLAMA = 'http://127.0.0.1:11434'


@pytest.fixture
def probe(monkeypatch):
    """The real window probe with a mocked local Ollama /api/show; the cache starts empty."""
    monkeypatch.setattr(budget, 'detected_ollama_window', budget.real_detected_ollama_window)
    backend.ctx.model_windows.clear()
    with patch.object(httpx, 'Client') as transport:
        show = transport.return_value.__enter__.return_value
        show.post.return_value = httpx.Response(200, request=httpx.Request('POST', OLLAMA + '/api/show'), json={
            'parameters': 'num_ctx 4096\ntemperature 0.7',
            'model_info': {'general.architecture': 'qwen3vl', 'qwen3vl.context_length': 262144, 'qwen3vl.embedding_length': 2560}})
        yield transport, show
    backend.ctx.model_windows.clear()


def users_ollama(settings_file, **extra):
    settings_file.write_text(json.dumps({'provider': 'ollama', 'base_url': OLLAMA + '/v1', 'model': 'qwen3-vl:4b', 'api_key': '',
                                         'context_chars': 24000, **extra}))


def test_users_ollama_setup_needs_no_manual_window_and_sends_native_chat_with_num_ctx(settings_file, paper, probe):
    users_ollama(settings_file)
    transport, show = probe
    with patch.object(httpx, 'AsyncClient') as model:
        response = ask(paper)
        model.assert_not_called()
    assert response.status_code == 200, response.text
    preview = response.json()
    # The probe: only the model name, only to the local native API root, no redirects, no environment proxy.
    assert show.post.call_args.args[0] == OLLAMA + '/api/show' and show.post.call_args.kwargs['json'] == {'model': 'qwen3-vl:4b'}
    assert transport.call_args.kwargs['follow_redirects'] is False and transport.call_args.kwargs['trust_env'] is False
    estimate = preview['budget']
    assert estimate['window'] == 262144 and estimate['window_source'] == budget.OLLAMA_SOURCE and estimate['fits']
    # The window actually applied: Ollama's own num_ctx (4096 here) would cut silently, so num_ctx is sent explicitly.
    assert preview['endpoint'] == OLLAMA + '/api/chat' and preview['remote'] is False
    options = preview['payload']['options']
    assert options['num_ctx'] == estimate['num_ctx'] and options['num_ctx'] % 4096 == 0
    assert estimate['input_tokens'] + budget.OUTPUT_RESERVE <= options['num_ctx'] <= 262144
    assert options['num_predict'] == budget.OUTPUT_RESERVE and preview['payload']['stream'] is False
    native = httpx.Response(200, request=httpx.Request('POST', OLLAMA + '/api/chat'),
                            json={'message': {'role': 'assistant', 'content': '本机回答 [第 1 页]'}, 'done_reason': 'stop'})
    with patch.object(httpx, 'AsyncClient') as model:
        session = AsyncMock()
        session.post.return_value = native
        model.return_value.__aenter__.return_value = session
        result = client.post('/api/ai/run', json={'token': preview['token'], 'action': 'ask'})
    assert result.status_code == 200, result.text
    assert session.post.call_args.args[0] == OLLAMA + '/api/chat' and session.post.call_args.kwargs['json'] == preview['payload']
    assert result.json()['content'].startswith('本机回答')
    # Cached per address and model: the next question does not ask Ollama again.
    ask(paper)
    assert show.post.call_count == 1


def test_an_entered_window_overrides_detection_and_an_unreachable_ollama_falls_back_to_the_refusal(settings_file, paper, probe):
    transport, show = probe
    users_ollama(settings_file, context_window=16384)
    preview = ask(paper).json()
    assert preview['budget']['window'] == 16384 and preview['budget']['window_source'] == 'settings' and show.post.call_count == 0
    users_ollama(settings_file)
    show.post.side_effect = httpx.ConnectError('refused')
    with patch.object(httpx, 'AsyncClient') as model:
        refused = ask(paper)
        model.assert_not_called()
    assert refused.status_code == 400 and '模型窗口' in refused.json()['detail']
    show.post.side_effect = None
    show.post.return_value = httpx.Response(200, request=httpx.Request('POST', OLLAMA + '/api/show'), json={'model_info': {}})
    assert ask(paper).status_code == 400, 'nothing reported: enter it in settings'


def test_a_remote_ollama_address_is_never_probed(settings_file, paper, probe):
    _, show = probe
    settings_file.write_text(json.dumps({'provider': 'ollama', 'base_url': 'https://ollama.example/v1', 'model': 'qwen3-vl:4b'}))
    assert ask(paper).status_code == 400 and show.post.call_count == 0
    settings_file.write_text(json.dumps({'provider': 'ollama', 'base_url': 'https://ollama.example/v1', 'model': 'qwen3-vl:4b', 'context_window': 32768}))
    preview = ask(paper).json()
    assert preview['endpoint'] == 'https://ollama.example/api/chat' and preview['payload']['options']['num_ctx'] <= 32768


def test_settings_page_shows_the_detected_window_and_its_source(settings_file, probe):
    users_ollama(settings_file)
    status = client.get('/api/ai/model-window').json()
    assert (status['tokens'], status['source'], status['label']) == (262144, 'ollama', budget.OLLAMA_SOURCE)
    assert status['model'] == 'qwen3-vl:4b'
    settings_file.write_text(json.dumps({'provider': 'deepseek', 'base_url': DEEPSEEK, 'model': 'deepseek-v4-pro'}))
    assert client.get('/api/ai/model-window').json()['tokens'] == 1048576


def test_ollama_truncated_answer_is_marked(settings_file, paper, probe):
    users_ollama(settings_file)
    preview = ask(paper).json()
    cut = httpx.Response(200, request=httpx.Request('POST', OLLAMA + '/api/chat'), json={'message': {'content': '部分回答'}, 'done_reason': 'length'})
    with patch.object(httpx, 'AsyncClient') as model:
        session = AsyncMock()
        session.post.return_value = cut
        model.return_value.__aenter__.return_value = session
        result = client.post('/api/ai/run', json={'token': preview['token'], 'action': 'ask'})
    assert result.status_code == 200 and result.json()['partial'] is True


def test_native_base_and_shown_context_length_parsing():
    assert budget.ollama_native_base('http://127.0.0.1:11434/v1') == 'http://127.0.0.1:11434'
    assert budget.ollama_native_base('http://localhost:11434/v1/', local_only=True) == 'http://localhost:11434'
    assert budget.ollama_native_base('http://[::1]:11434/v1', local_only=True) == 'http://[::1]:11434'
    assert budget.ollama_native_base('https://ollama.example/v1', local_only=True) is None
    assert budget.ollama_native_base('http://user:pw@127.0.0.1:11434/v1') is None
    assert budget.shown_context_length({'model_info': {'general.architecture': 'llama', 'llama.context_length': 131072}}) == 131072
    assert budget.shown_context_length({'model_info': {'x.context_length': 8192}}) == 8192
    assert budget.shown_context_length({'model_info': {'general.architecture': 'a', 'a.context_length': 'big'}}) is None
    assert budget.ollama_num_ctx(262144, 5000) == 8192 and budget.ollama_num_ctx(10000, 20000) == 10000


def test_new_install_default_is_deepseek_flash_and_a_saved_deepseek_chat_is_untouched(settings_file):
    assert client.get('/api/settings').json()['model'] == 'deepseek-flash'
    assert MODEL_SERVICES['deepseek']['windows']['deepseek-chat'] == 131072 and 'deepseek-v4-pro' in MODEL_SERVICES['deepseek']['models']
    settings_file.write_text(json.dumps({'provider': 'deepseek', 'base_url': DEEPSEEK, 'model': 'deepseek-chat', 'api_key': 'synthetic'}))
    public = client.get('/api/settings').json()
    assert (public['model'], public['has_key']) == ('deepseek-chat', True)


def test_the_paper_record_goes_with_every_question_as_structured_fields():
    from backend.translation.assistant import paper_header
    p = {'title': 'The Virtual Biotech', 'authors': '["Harrison G Zhang", "James Zou"]', 'year': '2026',
         'journal': 'bioRxiv', 'doi': '10.64898/2026.02.23.707551'}
    assert paper_header(p) == ('文献资料：\n标题：The Virtual Biotech\n作者：Harrison G Zhang; James Zou\n年份：2026\n'
                               '发表载体：bioRxiv\nDOI：10.64898/2026.02.23.707551')
    # Empty fields are left out; a legacy single-string author still shows.
    assert paper_header({'title': 'T', 'authors': 'not json', 'year': '', 'journal': None, 'doi': ''}) == '文献资料：\n标题：T\n作者：not json'
    assert paper_header({'title': 'T', 'authors': '[]'}) == '文献资料：\n标题：T'


def test_lookups_and_translations_are_not_sent_as_conversation():
    from backend.translation.assistant import conversation_turns
    rows = [{'id': '1', 'role': 'user', 'content': '使用 有道单词查询 查询所选内容'}, {'id': '2', 'role': 'assistant', 'content': '释义…'},
            {'id': '3', 'role': 'user', 'content': '这篇论文的核心问题是什么？'}, {'id': '4', 'role': 'assistant', 'content': '核心问题是…'},
            {'id': '5', 'role': 'user', 'content': '翻译第 3 页'}, {'id': '6', 'role': 'assistant', 'content': '译文…'},
            {'id': '7', 'role': 'user', 'content': '完整翻译当前页面。'}, {'id': '8', 'role': 'assistant', 'content': '译文…'},
            {'id': '9', 'role': 'user', 'content': '创新点在哪？'}, {'id': '10', 'role': 'assistant', 'content': '创新点…'}]
    assert [r['id'] for r in conversation_turns(rows)] == ['3', '4', '9', '10']
