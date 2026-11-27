"""Durable, foreground-authorized web translations.

One POST consumes one capability and sends at most one frozen unit. The next
capability exists only in that POST's response, never in GET/history/backup. Thus
an absent/refreshed reader cannot dispatch more work, including between requests.
In-flight disconnects invalidate the generation; an uncertain outcome is never
silently sent again. Local Ollama workers deliberately retain their own lifetime.
"""
import asyncio
import hashlib
import json
import secrets
import time
import threading
import uuid
from urllib.parse import urlsplit

from backend.shared.errors import Conflict, NotFound, PreconditionFailed
from backend.translation import execution, plans, service, chat_records
from backend.translation.transports import model_translation_target


class Requests:
    """Provider requests belonging to one AppContext; deletion waits outside its DB lock."""
    def __init__(self):
        self.lock = threading.RLock()
        self.active = {}

    def enter(self, tid, request):
        handle = {'request': request, 'loop': asyncio.get_running_loop(), 'settled': threading.Event(), 'cancelled': threading.Event()}
        with self.lock:
            self.active[(tid, id(request))] = handle
        return handle

    def leave(self, tid, handle):
        with self.lock:
            key = (tid, id(handle['request']))
            if self.active.get(key) is handle:
                self.active.pop(key, None)
            handle['settled'].set()


def cancel_paper(ctx, pid, timeout=5):
    """Revoke future dispatch, abort the local HTTP client, and wait before a paper is deleted.

    A provider can still have received its request. An uncooperative in-flight
    client blocks deletion instead of allowing a late write against a removed PDF.
    """
    with ctx.lock, ctx.connect() as c:
        tids = [r['id'] for r in c.execute('SELECT id FROM remote_translation_tasks WHERE paper_id=?', (pid,))]
        for tid in tids:
            stop(ctx, tid, cancel=True)
        with ctx.remote_translation_requests.lock:
            handles = [handle for (tid, _), handle in ctx.remote_translation_requests.active.items() if tid in tids]
            for handle in handles:
                handle['cancelled'].set()
                try:
                    handle['loop'].call_soon_threadsafe(handle['request'].cancel)
                except RuntimeError:
                    pass  # Its loop already ended; the finally block owns its settled event.
    deadline = time.monotonic() + timeout
    for handle in handles:
        if not handle['settled'].wait(max(0, deadline - time.monotonic())):
            raise Conflict('远程翻译仍在结束当前请求，文献尚未删除；请稍后重试。')


def migrate(c):
    c.executescript('''
      CREATE TABLE IF NOT EXISTS remote_translation_tasks(
        id TEXT PRIMARY KEY, paper_id TEXT NOT NULL, batch TEXT NOT NULL, status TEXT NOT NULL,
        plan_json TEXT NOT NULL, config_json TEXT NOT NULL, settings_fingerprint TEXT NOT NULL,
        pdf_sha256 TEXT, generation INTEGER NOT NULL DEFAULT 1,
        dispatch_hash TEXT NOT NULL DEFAULT '', created REAL NOT NULL, updated REAL NOT NULL,
        error TEXT NOT NULL DEFAULT '', recorded_generation INTEGER NOT NULL DEFAULT 0,
        FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE);
      CREATE TABLE IF NOT EXISTS remote_translation_units(
        id TEXT PRIMARY KEY, task_id TEXT NOT NULL, paper_id TEXT NOT NULL,
        seq INTEGER NOT NULL, page INTEGER NOT NULL, kind TEXT NOT NULL,
        original TEXT NOT NULL, request_json TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending', generation INTEGER NOT NULL DEFAULT 0,
        result_id TEXT, error TEXT NOT NULL DEFAULT '', error_code TEXT NOT NULL DEFAULT '', attempts_json TEXT NOT NULL DEFAULT '[]',
        UNIQUE(task_id,seq),
        FOREIGN KEY(task_id) REFERENCES remote_translation_tasks(id) ON DELETE CASCADE,
        FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE);
    ''')
    # Every startup revokes approval, even if the reader disappeared between POSTs.
    for unit in c.execute("SELECT id FROM remote_translation_units WHERE status='running'").fetchall():
        _finish_attempt(c, unit['id'], 'restarted_unknown')
    c.execute("UPDATE remote_translation_units SET status='unknown',error='服务重启，已发送段落的结果未确认；不会自动重发。' WHERE status='running'")
    c.execute("UPDATE remote_translation_tasks SET status=CASE WHEN status IN ('completed','cancelled') THEN status ELSE 'paused' END,dispatch_hash='',generation=generation+1")


