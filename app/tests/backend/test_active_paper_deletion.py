"""LIB013: a paper cannot disappear beneath a live AI/local task. No external requests."""
import asyncio
import threading
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import patch

import pytest
import httpx

from backend.shared.errors import Conflict, NotFound
from backend.library import records
from backend.translation import asking, chat_records, jobs, plans, remote_tasks, service
from test_core_api import client, ctx
from test_reader_details import paper, clean_added_records


@pytest.mark.parametrize('run_id', ['active_delete_question', None])
def test_http_delete_blocks_live_ai_with_or_without_client_run_id(paper, run_id):
    settings = ctx.get_settings() | {'provider': 'compatible', 'model': 'synthetic',
                                   'base_url': 'https://model.invalid/v1', 'api_key': 'synthetic',
                                   'context_window': 32768, 'reasoning_effort': ''}

    async def scenario():
        entered, release = asyncio.Event(), asyncio.Event()

        async def provider(*args, **kwargs):
            entered.set()
            await release.wait()
            return 'Completed original answer', False, None, False

        with patch.object(ctx, 'get_settings', lambda: settings), patch.object(service, 'send_answer', provider):
            preview = plans.assistant_preview(ctx, {'paper_id': paper['id'], 'question': 'Explain this source', 'mode': 'chat'})
            running = asyncio.create_task(asking.run_question(ctx, ctx.previews[preview['token']], preview['token'], run_id))
            await entered.wait()
            try:
                blocked = await asyncio.to_thread(client.delete, '/api/papers/' + paper['id'])
                assert blocked.status_code == 409, blocked.text
                assert 'AI' in blocked.json()['detail']
                assert client.get('/api/papers/' + paper['id']).status_code == 200
                assert not running.done()
            finally:
                release.set()
                await running
        assert not ctx.ai_runs
        assert client.delete('/api/papers/' + paper['id']).status_code == 200

    asyncio.run(scenario())


@pytest.mark.parametrize('cancel_first', [False, True])
def test_http_delete_waits_for_actual_local_worker_even_after_cancel(paper, cancel_first):
    settings = ctx.get_settings() | {'provider': 'ollama', 'model': 'synthetic',
                                   'base_url': 'http://127.0.0.1:11434/v1',
                                   'settings_revision': 'local-delete-test'}
    entered, release = threading.Event(), threading.Event()

    def provider(job, unit):
        entered.set()
        assert release.wait(8)
        return 'Completed original translation'

    with patch.object(ctx, 'get_settings', lambda: settings), patch.object(jobs, 'translate_unit', provider):
        job = jobs.start_job(ctx, paper['id'], {'scope': 'full', 'expected_revision': 'local-delete-test'})
        assert entered.wait(5)
        worker = ctx.translation_jobs.threads[job['id']]
        try:
            if cancel_first:
                assert client.post('/api/translation-jobs/' + job['id'] + '/cancel', json={}).status_code == 200
            blocked = client.delete('/api/papers/' + paper['id'])
            assert blocked.status_code == 409, blocked.text
            assert '本机翻译' in blocked.json()['detail']
            assert client.get('/api/papers/' + paper['id']).status_code == 200
            assert worker.is_alive()
        finally:
            release.set()
            worker.join(8)
        assert not worker.is_alive()
        if cancel_first:
            assert jobs.get_job(ctx, job['id'])['completed'] == 0
        assert client.delete('/api/papers/' + paper['id']).status_code == 200


def test_ai_start_and_delete_serialize_before_first_provider_await(paper):
    settings = ctx.get_settings() | {'provider': 'compatible', 'model': 'synthetic',
                                   'base_url': 'https://model.invalid/v1', 'api_key': 'synthetic',
                                   'context_window': 32768, 'reasoning_effort': ''}
    registering, release_registration = threading.Event(), threading.Event()
    provider_entered, release_provider = threading.Event(), threading.Event()
    original_begin = chat_records.begin_turn

    def begin(*args):
        registering.set()
        assert release_registration.wait(5)
        return original_begin(*args)

    async def provider(*args, **kwargs):
        provider_entered.set()
        assert await asyncio.to_thread(release_provider.wait, 5)
        return 'Complete answer after blocked deletion', False, None, False

    with patch.object(ctx, 'get_settings', lambda: settings), patch.object(service, 'send_answer', provider), patch.object(chat_records, 'begin_turn', begin):
        preview = plans.assistant_preview(ctx, {'paper_id': paper['id'], 'question': 'Race source', 'mode': 'chat'})
        item = ctx.previews[preview['token']]
        with ThreadPoolExecutor(2) as executor:
            run = executor.submit(asyncio.run, asking.run_question(ctx, item, preview['token']))
            try:
                assert registering.wait(5)
                deletion = executor.submit(records.delete_paper, ctx, paper['id'])
                release_registration.set()
                assert provider_entered.wait(5)
                with pytest.raises(Conflict, match='AI'):
                    deletion.result(5)
            finally:
                release_registration.set()
                release_provider.set()
                run.result(5)
    assert client.delete('/api/papers/' + paper['id']).status_code == 200


def test_deleted_target_is_rejected_before_ai_registration_or_provider_call(paper):
    item = {'pid': paper['id'], 'question': 'Not sent'}
    assert client.delete('/api/papers/' + paper['id']).status_code == 200
    with patch.object(asking, 'answer_question') as provider:
        with pytest.raises(NotFound):
            asyncio.run(asking.run_question(ctx, item, 'no-outbound-request'))
    provider.assert_not_called()
    assert not ctx.ai_runs


