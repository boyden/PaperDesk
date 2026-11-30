"""MCP reader control (PD-MCP-006).

Each open reader page of this PaperDesk origin registers a reader_id and long-polls for commands. A command is an
MCP operation (same mcp_operations ledger and request_id rules as writes) whose state lives in mcp_reader_commands:
pending -> (claimed by the page) -> waiting_user (unsaved draft) -> running (server-approved start) -> succeeded |
failed | cancelled | execution_unknown. Only the page's receipt makes a command succeed; the server never treats
"queued" or "opened a URL" as done. Readers are in memory only: a reader exists while its page is polling.
"""
import asyncio
import json
import re
import secrets
import threading
import time
import uuid
import webbrowser
from urllib.parse import quote

from fastapi import APIRouter, HTTPException, Request

from backend.integrations.mcp.reads import ReadError, page_ref, revision
from backend.library import service as library_service
from backend.library import records as library_records
from backend.shared.errors import Unavailable

READER_READ_TOOLS = ('list_readers', 'get_reader')
READER_COMMAND_TOOLS = ('open_reader', 'navigate_reader', 'set_reader_layout')
READER_TOOLS = READER_READ_TOOLS + READER_COMMAND_TOOLS
# Claim window after creation; start window after a claim (an opening tab may still be loading its PDF); the longest
# wait for the user's draft decision; and how long an approved start may run before it becomes execution_unknown.
CLAIM_SECONDS, START_SECONDS, WAIT_SECONDS, APPLY_SECONDS = 30, 60, 600, 60
POLL_SECONDS, ONLINE_SECONDS, READER_MAXIMUM = 25, 35, 64
RETENTION_SECONDS = 30 * 86400
RIGHT_TABS = ('notes', 'figures', 'references', 'ai', 'translation', 'info')
LEFT_TABS = ('outline', 'pages', 'search')
PANEL_MODES = ('docked', 'drawer', 'closed', 'hidden')
ZOOM_RANGE = (40, 400)
LAYOUT_PATCH = ('zoom', 'fit_width', 'left_open', 'right_open', 'left_width', 'right_width', 'right_tab')
CONTEXT_FIELDS = ('paper_id', 'page', 'zoom', 'left_open', 'right_open', 'left_width', 'right_width', 'right_tab')
SELECTION_SEGMENTS, SELECTION_CHARS = 50, 40000
ACTIVE = ('pending', 'waiting_user', 'running')
COMMANDS = '''CREATE TABLE IF NOT EXISTS mcp_reader_commands(operation_id TEXT PRIMARY KEY, connection_id TEXT NOT NULL,
    kind TEXT NOT NULL, reader_id TEXT, paper_id TEXT NOT NULL, payload_json TEXT NOT NULL, launch_token TEXT UNIQUE,
    status TEXT NOT NULL, error_json TEXT, receipt_json TEXT, created REAL NOT NULL, claimed_at REAL, waiting_at REAL,
    started_at REAL, start_by REAL NOT NULL, apply_by REAL, finished_at REAL)'''
ARGUMENTS = {
    'list_readers': (set(), ()),
    'get_reader': ({'reader_id', 'include_selection'}, ('reader_id',)),
    'open_reader': ({'request_id', 'paper_id', 'page', 'source_ref'}, ('request_id', 'paper_id')),
    'navigate_reader': ({'request_id', 'reader_id', 'expected_context_revision', 'page', 'source_ref'}, ('request_id', 'reader_id', 'expected_context_revision')),
    'set_reader_layout': ({'request_id', 'reader_id', 'expected_context_revision', 'patch'}, ('request_id', 'reader_id', 'expected_context_revision', 'patch')),
}


def migrate(c):
    c.execute(COMMANDS)


def system_open(url):
    """The only opening capability: the OS default browser with a URL PaperDesk built for its own reader route."""
    try:
        return bool(webbrowser.open_new_tab(url))
    except Exception:
        return False


def _invalid(field, message):
    return ReadError('VALIDATION_ERROR', message, details={'field': field})


def _failed(error, operation_id=None):
    detail = {'code': error.code, 'message': error.message, 'retryable': error.retryable}
    if error.details is not None:
        detail['details'] = error.details
    result = {'ok': False, 'status': 'failed', 'data': None, 'error': detail}
    if operation_id:
        result['operation_id'] = operation_id
    return result


def _number(value, field, low, high=None):
    if type(value) not in (int, float) or not low <= value < float('inf') or high is not None and value > high:
        limit = f'from {low} to {high}' if high is not None else f'at least {low}'
        raise _invalid(field, f'{field} must be a finite number {limit}.')
    return round(value)


def context_revision(reader_id, state):
    return revision({'reader_id': reader_id, **{key: state.get(key) for key in CONTEXT_FIELDS}})


