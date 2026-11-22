"""HTTP endpoints of AI reading, model/engine translation and dictionary lookup: reviewed preview, then Send.

Glue only: previews are planned in translation/plans.py and runs are sent and recorded in translation/service.py; this
module keeps the web entry's own checks (preview token, settings fingerprint, explicit action or Send approval)."""
from fastapi import APIRouter, HTTPException

from backend.translation import assistant, budget
from backend.translation import jobs as translation_jobs
from backend.translation import plans
from backend.translation import service as translation


def router(ctx):
    api = APIRouter()

    @api.get('/api/papers/{pid}/chats')
    def chats(pid: str):
        return translation.chats(ctx, pid)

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

    @api.post('/api/ai/preview')
    def ai_preview(body: dict):
        return plans.assistant_preview(ctx, body)

    @api.post('/api/ai/run')
    async def ai_run(body: dict):
        item = plans.pending(ctx, body.get('token', ''), 'ai')
        if item is None:
            raise HTTPException(400, '请求预览已过期，请重新生成')
        plans.require_current_settings(ctx, item, body.get('token'))
        selected_action = plans.validate_task_execution(item, body)
        if item['remote'] and not selected_action and body.get('approval') not in {'Send', 'I approve submission'}:
            raise HTTPException(403, '请查看完整内容后点击 Send，才能发送到远程服务')
        ctx.previews.pop(body['token'], None)
        assistant.require_history_current(ctx, item)
        if 'requests' in item:
            return await translation.run_model_requests(ctx, item, body['token'])
        return await translation.run_model_single(ctx, item, body['token'])

    @api.post('/api/translation/preview')
    def translation_preview(body: dict):
        item, response = plans.translation_plan(ctx, body)
        return response | {'token': plans.remember(ctx, item)}

    @api.post('/api/translation/run')
    async def translation_run(body: dict):
        item = plans.pending(ctx, body.get('token', ''), 'translation')
        if item is None:
            raise HTTPException(400, '翻译请求预览已过期，请重新生成')
        plans.require_current_settings(ctx, item, body.get('token'))
        selected_action = plans.validate_task_execution(item, body)
        if item['remote'] and not selected_action and body.get('approval') not in {'Send', 'I approve submission'}:
            raise HTTPException(403, '请核对待翻译的完整文本后点击 Send')
        ctx.previews.pop(body['token'], None)
        return await translation.run_engine_requests(ctx, item, body['token'])

    # Page-by-page local Ollama jobs (translation/jobs.py).
    @api.post('/api/papers/{pid}/translation-jobs/preview')
    def preview(pid: str, body: dict):
        return translation_jobs.create_job(ctx, pid, body)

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