def _digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def _row(c, tid):
    row = c.execute('SELECT * FROM remote_translation_tasks WHERE id=?', (tid,)).fetchone()
    if row is None:
        raise NotFound('远程翻译任务不存在')
    return dict(row)


def _units(c, tid):
    return [dict(r) for r in c.execute('SELECT * FROM remote_translation_units WHERE task_id=? ORDER BY seq', (tid,))]


def view(ctx, tid, c=None):
    if c is None:
        with ctx.connect() as conn:
            return view(ctx, tid, conn)
    task, units = _row(c, tid), _units(c, tid)
    item, config = json.loads(task['plan_json']), json.loads(task['config_json'])
    return {'id': tid, 'paper_id': task['paper_id'], 'execution': 'remote',
            'status': task['status'], 'generation': task['generation'], 'created': task['created'],
            'error': task['error'], 'batch': task['batch'], 'mode': item['mode'],
            'model': config.get('model', '') if item['engine'] == 'ai' else config.get('translation_provider', ''),
            'endpoint': config.get('base_url' if item['engine'] == 'ai' else 'translation_url', ''),
            'target': config.get('translation_target', ''), 'source_pages': [{'page': p, 'has_text': p not in (item.get('skipped_pages') or [])} for p in item['pages']],
            'total': len(units), 'completed': sum(u['status'] == 'completed' for u in units),
            'characters': sum(len(u['original']) for u in units),
            'current_page': next((u['page'] for u in units if u['status'] == 'running'), None),
            'retryable': any(u['status'] in {'pending', 'error'} for u in units),
            'unknown_units': [u['seq'] for u in units if u['status'] == 'unknown'],
            'units': [{k: u[k] for k in ('id', 'seq', 'page', 'status', 'result_id', 'error')} for u in units]}


def paper_tasks(ctx, pid):
    ctx.paper(pid)
    with ctx.connect() as c:
        result = []
        # Inline lookups/selections share the executor but have their own explicit
        # actions. They belong in result history, not the document Send/retry UI.
        for row in c.execute('SELECT id,plan_json FROM remote_translation_tasks WHERE paper_id=? ORDER BY created DESC', (pid,)):
            if json.loads(row['plan_json']).get('mode') in {'translate_page', 'translate_full'}:
                result.append(view(ctx, row['id'], c))
                if len(result) == 20:
                    break
        return result


def _settings(ctx, task):
    if plans.settings_fingerprint(ctx.get_settings()) != task['settings_fingerprint']:
        raise PreconditionFailed('服务设置已变化；请恢复原设置或为新范围重新预览，不能把旧批准用于新服务。')
    if ctx.paper(task['paper_id']).get('sha256') != task['pdf_sha256']:
        raise Conflict('PDF 已替换，旧翻译任务不能向新文件继续发送。')
    config = json.loads(task['config_json'])
    settings, _ = plans.effective_settings(ctx, json.loads(task['plan_json'])['mode'], config['translation_provider'], config['translation_target'])
    settings.update(config)
    return settings


def _authorize(c, tid):
    token = secrets.token_urlsafe(32)
    c.execute("UPDATE remote_translation_tasks SET dispatch_hash=?,status='paused',error='',updated=? WHERE id=?", (_digest(token), time.time(), tid))
    return token


def _finish_attempt(c, unit_id, outcome):
    row = c.execute('SELECT attempts_json FROM remote_translation_units WHERE id=?', (unit_id,)).fetchone()
    attempts = json.loads(row['attempts_json']) if row else []
    if attempts and 'outcome' not in attempts[-1]:
        attempts[-1].update(outcome=outcome, ended=time.time())
        c.execute('UPDATE remote_translation_units SET attempts_json=? WHERE id=?', (json.dumps(attempts), unit_id))


def start(ctx, item, batch):
    """Called only after the adapter consumed the reviewed Send token."""
    if item.get('retry_task'):
        return _retry_start(ctx, item)
    with ctx.lock, ctx.connect() as c:
        token = create(c, item, batch, ctx.paper(item['pid']).get('sha256'))
        return _response(ctx, batch, c, token)


