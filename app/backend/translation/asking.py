"""The run of one ordinary assistant question (PD-AI-001 发送反馈 / 自动 compact / 压缩失败与边界, HOF-20261122-001/003).

A question whose plan fits is sent as one request (service.run_model_single). One planned with compaction
(compaction.py) first sends its summary requests in order, then the final answer request assembled from the summaries.
Every request goes to the selected service only, after the user's send; compaction requests never carry web tools.

Progress and cancel: the web passes a `run_id`; while the run lasts, `progress` reports the phase ('compact' with done
/ total, then 'answer') and whether the final request was sent; `cancel` stops the run at its current await. Nothing
is saved for a cancelled run; a final request already sent may still be processed and billed by the service.

Retries: a provider's clear "too long" rejection (service.context_too_long: the request was refused, not processed) is
followed by at most one compaction re-plan and its requests; any other failure, a
timeout or a lost connection (result unknown) ends the run without resending. The re-plan's window is at most
RETRY_SHRINK of the rejected request's size (its input plus answer reservation): the provider's real window is smaller.

Saved context (HOF-20261122-007, context_memory.py): only when the whole question succeeded, in the transaction that
records the answer, a run that summarized conversation saves its summary as the paper's snapshot (over the version its
preview read, so a newer snapshot is never overwritten), and a run that summarized page segments saves them under the
sections' content key. A failure or cancel saves nothing and leaves the earlier records as they were."""
import asyncio
import re
import time

import httpx

from backend.shared.errors import Conflict, InvalidInput, UpstreamFailed
from backend.translation import assistant, compaction, context_memory, service
from backend.translation.assistant import model_call


RUN_ID = re.compile(r'[A-Za-z0-9_-]{8,64}')


def run_id(value):
    """The web's run id of a question (None when it sent none)."""
    if value is None:
        return None
    if not isinstance(value, str) or not RUN_ID.fullmatch(value):
        raise InvalidInput('提问编号无效')
    return value


class Run:
    """The state a run reports to the web (no question or paper text)."""

    def __init__(self, paper_id, plan):
        self.paper_id, self.phase, self.done = paper_id, 'compact' if plan else 'answer', 0
        self.total = (plan['requests'] - 1) if plan else 0
        self.final_sent, self.retried, self.task, self.started = False, False, None, time.time()
        # Requests this run sent to the service (summaries, finals, the one retry), for the answer's note.
        self.sent = self.last_size = 0
        # Summary requests among them (the answer's details line).
        self.summaries = 0

    def view(self):
        return {'paper_id': self.paper_id, 'phase': self.phase, 'done': self.done, 'total': self.total,
                'final_sent': self.final_sent, 'retried': self.retried}


def progress(ctx, run_id):
    run = ctx.ai_runs.get(run_id)
    return run.view() if run else None


def cancel(ctx, run_id):
    """Cancel a running question; False when it is not running (finished already or unknown)."""
    run = ctx.ai_runs.get(run_id)
    if not run or not run.task or run.task.done():
        return None
    run.task.cancel()
    return run.view()


async def run_question(ctx, item, token, run_id=None):
    """Run a reviewed ordinary question (with `run_id`: reported and cancellable) and return the saved answer."""
    run = Run(item['pid'], item.get('compaction'))
    if not run_id:
        return await answer_question(ctx, item, token, run)
    if run_id in ctx.ai_runs:
        raise InvalidInput('这个问题已在发送中')
    run.task = asyncio.ensure_future(answer_question(ctx, item, token, run))
    ctx.ai_runs[run_id] = run
    try:
        return await run.task
    except asyncio.CancelledError:
        if run.final_sent:
            raise Conflict('已取消等待：问题已发给模型，服务可能仍会处理并计费；回答不会保存，未自动重发。')
        raise Conflict('已取消：最终问题没有发送，没有保存回答%s。' % ('；已发出的整理请求可能已计费' if run.sent else ''))
    finally:
        ctx.ai_runs.pop(run_id, None)


