"""ENG026 foreground dispatch/cancel/retry evidence: synthetic library, fake providers only."""
import asyncio
import json
import uuid

import httpx
import pytest

from backend.translation import plans, remote_tasks, service
from backend.shared.errors import Conflict
from test_core_api import client, connect, ctx
from test_reader_details import paper, clean_added_records


@pytest.fixture
def remote_settings(monkeypatch):
    settings = ctx.get_settings() | {'translation_provider': 'microsoft', 'translation_url': 'https://translation.invalid',
                                    'translation_target': 'zh', 'translation_key': 'never-persist-this-key',
                                    'api_key': 'never-persist-model-key'}
    monkeypatch.setattr(ctx, 'get_settings', lambda: dict(settings))
    return settings


def prepared(paper, *, texts=None):
    with connect() as c:
        for page, text in (texts or {1: 'first source', 2: 'second source', 3: 'third source'}).items():
            c.execute('UPDATE page_text SET text=? WHERE paper_id=? AND page=?', (text, paper['id'], page))
    item, preview = plans.translation_plan(ctx, {'paper_id': paper['id'], 'mode': 'translate_full'})
    return item, preview


def begin(paper):
    item, _ = prepared(paper)
    return remote_tasks.start(ctx, item, uuid.uuid4().hex)


async def success(settings, unit):
    return 'translated:' + unit['original'], False


def test_send_creates_frozen_job_but_get_does_not_dispatch(paper, remote_settings, monkeypatch):
    calls = []
    async def send(settings, unit):
        calls.append(unit['id'])
        return 'translation', False
    monkeypatch.setattr(remote_tasks.execution, 'send', send)
    preview = client.post('/api/translation/preview', json={'paper_id': paper['id'], 'mode': 'translate_full'}).json()
    denied = client.post('/api/translation/run', json={'token': preview['token']})
    assert denied.status_code == 403
    started = client.post('/api/translation/run', json={'token': preview['token'], 'approval': 'Send'}).json()
    assert started['completed'] == 0 and started['dispatch_token'] and calls == []
    for _ in range(3):
        status = client.get('/api/remote-translations/' + started['task_id']).json()
        assert 'dispatch_token' not in status and 'dispatch_hash' not in status
    assert calls == []
    with connect() as c:
        raw = dict(c.execute('SELECT * FROM remote_translation_tasks WHERE id=?', (started['task_id'],)).fetchone())
    assert 'never-persist' not in json.dumps(raw)
    result = client.post('/api/remote-translations/' + started['task_id'] + '/next', json={'dispatch_token': started['dispatch_token']})
    assert result.status_code == 200 and result.json()['completed'] == 1 and len(calls) == 1
    assert client.post('/api/remote-translations/' + started['task_id'] + '/next', json={'dispatch_token': started['dispatch_token']}).status_code == 409


@pytest.mark.parametrize('late_failure', [False, True])
def test_cancel_fences_late_success_and_failure(paper, remote_settings, late_failure):
    started = begin(paper)
    async def scenario():
        entered, release = asyncio.Event(), asyncio.Event()
        async def slow(settings, unit):
            entered.set()
            await release.wait()
            if late_failure:
                raise httpx.ReadTimeout('controlled late timeout')
            return 'late success must not be saved', False
        pending = asyncio.create_task(remote_tasks.step(ctx, started['task_id'], started['dispatch_token'], send=slow))
        await entered.wait()
        cancelled = remote_tasks.stop(ctx, started['task_id'], cancel=True)
        assert cancelled['status'] == 'cancelled'
        release.set()
        return await pending
    result = asyncio.run(scenario())
    assert result['status'] == 'cancelled' and result['completed'] == 0 and result['unknown_units'] == [1]
    assert [u['status'] for u in result['units']] == ['unknown', 'pending', 'pending']
    with connect() as c:
        assert not c.execute('SELECT 1 FROM translations WHERE batch=?', (started['task_id'],)).fetchone()


def test_disconnect_pauses_and_never_dispatches_following_units(paper, remote_settings):
    started = begin(paper)
    calls = []
    async def scenario():
        gone = [False]
        async def slow(settings, unit):
            calls.append(unit['page'])
            gone[0] = True
            try:
                await asyncio.sleep(5)
            except asyncio.CancelledError:
                # Simulate an upstream which completed despite the cancelled local request.
                return 'late upstream answer', False
        async def disconnected():
            return gone[0]
        return await remote_tasks.step(ctx, started['task_id'], started['dispatch_token'], disconnected, slow)
    result = asyncio.run(scenario())
    assert calls == [1] and result['status'] == 'paused' and result['completed'] == 0
    assert result['unknown_units'] == [1] and 'dispatch_token' not in result
    with pytest.raises(Conflict):
        asyncio.run(remote_tasks.step(ctx, started['task_id'], started['dispatch_token'], send=success))