def create(c, item, batch, pdf_sha256, units=None, result_batch=None):
    """Domain creation shared by web approval and delegated MCP authority; never sends."""
    units = service.plan_units(item) if units is None else units
    settings = item['settings']
    config = {k: settings[k] for k in ('translation_provider', 'translation_target', 'translation_url', 'provider', 'base_url', 'model') if k in settings}
    frozen = {k: v for k, v in item.items() if k not in {'settings', 'expires', 'settings_fingerprint', 'requests', 'chunks', 'payload'}}
    now = time.time()
    c.execute('INSERT INTO remote_translation_tasks(id,paper_id,batch,status,plan_json,config_json,settings_fingerprint,pdf_sha256,created,updated) VALUES(?,?,?,?,?,?,?,?,?,?)',
              (batch, item['pid'], result_batch or batch, 'paused', json.dumps(frozen, ensure_ascii=False), json.dumps(config), item['settings_fingerprint'], pdf_sha256, now, now))
    for seq, unit in enumerate(units, 1):
        state = {'succeeded': 'completed', 'reused': 'completed', 'failed': 'error', 'not_started': 'pending'}.get(unit.get('status'), unit.get('status', 'pending'))
        c.execute('INSERT INTO remote_translation_units(id,task_id,paper_id,seq,page,kind,original,request_json,status,result_id) VALUES(?,?,?,?,?,?,?,?,?,?)',
                  (unit.get('id') or uuid.uuid4().hex, batch, item['pid'], seq, unit['page'], unit['kind'], unit['original'], json.dumps(unit['request'], ensure_ascii=False), state, unit.get('result_id')))
    return _authorize(c, batch)


def units(c, tid):
    """Adapter projection of the one domain unit queue, including frozen requests for explicit retries."""
    return [u | {'request': json.loads(u['request_json'])} for u in _units(c, tid)]


def result_batch(c, tid):
    return _row(c, tid)['batch']


def frozen_plan(c, tid):
    return json.loads(_row(c, tid)['plan_json'])


def retry_authority(c, tid, fingerprint=None):
    task = _row(c, tid)
    if task['status'] == 'running':
        raise Conflict('当前翻译仍在执行。')
    if fingerprint:
        c.execute('UPDATE remote_translation_tasks SET settings_fingerprint=? WHERE id=?', (fingerprint, tid))
    c.execute('UPDATE remote_translation_tasks SET generation=generation+1 WHERE id=?', (tid,))
    return _authorize(c, tid)


async def drive(ctx, tid, token, *, stopped, progress=None, send=None, disconnected=None):
    """Delegated background policy; permissions/cancellation supplied by its adapter.

    The same step claim/transport/commit fence as a foreground web request is used.
    No human Send is added to an already delegated MCP operation.
    """
    result = None
    while token:
        if stopped():
            return stop(ctx, tid, cancel=True)
        async def lost():
            return bool(stopped()) or bool(disconnected and await disconnected())
        if await lost():
            return stop(ctx, tid)
        result = await step(ctx, tid, token, lost, send, authorized=lambda: not stopped())
        if stopped():
            result = stop(ctx, tid, cancel=True)
        if progress:
            progress(result)
        token = result.pop('dispatch_token', None)
    audit(ctx, tid)
    return result or view(ctx, tid)


async def run_inline(ctx, item, batch, disconnected=None):
    """Direct lookup/selection execution uses the same durable queue and unit loop."""
    initial = start(ctx, item, batch)
    result = await drive(ctx, batch, initial['dispatch_token'], stopped=lambda: False, disconnected=disconnected)
    with ctx.connect() as c:
        sections = []
        frozen = frozen_plan(c, batch)
        for unit in _units(c, batch):
            row = c.execute('SELECT translated FROM translations WHERE id=?', (unit['result_id'],)).fetchone() if unit['result_id'] else None
            if row:
                sections.append(service.result_section(frozen, unit, row['translated']))
    result['content'] = service.run_summary(sections, result['total'], result.get('error', ''))
    if not sections and result.get('error'):
        from backend.shared.errors import UpstreamFailed
        raise UpstreamFailed(result['error'])
    return result


