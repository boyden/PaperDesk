"""MCP translation tasks (PD-MCP-008; PD-MCP-009 as corrected on 2026-11-19).

prepare_translation builds the web's own reviewed snapshot (translation.plans.translation_plan: the same text
cleaning, chunking, limits and service choice) and returns the actual service and the complete text that would be
sent. It calls no provider. execute_translation runs that snapshot as a background task with one unit per provider
request, sent through the web's own unit sender and saved through the web's own history path (translation.service), so
the results show up in the paper's translation history like any web translation. The user asked the AI to translate and allowed this
connection to start translation tasks in settings, so local and remote services run directly: no PaperDesk preview,
Send click or open reader page. retry_translation re-runs an ended task with the same snapshot.

Unit states: pending -> running -> succeeded | failed | unknown, plus reused (succeeded in the retried task, not sent
again) and not_started (stopped before it ran). A unit whose service may have received the request without PaperDesk
getting a usable answer (read timeout, dropped connection, interrupted process) is unknown and is never re-sent
automatically; its task then ends execution_unknown. Each result row is saved in the same transaction as its unit
state, so a saved result is never reported as unknown and an unknown unit has no saved result.
"""
import asyncio
import hashlib
import json
import re
import secrets
import threading
import time
import uuid
from urllib.parse import urlparse

import httpx

from backend.library import records as library_records
from backend.translation import plans
from backend.translation import service as translation_service
from backend.integrations.mcp.reads import ReadError
from backend.shared.errors import DomainError
from backend.integrations.mcp.tasks import ACTIVE, RETENTION_SECONDS, _invalid, translation_allowed
from backend.translation.transports import DICTIONARY_PROVIDERS, ENGINES, local_ollama, service_availability

MODES = ('dictionary', 'translate_selection', 'translate_page', 'translate_full')
SCOPES = ('failed_units', 'whole_request')
SNAPSHOT_MAXIMUM = 200
TARGET = re.compile(r'[A-Za-z-]{2,12}')
DICTIONARY_CHARS, DICTIONARY_WORDS = 200, 8
DONE = ('succeeded', 'reused')
# What a task keeps of its snapshot (no settings or credentials): enough to save results and retry the same request.
PLAN_KEYS = ('pid', 'engine', 'mode', 'question', 'source_quote', 'source_page', 'source_segments', 'pages', 'skipped_pages', 'remote')
REASONS = {'AUTH_FAILED': '服务拒绝了凭据。', 'RATE_LIMITED': '服务限流（HTTP 429）。', 'QUOTA_EXHAUSTED': '服务账户余额或额度不足。', 'PROVIDER_ERROR': '服务返回错误。',
           'PROVIDER_UNREACHABLE': '无法连接服务。', 'TIMEOUT': '服务响应超时，是否已处理未知。', 'CONNECTION_LOST': '连接中断，是否已处理未知。',
           'INVALID_RESPONSE': '服务返回为空或格式不兼容。', 'TRUNCATED': '模型输出达到长度限制。', 'CANCELLED': '任务已取消。'}
TASK_TABLE = '''CREATE TABLE IF NOT EXISTS mcp_translation_tasks(operation_id TEXT PRIMARY KEY, connection_id TEXT NOT NULL,
    paper_id TEXT NOT NULL REFERENCES papers(id) ON DELETE CASCADE, batch TEXT NOT NULL, plan_json TEXT NOT NULL, retry_of TEXT, retried_by TEXT)'''
UNIT_TABLE = '''CREATE TABLE IF NOT EXISTS mcp_translation_units(operation_id TEXT NOT NULL, seq INTEGER NOT NULL,
    paper_id TEXT NOT NULL REFERENCES papers(id) ON DELETE CASCADE, kind TEXT NOT NULL, page INTEGER NOT NULL, original TEXT NOT NULL,
    request_json TEXT NOT NULL, status TEXT NOT NULL, result_id TEXT, error_json TEXT, PRIMARY KEY(operation_id, seq))'''


def migrate(c):
    """New tables only. Unit text of operations whose 30-day record expired is removed."""
    c.execute(TASK_TABLE)
    c.execute(UNIT_TABLE)
    expired = "SELECT operation_id FROM mcp_operations WHERE status='expired' OR expires<=?"
    now = time.time()
    c.execute('DELETE FROM mcp_translation_units WHERE operation_id IN (' + expired + ')', (now,))
    c.execute('DELETE FROM mcp_translation_tasks WHERE operation_id IN (' + expired + ')', (now,))