def test_retry_only_missing_pages_preserves_first_result_and_batch_denominator(paper, remote_settings):
    started = begin(paper)
    first = asyncio.run(remote_tasks.step(ctx, started['task_id'], started['dispatch_token'], send=success))
    with connect() as c:
        retained = dict(c.execute('SELECT * FROM translations WHERE batch=?', (started['task_id'],)).fetchone())
    async def unavailable(settings, unit):
        response = httpx.Response(503, request=httpx.Request('POST', 'https://translation.invalid'))
        response.raise_for_status()
    failed = asyncio.run(remote_tasks.step(ctx, started['task_id'], first['dispatch_token'], send=unavailable))
    assert failed['completed'] == 1 and failed['total'] == 3 and '503' in failed['error'] and 'dispatch_token' not in failed
    preview = remote_tasks.retry_preview(ctx, started['task_id'])
    assert preview['pages'] == [2, 3] and len(preview['review']['sections']) == 2
    assert 'first source' not in str(preview)
    snapshot = plans.pending(ctx, preview['token'], 'translation')
    resumed = remote_tasks.start(ctx, snapshot, preview['token'])
    pages = []
    async def retry(settings, unit):
        pages.append(unit['page'])
        return 'retry:' + unit['original'], False
    while resumed.get('dispatch_token'):
        resumed = asyncio.run(remote_tasks.step(ctx, started['task_id'], resumed['dispatch_token'], send=retry))
    assert pages == [2, 3] and resumed['completed'] == resumed['total'] == 3 and resumed['status'] == 'completed'
    with connect() as c:
        assert dict(c.execute('SELECT * FROM translations WHERE id=?', (retained['id'],)).fetchone()) == retained
        coverage = c.execute('SELECT completed,total FROM translation_batches WHERE batch=?', (started['task_id'],)).fetchone()
        assert tuple(coverage) == (3, 3)


def test_retry_uses_units_even_when_multiple_chunks_share_one_page(paper, remote_settings):
    item, _ = prepared(paper, texts={1: 'A' * 7200, 2: '', 3: ''})
    started = remote_tasks.start(ctx, item, uuid.uuid4().hex)
    first = asyncio.run(remote_tasks.step(ctx, started['task_id'], started['dispatch_token'], send=success))
    remote_tasks.stop(ctx, started['task_id'])
    preview = remote_tasks.retry_preview(ctx, started['task_id'])
    assert preview['pages'] == [1] and len(preview['review']['sections']) == 2
    assert first['completed'] == 1 and first['total'] == 3
    assert [section['label'] for section in preview['review']['sections']] == ['第 1 页 · 段 2（仅此缺译段）', '第 1 页 · 段 3（仅此缺译段）']


def test_unknown_is_excluded_from_retry_and_old_preview_is_invalidated(paper, remote_settings):
    started = begin(paper)
    async def uncertain(settings, unit):
        raise httpx.ReadTimeout('controlled unknown')
    failed = asyncio.run(remote_tasks.step(ctx, started['task_id'], started['dispatch_token'], send=uncertain))
    assert failed['unknown_units'] == [1]
    preview = remote_tasks.retry_preview(ctx, started['task_id'])
    assert preview['pages'] == [2, 3]
    snapshot = plans.pending(ctx, preview['token'], 'translation')
    remote_tasks.stop(ctx, started['task_id'])
    with pytest.raises(Conflict):
        remote_tasks.start(ctx, snapshot, preview['token'])


def test_restart_revokes_capability_and_marks_inflight_unknown(paper, remote_settings):
    started = begin(paper)
    with connect() as c:
        c.execute("UPDATE remote_translation_tasks SET status='running' WHERE id=?", (started['task_id'],))
        c.execute("UPDATE remote_translation_units SET status='running' WHERE task_id=? AND seq=1", (started['task_id'],))
        remote_tasks.migrate(c)
    state = remote_tasks.view(ctx, started['task_id'])
    assert state['status'] == 'paused' and state['unknown_units'] == [1]
    with pytest.raises(Conflict):
        asyncio.run(remote_tasks.step(ctx, started['task_id'], started['dispatch_token'], send=success))
    assert remote_tasks.retry_preview(ctx, started['task_id'])['pages'] == [2, 3]