def audit(ctx, tid):
    """One translation audit pair per authorized attempt, never a second UI result."""
    with ctx.lock, ctx.connect() as c:
        task = _row(c, tid)
        if task['recorded_generation'] == task['generation']:
            return
        item = json.loads(task['plan_json'])
        units = _units(c, tid)
        sections = []
        for unit in units:
            row = c.execute('SELECT translated FROM translations WHERE id=?', (unit['result_id'],)).fetchone() if unit['result_id'] else None
            if row:
                sections.append(service.result_section(item, unit, row['translated']))
        if sections:
            config = json.loads(task['config_json'])
            chat_records.record_chat(c, task['paper_id'], service.chat_question(item, config),
                                     service.run_summary(sections, len(units), task['error'] if len(sections) < len(units) else ''), service.chat_kind(item['mode']))
        c.execute('UPDATE remote_translation_tasks SET recorded_generation=generation WHERE id=?', (tid,))


def import_legacy(c, task_id, plan, old_units, *, batch):
    """One-time MCP queue conversion, preserving result IDs and uncertain outcomes.

    Old task approval is intentionally not usable. No provider configuration keys
    are imported; an explicit delegated retry checks the original service identity.
    """
    if c.execute('SELECT 1 FROM remote_translation_tasks WHERE id=?', (task_id,)).fetchone():
        return
    # The current PDF is not evidence of the PDF of an old unbound task.
    pdf_sha256 = plan.get('pdf_sha256')
    if not pdf_sha256:
        known = {r['anchor_sha'] for r in c.execute('SELECT anchor_sha FROM translations WHERE paper_id=? AND batch=?', (plan['pid'], batch)) if r['anchor_sha']}
        pdf_sha256 = next(iter(known)) if len(known) == 1 else None
    identity = plan.get('identity') or {}
    settings = {'translation_provider': plan.get('service_id', 'model'), 'translation_target': identity.get('target', 'zh')}
    settings.update({'provider': identity.get('provider', ''), 'base_url': identity.get('endpoint', ''), 'model': identity.get('model', '')} if plan['engine'] == 'ai' else {'translation_url': identity.get('endpoint', '')})
    mapped = []
    for unit in old_units:
        unit = dict(unit)
        unit['request'] = json.loads(unit['request_json'])
        if unit['status'] == 'running':
            unit['status'] = 'unknown'
        mapped.append(unit)
    create(c, plan | {'settings': settings, 'settings_fingerprint': ''}, task_id, pdf_sha256, mapped, result_batch=batch)
    c.execute("UPDATE remote_translation_tasks SET status='paused',dispatch_hash='',generation=generation+1 WHERE id=?", (task_id,))


def _response(ctx, tid, c, token=None):
    result = view(ctx, tid, c)
    result.update({'task_id': tid, 'partial': result['completed'] < result['total'], 'paper_id': result['paper_id'], 'source_pages': [p['page'] for p in result['source_pages']]})
    if token:
        result['dispatch_token'] = token
    if result['status'] in {'completed', 'cancelled'} or result.get('error'):
        sections = []
        item = frozen_plan(c, tid)
        for unit in _units(c, tid):
            row = c.execute('SELECT translated FROM translations WHERE id=?', (unit['result_id'],)).fetchone() if unit['result_id'] else None
            if row:
                sections.append(service.result_section(item, unit, row['translated']))
        result['content'] = service.run_summary(sections, result['total'], result['error'])
    return result


def stop(ctx, tid, *, cancel=False, expected_generation=None):
    with ctx.lock, ctx.connect() as c:
        task = _row(c, tid)
        if expected_generation is not None and expected_generation != task['generation']:
            return _response(ctx, tid, c)
        if task['status'] in {'completed', 'cancelled'}:
            return _response(ctx, tid, c)
        for unit in c.execute("SELECT id FROM remote_translation_units WHERE task_id=? AND status='running'", (tid,)).fetchall():
            _finish_attempt(c, unit['id'], 'cancelled_unknown' if cancel else 'disconnected_unknown')
        c.execute("UPDATE remote_translation_units SET status='unknown',error='当前段已发出，结果未确认；不会自动重发。' WHERE task_id=? AND status='running'", (tid,))
        c.execute('UPDATE remote_translation_tasks SET status=?,generation=generation+1,dispatch_hash=\'\',updated=?,error=? WHERE id=?',
                  ('cancelled' if cancel else 'paused', time.time(), '已取消；已完成译文保留。' if cancel else '前台已停止，后续段落未发送；继续前需重新预览。', tid))
        return _response(ctx, tid, c)