async def answer_question(ctx, item, token, run):
    """One question: as planned, then at most one compaction re-plan after a clear "too long" rejection."""
    material, plan = item.get('material'), item.get('compaction')
    if material is None:
        return await service.run_model_single(ctx, item, token)
    while True:
        try:
            if plan is None:
                run.phase, run.final_sent = 'answer', True
                run.sent += 1
                run.last_size = (item.get('budget') or {}).get('input_tokens', 0) + material['reserve']
                return await service.run_model_single(ctx, item, token, retry_too_long=True)
            return await run_plan(ctx, item, plan, run)
        except service.ContextTooLong as e:
            if run.retried:
                raise UpstreamFailed('模型服务仍报告内容超过窗口（已自动压缩重试一次）%s；未再重发，请选择章节或页码范围后发送。' % (
                    '：' + e.detail if e.detail else ''))
            # The rejected request bounds the real window: re-plan within RETRY_SHRINK of it (or of the plan's window).
            window = int(min(plan['window'] if plan else material['window'], run.last_size) * compaction.RETRY_SHRINK)
            try:
                plan = compaction.plan(material, window)
            except InvalidInput as reason:
                raise UpstreamFailed(e.failure.message + ' 无法自动压缩重试：' + reason.message)
            run.retried, run.phase, run.done, run.total, run.final_sent = True, 'compact', 0, plan['requests'] - 1, False


async def _summarize(s, m, step, plan):
    """One summary request of a plan: (text, truncated). Never with web tools; its wait follows its own input."""
    tokens = compaction.request_tokens(compaction.COMPACT_SYSTEM, step['text'], m['scale'])
    payload, endpoint, transport = model_call(s, m['native'], compaction.COMPACT_SYSTEM, step['text'], step['max_tokens'],
                                              plan['window'], tokens + step['max_tokens'])
    unit = {'kind': 'model_single', 'request': payload, 'endpoint': endpoint, 'transport': transport}
    timeout = service.local_model_timeout(tokens) if transport == 'ollama' else service.remote_model_timeout(tokens)
    async with service.provider_client('model_single', timeout=timeout) as client:
        return await service.send_unit(client, s, unit)