def test_portable_backup_projects_paused_without_mutating_source(paper, remote_settings):
    started = begin(paper)
    with connect() as c:
        cols = [r['name'] for r in c.execute('PRAGMA table_info(remote_translation_tasks)')]
        exported = [dict(zip(cols, r)) for r in service.portable_backup_rows(c, 'remote_translation_tasks', cols)]
        task = next(t for t in exported if t['id'] == started['task_id'])
        assert task['dispatch_hash'] == '' and task['status'] == 'paused' and task['generation'] == started['generation'] + 1
        source = dict(c.execute('SELECT * FROM remote_translation_tasks WHERE id=?', (started['task_id'],)).fetchone())
        assert source['dispatch_hash'] and source['generation'] == started['generation']


def test_settings_or_pdf_change_blocks_dispatch_without_sending(paper, remote_settings):
    started = begin(paper)
    remote_settings['translation_url'] = 'https://changed.invalid'
    result = client.post('/api/remote-translations/' + started['task_id'] + '/next', json={'dispatch_token': started['dispatch_token']})
    assert result.status_code == 403
    assert remote_tasks.view(ctx, started['task_id'])['completed'] == 0


def test_preview_cannot_be_bound_to_a_replaced_pdf_at_send(paper, remote_settings):
    preview = client.post('/api/translation/preview', json={'paper_id': paper['id'], 'mode': 'translate_full'}).json()
    with connect() as c:
        c.execute('UPDATE papers SET sha256=? WHERE id=?', (uuid.uuid4().hex, paper['id']))
    result = client.post('/api/translation/run', json={'token': preview['token'], 'approval': 'Send'})
    assert result.status_code == 409 and 'PDF' in result.json()['detail']
    assert remote_tasks.paper_tasks(ctx, paper['id']) == []


def test_empty_extracted_page_is_skipped_without_losing_requested_scope(paper, remote_settings):
    item, _ = prepared(paper, texts={1: 'first source', 2: ' \n ', 3: 'third source'})
    started = remote_tasks.start(ctx, item, uuid.uuid4().hex)
    assert item['pages'] == [1, 2, 3] and item['skipped_pages'] == [2]
    assert started['total'] == 2 and [u['page'] for u in started['units']] == [1, 3]


def test_legacy_mcp_queue_converts_once_preserving_results_then_removes_old_tables(paper, remote_settings):
    from backend.integrations.mcp import translations as adapter
    item, _ = prepared(paper)
    operation, old_batch, result_id = (uuid.uuid4().hex for _ in range(3))
    planned = service.plan_units(item)
    plan = {k: v for k, v in item.items() if k not in {'settings', 'chunks'}}
    plan.update(identity={'engine': 'translation', 'service': 'microsoft', 'endpoint': remote_settings['translation_url'], 'target': 'zh'},
                service_id='microsoft', target=None, service={'id': 'microsoft'}, target_language='zh')
    with connect() as c:
        service.save_result(c, item, remote_settings, old_batch, planned[0], 'Retained legacy translation', result_id=result_id)
        c.execute('CREATE TABLE mcp_translation_tasks(operation_id TEXT PRIMARY KEY,connection_id TEXT,paper_id TEXT,batch TEXT,plan_json TEXT,retry_of TEXT,retried_by TEXT)')
        c.execute('CREATE TABLE mcp_translation_units(operation_id TEXT,seq INTEGER,paper_id TEXT,kind TEXT,page INTEGER,original TEXT,request_json TEXT,status TEXT,result_id TEXT,error_json TEXT)')
        c.execute('INSERT INTO mcp_translation_tasks VALUES(?,?,?,?,?,?,?)', (operation, 'legacy-connection', paper['id'], old_batch, json.dumps(plan), None, None))
        for index, (unit, state) in enumerate(zip(planned, ['succeeded', 'running', 'pending'])):
            c.execute('INSERT INTO mcp_translation_units VALUES(?,?,?,?,?,?,?,?,?,?)',
                      (operation, index, paper['id'], unit['kind'], unit['page'], unit['original'], json.dumps(unit['request']), state, result_id if index == 0 else None, None))
        adapter.migrate(c)
        assert not c.execute("SELECT 1 FROM sqlite_master WHERE name IN ('mcp_translation_tasks','mcp_translation_units')").fetchone()
        binding = c.execute('SELECT task_id FROM mcp_translation_bindings WHERE operation_id=?', (operation,)).fetchone()
        assert binding['task_id'] == operation
        state = remote_tasks.view(ctx, operation, c)
        assert state['batch'] == old_batch and state['completed'] == 1 and state['unknown_units'] == [2]
        assert [u['status'] for u in state['units']] == ['completed', 'unknown', 'pending']
        stored = c.execute('SELECT dispatch_hash FROM remote_translation_tasks WHERE id=?', (operation,)).fetchone()
        assert stored['dispatch_hash'] == ''
        assert c.execute('SELECT translated FROM translations WHERE id=?', (result_id,)).fetchone()['translated'] == 'Retained legacy translation'
        adapter.migrate(c)
        assert len(remote_tasks.units(c, operation)) == 3


