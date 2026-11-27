"""HTTP endpoints of AI reading, model/engine translation and dictionary lookup: task snapshots and explicit actions.

Glue only: previews are planned in translation/plans.py and runs are sent and recorded in translation/service.py; this
module keeps the web entry's own checks (preview token, settings fingerprint, explicit action or Send approval)."""
from fastapi import APIRouter, HTTPException, Query, Request

from backend.translation import asking, assistant, budget, connection_test
from backend.translation import jobs as translation_jobs
from backend.translation import plans, remote_tasks, chat_records
from backend.translation import service as translation


def router(ctx):
    api = APIRouter()

    @api.get('/api/papers/{pid}/chats')
    def chats(pid: str):
        return chat_records.chats(ctx, pid)

    @api.delete('/api/papers/{pid}/chats/{cid}')
    def delete_answer(pid: str, cid: str):
        # One assistant answer of this paper only (PD-AI-001 删除单条回答); previews that ticked it become invalid.
        return assistant.delete_answer(ctx, pid, cid)

    @api.get('/api/papers/{pid}/translations')
    def translations(pid: str):
        return translation.translations(ctx, pid)

    @api.get('/api/ai/model-window')
    def model_window():
        # The settings page shows the saved model's window and where it comes from; for local Ollama this asks the
        # local server (/api/show, model name only), never a remote service (translation/budget.py).
        return budget.window_status(ctx)

    @api.post('/api/ai/connection-test')
    async def model_connection_test(body: dict):
        # One click tests a fixed message only; saving/changing settings never invokes this action.
        return await connection_test.test_connection(ctx, body)

    @api.post('/api/ai/models/refresh')
    async def model_list_refresh(body: dict):
        # "刷新模型列表" (HOF-20261122-017): one list-models request with that service's saved key, only on this click.
        return await translation.account_models(ctx, body.get('provider'))

    @api.post('/api/ai/preview')
    def ai_preview(body: dict):
        return plans.assistant_preview(ctx, body)

    @api.post('/api/ai/run')
    async def ai_run(body: dict, request: Request):
        item = plans.pending(ctx, body.get('token', ''), 'ai')
        if item is None:
            raise HTTPException(400, '请求预览已过期，请重新生成')
        plans.require_current_settings(ctx, item, body.get('token'))
        selected_action = plans.validate_task_execution(item, body)
        if item['remote'] and not selected_action and body.get('approval') not in {'Send', 'I approve submission'}:
            raise HTTPException(403, '请查看完整内容后点击 Send，才能发送到远程服务')
        ctx.previews.pop(body['token'], None)
        if item.get('retry_task') or item.get('remote') and item.get('mode') in {'translate_page', 'translate_full'}:
            return remote_tasks.start(ctx, item, body['token'])
        if not str(item.get('mode', '')).startswith('translate'):
            assistant.require_question_current(ctx, item)
        if 'requests' in item:
            return await translation.run_model_requests(ctx, item, body['token'], request.is_disconnected)
        if not str(item.get('mode', '')).startswith('translate'):
            # Every question uses the same progress, streaming and stop path, with or without an image.
            return await asking.run_question(ctx, item, body['token'], asking.run_id(body.get('run_id')))
        return await translation.run_model_single(ctx, item, body['token'])

    @api.get('/api/ai/runs/{rid}')
    def ai_run_progress(rid: str, start: int = Query(0, alias='from', ge=0)):
        # The phase of a running question (整理上下文 k/n, then thinking / waiting for the answer) and the streamed answer
        # text from character `from` on (HOF-20261122-024); no question or paper text.
        view = asking.progress(ctx, rid, start)
        if view is None:
            raise HTTPException(404, '这个提问已结束')
        return view

    @api.get('/api/papers/{pid}/ai-runs')
    def ai_paper_runs(pid: str):
        # Questions of this paper still being answered, so a reopened reader shows and follows them (HOF-20261122-024).
        return asking.paper_runs(ctx, pid)

    @api.post('/api/ai/runs/{rid}/cancel')
    def ai_run_cancel(rid: str):
        view = asking.cancel(ctx, rid)
        if view is None:
            raise HTTPException(404, '这个提问已结束')
        return view

    @api.post('/api/translation/preview')
    def translation_preview(body: dict):
        item, response = plans.translation_plan(ctx, body)
        return response | {'token': plans.remember(ctx, item)}

    @api.post('/api/translation/run')
    async def translation_run(body: dict, request: Request):
        item = plans.pending(ctx, body.get('token', ''), 'translation')
        if item is None:
            raise HTTPException(400, '翻译请求预览已过期，请重新生成')
        plans.require_current_settings(ctx, item, body.get('token'))
        selected_action = plans.validate_task_execution(item, body)
        if item['remote'] and not selected_action and body.get('approval') not in {'Send', 'I approve submission'}:
            raise HTTPException(403, '请核对待翻译的完整文本后点击 Send')
        ctx.previews.pop(body['token'], None)
        if item.get('retry_task') or item.get('remote') and item.get('mode') in {'translate_page', 'translate_full'}:
            return remote_tasks.start(ctx, item, body['token'])
        return await translation.run_engine_requests(ctx, item, body['token'], request.is_disconnected)

    @api.get('/api/papers/{pid}/remote-translations')
    def remote_list(pid: str):
        return remote_tasks.paper_tasks(ctx, pid)

    @api.get('/api/remote-translations/{tid}')
    def remote_status(tid: str):
        return remote_tasks.view(ctx, tid)

    @api.post('/api/remote-translations/{tid}/next')
    async def remote_next(tid: str, body: dict, request: Request):
        return await remote_tasks.step(ctx, tid, body.get('dispatch_token'), request.is_disconnected)

    @api.post('/api/remote-translations/{tid}/cancel')
    def remote_cancel(tid: str):
        return remote_tasks.stop(ctx, tid, cancel=True)

    @api.post('/api/remote-translations/{tid}/pause')
    def remote_pause(tid: str, body: dict):
        return remote_tasks.stop(ctx, tid, expected_generation=body.get('generation'))

    @api.post('/api/remote-translations/{tid}/retry-preview')
    def remote_retry_preview(tid: str):
        return remote_tasks.retry_preview(ctx, tid)

    # Page-by-page local Ollama jobs (translation/jobs.py).
    @api.post('/api/papers/{pid}/translation-jobs')
    def start_local(pid: str, body: dict):
        return translation_jobs.start_job(ctx, pid, body)

    @api.get('/api/papers/{pid}/translation-jobs')
    def jobs(pid: str):
        return translation_jobs.paper_jobs(ctx, pid)

    @api.get('/api/translation-jobs/{jid}')
    def status(jid: str):
        return translation_jobs.get_job(ctx, jid)

    @api.post('/api/translation-jobs/{jid}/{action}')
    def control(jid: str, action: str):
        return translation_jobs.control_job(ctx, jid, action)

    return api