def interrupted(c, operation_id, result):
    """At startup: the unit in flight may have reached its service (unknown); units never started are not_started."""
    c.execute("UPDATE mcp_translation_units SET status='unknown' WHERE operation_id=? AND status='running'", (operation_id,))
    c.execute("UPDATE mcp_translation_units SET status='not_started' WHERE operation_id=? AND status='pending'", (operation_id,))
    result['items'] = _items(c, operation_id)
    return any(item['status'] == 'unknown' for item in result['items'])


def _items(c, operation_id):
    rows = c.execute('SELECT seq,page,status,result_id,error_json,length(original) characters FROM mcp_translation_units WHERE operation_id=? ORDER BY seq', (operation_id,))
    return [{'seq': row['seq'], 'page': row['page'], 'characters': row['characters'], 'status': row['status']}
            | ({'result_id': row['result_id']} if row['result_id'] else {}) | ({'error': json.loads(row['error_json'])} if row['error_json'] else {})
            for row in rows]


def _error(error):
    detail = {'code': error.code, 'message': error.message, 'retryable': error.retryable}
    if error.details is not None:
        detail['details'] = error.details
    return detail


def classify(exc, settings, kind):
    """ReadError and whether the service may have received this unit (unknown) for a failed send. `settings` are the
    task's own and `kind` its unit kind, so an unreachable service is the one this unit was sent to (PD-NET-003)."""
    if isinstance(exc, httpx.HTTPStatusError):
        status = exc.response.status_code
        details = {'http_status': status}
        if status == 402 or status in (400, 403, 429) and translation_service.QUOTA_WORDS.search(
                translation_service.upstream_detail(exc.response, settings).lower()):
            return ReadError('QUOTA_EXHAUSTED', f'The service reports an exhausted balance or quota (HTTP {status}). The user can check the account with the provider.', details=details), False
        if status in (401, 403):
            return ReadError('AUTH_FAILED', f'The service rejected the credentials (HTTP {status}). The user can check the key in PaperDesk settings.', details=details), False
        if status == 429:
            return ReadError('RATE_LIMITED', 'The service is rate limiting (HTTP 429). Retry later with retry_translation.', retryable=True, details=details), False
        return ReadError('PROVIDER_ERROR', f'The service returned HTTP {status}.', retryable=status >= 500, details=details), False
    if isinstance(exc, (httpx.ConnectError, httpx.ConnectTimeout, httpx.PoolTimeout)):
        model = kind != 'engine'
        if model and local_ollama(settings):
            return ReadError('PROVIDER_UNREACHABLE', 'Local Ollama could not be reached; the request was not delivered. The user can start Ollama with the chosen model.', retryable=True), False
        host = urlparse(str(settings.get('base_url' if model else 'translation_url') or '')).hostname or 'the configured address'
        return ReadError('PROVIDER_UNREACHABLE', f'The service at {host} could not be reached; the request was not delivered. The user can check the network and this service\'s settings in PaperDesk.', retryable=True), False
    if isinstance(exc, (httpx.ReadTimeout, httpx.WriteTimeout)):
        return ReadError('TIMEOUT', 'The service did not answer in time. It may still have processed the request, so PaperDesk does not re-send it automatically.'), True
    if isinstance(exc, httpx.RequestError):
        return ReadError('CONNECTION_LOST', 'The connection ended before a complete answer arrived; whether the service processed the request is unknown, so it is not re-sent automatically.'), True
    if isinstance(exc, (KeyError, IndexError, ValueError, TypeError, AttributeError)):
        return ReadError('INVALID_RESPONSE', 'The service answered with an empty or incompatible result; nothing was saved for this unit.', retryable=True), False
    return ReadError('EXECUTION_UNKNOWN', 'This unit stopped unexpectedly after it may have been sent; it is not re-sent automatically.'), True