async def step(ctx, tid, token, disconnected=None, send=None, authorized=None):
    holder = []
    try:
        return await _step(ctx, tid, token, disconnected, send, authorized, holder)
    finally:
        if holder:
            ctx.remote_translation_requests.leave(tid, holder[0])


async def _step(ctx, tid, token, disconnected, send, authorized, holder):
    """Claim/send/commit exactly one unit. GET and restart have no dispatch path."""
    with ctx.lock, ctx.connect() as c:
        task = _row(c, tid)
        if task['status'] != 'paused' or not task['dispatch_hash'] or not secrets.compare_digest(task['dispatch_hash'], _digest(str(token))):
            raise Conflict('翻译批准已失效或已使用；请重新预览未完成段落。')
        if authorized and not authorized():
            raise PreconditionFailed('翻译委托权限已撤回。')
        settings = _settings(ctx, task)
        row = c.execute("SELECT * FROM remote_translation_units WHERE task_id=? AND status IN ('pending','error') ORDER BY seq LIMIT 1", (tid,)).fetchone()
        if row is None:
            raise Conflict('没有可直接发送的缺译段；结果未知的段落不会自动重发。')
        unit = dict(row)
        unit['request'] = json.loads(unit['request_json'])
        attempts = json.loads(unit['attempts_json']) + [{'generation': task['generation'], 'started': time.time()}]
        c.execute("UPDATE remote_translation_tasks SET status='running',dispatch_hash='',updated=? WHERE id=?", (time.time(), tid))
        c.execute("UPDATE remote_translation_units SET status='running',generation=?,error='',attempts_json=? WHERE id=?", (task['generation'], json.dumps(attempts), unit['id']))
        request = asyncio.create_task((send or execution.send)(settings, unit))
        holder.append(ctx.remote_translation_requests.enter(tid, request))
    try:
        while not request.done():
            if disconnected and await disconnected():
                stop(ctx, tid, expected_generation=task['generation'])
                request.cancel()
                await asyncio.gather(request, return_exceptions=True)
                with ctx.connect() as c:
                    return _response(ctx, tid, c)
            await asyncio.wait({request}, timeout=.05)
        content, truncated = await request
        if disconnected and await disconnected():
            return stop(ctx, tid, expected_generation=task['generation'])
        if truncated:
            raise execution.Truncated('模型输出被截断')
        if not isinstance(content, str) or not content.strip():
            raise ValueError('译文为空，本段未计为完成。')
        error, unknown = None, False
    except asyncio.CancelledError:
        deleting = holder[0]['cancelled'].is_set()
        result = stop(ctx, tid, cancel=deleting, expected_generation=task['generation'])
        request.cancel()
        await asyncio.gather(request, return_exceptions=True)
        if deleting:
            return result
        raise
    except Exception as exc:
        content = None
        code, error, unknown = execution.failure(exc, settings, unit['kind'], mode=json.loads(task['plan_json']).get('mode'))

    with ctx.lock, ctx.connect() as c:
        latest = _row(c, tid)
        current = lambda: (not authorized or authorized()) and latest['status'] == 'running' and latest['generation'] == task['generation'] and c.execute("SELECT 1 FROM remote_translation_units WHERE id=? AND status='running' AND generation=?", (unit['id'], task['generation'])).fetchone() is not None
        if not current():
            if latest['status'] == 'running' and authorized and not authorized():
                # Adapter permission revoked while the unit was in flight.
                return stop(ctx, tid, cancel=True, expected_generation=task['generation'])
            return _response(ctx, tid, c)
        if error:
            if json.loads(task['plan_json']).get('mode') in {'translate_page', 'translate_full'}:
                error = '第 %d 页（请求 %d / %d）%s' % (unit['page'], unit['seq'], len(_units(c, tid)), error)
            _finish_attempt(c, unit['id'], 'unknown' if unknown else 'error')
            c.execute('UPDATE remote_translation_units SET status=?,error=?,error_code=? WHERE id=?', ('unknown' if unknown else 'error', error, code, unit['id']))
            c.execute("UPDATE remote_translation_tasks SET status='paused',error=?,updated=? WHERE id=?", (error, time.time(), tid))
            return _response(ctx, tid, c)
        item = json.loads(task['plan_json'])
        if not execution.commit(c, item, settings, task['batch'], unit, content, unit['id'], current=current):
            return _response(ctx, tid, c)
        _finish_attempt(c, unit['id'], 'completed')
        c.execute("UPDATE remote_translation_units SET status='completed',result_id=id,error='' WHERE id=?", (unit['id'],))
        units = _units(c, tid)
        count = sum(u['status'] == 'completed' for u in units)
        service.record_coverage(c, task['paper_id'], task['batch'], count, len(units))
        if count == len(units):
            c.execute("UPDATE remote_translation_tasks SET status='completed',updated=? WHERE id=?", (time.time(), tid))
            return _response(ctx, tid, c)
        next_token = _authorize(c, tid) if any(u['status'] in {'pending', 'error'} for u in units) else None
        if not next_token:
            c.execute("UPDATE remote_translation_tasks SET status='paused' WHERE id=?", (tid,))
        return _response(ctx, tid, c, next_token)