def page_state(value):
    """The viewport a reader page reports; strict so a page cannot inject other fields."""
    keys = {'paper_id', 'page', 'page_count', 'zoom', 'left_open', 'right_open', 'left_width', 'right_width',
            'left_tab', 'right_tab', 'left_mode', 'right_mode', 'visible', 'focused'}
    if not isinstance(value, dict) or set(value) != keys:
        raise HTTPException(400, 'Reader state is incomplete.')
    if not isinstance(value['paper_id'], str) or not 1 <= len(value['paper_id']) <= 64:
        raise HTTPException(400, 'Reader paper is invalid.')
    for key in ('page', 'page_count'):
        if type(value[key]) is not int or value[key] < 1 or value[key] > 100000:
            raise HTTPException(400, 'Reader page is invalid.')
    for key in ('left_open', 'right_open', 'visible', 'focused'):
        if type(value[key]) is not bool:
            raise HTTPException(400, 'Reader flags are invalid.')
    for key in ('zoom', 'left_width', 'right_width'):
        if type(value[key]) not in (int, float) or value[key] != value[key] or not 0 <= value[key] <= 10000:
            raise HTTPException(400, 'Reader sizes are invalid.')
    if value['left_tab'] not in LEFT_TABS or value['right_tab'] not in RIGHT_TABS or value['left_mode'] not in PANEL_MODES or value['right_mode'] not in PANEL_MODES:
        raise HTTPException(400, 'Reader panels are invalid.')
    return {**value, 'zoom': round(value['zoom']), 'left_width': round(value['left_width']), 'right_width': round(value['right_width'])}


def page_selection(value):
    if value is None:
        return None
    if not isinstance(value, dict) or set(value) != {'segments'} or not isinstance(value['segments'], list) or not value['segments']:
        raise HTTPException(400, 'Reader selection is invalid.')
    segments, total, truncated = [], 0, len(value['segments']) > SELECTION_SEGMENTS
    for item in value['segments'][:SELECTION_SEGMENTS]:
        if not isinstance(item, dict) or set(item) != {'page', 'quote'} or type(item['page']) is not int or item['page'] < 1 or not isinstance(item['quote'], str):
            raise HTTPException(400, 'Reader selection is invalid.')
        text = item['quote'][:max(0, SELECTION_CHARS - total)]
        truncated = truncated or len(text) < len(item['quote'])
        total += len(text)
        if text:
            segments.append({'page': item['page'], 'quote': text})
    return {'segments': segments, 'truncated': truncated} if segments else None


def find_spans(text, needle, limit=20):
    """Code point spans of a selection in stored page text: exact first, then tolerant of whitespace differences."""
    spans, start = [], text.find(needle)
    while start >= 0 and len(spans) < limit:
        spans.append((start, start + len(needle)))
        start = text.find(needle, start + 1)
    if spans:
        return spans
    tokens = needle.split()
    if not tokens or len(needle) > 5000:
        return []
    pattern = re.compile(r'\s*'.join(re.escape(token) for token in tokens))
    return [match.span() for _, match in zip(range(limit), pattern.finditer(text))]