def test_paper_delete_fence_waits_until_provider_client_settles(paper, remote_settings):
    started = begin(paper)
    async def scenario():
        entered, stopped = asyncio.Event(), asyncio.Event()
        async def slow(settings, unit):
            entered.set()
            try:
                await asyncio.sleep(5)
            finally:
                stopped.set()
        running = asyncio.create_task(remote_tasks.step(ctx, started['task_id'], started['dispatch_token'], send=slow))
        await entered.wait()
        await asyncio.to_thread(remote_tasks.cancel_paper, ctx, paper['id'], 1)
        assert stopped.is_set() and not ctx.remote_translation_requests.active
        return await running
    result = asyncio.run(scenario())
    assert result['status'] == 'cancelled' and result['completed'] == 0 and result['unknown_units'] == [1]


def test_unsettled_provider_prevents_paper_deletion_instead_of_faking_wait(paper, remote_settings):
    started = begin(paper)
    async def scenario():
        entered, release = asyncio.Event(), asyncio.Event()
        async def stubborn(settings, unit):
            entered.set()
            try:
                await asyncio.sleep(5)
            except asyncio.CancelledError:
                await release.wait()
            return 'late answer after cancellation', False
        running = asyncio.create_task(remote_tasks.step(ctx, started['task_id'], started['dispatch_token'], send=stubborn))
        await entered.wait()
        with pytest.raises(Conflict):
            await asyncio.to_thread(remote_tasks.cancel_paper, ctx, paper['id'], .05)
        assert ctx.paper(paper['id']) and ctx.remote_translation_requests.active
        release.set()
        return await running
    result = asyncio.run(scenario())
    assert result['status'] == 'cancelled' and result['completed'] == 0


def test_old_reader_abort_cannot_pause_a_newly_approved_attempt(paper, remote_settings):
    started = begin(paper)
    async def scenario():
        entered, release = asyncio.Event(), asyncio.Event()
        async def old_request(settings, unit):
            entered.set()
            await release.wait()
            raise asyncio.CancelledError()
        old = asyncio.create_task(remote_tasks.step(ctx, started['task_id'], started['dispatch_token'], send=old_request))
        await entered.wait()
        remote_tasks.stop(ctx, started['task_id'], cancel=True)
        preview = remote_tasks.retry_preview(ctx, started['task_id'])
        new = remote_tasks.start(ctx, plans.pending(ctx, preview['token'], 'translation'), preview['token'])
        release.set()
        with pytest.raises(asyncio.CancelledError):
            await old
        state = remote_tasks.view(ctx, started['task_id'])
        assert state['generation'] == new['generation'] and state['status'] == 'paused' and not state['error']
        remote_tasks.stop(ctx, started['task_id'], expected_generation=started['generation'])
        result = await remote_tasks.step(ctx, started['task_id'], new['dispatch_token'], send=success)
        assert result['completed'] == 1 and result['units'][1]['status'] == 'completed'
    asyncio.run(scenario())


def test_response_of_a_replaced_pdf_retains_original_file_anchor(paper, remote_settings):
    started = begin(paper)
    original_sha = ctx.paper(paper['id'])['sha256']
    async def replaced(settings, unit):
        with connect() as c:
            c.execute('UPDATE papers SET sha256=? WHERE id=?', (uuid.uuid4().hex, paper['id']))
        return 'translation of the original file', False
    result = asyncio.run(remote_tasks.step(ctx, started['task_id'], started['dispatch_token'], send=replaced))
    assert result['completed'] == 1
    with connect() as c:
        saved = c.execute('SELECT anchor_sha FROM translations WHERE batch=?', (started['task_id'],)).fetchone()
        assert saved['anchor_sha'] == original_sha
    history = service.translations(ctx, paper['id'])
    assert history[0]['old_file'] is True
    assert client.post('/api/remote-translations/' + started['task_id'] + '/next', json={'dispatch_token': result['dispatch_token']}).status_code == 409