async def run_plan(ctx, item, plan, run):
    """Send a plan's summary requests in order, then the final answer request; record the answer with its note."""
    s, m = item['settings'], item['material']
    steps = plan['history_steps'] + plan['segments']
    summaries, truncated = [], []
    run.summaries = 0
    for index, step in enumerate(steps):
        run.phase, run.done = 'compact', index
        where = '整理上下文的第 %d/%d 次请求（%s）' % (index + 1, len(steps), step['label'])
        run.sent += 1
        run.summaries += 1
        run.last_size = compaction.request_tokens(compaction.COMPACT_SYSTEM, step['text'], m['scale']) + step['max_tokens']
        try:
            text, cut = await _summarize(s, m, step, plan)
        except httpx.HTTPStatusError as e:
            if service.context_too_long(e):
                raise service.ContextTooLong(service.assistant_failure(e, s), service.upstream_detail(e.response, s))
            raise UpstreamFailed(where + '失败：' + service.assistant_failure(e, s).message)
        except httpx.RequestError as e:
            # The request's own service and the real category (service.request_failure, PD-NET-003).
            raise UpstreamFailed(where + '失败：' + service.request_failure(s, e).message + '最终问题没有发送。')
        except service.ModelRefused as e:
            raise UpstreamFailed(where + '：' + service.refusal_message(e))
        except service.ModelOutputExhausted:
            raise UpstreamFailed(where + '：' + service.OUTPUT_EXHAUSTED + '最终问题没有发送。')
        except (ValueError, KeyError, IndexError, TypeError):
            raise UpstreamFailed(where + '返回为空或格式不符；最终问题没有发送。')
        summaries.append(text)
        if cut:
            truncated.append(step['label'])
    run.done = len(steps)
    history_summaries = summaries[:len(plan['history_steps'])]
    segment_summaries = summaries[len(plan['history_steps']):]
    if plan['cached']:
        # Saved summaries of exactly these sections (context_memory.paper_key); a cut one keeps its warning.
        segment_summaries = [segment['text'] for segment in plan['cached']]
        truncated += [segment['label'] for segment in plan['cached'] if segment.get('truncated')]
    system, user = compaction.final_request(m, plan, history_summaries, segment_summaries)
    needed = compaction.request_tokens(system, user, m['scale'])
    if needed + m['reserve'] > plan['window']:
        raise UpstreamFailed('压缩后的内容仍超出模型窗口（估算 %d + 回答预留 %d > %d token）；没有发送最终问题，可重试或选择章节、页码范围。' % (
            needed, m['reserve'], plan['window']))
    payload, endpoint, transport = model_call(s, m['native'], system, user, m['reserve'], m['window'], needed + m['reserve'], web=m['web'])
    unit = {'kind': 'model_single', 'request': payload, 'endpoint': endpoint, 'transport': transport}
    run.phase, run.final_sent = 'answer', True
    run.sent += 1
    run.last_size = needed + m['reserve']
    content, cut, usage, paused = await service.send_answer(s, unit, m['web'], service.answer_timeout(item, needed),
                                                             retry_too_long=True)
    model, scope = item['answer_parts']
    requests = run.sent
    unverifiable = compaction.unverifiable_pages(content, segment_summaries, m['total']) if plan['kind'] == 'paper' else []
    snapshot = m.get('snapshot') or {}
    note = compaction.note(plan, model, requests, run.retried, unverifiable, truncated, run.summaries,
                           snapshot if plan['prefix_used'] else None, (m.get('paper_cache') or {}).get('model', ''))
    footer = assistant.ANSWER_FOOTER + '%s · %s' % (model, compaction.scope_label(scope, plan, bool(truncated)))
    content = service.answer_content(content, cut, usage, paused, footer, note)
    with ctx.connect() as c:
        save_context(c, item, plan, history_summaries, segment_summaries, truncated, model)
        service.record_chat(c, item['pid'], item['question'], content, service.chat_kind(item.get('mode')))
    return {'content': content, 'partial': bool(cut or paused), 'completed': 0 if cut or paused else 1, 'total': 1,
            'mode': item.get('mode'), 'batch': None, 'paper_id': item['pid'], 'source_pages': item['pages'],
            'compaction': {'kind': plan['kind'], 'requests': requests, 'retried': run.retried, 'unverifiable_pages': unverifiable}}


def save_context(c, item, plan, history_summaries, segment_summaries, truncated, model):
    """Inside the transaction recording the answer: the new conversation snapshot and the new page-segment summaries
    of this run (context_memory.py). Returns {'snapshot': saved?, 'paper': saved?}."""
    m, pid = item['material'], item['pid']
    saved = {'snapshot': False, 'paper': False}
    if plan['history_steps'] and m.get('snapshot_allowed'):
        history = m['history']
        summarized = history[:len(history) - plan['keep']]
        snapshot = m.get('snapshot') or {}
        covered = (list(snapshot.get('covered') or []) if plan['prefix_used'] else []) + [t['id'] for t in summarized]
        boundary = summarized[-1]['created'] if summarized else snapshot.get('boundary')
        if covered and boundary is not None:
            saved['snapshot'] = context_memory.save_snapshot(c, pid, snapshot.get('version'), '\n\n'.join(t.strip() for t in history_summaries),
                                                             covered, boundary, model)
    if plan['segments'] and m.get('paper_key'):
        cut = set(truncated)
        context_memory.save_paper_summary(c, pid, m['paper_key'], m.get('pdf_sha256'), [
            {'label': s['label'], 'pages': s['pages'], 'text': text, 'truncated': s['label'] in cut}
            for s, text in zip(plan['segments'], segment_summaries)], model)
        saved['paper'] = True
    return saved