def test_delete_rechecks_after_remote_settlement_before_committing(paper):
    settings = ctx.get_settings() | {'provider': 'ollama', 'model': 'synthetic',
                                   'base_url': 'http://127.0.0.1:11434/v1',
                                   'settings_revision': 'local-settle-test'}
    entered, release = threading.Event(), threading.Event()
    launched = []

    def provider(job, unit):
        entered.set()
        assert release.wait(8)
        return 'Retained local translation'

    def settle_then_start(context, pid):
        launched.append(jobs.start_job(context, pid, {'scope': 'full', 'expected_revision': 'local-settle-test'}))
        assert entered.wait(5)

    with patch.object(ctx, 'get_settings', lambda: settings), patch.object(jobs, 'translate_unit', provider), patch.object(remote_tasks, 'cancel_paper', settle_then_start):
        try:
            response = client.delete('/api/papers/' + paper['id'])
            assert response.status_code == 409 and '本机翻译' in response.json()['detail']
        finally:
            release.set()
            for job in launched:
                thread = ctx.translation_jobs.threads.get(job['id'])
                if thread:
                    thread.join(8)
    assert client.get('/api/papers/' + paper['id']).status_code == 200
    assert client.delete('/api/papers/' + paper['id']).status_code == 200


def test_local_start_and_delete_use_one_lock_order_and_do_not_deadlock(paper):
    settings = ctx.get_settings() | {'provider': 'ollama', 'model': 'synthetic',
                                   'base_url': 'http://127.0.0.1:11434/v1',
                                   'settings_revision': 'local-start-race'}
    preparing, release_prepare = threading.Event(), threading.Event()
    entered, release_provider = threading.Event(), threading.Event()
    original_prepare = jobs._prepare_job

    def prepare(*args):
        preparing.set()
        assert release_prepare.wait(5)
        return original_prepare(*args)

    def provider(job, unit):
        entered.set()
        assert release_provider.wait(8)
        return 'Completed task after blocked delete'

    with patch.object(ctx, 'get_settings', lambda: settings), patch.object(jobs, '_prepare_job', prepare), patch.object(jobs, 'translate_unit', provider), ThreadPoolExecutor(2) as executor:
        starting = executor.submit(jobs.start_job, ctx, paper['id'], {'scope': 'full', 'expected_revision': 'local-start-race'})
        try:
            assert preparing.wait(5)
            deleting = executor.submit(records.delete_paper, ctx, paper['id'])
            release_prepare.set()
            job = starting.result(5)
            assert entered.wait(5)
            with pytest.raises(Conflict, match='本机翻译'):
                deleting.result(5)
        finally:
            release_prepare.set()
            release_provider.set()
            if starting.done() and not starting.exception():
                thread = ctx.translation_jobs.threads.get(starting.result()['id'])
                if thread:
                    thread.join(8)
    assert client.delete('/api/papers/' + paper['id']).status_code == 200


@pytest.mark.parametrize('cancel_request', [False, True])
def test_real_selection_http_run_blocks_delete_without_becoming_ai_question(paper, cancel_request):
    # Use the already assembled app: assembling again with this shared ctx would rebind its MCP access registry.
    original_mcp_access = ctx.mcp_access
    settings = ctx.get_settings() | {'provider': 'compatible', 'model': 'synthetic',
                                   'base_url': 'https://model.invalid/v1', 'api_key': 'synthetic',
                                   'context_window': 32768, 'reasoning_effort': ''}

    async def scenario():
        entered, release = asyncio.Event(), asyncio.Event()
        calls = []

        async def provider(*args, **kwargs):
            calls.append(True)
            entered.set()
            await release.wait()
            return 'Original selected translation', False, None, False

        with patch.object(ctx, 'get_settings', lambda: settings), patch.object(service, 'send_answer', provider):
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=client.app), base_url='http://testserver') as http:
                preview = await http.post('/api/ai/preview', json={'paper_id': paper['id'], 'mode': 'translate_selection', 'page': 1, 'selection': 'Selected source text.'})
                assert preview.status_code == 200, preview.text
                running = asyncio.create_task(http.post('/api/ai/run', json={'token': preview.json()['token'], 'action': 'translate_selection'}))
                await asyncio.wait_for(entered.wait(), 5)
                try:
                    assert asking.paper_runs(ctx, paper['id']) == []
                    with ctx.connect() as c:
                        assert not c.execute('SELECT 1 FROM ai_turns WHERE paper_id=?', (paper['id'],)).fetchone()
                    response = await http.delete('/api/papers/' + paper['id'])
                    assert response.status_code == 409 and '翻译尚未结束' in response.json()['detail']
                    if cancel_request:
                        running.cancel()
                        with pytest.raises(asyncio.CancelledError):
                            await running
                    else:
                        release.set()
                        response = await running
                        assert response.status_code == 200, response.text
                        with ctx.connect() as c:
                            saved = c.execute('SELECT original,translated FROM translations WHERE paper_id=?', (paper['id'],)).fetchone()
                            assert saved['original'] == 'Selected source text.'
                            assert 'Original selected translation' in saved['translated']
                finally:
                    release.set()
                    if not running.done():
                        await running
                assert not ctx.ai_runs and calls == [True]
                assert (await http.delete('/api/papers/' + paper['id'])).status_code == 200

    asyncio.run(scenario())
    assert ctx.mcp_access is original_mcp_access