class ReaderHub:
    def __init__(self, *, connect, lock, access, sources):
        """sources(c, paper_id, refs) resolves read/search/note refs exactly as create_note does."""
        self.connect, self.lock, self.access, self.sources = connect, lock, access, sources
        self.mutex = threading.Lock()
        self.readers = {}
        self.opener = system_open

    # ------------------------------------------------------------------ in-memory readers
    def _online(self, reader, now):
        return reader['polling'] > 0 or now - reader['last_seen'] <= ONLINE_SECONDS

    def _reader(self, reader_id, now=None):
        with self.mutex:
            reader = self.readers.get(reader_id)
            if reader is None or not self._online(reader, now or time.time()):
                return None
            return dict(reader, state=dict(reader['state']), queue=list(reader['queue']))

    def _authorized(self, request, reader_id):
        with self.mutex:
            reader = self.readers.get(reader_id)
            token = request.headers.get('x-paperdesk-reader', '')
            if reader is None or not secrets.compare_digest(reader['token'].encode(), token.encode()):
                raise HTTPException(404, 'This reader is not registered; reload the page.')
            return reader

    def _enabled(self):
        try:
            return bool(self.access._load()['enabled'])
        except Unavailable:
            return False

    def _connection_active(self, connection_id):
        try:
            state = self.access._load()
        except Unavailable:
            return False
        return state['enabled'] and any(c['id'] == connection_id and not c['revoked'] for c in state['connections'])

    # ------------------------------------------------------------------ browser side
    def register(self, request, body):
        self.access._browser_request(request)
        # One registration per mounted reader of one paper; another paper or a reload registers a new reader_id.
        if not isinstance(body, dict) or set(body) - {'launch', 'state', 'selection'} or 'state' not in body:
            raise HTTPException(400, 'Reader registration is invalid.')
        state, selection = page_state(body['state']), page_selection(body.get('selection'))
        now = time.time()
        with self.mutex:
            for key in [key for key, value in self.readers.items() if not value['polling'] and now - value['last_seen'] > ONLINE_SECONDS * 4]:
                del self.readers[key]
            if len(self.readers) >= READER_MAXIMUM:
                raise HTTPException(429, 'Too many open readers.')
            reader_id, token = uuid.uuid4().hex, secrets.token_urlsafe(32)
            self.readers[reader_id] = {'token': token, 'registered': now, 'queue': [], 'polling': 0, 'state': state, 'selection': selection, 'last_seen': now}
        command = None
        if isinstance(body.get('launch'), str) and 16 <= len(body['launch']) <= 128:
            command = self._claim_launch(body['launch'], reader_id, state['paper_id'])
        return {'reader_id': reader_id, 'token': token, 'context_revision': context_revision(reader_id, state),
                'enabled': self._enabled(), 'command': command}

    def update(self, request, reader_id, body):
        self.access._browser_request(request)
        if not isinstance(body, dict) or set(body) != {'state', 'selection'}:
            raise HTTPException(400, 'Reader state is invalid.')
        state, selection = page_state(body['state']), page_selection(body['selection'])
        reader = self._authorized(request, reader_id)
        with self.mutex:
            if reader['state']['paper_id'] != state['paper_id']:
                raise HTTPException(409, 'Register the reader again for another paper.')
            reader.update(state=state, selection=selection, last_seen=time.time())
        return {'context_revision': context_revision(reader_id, state)}

    def close(self, request, reader_id):
        self.access._browser_request(request)
        self._authorized(request, reader_id)
        with self.mutex:
            self.readers.pop(reader_id, None)
        # Unstarted commands of a closed tab can never apply; running ones keep their own receipt deadline.
        with self.lock:
            c = self.connect()
            try:
                c.execute('BEGIN IMMEDIATE')
                for row in c.execute("SELECT * FROM mcp_reader_commands WHERE reader_id=? AND status IN ('pending','waiting_user')", (reader_id,)).fetchall():
                    self._finish(c, row, 'failed', error=ReadError('UI_UNAVAILABLE', 'The reader tab was closed or left this paper before the command was applied.'))
                c.commit()
            except BaseException:
                c.rollback()
                raise
            finally:
                c.close()
        return {'closed': True}

    async def poll(self, request, reader_id, wait=True):
        """Long poll for the visible reader tab; `wait=False` (a background tab) answers at once, so background tabs
        never hold one of the browser's few connections to this origin (6 per host on HTTP/1.1, shared by all tabs)."""
        self.access._browser_request(request)
        reader = self._authorized(request, reader_id)
        if not self._enabled():
            with self.mutex:
                reader['last_seen'] = time.time()
            return {'enabled': False, 'command': None}
        deadline = time.time() + (POLL_SECONDS if wait else 0)
        with self.mutex:
            reader['polling'] += 1
        try:
            while True:
                with self.mutex:
                    waiting = bool(reader['queue'])
                    reader['last_seen'] = time.time()
                if waiting and not await request.is_disconnected():
                    command = await asyncio.get_running_loop().run_in_executor(None, self._take, reader_id)
                    if command:
                        return {'enabled': True, 'command': command}
                if time.time() >= deadline or await request.is_disconnected():
                    return {'enabled': True, 'command': None}
                await asyncio.sleep(0.2)
        finally:
            with self.mutex:
                reader['polling'] -= 1
                reader['last_seen'] = time.time()

    def _take(self, reader_id):
        """Claim the next deliverable command of this reader. A claim only records delivery; applying needs start."""
        while True:
            with self.mutex:
                reader = self.readers.get(reader_id)
                if reader is None or not reader['queue']:
                    return None
                operation_id = reader['queue'].pop(0)
                paper_id = reader['state']['paper_id']
            with self.lock:
                c = self.connect()
                try:
                    c.execute('BEGIN IMMEDIATE')
                    row = self._settled(c, operation_id)
                    if row is None or row['status'] != 'pending' or row['claimed_at'] is not None or row['reader_id'] != reader_id or row['paper_id'] != paper_id:
                        if row is not None and row['status'] == 'pending' and row['paper_id'] != paper_id:
                            self._finish(c, row, 'failed', error=ReadError('CONTEXT_CHANGED', 'The reader switched to another paper before it received this command.'))
                        c.commit()
                        continue
                    now = time.time()
                    c.execute('UPDATE mcp_reader_commands SET claimed_at=?,start_by=? WHERE operation_id=?', (now, now + START_SECONDS, operation_id))
                    c.commit()
                    return self._page_command(dict(row) | {'claimed_at': now})
                except BaseException:
                    c.rollback()
                    raise
                finally:
                    c.close()

    def _claim_launch(self, launch, reader_id, paper_id):
        with self.lock:
            c = self.connect()
            try:
                c.execute('BEGIN IMMEDIATE')
                found = c.execute("SELECT operation_id FROM mcp_reader_commands WHERE launch_token=? AND kind='open'", (launch,)).fetchone()
                row = self._settled(c, found['operation_id']) if found else None
                c.execute('UPDATE mcp_reader_commands SET launch_token=NULL WHERE launch_token=?', (launch,))
                if row is None or row['status'] != 'pending' or row['claimed_at'] is not None or row['paper_id'] != paper_id:
                    c.commit()
                    return None  # a late or foreign launch only shows the page; the command is not applied
                now = time.time()
                c.execute('UPDATE mcp_reader_commands SET reader_id=?,claimed_at=?,start_by=? WHERE operation_id=?', (reader_id, now, now + START_SECONDS, row['operation_id']))
                c.commit()
                return self._page_command(dict(row) | {'reader_id': reader_id, 'claimed_at': now})
            except BaseException:
                c.rollback()
                raise
            finally:
                c.close()

    @staticmethod
    def _page_command(row):
        payload = json.loads(row['payload_json'])
        return {'operation_id': row['operation_id'], 'kind': row['kind'], 'paper_id': row['paper_id'], **payload}

    def command_action(self, request, reader_id, operation_id, body):
        """waiting (the user must decide about a draft), start (server re-checks before applying), receipt (result)."""
        self.access._browser_request(request)
        reader = self._authorized(request, reader_id)
        if not isinstance(body, dict) or body.get('action') not in ('waiting', 'start', 'receipt'):
            raise HTTPException(400, 'Reader command action is invalid.')
        action = body['action']
        allowed = {'waiting': {'action'}, 'start': {'action', 'state'}, 'receipt': {'action', 'ok', 'state', 'selection', 'code', 'message'}}[action]
        if set(body) - allowed:
            raise HTTPException(400, 'Reader command action is invalid.')
        state = page_state(body['state']) if 'state' in body else None
        with self.lock:
            c = self.connect()
            try:
                c.execute('BEGIN IMMEDIATE')
                row = self._settled(c, operation_id)
                if row is None or row['reader_id'] != reader_id or row['claimed_at'] is None:
                    raise HTTPException(404, 'This command does not belong to this reader.')
                now, status = time.time(), row['status']
                if action == 'waiting':
                    if status == 'pending':
                        # No 30-second claim window while the user decides; at most ten minutes.
                        c.execute("UPDATE mcp_reader_commands SET status='waiting_user',waiting_at=?,start_by=? WHERE operation_id=?", (now, now + WAIT_SECONDS, operation_id))
                        status = 'waiting_user'
                    result = {'status': status, 'wait_until': now + WAIT_SECONDS if status == 'waiting_user' else None}
                elif action == 'start':
                    if status not in ('pending', 'waiting_user'):
                        result = {'status': status, 'approved': False}
                    elif not self._connection_active(row['connection_id']):
                        self._finish(c, row, 'cancelled', error=ReadError('CANCELLED', 'The MCP connection was revoked or MCP was turned off before the command started.'))
                        result = {'status': 'cancelled', 'approved': False}
                    elif row['kind'] != 'open' and (state is None or state['paper_id'] != row['paper_id'] or
                                                    any(state.get(key) != value for key, value in json.loads(row['payload_json'])['expected'].items())):
                        self._finish(c, row, 'failed', error=ReadError('CONTEXT_CHANGED', 'The reader changed after this command was created; read it again with get_reader.'))
                        result = {'status': 'failed', 'approved': False}
                    else:
                        c.execute("UPDATE mcp_reader_commands SET status='running',started_at=?,apply_by=? WHERE operation_id=?", (now, now + APPLY_SECONDS, operation_id))
                        result = {'status': 'running', 'approved': True}
                else:
                    result = self._receipt(c, row, body, state, reader_id)
                c.commit()
            except BaseException:
                c.rollback()
                raise
            finally:
                c.close()
        if action == 'receipt' and state is not None and result.get('status') == 'succeeded':
            with self.mutex:
                if reader['state']['paper_id'] == state['paper_id']:
                    reader.update(state=state, last_seen=time.time())
                    if 'selection' in body:
                        reader['selection'] = page_selection(body['selection'])
        return result

    def _receipt(self, c, row, body, state, reader_id):
        status = row['status']
        if body.get('ok') is True:
            if status not in ('running', 'execution_unknown') or state is None:
                raise HTTPException(409, 'Only a started command can report success.')
            data = self._result(reader_id, row, state)
            if not self._achieved(row, state):
                self._finish(c, row, 'failed', error=ReadError('UI_FAILED', 'The reader did not reach the requested layout or position.'))
                return {'status': 'failed'}
            # A late receipt after execution_unknown reconciles the same operation; it never re-applies anything.
            self._finish(c, row, 'succeeded', receipt=data | ({'late_receipt': True} if status == 'execution_unknown' else {}))
            return {'status': 'succeeded', 'context_revision': data['context_revision']}
        if body.get('ok') is not False or body.get('code') not in ('CONTEXT_CHANGED', 'CANCELLED', 'UI_FAILED'):
            raise HTTPException(400, 'Reader receipt is invalid.')
        if status not in ACTIVE:
            return {'status': status}
        if status == 'running' and body['code'] != 'UI_FAILED':
            raise HTTPException(409, 'A started command reports its outcome, not a cancellation.')
        messages = {'CONTEXT_CHANGED': 'The reader changed before the command could apply; read it again with get_reader.',
                    'CANCELLED': 'The user cancelled this request in the reader.',
                    'UI_FAILED': 'The reader could not apply this command.'}
        final = 'cancelled' if body['code'] == 'CANCELLED' else 'failed'
        self._finish(c, row, final, error=ReadError(body['code'], messages[body['code']]))
        return {'status': final}

    @staticmethod
    def _result(reader_id, row, state):
        payload = json.loads(row['payload_json'])
        target = payload.get('target') or {}
        data = {'reader_id': reader_id, 'paper_id': state['paper_id'], 'page': state['page'], 'zoom': state['zoom'],
                'layout': {key: state[key] for key in ('left_open', 'right_open', 'left_width', 'right_width', 'left_tab', 'right_tab', 'left_mode', 'right_mode')},
                'context_revision': context_revision(reader_id, state)}
        if row['kind'] in ('open', 'navigate'):
            data.update(precision=target.get('precision', 'page'), requested_page=target.get('page'),
                        reached=target.get('page') is None or target['page'] == state['page'])
        return data

    # ------------------------------------------------------------------ command lifecycle
    def _finish(self, c, row, status, *, error=None, receipt=None):
        c.execute('UPDATE mcp_operations SET expires=? WHERE operation_id=?', (time.time() + 30 * 86400, row['operation_id']))
        error_json = json.dumps({'code': error.code, 'message': error.message}) if error else None
        c.execute('UPDATE mcp_reader_commands SET status=?,error_json=?,receipt_json=?,finished_at=?,launch_token=NULL WHERE operation_id=?',
                  (status, error_json, json.dumps(receipt) if receipt is not None else None, time.time(), row['operation_id']))

    def _settled(self, c, operation_id):
        """Apply lazy deadlines and revocation to a command inside the caller's transaction, then return it."""
        row = c.execute('SELECT * FROM mcp_reader_commands WHERE operation_id=?', (operation_id,)).fetchone()
        if row is None:
            return None
        now, status = time.time(), row['status']
        if status in ('pending', 'waiting_user') and not self._connection_active(row['connection_id']):
            self._finish(c, row, 'cancelled', error=ReadError('CANCELLED', 'The MCP connection was revoked or MCP was turned off; the command was not applied.'))
        elif status in ('pending', 'waiting_user') and now > row['start_by']:
            message = ('No reader received this command within its time limit; it will not be applied.' if row['claimed_at'] is None
                       else 'The user did not decide about the unsaved draft in time; nothing was applied.' if status == 'waiting_user'
                       else 'The reader did not start this command in time; it will not be applied.')
            self._finish(c, row, 'failed', error=ReadError('COMMAND_EXPIRED', message))
        elif status == 'running' and now > row['apply_by']:
            c.execute("UPDATE mcp_reader_commands SET status='execution_unknown' WHERE operation_id=?", (operation_id,))
        else:
            return row
        return c.execute('SELECT * FROM mcp_reader_commands WHERE operation_id=?', (operation_id,)).fetchone()

    def _view(self, row, *, replayed=None):
        """Tool-shaped result of one command in its current state."""
        payload = json.loads(row['payload_json'])
        command = {'kind': row['kind'], 'reader_id': row['reader_id'], 'paper_id': row['paper_id'], 'status': row['status'],
                   'expires_at': row['start_by'], 'claimed_at': row['claimed_at'], 'waiting_since': row['waiting_at'],
                   'started_at': row['started_at'], 'apply_deadline': row['apply_by'], 'finished_at': row['finished_at']}
        for key in ('target', 'patch', 'reader_url', 'open_url'):
            if key in payload:
                command[key] = payload[key]
        if row['status'] in ('failed', 'cancelled'):
            error = json.loads(row['error_json'])
            details = {'operation_id': row['operation_id']} | ({'reader_url': payload['reader_url'], 'open_url': payload['open_url']} if row['kind'] == 'open' else {})
            return {'ok': False, 'status': 'failed' if row['status'] == 'failed' else 'cancelled', 'operation_id': row['operation_id'], 'data': None,
                    'error': {'code': error['code'], 'message': error['message'], 'retryable': error['code'] in ('COMMAND_EXPIRED', 'CONTEXT_CHANGED', 'UI_OPEN_BLOCKED'), 'details': details}}
        data = command | {'result': json.loads(row['receipt_json']) if row['receipt_json'] else None}
        if replayed is not None:
            data['replayed'] = replayed
        return {'ok': True, 'status': row['status'], 'operation_id': row['operation_id'], 'data': data, 'error': None}

    def operation(self, operation_id, refresh=False):
        """get_operation for a reader command; refresh only re-reads the reader to reconcile, never re-applies."""
        with self.lock:
            c = self.connect()
            try:
                c.execute('BEGIN IMMEDIATE')
                row = self._settled(c, operation_id)
                if refresh and row['status'] == 'execution_unknown':
                    reader = self._reader(row['reader_id']) if row['reader_id'] else None
                    if reader and self._achieved(row, reader['state']):
                        self._finish(c, row, 'succeeded', receipt=self._result(row['reader_id'], row, reader['state']) | {'reconciled': True})
                        row = c.execute('SELECT * FROM mcp_reader_commands WHERE operation_id=?', (operation_id,)).fetchone()
                c.commit()
            except BaseException:
                c.rollback()
                raise
            finally:
                c.close()
        view = self._view(row)
        command = view['data'] if view['ok'] else None
        return {'status': row['status'], 'committed': row['status'] == 'succeeded',
                'result': command.pop('result') if command else None, 'error': None if view['ok'] else view['error'],
                'command': command or {'kind': row['kind'], 'reader_id': row['reader_id'], 'paper_id': row['paper_id'], 'status': row['status'],
                                       'claimed_at': row['claimed_at'], 'started_at': row['started_at'], 'finished_at': row['finished_at']}}

    def cancel(self, operation_id):
        """cancel_operation: a command not yet approved to start is cancelled; a started one cannot be recalled."""
        with self.lock:
            c = self.connect()
            try:
                c.execute('BEGIN IMMEDIATE')
                row = self._settled(c, operation_id)
                if row['status'] in ('pending', 'waiting_user'):
                    self._finish(c, row, 'cancelled', error=ReadError('CANCELLED', 'Cancelled by the MCP client before the reader applied it.'))
                    row = c.execute('SELECT * FROM mcp_reader_commands WHERE operation_id=?', (operation_id,)).fetchone()
                c.commit()
            except BaseException:
                c.rollback()
                raise
            finally:
                c.close()
        return row['status']

    @staticmethod
    def _achieved(row, state):
        payload = json.loads(row['payload_json'])
        if state['paper_id'] != row['paper_id']:
            return False
        if row['kind'] == 'layout':
            patch = payload['patch']
            expected = {key: value for key, value in patch.items() if key != 'fit_width'} | ({'zoom': 100} if patch.get('fit_width') else {})
            return all(state.get(key) == value for key, value in expected.items())
        page = (payload.get('target') or {}).get('page')
        return page is None or state['page'] == page

    # ------------------------------------------------------------------ MCP tools
    def call(self, name, args, connection, runtime_info, origin):
        try:
            if name not in ARGUMENTS or name not in runtime_info.get('tools', []) or 'read' not in connection.get('scopes', []):
                raise ReadError('PERMISSION_DENIED', 'This tool is not delivered or not authorized.')
            allowed, required = ARGUMENTS[name]
            if not isinstance(args, dict) or set(args) - allowed:
                raise ReadError('VALIDATION_ERROR', 'Unknown argument or non-object arguments.', details={'unsupported': sorted(set(args) - allowed) if isinstance(args, dict) else None})
            for field in required:
                if field not in args:
                    raise _invalid(field, f'{field} is required.')
            if name == 'list_readers':
                return {'ok': True, 'status': 'succeeded', 'data': self._list(), 'error': None}
            if name == 'get_reader':
                if 'include_selection' in args and type(args['include_selection']) is not bool:
                    raise _invalid('include_selection', 'include_selection must be a boolean.')
                return {'ok': True, 'status': 'succeeded', 'data': self._get(self._reader_id(args['reader_id']), args.get('include_selection', False)), 'error': None}
            return self._command(name, args, connection, origin)
        except ReadError as error:
            return _failed(error)

    @staticmethod
    def _reader_id(value):
        if not isinstance(value, str) or not re.fullmatch(r'[0-9a-f]{32}', value):
            raise _invalid('reader_id', 'reader_id must be an ID returned by list_readers.')
        return value

    def _papers(self, ids):
        with self.connect() as c:
            rows = library_records.summaries(c, ids)
        return {row['id']: row for row in rows}

    def _summary(self, reader_id, reader, paper):
        state = reader['state']
        return {'reader_id': reader_id, 'paper_id': state['paper_id'], 'title': paper.get('title', ''),
                'page': state['page'], 'page_count': state['page_count'], 'zoom': state['zoom'], 'visible': state['visible'], 'focused': state['focused'],
                'has_selection': reader['selection'] is not None, 'context_revision': context_revision(reader_id, state),
                'reader_url': '/papers/' + quote(state['paper_id'], safe=''), 'registered_at': reader['registered']}

    def _list(self):
        now = time.time()
        with self.mutex:
            readers = {key: dict(value, state=dict(value['state'])) for key, value in self.readers.items() if self._online(value, now)}
        papers = self._papers({reader['state']['paper_id'] for reader in readers.values()})
        # Stable registration order; there is no "most recently active" default target.
        items = [self._summary(key, reader, papers.get(reader['state']['paper_id'], {}))
                 for key, reader in sorted(readers.items(), key=lambda item: (item[1]['registered'], item[0]))]
        return {'items': items, 'total': len(items)}

    def _get(self, reader_id, include_selection):
        reader = self._reader(reader_id)
        if reader is None:
            raise ReadError('UI_UNAVAILABLE', 'This reader is not open or no longer connected. Use list_readers or open_reader.', retryable=True, details={'reader_id': reader_id})
        state = reader['state']
        paper = self._papers({state['paper_id']}).get(state['paper_id'], {})
        data = self._summary(reader_id, reader, paper)
        data['layout'] = {key: state[key] for key in ('left_open', 'right_open', 'left_width', 'right_width', 'left_tab', 'right_tab', 'left_mode', 'right_mode')}
        data['fit_width'] = state['zoom'] == 100
        if include_selection:
            data['selection'] = self._selection(state['paper_id'], reader['selection'])
        return data

    def _selection(self, paper_id, selection):
        """Selection snapshot with refs into stored page text that create_note accepts; no invented offsets."""
        if not selection:
            return None
        with self.connect() as c:
            texts = {row['page']: row['text'] or '' for row in library_service.selected_page_texts(c, paper_id, [s['page'] for s in selection['segments']])}
        segments, refs = [], []
        for segment in selection['segments']:
            text = texts.get(segment['page'])
            spans = find_spans(text, segment['quote']) if text else []
            item = {'page': segment['page'], 'text': segment['quote'], 'source_ref': None, 'occurrences_on_page': len(spans), 'precision': 'text_offset' if spans else 'unmatched'}
            if spans:
                item['source_ref'] = {'ref': page_ref(paper_id, segment['page'], text), 'start': spans[0][0], 'end': spans[0][1]}
                refs.append(item['source_ref'])
            segments.append(item)
        return {'selection_revision': revision({'paper_id': paper_id, 'segments': selection['segments']}),
                'text': '\n\n'.join(segment['quote'] for segment in selection['segments']), 'segments': segments,
                'source_refs': refs, 'complete': len(refs) == len(segments) and not selection['truncated'], 'truncated': selection['truncated']}

    def _target(self, c, paper, args):
        """page or source_ref (exactly one may be given) -> {page, fraction, precision}."""
        if 'page' in args and 'source_ref' in args:
            raise _invalid('source_ref', 'Give page or source_ref, not both.')
        pages = int(paper['pages'] or 0)
        if 'page' in args:
            if type(args['page']) is not int or not 1 <= args['page'] <= max(1, pages):
                raise _invalid('page', f'page must be an integer from 1 to {pages}.')
            return {'page': args['page'], 'fraction': 0, 'precision': 'page'}
        if 'source_ref' in args:
            segment = self.sources(c, paper['id'], [args['source_ref']])[0]
            rects = segment.get('rects') or []
            if rects:
                return {'page': segment['page'], 'fraction': max(0, min(.999, float(rects[0][1]))), 'precision': 'region', 'rects': rects}
            return {'page': segment['page'], 'fraction': 0, 'precision': 'page'}
        return None

    def _command(self, name, args, connection, origin):
        from backend.integrations.mcp.writes import prior_operation, request_identity
        request_id, payload, digest = request_identity(name, args)
        launch, opened = None, None
        with self.lock:
            c = self.connect()
            try:
                c.execute('BEGIN IMMEDIATE')
                now = time.time()
                c.execute('DELETE FROM mcp_reader_commands WHERE created<?', (now - RETENTION_SECONDS,))
                try:
                    prior = prior_operation(c, connection['id'], request_id, name, digest, now)
                except ReadError:
                    c.commit()
                    raise
                if prior:
                    c.commit()
                    return self._replay(prior['operation_id'])
                if name == 'open_reader':
                    command, launch = self._open_command(c, payload, origin)
                else:
                    command = self._reader_command(c, name, payload)
                operation = uuid.uuid4().hex
                c.execute('INSERT INTO mcp_operations VALUES(?,?,?,?,?,?,?,?,?)',
                          (operation, connection['id'], request_id, name, digest, 'command', 'null', now, now + RETENTION_SECONDS))
                c.execute('INSERT INTO mcp_reader_commands(operation_id,connection_id,kind,reader_id,paper_id,payload_json,launch_token,status,created,start_by) VALUES(?,?,?,?,?,?,?,?,?,?)',
                          (operation, connection['id'], command['kind'], command.get('reader_id'), command['paper_id'], json.dumps(command['payload']), launch, 'pending', now, now + CLAIM_SECONDS))
                c.commit()
            except BaseException:
                c.rollback()
                raise
            finally:
                c.close()
        if name == 'open_reader':
            separator = '&' if '?' in command['payload']['open_url'] else '?'
            opened = self.opener(command['payload']['open_url'] + separator + 'mcp_open=' + launch)
            if not opened:
                with self.lock, self.connect() as c:
                    row = c.execute('SELECT * FROM mcp_reader_commands WHERE operation_id=?', (operation,)).fetchone()
                    if row['status'] == 'pending' and row['claimed_at'] is None:
                        self._finish(c, row, 'failed', error=ReadError('UI_OPEN_BLOCKED', 'PaperDesk could not open a browser tab on this computer. Ask the user to open open_url.'))
        else:
            with self.mutex:
                reader = self.readers.get(command['reader_id'])
                if reader is not None:
                    reader['queue'].append(operation)
        return self._replay(operation, replayed=False)

    def _replay(self, operation_id, replayed=True):
        with self.lock:
            c = self.connect()
            try:
                c.execute('BEGIN IMMEDIATE')
                row = self._settled(c, operation_id)
                c.commit()
            except BaseException:
                c.rollback()
                raise
            finally:
                c.close()
        return self._view(row, replayed=replayed)

    def _paper(self, c, identifier):
        if not isinstance(identifier, str) or not 1 <= len(identifier) <= 128:
            raise _invalid('paper_id', 'paper_id must be an ID returned by a PaperDesk read.')
        row = library_records.find(c, identifier, 'id,title,pages,filename')
        if row is None:
            raise ReadError('NOT_FOUND', 'Paper not found.', details={'object': 'paper', 'paper_id': identifier})
        return dict(row)

    def _open_command(self, c, args, origin):
        paper = self._paper(c, args['paper_id'])
        if not paper['filename']:
            raise ReadError('VALIDATION_ERROR', 'This paper has no PDF to open.', details={'field': 'paper_id'})
        target = self._target(c, paper, args)
        reader_url = '/papers/' + quote(paper['id'], safe='')
        # The opened address is always this PaperDesk origin + its own reader route; no caller URL is accepted.
        open_url = origin + reader_url + (f'?page={target["page"]}' if target else '')
        payload = {'target': target or {'page': None, 'fraction': 0, 'precision': 'opening_policy'}, 'reader_url': reader_url, 'open_url': open_url}
        return {'kind': 'open', 'paper_id': paper['id'], 'payload': payload}, secrets.token_urlsafe(24)

    def _reader_command(self, c, name, args):
        reader_id = self._reader_id(args['reader_id'])
        expected = args['expected_context_revision']
        if not isinstance(expected, str) or not expected:
            raise _invalid('expected_context_revision', 'expected_context_revision is the context_revision from get_reader.')
        reader = self._reader(reader_id)
        if reader is None:
            raise ReadError('UI_UNAVAILABLE', 'This reader is not open or no longer connected. Use list_readers or open_reader.', retryable=True, details={'reader_id': reader_id})
        state = reader['state']
        current = context_revision(reader_id, state)
        if current != expected:
            raise ReadError('CONTEXT_CHANGED', 'The reader changed since you read it (page, paper or layout). Call get_reader again.',
                            retryable=True, details={'reader_id': reader_id, 'context_revision': current})
        paper = self._paper(c, state['paper_id'])
        payload = {'expected': {key: state[key] for key in CONTEXT_FIELDS}}
        if name == 'navigate_reader':
            if ('page' in args) == ('source_ref' in args):
                raise _invalid('page', 'Give exactly one of page or source_ref.')
            payload['target'] = self._target(c, paper, args)
            kind = 'navigate'
        else:
            payload['patch'] = self._layout(args['patch'])
            kind = 'layout'
        return {'kind': kind, 'paper_id': paper['id'], 'reader_id': reader_id, 'payload': payload}

    @staticmethod
    def _layout(patch):
        if not isinstance(patch, dict) or not patch:
            raise _invalid('patch', 'patch must be a nonempty object.')
        unknown = sorted(set(patch) - set(LAYOUT_PATCH))
        if unknown:
            raise ReadError('VALIDATION_ERROR', 'patch contains fields that this tool cannot change.', details={'field': 'patch', 'unsupported': unknown})
        if 'zoom' in patch and 'fit_width' in patch:
            raise _invalid('patch', 'Give zoom or fit_width, not both.')
        result = {}
        if 'zoom' in patch:
            result['zoom'] = _number(patch['zoom'], 'zoom', *ZOOM_RANGE)
        if 'fit_width' in patch:
            if patch['fit_width'] is not True:
                raise _invalid('fit_width', 'fit_width can only be true (fit the page width).')
            result['fit_width'] = True
        for key in ('left_open', 'right_open'):
            if key in patch:
                if type(patch[key]) is not bool:
                    raise _invalid(key, f'{key} must be a boolean.')
                result[key] = patch[key]
        if 'left_width' in patch:
            result['left_width'] = _number(patch['left_width'], 'left_width', 180)
        if 'right_width' in patch:
            result['right_width'] = _number(patch['right_width'], 'right_width', 280)
        if 'right_tab' in patch:
            if patch['right_tab'] not in RIGHT_TABS:
                raise _invalid('right_tab', 'right_tab must be one of ' + ', '.join(RIGHT_TABS) + '.')
            result['right_tab'] = patch['right_tab']
        return result


def router(hub):
    """Browser-side reader routes. Same-origin page requests only; each reader also proves its own token."""
    api = APIRouter()

    @api.post('/api/mcp/readers')
    def register(request: Request, body: dict):
        return hub.register(request, body)

    @api.post('/api/mcp/readers/{reader_id}/state')
    def update(reader_id: str, request: Request, body: dict):
        return hub.update(request, reader_id, body)

    @api.post('/api/mcp/readers/{reader_id}/poll')
    async def poll(reader_id: str, request: Request, wait: bool = True):
        return await hub.poll(request, reader_id, wait)

    @api.post('/api/mcp/readers/{reader_id}/commands/{operation_id}')
    def command(reader_id: str, operation_id: str, request: Request, body: dict):
        return hub.command_action(request, reader_id, operation_id, body)

    @api.post('/api/mcp/readers/{reader_id}/close')
    def close(reader_id: str, request: Request):
        return hub.close(request, reader_id)

    return api