def identity(engine, s):
    """The service a snapshot is bound to; a retry must find exactly this service in the current settings."""
    if engine == 'ai':
        return {'engine': 'ai', 'provider': s['provider'], 'endpoint': s['base_url'], 'model': s['model'], 'target': s['translation_target']}
    return {'engine': 'translation', 'service': s['translation_provider'], 'endpoint': s['translation_url'], 'target': s['translation_target']}


def public_service(item):
    s = item['settings']
    if item['engine'] == 'ai':
        return {'id': 'model', 'name': ENGINES['model']['name'], 'provider': s['provider'], 'model': s['model'],
                'host': urlparse(s['base_url']).hostname, 'remote': item['remote']}
    provider = s['translation_provider']
    return {'id': provider, 'name': ENGINES[provider]['name'], 'provider': provider, 'model': None,
            'host': urlparse(s['translation_url']).hostname, 'remote': item['remote']}


def target_language(item):
    s = item['settings']
    engine = ENGINES.get(s['translation_provider'], {}) if item['engine'] == 'translation' else {}
    return 'auto' if engine.get('automatic_target') or engine.get('dictionary') else s['translation_target']


class TranslationTasks:
    def __init__(self, tasks, *, plan, settings, current_settings, paper, sources):
        """tasks: mcp_tasks.TaskTools (ledger, task rows, worker pool); plan(body, target) and settings(mode, service,
        target): api.translation.translation_plan / effective_settings of this library; current_settings(): stored
        settings; paper(pid): full paper row; sources(c, pid, refs): segments of MCP source refs (mcp_writes)."""
        self.tasks, self.plan, self.settings, self.current_settings = tasks, plan, settings, current_settings
        self.paper, self.sources = paper, sources
        self.snapshots = {}
        self.mutex = threading.Lock()
        self.transport = None  # httpx transport for isolated tests; None sends through the real network

    def call(self, name, args, connection):
        if name == 'prepare_translation':
            return self._prepare(args, connection)
        if name == 'execute_translation':
            return self._execute(args, connection)
        return self._retry(args, connection)

    # ------------------------------------------------------------------ prepare
    def _prepare(self, a, connection):
        mode, refs, pages = a['mode'], a.get('source_refs'), a.get('page_range')
        if mode not in MODES:
            raise _invalid('mode', 'mode must be dictionary, translate_selection, translate_page or translate_full; ordinary questions are not translations.')
        if mode in ('dictionary', 'translate_selection'):
            if refs is None:
                raise _invalid('source_refs', mode + ' needs source_refs from read_pages, search_text, get_note or get_reader selection.')
            if pages is not None:
                raise _invalid('page_range', mode + ' takes source_refs, not page_range.')
        elif mode == 'translate_page':
            if refs is not None:
                raise _invalid('source_refs', 'translate_page takes page_range, not source_refs.')
            if not isinstance(pages, dict) or set(pages) != {'start', 'end'} or type(pages['start']) is not int or type(pages['end']) is not int:
                raise _invalid('page_range', 'translate_page needs page_range {start, end} (1-based) with start equal to end.')
            if pages['start'] != pages['end']:
                raise _invalid('page_range', 'translate_page translates exactly one page, so start must equal end; translate_full covers the whole paper.')
        elif refs is not None or pages is not None:
            raise _invalid('page_range' if pages is not None else 'source_refs',
                           'translate_full takes no range: PaperDesk expands the whole paper and reports source_pages and skipped_pages.')
        target = a.get('target_language')
        if target is not None and (not isinstance(target, str) or not TARGET.fullmatch(target)):
            raise _invalid('target_language', 'target_language is a language code such as zh, en, ja or zh-Hant.')
        if not isinstance(a['paper_id'], str) or not 1 <= len(a['paper_id']) <= 128:
            raise _invalid('paper_id', 'paper_id must be an ID returned by a PaperDesk read.')
        service = a.get('service')
        choices =DICTIONARY_PROVIDERS if mode == 'dictionary' else tuple(p for p, engine in ENGINES.items() if not engine.get('dictionary'))
        if service is not None and service not in choices:
            raise ReadError('VALIDATION_ERROR', 'Unknown service for this mode; see get_preferences for the choices.', details={'field': 'service', 'choices': list(choices)})
        with self.tasks.connect() as c:
            paper = self.paper(self.tasks.papers(c, [a['paper_id']])[0]['id'])
            body = {'paper_id': paper['id'], 'mode': mode}
            if refs is not None:
                segments = self.sources(c, paper['id'], refs)
        if mode == 'dictionary':
            if len(segments) != 1:
                raise _invalid('source_refs', 'dictionary looks up one word or short phrase: give exactly one source ref ({ref,start,end} picks it).')
            quote = segments[0]['quote'].strip()
            if len(quote) > DICTIONARY_CHARS or len(quote.split()) > DICTIONARY_WORDS:
                raise ReadError('VALIDATION_ERROR', 'dictionary takes a word or short phrase (at most 8 words, 200 characters); use translate_selection for sentences.',
                                details={'field': 'source_refs', 'maximum_words': DICTIONARY_WORDS, 'maximum_chars': DICTIONARY_CHARS})
            body.update(selection=quote, page=segments[0]['page'], segments=segments)
        elif mode == 'translate_selection':
            body.update(selection='\n\n'.join(segment['quote'] for segment in segments), page=segments[0]['page'], segments=segments)
        elif mode == 'translate_page':
            if not 1 <= pages['start'] <= paper['pages']:
                raise ReadError('VALIDATION_ERROR', 'page_range is outside this paper.', details={'field': 'page_range', 'page_count': paper['pages']})
            body['page'] = pages['start']
        stored = self.current_settings()
        body['translation_provider'] = service or (stored.get('dictionary_provider', 'youdao_dict') if mode == 'dictionary' else stored['translation_provider'])
        effective, _ = self.settings(mode, body['translation_provider'], target)
        state = service_availability(effective, effective['translation_provider'], dictionary=mode == 'dictionary')
        if not state['available']:
            raise ReadError('SERVICE_UNAVAILABLE', 'The chosen service cannot be used: ' + state['disabled_reason'] + ' Nothing was prepared; PaperDesk does not switch to another service.',
                            details={'service': body['translation_provider']})
        item, response = self.plan(body, target)
        units = translation_service.plan_units(item)
        token, now = secrets.token_urlsafe(32), time.time()
        with self.mutex:
            for key in [key for key, value in self.snapshots.items() if value['item']['expires'] < now]:
                self.snapshots.pop(key)
            while len(self.snapshots) >= SNAPSHOT_MAXIMUM:
                self.snapshots.pop(next(iter(self.snapshots)))
            self.snapshots[token] = {'connection_id': connection['id'], 'item': item, 'units': units, 'service_id': body['translation_provider'],
                                     'target': target, 'operation_id': None}
        ai = item['engine'] == 'ai'
        data = {'paper_id': paper['id'], 'short_id': paper.get('short_id') or None, 'title': paper['title'], 'mode': mode,
                'snapshot_token': token, 'expires_at': item['expires'], 'executed': False,
                'service': public_service(item), 'target_language': target_language(item),
                'source_pages': item['pages'], 'skipped_pages': item.get('skipped_pages', []), 'characters': response['characters'],
                'requests_total': len(units), 'instructions': units[0]['request']['messages'][0]['content'] if ai else None,
                'requests': [{'index': index + 1, 'page': unit['page'], 'text': unit['request']['messages'][-1]['content'] if ai else unit['original']}
                             for index, unit in enumerate(units)],
                'next': 'Nothing was sent. If the user asked for this translation, call paperdesk_execute_translation with snapshot_token within 15 minutes; '
                        'it sends exactly these requests to the service above' + (' (a remote service receives this text)' if item['remote'] else '') + '.'}
        return {'ok': True, 'status': 'succeeded', 'data': data, 'error': None}

    # ------------------------------------------------------------------ execute and retry
    def _execute(self, a, connection):
        from backend.integrations.mcp.writes import prior_operation, request_identity
        request_id, _, digest = request_identity('execute_translation', a)
        token = a['snapshot_token']
        if not isinstance(token, str) or not 1 <= len(token) <= 128:
            raise _invalid('snapshot_token', 'snapshot_token comes from prepare_translation.')
        with self.tasks.lock:
            c = self.tasks.connect()
            try:
                c.execute('BEGIN IMMEDIATE')
                now = time.time()
                try:
                    prior = prior_operation(c, connection['id'], request_id, 'execute_translation', digest, now)
                except ReadError:
                    c.commit()
                    raise
                if prior:
                    c.commit()
                    return self.tasks.view(prior['operation_id'], replayed=True)
                with self.mutex:
                    snapshot = self.snapshots.get(token)
                if snapshot is None or snapshot['connection_id'] != connection['id'] or snapshot['item']['expires'] < now:
                    raise ReadError('SNAPSHOT_EXPIRED', 'This snapshot_token is unknown, older than 15 minutes or from another connection; nothing was sent. Call prepare_translation again.',
                                    details={'field': 'snapshot_token'})
                if snapshot['operation_id']:
                    raise ReadError('CONFLICT', 'This snapshot was already executed; poll that operation with get_operation. Another translation needs a new prepare_translation.',
                                    details={'reason': 'SNAPSHOT_ALREADY_EXECUTED', 'operation_id': snapshot['operation_id']})
                item = snapshot['item']
                if item['settings_fingerprint'] != plans.settings_fingerprint(self.current_settings()):
                    raise ReadError('CONFLICT', 'PaperDesk service settings changed after prepare_translation; nothing was sent. Prepare again to see the current service and text.',
                                    details={'reason': 'SERVICE_CHANGED'})
                plan = {key: item.get(key) for key in PLAN_KEYS} | {'service': public_service(item), 'identity': identity(item['engine'], item['settings']),
                                                                   'service_id': snapshot['service_id'], 'target': snapshot['target'], 'target_language': target_language(item)}
                batch = uuid.uuid4().hex
                operation = self._create(c, connection, request_id, 'execute_translation', digest, now, plan, snapshot['units'], batch, None)
                c.commit()
                snapshot['operation_id'] = operation
            except BaseException:
                c.rollback()
                raise
            finally:
                c.close()
        self._launch(operation, connection['id'], {'settings': item['settings'], 'plan': plan, 'batch': batch})
        return self.tasks.view(operation, replayed=False)

    def _retry(self, a, connection):
        from backend.integrations.mcp.writes import prior_operation, request_identity
        request_id, _, digest = request_identity('retry_translation', a)
        old, expected, scope = a['operation_id'], a['expected_revision'], a['scope']
        if not isinstance(old, str) or not 1 <= len(old) <= 128:
            raise _invalid('operation_id', 'operation_id comes from execute_translation or retry_translation.')
        if not isinstance(expected, str) or not expected:
            raise _invalid('expected_revision', 'expected_revision is the revision returned by get_operation for that operation.')
        if scope not in SCOPES:
            raise _invalid('scope', 'scope is failed_units or whole_request.')
        with self.tasks.lock:
            c = self.tasks.connect()
            try:
                c.execute('BEGIN IMMEDIATE')
                now = time.time()
                try:
                    prior = prior_operation(c, connection['id'], request_id, 'retry_translation', digest, now)
                except ReadError:
                    c.commit()
                    raise
                if prior:
                    c.commit()
                    return self.tasks.view(prior['operation_id'], replayed=True)
                ledger = c.execute('SELECT * FROM mcp_operations WHERE operation_id=? AND connection_id=?', (old, connection['id'])).fetchone()
                if ledger is None or ledger['tool'] not in ('execute_translation', 'retry_translation'):
                    raise ReadError('NOT_FOUND', 'No translation operation with this ID belongs to this connection.', details={'object': 'operation'})
                task = self.tasks._row(c, old)
                if ledger['status'] == 'expired' or ledger['expires'] <= now or task is None:
                    raise ReadError('OPERATION_EXPIRED', 'This operation record has expired; prepare a new translation.', details={'operation_id': old})
                if task['status'] in ACTIVE:
                    raise ReadError('CONFLICT', 'This translation is still running; poll get_operation or cancel it first.', details={'reason': 'OPERATION_ACTIVE', 'status': task['status']})
                latest = self.tasks.revision(task)
                if latest != expected:
                    raise ReadError('CONFLICT', 'The operation changed since you read it; read it again with get_operation.', details={'latest_revision': latest})
                record = c.execute('SELECT * FROM mcp_translation_tasks WHERE operation_id=?', (old,)).fetchone()
                if record is None:
                    raise ReadError('NOT_FOUND', 'The paper of this translation was deleted.', details={'object': 'paper'})
                plan = json.loads(record['plan_json'])
                units = [dict(row) | {'request': json.loads(row['request_json'])}
                         for row in c.execute('SELECT * FROM mcp_translation_units WHERE operation_id=? ORDER BY seq', (old,))]
                unknown = [unit['seq'] for unit in units if unit['status'] == 'unknown']
                if scope == 'failed_units':
                    if record['retried_by']:
                        raise ReadError('CONFLICT', 'This operation was already retried; retry the newer operation instead.',
                                        details={'reason': 'ALREADY_RETRIED', 'retried_by': record['retried_by']})
                    if not any(unit['status'] in ('failed', 'not_started') for unit in units):
                        if unknown:
                            raise ReadError('EXECUTION_UNKNOWN', 'Only units with an unknown outcome remain. The service may already have processed them, so they are not re-sent automatically.',
                                            details={'unknown_units': unknown})
                        raise ReadError('CONFLICT', 'Nothing to retry: every unit already succeeded.', details={'reason': 'NOTHING_TO_RETRY'})
                    for unit in units:
                        unit['status'] = 'reused' if unit['status'] in DONE else 'unknown' if unit['status'] == 'unknown' else 'pending'
                        if unit['status'] == 'pending':
                            unit['result_id'] = unit['error_json'] = None
                        else:
                            unit['error_json'] = None if unit['status'] == 'reused' else unit['error_json']
                    batch = record['batch']
                else:
                    if unknown:
                        raise ReadError('CONFIRMATION_REQUIRED', 'Some units of this task may already have been processed (outcome unknown), so translating the whole request again could send them twice. '
                                        'That needs the user\'s confirmation in PaperDesk, which MCP cannot give. Retry failed_units for the confirmed failures, or let the user translate in PaperDesk.',
                                        details={'unknown_units': unknown})
                    for unit in units:
                        unit.update(status='pending', result_id=None, error_json=None)
                    batch = uuid.uuid4().hex
                settings = self._settings(plan)
                if not library_records.exists(c, plan['pid']):
                    raise ReadError('NOT_FOUND', 'The paper of this translation was deleted.', details={'object': 'paper'})
                operation = self._create(c, connection, request_id, 'retry_translation', digest, now, plan, units, batch, old)
                c.execute('UPDATE mcp_translation_tasks SET retried_by=? WHERE operation_id=?', (operation, old))
                self.tasks._update_in(c, old, result=json.loads(task['result_json']) | {'retried_by': operation})
                c.commit()
            except BaseException:
                c.rollback()
                raise
            finally:
                c.close()
        self._launch(operation, connection['id'], {'settings': settings, 'plan': plan, 'batch': batch})
        return self.tasks.view(operation, replayed=False)

    def _settings(self, plan):
        """Current settings for a retry; the service, endpoint, model and language must be those of the snapshot."""
        try:
            settings, _ = self.settings(plan['mode'], plan['service_id'], plan['target'])
        except DomainError as error:
            raise ReadError('SERVICE_UNAVAILABLE', error.message + ' Nothing was sent.', details={'service': plan['service_id']})
        if identity(plan['engine'], settings) != plan['identity']:
            raise ReadError('CONFLICT', 'The service of this translation changed in PaperDesk settings. A retry keeps the original service, language and source, so nothing was sent; prepare a new translation instead.',
                            details={'reason': 'SERVICE_CHANGED'})
        state = service_availability(settings, settings['translation_provider'], dictionary=plan['mode'] == 'dictionary')
        if not state['available']:
            raise ReadError('SERVICE_UNAVAILABLE', 'The service of this translation cannot be used now: ' + state['disabled_reason'] + ' Nothing was sent.', details={'service': plan['service_id']})
        return settings

    def _create(self, c, connection, request_id, tool, digest, now, plan, units, batch, retry_of):
        operation = uuid.uuid4().hex
        c.execute('INSERT INTO mcp_operations VALUES(?,?,?,?,?,?,?,?,?)',
                  (operation, connection['id'], request_id, tool, digest, 'task', 'null', now, now + RETENTION_SECONDS))
        c.execute('INSERT INTO mcp_translation_tasks VALUES(?,?,?,?,?,?,?)',
                  (operation, connection['id'], plan['pid'], batch, json.dumps(plan, ensure_ascii=False), retry_of, None))
        for seq, unit in enumerate(units):
            c.execute('INSERT INTO mcp_translation_units VALUES(?,?,?,?,?,?,?,?,?,?)',
                      (operation, seq, plan['pid'], unit['kind'], unit['page'], unit['original'], json.dumps(unit['request'], ensure_ascii=False),
                       unit.get('status', 'pending'), unit.get('result_id'), unit.get('error_json')))
        result = {'kind': 'translation', 'mode': plan['mode'], 'paper_id': plan['pid'], 'batch': batch, 'service': plan['service'],
                  'target_language': plan['target_language'], 'source_pages': plan['pages'], 'skipped_pages': plan.get('skipped_pages') or [],
                  'retry_of': retry_of, 'retried_by': None}
        c.execute('INSERT INTO mcp_tasks(operation_id,connection_id,kind,status,total,result_json,created,updated) VALUES(?,?,?,?,?,?,?,?)',
                  (operation, connection['id'], 'translation', 'pending', len(units), json.dumps(result, ensure_ascii=False), now, now))
        self._sync(c, operation)
        return operation

    def _sync(self, c, operation_id, **values):
        """Task row from its units: items, done (succeeded or reused) and any other given values."""
        result = json.loads(self.tasks._row(c, operation_id)['result_json'])
        result['items'] = _items(c, operation_id)
        done = sum(item['status'] in DONE for item in result['items'])
        return self.tasks._update_in(c, operation_id, result=result, done=done, **values)

    def _write(self, change):
        with self.tasks.lock:
            c = self.tasks.connect()
            try:
                c.execute('BEGIN IMMEDIATE')
                value = change(c)
                c.commit()
                return value
            except BaseException:
                c.rollback()
                raise
            finally:
                c.close()

    # ------------------------------------------------------------------ worker
    def _launch(self, operation, connection_id, work):
        with self.tasks.mutex:
            self.tasks.events[operation] = threading.Event()
        self.tasks.pool.submit(self.tasks._guarded, self._run, operation, connection_id, work)

    async def _send(self, settings, unit):
        async with translation_service.provider_client(unit['kind'], self.transport) as client:
            return await translation_service.send_unit(client, settings, unit)

    def _run(self, operation_id, connection_id, work):
        if not self.tasks._begin(operation_id):
            # Cancelled before a worker took it: no unit was sent.
            def unstarted(c):
                c.execute("UPDATE mcp_translation_units SET status='not_started' WHERE operation_id=? AND status='pending'", (operation_id,))
                self._sync(c, operation_id)
            return self._write(unstarted)
        sent = []
        try:
            while True:
                with self.tasks.connect() as c:
                    unit = c.execute("SELECT * FROM mcp_translation_units WHERE operation_id=? AND status='pending' ORDER BY seq LIMIT 1", (operation_id,)).fetchone()
                    paper = library_records.exists(c, work['plan']['pid'])
                if unit is None:
                    return self._end(operation_id, work, sent)
                # Narrowed permission, revocation, MCP turned off or a cancel apply to every unit not yet started.
                stop = self.tasks._stop_reason(operation_id, connection_id, translation_allowed)
                if stop is None and paper is None:
                    stop = ReadError('NOT_FOUND', 'The paper was deleted; the remaining units were not sent.')
                if stop is not None:
                    return self._end(operation_id, work, sent, stop)
                unit = dict(unit) | {'request': json.loads(unit['request_json'])}
                self._write(lambda c: c.execute("UPDATE mcp_translation_units SET status='running' WHERE operation_id=? AND seq=?", (operation_id, unit['seq'])))
                try:
                    translated, truncated = asyncio.run(self._send(work['settings'], unit))
                except Exception as exc:
                    error, unknown = classify(exc, work['settings'], unit['kind'])
                    self._unit(operation_id, work, unit, 'unknown' if unknown else 'failed', error=error)
                    return self._end(operation_id, work, sent)
                if truncated and unit['kind'] == 'model_request':
                    # Same rule as the web: a truncated piece of a page/full translation is not saved as done.
                    self._unit(operation_id, work, unit, 'failed', error=ReadError('TRUNCATED', 'The model output hit its length limit; this piece was not saved. Retry, or the user can choose a model with longer output.', retryable=True))
                    return self._end(operation_id, work, sent)
                content = translated + translation_service.TRUNCATED_NOTE if truncated else translated
                self._unit(operation_id, work, unit, 'failed' if truncated else 'succeeded', content=content, truncated=truncated,
                           error=ReadError('TRUNCATED', 'The model output hit its length limit; the incomplete result is kept marked partial.', retryable=True) if truncated else None)
                sent.append(translation_service.result_section(work['plan'], unit, content))
                if truncated:
                    return self._end(operation_id, work, sent)
        except Exception:
            self._write(lambda c: self._abort(c, operation_id))

    def _unit(self, operation_id, work, unit, status, content=None, truncated=False, error=None):
        plan, batch = work['plan'], work['batch']

        def change(c):
            result_id = None
            if content is not None:
                result_id = hashlib.sha256(('%s:%d' % (operation_id, unit['seq'])).encode()).hexdigest()[:32]
                translation_service.save_result(c, plan, work['settings'], batch, unit, content, truncated, result_id=result_id)
            c.execute('UPDATE mcp_translation_units SET status=?,result_id=?,error_json=? WHERE operation_id=? AND seq=?',
                      (status, result_id, json.dumps(_error(error), ensure_ascii=False) if error else None, operation_id, unit['seq']))
            if content is not None:
                states = [row[0] for row in c.execute('SELECT status FROM mcp_translation_units WHERE operation_id=?', (operation_id,))]
                translation_service.record_coverage(c, plan['pid'], batch, sum(state in DONE for state in states), len(states))
            self._sync(c, operation_id)
        self._write(change)

    def _end(self, operation_id, work, sent, stop=None):
        plan = work['plan']

        def change(c):
            c.execute("UPDATE mcp_translation_units SET status='not_started' WHERE operation_id=? AND status='pending'", (operation_id,))
            items = _items(c, operation_id)
            unknown = next((item for item in items if item['status'] == 'unknown'), None)
            failure = next((item for item in items if item['status'] == 'failed'), None)
            if unknown is not None:
                status, error = 'execution_unknown', ReadError('EXECUTION_UNKNOWN', 'Unit %d may have reached the service without a confirmed answer; it is not re-sent automatically. Completed results are kept.' % unknown['seq'],
                                                               details={'unknown_units': [item['seq'] for item in items if item['status'] == 'unknown'],
                                                                        'cause': (unknown.get('error') or {}).get('code')})
            elif stop is not None:
                status, error = 'cancelled', stop
            elif failure is not None:
                status = 'failed'
                error = ReadError(failure['error']['code'], failure['error']['message'], retryable=failure['error']['retryable'],
                                  details=(failure['error'].get('details') or {}) | {'unit': failure['seq']})
            else:
                status, error = 'succeeded', None
            if sent:
                # Same chat record as a web run: what this run translated, and why the rest did not finish.
                unfinished = sum(item['status'] in ('failed', 'unknown', 'not_started') and 'result_id' not in item for item in items)
                reason = '' if error is None else REASONS.get((error.details or {}).get('cause') or error.code, '未完成。')
                translation_service.record_chat(c, plan['pid'], translation_service.chat_question(plan, work['settings']), translation_service.run_summary(sent, len(sent) + unfinished, reason),
                                                translation_service.chat_kind(plan['mode']))
            self._sync(c, operation_id, status=status, **({'error': error} if error else {}))
        self._write(change)

    def _abort(self, c, operation_id):
        """An unexpected local failure: the unit in flight may have been sent (unknown); the rest did not start."""
        c.execute("UPDATE mcp_translation_units SET status='unknown' WHERE operation_id=? AND status='running'", (operation_id,))
        c.execute("UPDATE mcp_translation_units SET status='not_started' WHERE operation_id=? AND status='pending'", (operation_id,))
        unknown = c.execute("SELECT 1 FROM mcp_translation_units WHERE operation_id=? AND status='unknown'", (operation_id,)).fetchone()
        error = ReadError('EXECUTION_UNKNOWN' if unknown else 'INTERNAL_ERROR', 'The local translation task stopped unexpectedly. Completed results are kept; units in flight are not re-sent automatically.')
        self._sync(c, operation_id, status='execution_unknown' if unknown else 'failed', error=error)