def retry_preview(ctx, tid):
    with ctx.lock, ctx.connect() as c:
        task = _row(c, tid)
        if task['status'] == 'running':
            raise Conflict('当前段仍在执行，请先取消或等待结束。')
        settings = _settings(ctx, task)
        missing = [u for u in _units(c, tid) if u['status'] in {'pending', 'error'}]
        if not missing:
            raise Conflict('没有可重试的缺译段；结果未知的在途段落必须先核实，不能盲目重发。')
        item = json.loads(task['plan_json'])
        item.update(settings=settings, expires=time.time() + 900, settings_fingerprint=task['settings_fingerprint'], retry_task=tid, retry_generation=task['generation'], retry_units=[u['id'] for u in missing])
        config = json.loads(task['config_json'])
        endpoint = config.get('base_url' if item['engine'] == 'ai' else 'translation_url')
        _, target_label = model_translation_target(config)
        sections = []
        for unit in missing:
            text = unit['original']
            if item['engine'] == 'ai':
                request = json.loads(unit['request_json'])
                def content(value):
                    return value if isinstance(value, str) else '\n'.join(block['text'] for block in value if isinstance(block, dict) and isinstance(block.get('text'), str)) if isinstance(value, list) else ''
                # Show all frozen instructions and actual input text, without
                # making HTTP/JSON implementation details the default reading UI.
                text = '\n\n'.join(value for value in [content(request.get('system')), *[content(message.get('content')) for message in request.get('messages', [])]] if value)
            sections.append({'label': '第 %d 页 · 段 %d（仅此缺译段）' % (unit['page'], unit['seq']), 'text': text, 'images': []})
        response = {'engine': item['engine'], 'mode': item['mode'], 'remote': True, 'pages': sorted({u['page'] for u in missing}),
                    'endpoint': endpoint,
                    'characters': sum(len(u['original']) for u in missing),
                    'review': {'complete': True, 'kind': item['mode'], 'service': service.ENGINES.get(config.get('translation_provider'), {}).get('name', config.get('translation_provider')),
                               'host': urlsplit(endpoint or '').hostname, 'target': target_label, 'target_code': config.get('translation_target'), 'requests': len(missing),
                               'sections': sections}}
        if item['engine'] == 'ai':
            response['review']['model'] = config.get('model')
        return response | {'token': plans.remember(ctx, item)}


def _retry_start(ctx, item):
    tid = item['retry_task']
    with ctx.lock, ctx.connect() as c:
        task = _row(c, tid)
        _settings(ctx, task)
        missing = [u['id'] for u in _units(c, tid) if u['status'] in {'pending', 'error'}]
        if task['status'] == 'running' or task['generation'] != item['retry_generation'] or missing != item['retry_units']:
            raise Conflict('任务已变化，请重新预览当前缺译段。')
        c.execute('UPDATE remote_translation_tasks SET generation=generation+1 WHERE id=?', (tid,))
        return _response(ctx, tid, c, _authorize(c, tid))
