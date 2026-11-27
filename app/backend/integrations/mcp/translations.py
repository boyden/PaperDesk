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
automatically; its task then ends execution_unknown. The one task/unit queue and all dispatch/commit business rules live in translation.remote_tasks.
This adapter keeps only permission checks, request_id/operation ledger and task bindings.
"""
import asyncio
import json
import re
import secrets
import threading
import time
import uuid
from urllib.parse import urlparse

from backend.library import records as library_records
from backend.translation import plans, remote_tasks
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
PLAN_KEYS = ('pid', 'engine', 'mode', 'question', 'source_quote', 'source_page', 'source_segments', 'pages', 'skipped_pages', 'remote', 'pdf_sha256')
BINDING_TABLE = '''CREATE TABLE IF NOT EXISTS mcp_translation_bindings(operation_id TEXT PRIMARY KEY,
    connection_id TEXT NOT NULL, paper_id TEXT NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
    task_id TEXT NOT NULL, retry_of TEXT, retried_by TEXT, reused_ids TEXT NOT NULL DEFAULT '[]')'''


def migrate(c):
    """One current domain queue. Legacy task/unit rows convert once, then disappear."""
    c.execute(BINDING_TABLE)
    legacy = c.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='mcp_translation_tasks'").fetchone()
    if legacy:
        for row in c.execute('SELECT * FROM mcp_translation_tasks').fetchall():
            plan = json.loads(row['plan_json'])
            old_units = c.execute('SELECT * FROM mcp_translation_units WHERE operation_id=? ORDER BY seq', (row['operation_id'],)).fetchall()
            # Separate legacy operations retain their exact audit projection/result IDs.
            tid = row['operation_id']
            remote_tasks.import_legacy(c, tid, plan, old_units, batch=row['batch'])
            c.execute('INSERT OR IGNORE INTO mcp_translation_bindings VALUES(?,?,?,?,?,?,?)',
                      (row['operation_id'], row['connection_id'], row['paper_id'], tid, row['retry_of'], row['retried_by'], '[]'))
        c.execute('DROP TABLE mcp_translation_units')
        c.execute('DROP TABLE mcp_translation_tasks')
    c.execute("DELETE FROM mcp_translation_bindings WHERE operation_id IN (SELECT operation_id FROM mcp_operations WHERE status='expired' OR expires<=?)", (time.time(),))


def interrupted(c, operation_id, result):
    result['items'] = _items(c, operation_id)
    return any(item['status'] == 'unknown' for item in result['items'])


def _items(c, operation_id):
    record = c.execute('SELECT task_id,reused_ids FROM mcp_translation_bindings WHERE operation_id=?', (operation_id,)).fetchone()
    if not record:
        return []
    reused = json.loads(record['reused_ids'])
    states = {'completed': 'succeeded', 'pending': 'not_started', 'error': 'failed'}
    result = []
    for row in remote_tasks.units(c, record['task_id']):
        status = 'reused' if row['id'] in reused and row['status'] == 'completed' else states.get(row['status'], row['status'])
        item = {'seq': row['seq'] - 1, 'page': row['page'], 'characters': len(row['original']), 'status': status}
        if row.get('result_id'):
            item['result_id'] = row['result_id']
        if row.get('error'):
            item['error'] = {'code': row.get('error_code') or ('EXECUTION_UNKNOWN' if status == 'unknown' else 'PROVIDER_ERROR'), 'message': row['error'], 'retryable': status == 'failed'}
        result.append(item)
    return result


def _error(error):
    detail = {'code': error.code, 'message': error.message, 'retryable': error.retryable}
    if error.details is not None:
        detail['details'] = error.details
    return detail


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
    def __init__(self, tasks, *, context, plan, settings, current_settings, paper, sources):
        """tasks: mcp_tasks.TaskTools (ledger, task rows, worker pool); plan(body, target) and settings(mode, service,
        target): api.translation.translation_plan / effective_settings of this library; current_settings(): stored
        settings; paper(pid): full paper row; sources(c, pid, refs): segments of MCP source refs (mcp_writes)."""
        self.context = context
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
                if item.get('pdf_sha256') != self.paper(item['pid']).get('sha256'):
                    raise ReadError('CONFLICT', 'The PDF changed after prepare_translation; nothing was sent. Prepare again.', details={'reason': 'SOURCE_CHANGED'})
                plan = {key: item.get(key) for key in PLAN_KEYS} | {'service': public_service(item), 'identity': identity(item['engine'], item['settings']),
                                                                   'service_id': snapshot['service_id'], 'target': snapshot['target'], 'target_language': target_language(item)}
                batch = uuid.uuid4().hex
                operation, capability = self._create(c, connection, request_id, 'execute_translation', digest, now, plan, snapshot['units'], batch, None, item['settings'])
                c.commit()
                snapshot['operation_id'] = operation
            except BaseException:
                c.rollback()
                raise
            finally:
                c.close()
        self._launch(operation, connection['id'], {'settings': item['settings'], 'plan': plan, 'batch': batch, 'capability': capability})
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
                record = c.execute('SELECT * FROM mcp_translation_bindings WHERE operation_id=?', (old,)).fetchone()
                if record is None:
                    raise ReadError('NOT_FOUND', 'The paper of this translation was deleted.', details={'object': 'paper'})
                plan = remote_tasks.frozen_plan(c, record['task_id'])
                units = remote_tasks.units(c, record['task_id'])
                for unit in units:
                    unit['status'] = {'completed': 'succeeded', 'error': 'failed', 'pending': 'not_started'}.get(unit['status'], unit['status'])
                unknown = [unit['seq'] - 1 for unit in units if unit['status'] == 'unknown']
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
                            unit['result_id'] = None
                    batch = record['task_id']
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
                operation, capability = self._create(c, connection, request_id, 'retry_translation', digest, now, plan, units, batch, old, settings)
                c.execute('UPDATE mcp_translation_bindings SET retried_by=? WHERE operation_id=?', (operation, old))
                self.tasks._update_in(c, old, result=json.loads(task['result_json']) | {'retried_by': operation})
                c.commit()
            except BaseException:
                c.rollback()
                raise
            finally:
                c.close()
        self._launch(operation, connection['id'], {'settings': settings, 'plan': plan, 'batch': batch, 'capability': capability})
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

    def _create(self, c, connection, request_id, tool, digest, now, plan, units, batch, retry_of, settings):
        operation = uuid.uuid4().hex
        c.execute('INSERT INTO mcp_operations VALUES(?,?,?,?,?,?,?,?,?)',
                  (operation, connection['id'], request_id, tool, digest, 'task', 'null', now, now + RETENTION_SECONDS))
        reused = [u['id'] for u in units if u.get('status') == 'reused']
        if retry_of and batch == c.execute('SELECT task_id FROM mcp_translation_bindings WHERE operation_id=?', (retry_of,)).fetchone()['task_id']:
            capability = remote_tasks.retry_authority(c, batch, plans.settings_fingerprint(self.current_settings()))
        else:
            fresh_units = [{k: v for k, v in u.items() if k != 'id'} for u in units]
            capability = remote_tasks.create(c, plan | {'settings': settings, 'settings_fingerprint': plans.settings_fingerprint(self.current_settings())}, batch, self.paper(plan['pid']).get('sha256'), fresh_units)
        c.execute('INSERT INTO mcp_translation_bindings VALUES(?,?,?,?,?,?,?)',
                  (operation, connection['id'], plan['pid'], batch, retry_of, None, json.dumps(reused)))
        result = {'kind': 'translation', 'mode': plan['mode'], 'paper_id': plan['pid'], 'batch': remote_tasks.result_batch(c, batch), 'service': plan['service'],
                  'target_language': plan['target_language'], 'source_pages': plan['pages'], 'skipped_pages': plan.get('skipped_pages') or [],
                  'retry_of': retry_of, 'retried_by': None}
        c.execute('INSERT INTO mcp_tasks(operation_id,connection_id,kind,status,total,result_json,created,updated) VALUES(?,?,?,?,?,?,?,?)',
                  (operation, connection['id'], 'translation', 'pending', len(units), json.dumps(result, ensure_ascii=False), now, now))
        self._sync(c, operation)
        return operation, capability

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
        from backend.translation import execution
        return await execution.send(settings, unit, self.transport)

    def _run(self, operation_id, connection_id, work):
        context = self.context
        if not self.tasks._begin(operation_id):
            remote_tasks.stop(context, work['batch'], cancel=True)
            return
        reason = [None]
        def stopped():
            reason[0] = self.tasks._stop_reason(operation_id, connection_id, translation_allowed)
            return reason[0] is not None
        try:
            result = asyncio.run(remote_tasks.drive(context, work['batch'], work['capability'], stopped=stopped,
                                                    progress=lambda view: self._write(lambda c: self._sync(c, operation_id)), send=self._send))
            def finish(c):
                items = _items(c, operation_id)
                unknown = next((i for i in items if i['status'] == 'unknown'), None)
                failure = next((i for i in items if i['status'] == 'failed'), None)
                if reason[0] or result['status'] == 'cancelled':
                    status, error = 'cancelled', reason[0] or ReadError('CANCELLED', 'Translation cancelled; completed results are kept.')
                elif unknown:
                    status, error = 'execution_unknown', ReadError('EXECUTION_UNKNOWN', 'Some sent units have unknown outcomes and will not be re-sent automatically.', details={'unknown_units': [i['seq'] for i in items if i['status'] == 'unknown'], 'cause': (unknown.get('error') or {}).get('code')})
                elif failure:
                    detail = failure['error']
                    status, error = 'failed', ReadError(detail['code'], detail['message'], retryable=detail.get('retryable', False), details={'unit': failure['seq']})
                else:
                    status, error = 'succeeded', None
                self._sync(c, operation_id, status=status, **({'error': error} if error else {}))
            self._write(finish)
        except Exception:
            try:
                remote_tasks.stop(context, work['batch'])
            except DomainError:
                pass
            self._write(lambda c: self._sync(c, operation_id, status='execution_unknown', error=ReadError('EXECUTION_UNKNOWN', 'Translation stopped unexpectedly; completed results are kept and in-flight units are not automatically sent again.')))