def test_engine_retry_preview_keeps_all_missing_text_without_unrelated_model_or_http_json(paper, remote_settings):
    remote_settings['model'] = 'unrelated-model-must-not-be-shown'
    item, _ = prepared(paper, texts={1: 'already translated', 2: 'second source line\n' * 400, 3: 'third source\nlast line'})
    started = remote_tasks.start(ctx, item, uuid.uuid4().hex)
    asyncio.run(remote_tasks.step(ctx, started['task_id'], started['dispatch_token'], send=success))
    remote_tasks.stop(ctx, started['task_id'])
    preview = remote_tasks.retry_preview(ctx, started['task_id'])
    with connect() as c:
        missing = [u for u in remote_tasks.units(c, started['task_id']) if u['status'] == 'pending']
    assert preview['review']['service'] == '微软翻译 · 默认'
    assert preview['review']['target'] == '中文' and preview['review']['target_code'] == 'zh'
    assert 'model' not in preview['review'] and 'unrelated-model' not in json.dumps(preview)
    assert [section['text'] for section in preview['review']['sections']] == [unit['original'] for unit in missing]
    assert preview['characters'] == sum(len(unit['original']) for unit in missing)
    assert preview['review']['requests'] == len(missing) and 'already translated' not in str(preview)
    assert '实际请求' not in str(preview) and 'request_json' not in str(preview)


@pytest.mark.parametrize('provider,model', [('compatible', 'stand-in-model'), ('claude', 'claude-opus-5-5')])
def test_model_retry_preview_keeps_frozen_instructions_and_entire_missing_source(paper, remote_settings, provider, model):
    remote_settings.update(provider=provider, model=model, base_url='https://model.invalid/v1', api_key='synthetic-key',
                           translation_provider='model', translation_url='', translation_target='de', context_window=32768, reasoning_effort='')
    item, _ = prepared(paper)
    started = remote_tasks.start(ctx, item, uuid.uuid4().hex)
    asyncio.run(remote_tasks.step(ctx, started['task_id'], started['dispatch_token'], send=success))
    remote_tasks.stop(ctx, started['task_id'])
    preview = remote_tasks.retry_preview(ctx, started['task_id'])
    with connect() as c:
        missing = [u for u in remote_tasks.units(c, started['task_id']) if u['status'] == 'pending']
    review = preview['review']
    assert review['model'] == model and review['target'] == '德语'
    assert len(review['sections']) == len(missing) == 2
    for section, unit in zip(review['sections'], missing):
        request = unit['request']
        instructions = request.get('system') or request['messages'][0]['content']
        assert instructions in section['text'] and unit['original'] in section['text']
        assert '德语' in section['text'] and 'first source' not in section['text']


@pytest.mark.parametrize('inline_mode', ['dictionary', 'translate_selection'])
def test_document_task_list_excludes_inline_modes_but_keeps_their_results(paper, remote_settings, inline_mode):
    full = begin(paper)
    page_item, _ = plans.translation_plan(ctx, {'paper_id': paper['id'], 'mode': 'translate_page', 'page': 2})
    page = remote_tasks.start(ctx, page_item, uuid.uuid4().hex)
    inline_item, _ = plans.translation_plan(ctx, {'paper_id': paper['id'], 'mode': inline_mode, 'page': 1, 'selection': 'selected source'})
    inline = remote_tasks.start(ctx, inline_item, uuid.uuid4().hex)
    asyncio.run(remote_tasks.drive(ctx, inline['task_id'], inline['dispatch_token'], stopped=lambda: False, send=success))
    listed = client.get('/api/papers/' + paper['id'] + '/remote-translations').json()
    assert {task['id'] for task in listed} == {full['task_id'], page['task_id']}
    assert {task['mode'] for task in listed} == {'translate_page', 'translate_full'}
    assert all(task['completed'] == 0 for task in listed)
    history = service.translations(ctx, paper['id'])
    saved = next(row for row in history if row['batch'] == inline['task_id'])
    assert saved['mode'] == inline_mode and saved['translated'] == 'translated:selected source'
    assert remote_tasks.view(ctx, inline['task_id'])['status'] == 'completed'
