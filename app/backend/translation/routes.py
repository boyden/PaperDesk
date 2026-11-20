"""HTTP endpoints of AI reading, model/engine translation and dictionary lookup: reviewed preview, then Send.

Glue only: previews are planned in translation/plans.py and runs are sent and recorded in translation/runs.py; this
module keeps the web entry's own checks (preview token, settings fingerprint, explicit action or Send approval)."""
import time

from fastapi import APIRouter, HTTPException

from backend.translation import history as translation_history
from backend.translation import jobs as translation_jobs
from backend.translation import plans, runs


def router(ctx):
    api = APIRouter()

    @api.get('/api/papers/{pid}/chats')
    def chats(pid: str):
        return runs.chats(ctx, pid)

    @api.get('/api/papers/{pid}/translations')
    def translations(pid: str):
        p = ctx.paper(pid)
        with ctx.connect() as c:
            return translation_history.history(c, p['id'], p['pages'])

    @api.post('/api/ai/preview')
    def ai_preview(body: dict):
        return plans.assistant_preview(ctx, body)

    @api.post('/api/ai/run')
    async def ai_run(body: dict):
        item = ctx.previews.get(body.get('token', ''))
        if not item or item.get('engine') != 'ai' or item['expires'] < time.time():
            raise HTTPException(400, '请求预览已过期，请重新生成')
        plans.require_current_settings(ctx, item, body.get('token'))
        selected_action = plans.validate_task_execution(item, body)
        if item['remote'] and not selected_action and body.get('approval') not in {'Send', 'I approve submission'}:
            raise HTTPException(403, '请查看完整内容后点击 Send，才能发送到远程服务')
        ctx.previews.pop(body['token'], None)
        if 'requests' in item:
            return await runs.run_model_requests(ctx, item, body['token'])
        return await runs.run_model_single(ctx, item, body['token'])

    @api.post('/api/translation/preview')
    def translation_preview(body: dict):
        item, response = plans.translation_plan(ctx, body)
        return response | {'token': plans.remember(ctx, item)}

    @api.post('/api/translation/run')
    async def translation_run(body: dict):
        item = ctx.previews.get(body.get('token', ''))
        if not item or item.get('engine') != 'translation' or item['expires'] < time.time():
            raise HTTPException(400, '翻译请求预览已过期，请重新生成')
        plans.require_current_settings(ctx, item, body.get('token'))
        selected_action = plans.validate_task_execution(item, body)
        if item['remote'] and not selected_action and body.get('approval') not in {'Send', 'I approve submission'}:
            raise HTTPException(403, '请核对待翻译的完整文本后点击 Send')
        ctx.previews.pop(body['token'], None)
        return await runs.run_engine_requests(ctx, item, body['token'])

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
