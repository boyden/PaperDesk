"""Local, explicitly paired MCP access. Secrets never enter library backups."""
import hmac
import hashlib
import json
import os
from pathlib import Path
import secrets
import shutil
import subprocess
import threading
import time
import uuid

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse

from backend.integrations.mcp import readers as mcp_readers
from backend.integrations.mcp.reads import READ_TOOLS
from backend.integrations.mcp.readers import READER_TOOLS
from backend.integrations.mcp.tasks import IMPORT_TOOLS, TASK_TOOLS, TRANSLATION_TOOLS, normalize_roots, translation_allowed
from backend.integrations.mcp.writes import OPERATION_TOOLS, WRITE_TOOLS
from backend.shared.errors import InvalidInput, Unavailable

TOOLS = READ_TOOLS + READER_TOOLS + OPERATION_TOOLS + WRITE_TOOLS + TASK_TOOLS
SHARED_TASK_TOOLS = tuple(tool for tool in TASK_TOOLS if tool not in IMPORT_TOOLS + TRANSLATION_TOOLS)  # export, cancel_operation
# Permission chosen by the user in settings: "read" (read and reader control) or "organize" (also local writes).
PERMISSIONS = {'read': ['read'], 'organize': ['read', 'organize']}
# Connection fields added after the first release, with the value an older saved connection gets once.
UPGRADE_DEFAULTS = {'import_roots': [], 'allow_translation': False}


def connection_tools(connection):
    """Delivered tools this connection may discover and call; reader control, exports and cancel come with read,
    writes only with organize, import_pdf only with organize plus at least one import directory, and translation
    tasks only with organize plus "allow translation tasks"."""
    organize = 'organize' in connection['scopes']
    return (READ_TOOLS + READER_TOOLS + OPERATION_TOOLS + SHARED_TASK_TOOLS + (WRITE_TOOLS if organize else ())
            + (IMPORT_TOOLS if organize and connection.get('import_roots') else ())
            + (TRANSLATION_TOOLS if translation_allowed(connection) else ()))


class McpAccess:
    def __init__(self, data, root, reads, writes=None):
        self.path = Path(data) / 'mcp-connections.json'
        self.root, self.reads, self.writes = Path(root), reads, writes
        self.readers = None  # mcp_readers.ReaderHub, attached by build()
        self.tasks = None  # mcp_tasks.TaskTools, attached by build()
        self.lock = threading.RLock()
        self.browser_sessions = {}
        self.runtime_id = uuid.uuid4().hex
        source = hashlib.sha256()
        for file in sorted((self.root / 'backend').rglob('*.py')):
            source.update(file.relative_to(self.root / 'backend').as_posix().encode())
            source.update(file.read_bytes())
        self.server_version = 'local-' + source.hexdigest()[:16]

    def _load(self):
        if not self.path.exists():
            return {'enabled': False, 'installation_id': uuid.uuid4().hex, 'connections': []}
        try:
            original = self.path.read_bytes()
            state = json.loads(original)
        except (ValueError, OSError):
            raise Unavailable('MCP连接配置损坏，请保留文件并检查')
        # One-time upgrade: connections saved before import directories / translation tasks existed get none.
        upgrade = isinstance(state, dict) and isinstance(state.get('connections'), list) and any(
            isinstance(c, dict) and set(UPGRADE_DEFAULTS) - set(c) for c in state['connections'])
        if upgrade:
            for c in state['connections']:
                if isinstance(c, dict):
                    for key, value in UPGRADE_DEFAULTS.items():
                        c.setdefault(key, json.loads(json.dumps(value)))
        required = {'id', 'name', 'revoked', 'scope_revision', 'scopes', 'secret', 'last_call', 'last_error', 'connected'} | set(UPGRADE_DEFAULTS)
        valid = (isinstance(state, dict) and type(state.get('enabled')) is bool
                 and isinstance(state.get('installation_id'), str) and bool(state['installation_id'])
                 and isinstance(state.get('connections'), list))
        if valid:
            valid = all(isinstance(c, dict) and not (required - set(c))
                        and all(isinstance(c[k], str) for k in ('id', 'name', 'scope_revision', 'secret', 'last_error'))
                        and type(c['revoked']) is bool and type(c['connected']) is bool
                        and c['scopes'] in PERMISSIONS.values()
                        and isinstance(c['import_roots'], list) and all(isinstance(r, str) for r in c['import_roots'])
                        and type(c['allow_translation']) is bool
                        for c in state['connections'])
        if not valid:
            raise Unavailable('MCP连接配置损坏，请保留文件并检查')
        if upgrade:
            # Recovery point: the exact previous file (it holds pairing secrets, so owner-only like the original).
            recovery = self.path.with_name('mcp-connections.before-upgrade-%s.json' % time.strftime('%Y%m%d-%H%M%S'))
            fd = os.open(recovery, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
            with os.fdopen(fd, 'wb') as output:
                output.write(original)
                output.flush()
                os.fsync(output.fileno())
            self._save(state)
        return state

    def _save(self, state):
        temporary = self.path.with_suffix('.tmp')
        fd = os.open(temporary, os.O_CREAT | os.O_TRUNC | os.O_WRONLY, 0o600)
        try:
            with os.fdopen(fd, 'w') as output:
                json.dump(state, output, ensure_ascii=False)
                output.flush()
                os.fsync(output.fileno())
            os.replace(temporary, self.path)
            os.chmod(self.path, 0o600)
        finally:
            temporary.unlink(missing_ok=True)

    @staticmethod
    def _browser_request(request):
        if (request.headers.get('sec-fetch-site') != 'same-origin'
                or request.headers.get('sec-fetch-mode') not in ('cors', 'same-origin')
                or request.headers.get('origin') != str(request.base_url).rstrip('/')
                or request.headers.get('authorization')):
            raise HTTPException(403, '请在PaperDesk设置中管理MCP连接')

    def browser_session(self, request):
        self._browser_request(request)
        now = time.time()
        self.browser_sessions = {key: value for key, value in self.browser_sessions.items() if value[1] > now}
        cookie, csrf = secrets.token_urlsafe(32), secrets.token_urlsafe(32)
        self.browser_sessions[cookie] = (csrf, now + 3600)
        response = JSONResponse({'csrf': csrf})
        response.set_cookie('paperdesk_mcp_admin', cookie, httponly=True, samesite='strict', path='/api/mcp', max_age=3600)
        response.headers['Cache-Control'] = 'no-store'
        return response

    def _admin(self, request):
        # Fetch GET omits Origin in some browsers. CSRF token + Fetch Metadata
        # and the HttpOnly browser principal remain mandatory on every request.
        if (request.headers.get('sec-fetch-site') != 'same-origin'
                or request.headers.get('sec-fetch-mode') not in ('cors', 'same-origin')
                or request.headers.get('authorization')):
            raise HTTPException(403, '请在PaperDesk设置中管理MCP连接')
        if request.headers.get('origin') and request.headers['origin'] != str(request.base_url).rstrip('/'):
            raise HTTPException(403, '请在PaperDesk设置中管理MCP连接')
        if request.method != 'GET':
            self._browser_request(request)
        session = self.browser_sessions.get(request.cookies.get('paperdesk_mcp_admin', ''))
        supplied = request.headers.get('x-paperdesk-csrf', '')
        if not session or session[1] < time.time() or not hmac.compare_digest(session[0].encode(), supplied.encode()):
            raise HTTPException(403, 'MCP管理会话已失效，请重新打开设置')

    @staticmethod
    def _public(connection):
        return {key: connection.get(key) for key in ('id', 'name', 'revoked', 'scope_revision', 'last_call', 'last_error', 'connected', 'scopes', 'import_roots', 'allow_translation')}

    def _runtime(self, state, connection):
        return {'installation_id': state['installation_id'], 'server_version': self.server_version,
                'runtime_id': self.runtime_id, 'tools': list(connection_tools(connection))}

    def admin_state(self, request):
        self._admin(request)
        with self.lock:
            state = self._load()
            return {'enabled': state['enabled'], 'connections': [self._public(c) for c in state['connections']],
                    'available': (self.root / 'mcp/server.mjs').is_file(), 'node_available': bool(shutil.which('node')),
                    'server_path': str(self.root / 'mcp/server.mjs')}

    @staticmethod
    def _strict(body, keys, required=()):
        if not isinstance(body, dict) or set(body) - set(keys) or set(required) - set(body):
            raise HTTPException(400, 'MCP参数不正确')

    @staticmethod
    def _find(state, identifier):
        result = next((c for c in state['connections'] if c['id'] == identifier), None)
        if not result:
            raise HTTPException(404, 'MCP连接不存在')
        return result

    @staticmethod
    def _name(state, body, identifier=None):
        value = body.get('name')
        if not isinstance(value, str) or not value.strip() or len(value.strip()) > 80 or any(ord(c) < 32 for c in value):
            raise HTTPException(400, '客户端名称需为1至80个可读字符')
        name = value.strip()
        if any(c['id'] != identifier and not c['revoked'] and c['name'].casefold() == name.casefold() for c in state['connections']):
            raise HTTPException(409, '客户端名称已存在')
        return name

    def enabled(self, request, body):
        self._admin(request)
        self._strict(body, ['enabled'], ['enabled'])
        if type(body['enabled']) is not bool:
            raise HTTPException(400, 'MCP启用状态不正确')
        with self.lock:
            state = self._load()
            state['enabled'] = body['enabled']
            if not body['enabled']:
                for c in state['connections']:
                    c['connected'] = False
            self._save(state)
        return {'enabled': state['enabled']}

    @staticmethod
    def _allow_translation(body):
        if type(body.get('allow_translation')) is not bool:
            raise HTTPException(400, '允许翻译任务的设置不正确')
        return body['allow_translation']

    @staticmethod
    def _permission(body):
        if body.get('permission') not in PERMISSIONS:
            raise HTTPException(400, '请选择连接权限')
        return list(PERMISSIONS[body['permission']])

    def create(self, request, body):
        self._admin(request)
        self._strict(body, ['name', 'permission', 'import_roots', 'allow_translation'], ['name', 'permission'])
        with self.lock:
            state = self._load()
            if not state['enabled']:
                raise HTTPException(409, '请先启用MCP连接')
            connection = {'id': uuid.uuid4().hex, 'name': self._name(state, body), 'revoked': False,
                          'scope_revision': uuid.uuid4().hex, 'scopes': self._permission(body), 'secret': secrets.token_urlsafe(40),
                          'last_call': None, 'last_error': '', 'connected': False, 'import_roots': normalize_roots(body.get('import_roots', [])),
                          'allow_translation': self._allow_translation(body) if 'allow_translation' in body else False}
            state['connections'].append(connection)
            self._save(state)
            return self._public(connection)

    def modify(self, request, identifier, body, revoke=False):
        self._admin(request)
        # Editing saves name, permission and (when sent) import directories and "allow translation tasks" together:
        # narrowing applies to the next call, to files a running import has not read yet and to translation units not
        # yet started; widening only by this explicit save.
        self._strict(body, ['expected_revision'] if revoke else ['expected_revision', 'name', 'permission', 'import_roots', 'allow_translation'],
                     ['expected_revision'] if revoke else ['expected_revision', 'name', 'permission'])
        with self.lock:
            state = self._load()
            c = self._find(state, identifier)
            if c['scope_revision'] != body['expected_revision']:
                raise HTTPException(409, 'MCP连接已在其他入口修改，请重新载入')
            if c['revoked']:
                raise HTTPException(409, '此MCP连接已撤销，请新建连接')
            if revoke:
                c.update(revoked=True, connected=False, secret='')
            else:
                c['name'] = self._name(state, body, identifier)
                c['scopes'] = self._permission(body)
                if 'import_roots' in body:
                    c['import_roots'] = normalize_roots(body['import_roots'])
                if 'allow_translation' in body:
                    c['allow_translation'] = self._allow_translation(body)
            c['scope_revision'] = uuid.uuid4().hex
            self._save(state)
            return self._public(c)

    def configuration(self, request, identifier, body):
        self._admin(request)
        self._strict(body, [])
        with self.lock:
            state = self._load()
            c = self._find(state, identifier)
            if c['revoked'] or not state['enabled']:
                raise HTTPException(409, 'MCP连接未启用或已撤销')
            node = shutil.which('node')
            server = self.root / 'mcp/server.mjs'
            if not node or not server.is_file():
                raise HTTPException(503, 'MCP运行依赖尚未安装')
            return {'client_type': 'generic_stdio', 'configuration': {'command': str(Path(node).resolve()),
                    'args': [str(server.resolve())], 'env': {'PAPERDESK_ORIGIN': 'http://127.0.0.1:' + str(request.url.port or 80),
                    'PAPERDESK_MCP_TOKEN': c['secret']}}}

    def authenticate(self, request):
        token = request.headers.get('authorization', '')
        if not token.startswith('Bearer ') or not 20 <= len(token[7:]) <= 160:
            raise HTTPException(401, 'MCP连接未授权')
        state = self._load()
        c = next((c for c in state['connections'] if c.get('secret') and hmac.compare_digest(c['secret'].encode(), token[7:].encode())), None)
        if not state['enabled'] or not c or c['revoked']:
            raise HTTPException(403, 'MCP连接未启用或已撤销')
        return state, c

    def session(self, request, body):
        self._strict(body, ['client'], ['client'])
        self._strict(body['client'], ['name', 'version'], ['name', 'version'])
        if any(not isinstance(v, str) or len(v) > 120 for v in body['client'].values()):
            raise HTTPException(400, 'MCP客户端身份不正确')
        with self.lock:
            state, c = self.authenticate(request)
            runtime = self._runtime(state, c)
            return {key: runtime[key] for key in ('installation_id', 'server_version')} | {
                'tools': ['paperdesk_' + name for name in runtime['tools']],
                'connection_id': c['id'], 'scope_revision': c['scope_revision']}

    def tool(self, request, name, body):
        with self.lock:
            state, c = self.authenticate(request)
            if name not in TOOLS:
                return {'ok': False, 'status': 'failed', 'data': None,
                        'error': {'code': 'PERMISSION_DENIED', 'message': '此工具未交付或未获授权'}}
            runtime = self._runtime(state, c)
            if name in READ_TOOLS:
                result = self.reads.call_read_tool(name, body, self._public(c), runtime)
            elif name in READER_TOOLS and self.readers is not None:
                result = self.readers.call(name, body, self._public(c), runtime, str(request.base_url).rstrip('/'))
            elif name in TASK_TOOLS and self.tasks is not None:
                result = self.tasks.call(name, body, self._public(c), runtime)
            elif self.writes is None:
                result = {'ok': False, 'status': 'failed', 'data': None,
                          'error': {'code': 'PERMISSION_DENIED', 'message': '此工具未交付或未获授权'}}
            else:
                result = self.writes.call(name, body, self._public(c), runtime)
            c['last_call'] = time.time()
            c['last_error'] = (result.get('error') or {}).get('code', '')
            self._save(state)
        # A just-started import/export may finish within a moment; wait for it without holding the MCP lock.
        return self.tasks.wait(result) if name in TASK_TOOLS and self.tasks is not None else result

    def resource(self, request, body):
        self._strict(body, ['uri'], ['uri'])
        with self.lock:
            state, c = self.authenticate(request)
            if isinstance(body['uri'], str) and body['uri'].startswith('paperdesk://artifacts/') and self.tasks is not None:
                result = self.tasks.read_artifact(body['uri'], self._public(c), self._runtime(state, c))
            else:
                result = self.reads.read_resource(body['uri'], self._public(c), self._runtime(state, c))
            c['last_call'] = time.time()
            c['last_error'] = (result.get('error') or {}).get('code', '')
            self._save(state)
            return result

    def test(self, request, identifier, body):
        config = self.configuration(request, identifier, body)['configuration']
        probe = self.root / 'mcp/probe.mjs'
        if not probe.is_file():
            raise HTTPException(503, 'MCP协议测试工具尚未安装')
        env = {key: os.environ[key] for key in ('PATH', 'SystemRoot', 'TMPDIR') if key in os.environ}
        env.update(config['env'])
        try:
            result = subprocess.run([config['command'], str(probe)], env=env, cwd=str(self.root / 'mcp'),
                                    capture_output=True, text=True, timeout=15)
            payload = json.loads(result.stdout)
            if (result.returncode or not isinstance(payload, dict) or payload.get('ok') is not True
                    or not isinstance(payload.get('protocol_version'), str) or not payload['protocol_version']
                    or not isinstance(payload.get('tools'), list) or 'paperdesk_get_status' not in payload['tools']
                    or any(not isinstance(name, str) or name not in ['paperdesk_' + tool for tool in TOOLS] for name in payload['tools'])
                    or len(set(payload['tools'])) != len(payload['tools'])
                    or not isinstance(payload.get('server_version'), str) or not payload['server_version']):
                raise ValueError()
        except (subprocess.TimeoutExpired, OSError, ValueError):
            with self.lock:
                state = self._load()
                c = self._find(state, identifier)
                c.update(connected=False, last_error='PROTOCOL_TEST_FAILED')
                self._save(state)
            raise HTTPException(503, 'MCP协议连接测试失败，请检查依赖和服务')
        with self.lock:
            state = self._load()
            c = self._find(state, identifier)
            if not state['enabled'] or c['revoked']:
                raise HTTPException(409, '测试期间MCP连接已撤销或关闭')
            c.update(connected=True, last_error='')
            self._save(state)
        return {key: payload[key] for key in ('ok', 'protocol_version', 'tools', 'server_version')}


def build(ctx, save_settings):
    """The MCP access object of one data directory, with its read, write, reader and task tools.
    `save_settings(body)` is the settings domain's save for this `ctx`."""
    from backend.integrations.mcp.reads import ReadTools
    from backend.integrations.mcp.writes import WriteTools
    from backend.integrations.mcp.readers import ReaderHub
    from backend.integrations.mcp.tasks import TaskTools
    from backend.integrations.mcp.translations import TranslationTasks
    from backend.integrations.mcp.preferences import Preferences
    from backend.translation.transports import DICTIONARY_PROVIDERS, ENGINES, service_availability
    from backend.translation import history as translation_history
    from backend.translation import plans as translation_plans
    from backend.library import exports as paper_exports
    from backend.notes import exports as note_exports
    from backend.library import folders as library_folders
    from backend.library import pdf_import as paper_import
    from backend.library import records as library_records
    from backend.analysis import references as reference_parser
    from backend.integrations.mcp.reads import ReadError

    # Figures/references come from the background analysis (architecture 06 D4). An AI asking counts as an
    # explicit request; until the result exists the read says so instead of blocking or computing inline.
    def analysis(kind, pid):
        paper = ctx.paper(pid)
        state = ctx.analysis.request(kind, paper['sha256'], ctx.pdf_path(paper), 'explicit')
        if state['status'] != 'complete':
            failed = state['status'] == 'failed'
            raise ReadError('APP_UNAVAILABLE', 'PDF analysis failed; it can be retried.' if failed else 'PDF analysis is still running; retry shortly.',
                            retryable=bool(state.get('retryable', True)) if failed else True,
                            details={'object': kind, 'status': state['status'], 'done': state.get('done'), 'total': state.get('total')})
        return state['result']

    def figures(pid, include_hidden):
        return ctx.figures.overlay(pid, analysis('figures', pid), include_hidden)

    def references(pid):
        parsed = analysis('references', pid)
        with ctx.connect() as c:
            library = library_records.reference_targets(c)
        return reference_parser.with_local_matches(parsed, library, pid)

    preferences = Preferences(settings=ctx.get_settings, save=save_settings, engines=ENGINES,
                              availability=service_availability, dictionary_providers=DICTIONARY_PROVIDERS)
    reads = ReadTools(connect=ctx.connect, library_rows=library_records.library_rows,
                      memberships=library_folders.memberships, unpack=library_records.unpack,
                      figures=figures, references=references,
                      translations=translation_history.history, preferences=preferences)
    writes = WriteTools(app_context=ctx, connect=ctx.connect, lock=ctx.lock,
                        update_paper=library_records.update_paper_transaction, add_folder=library_folders.create,
                        folders=library_folders, library_rows=library_records.library_rows,
                        memberships=library_folders.memberships, unpack=library_records.unpack, preferences=preferences)
    access = McpAccess(ctx.data, ctx.root, reads, writes)
    access.readers = writes.commands = ReaderHub(connect=ctx.connect, lock=ctx.lock, access=access,
                                                 sources=lambda c, pid, refs: writes._sources(c, {'id': pid}, refs))

    def papers(c, identifiers):
        rows = []
        for identifier in identifiers:
            row = library_records.find(c, identifier, 'id,short_id,title,filename,authors,year,journal,doi')
            if row is None:
                raise ReadError('NOT_FOUND', 'Paper not found; nothing was started.', details={'object': 'paper', 'paper_id': identifier})
            rows.append(dict(row))
        return rows

    def folders_exist(ids):
        with ctx.connect() as c:
            return [fid for fid in ids if not library_folders.exists(c, fid)]

    def current_connection(identifier):
        try:
            state = access._load()
        except Unavailable:
            return None
        found = next((c for c in state['connections'] if c['id'] == identifier and not c['revoked']), None)
        return access._public(found) if state['enabled'] and found else None

    # MCP export kinds (PD-MCP-007) onto the functions the web export menu uses: per-paper kinds through the library's
    # single export dispatch, BibTeX of the listed papers, bilingual from notes, a table from this instance's figures.
    paper_kinds = {'original_pdf': 'original', 'annotated_pdf': 'pdf', 'notes_markdown': 'md', 'notes_html': 'html'}

    def export(kind, paper_ids, batch, figure_id):
        if kind == 'bibtex':
            return paper_exports.papers_bibtex(ctx, paper_ids)
        if kind in paper_kinds:
            return paper_exports.paper_export(ctx, paper_ids[0], paper_kinds[kind])
        if kind == 'bilingual_pdf':
            return note_exports.bilingual_export(ctx, paper_ids[0], batch)
        if kind == 'table_csv':
            return ctx.figures.table_csv_export(paper_ids[0], figure_id)
        raise InvalidInput('Unsupported export kind')

    access.tasks = writes.tasks = TaskTools(connect=ctx.connect, lock=ctx.lock,
                                            ingest=lambda raw, name, folders, attach_to, record: paper_import.ingest(ctx, raw, name, folders, attach_to, record=record),
                                            export=export,
                                            papers=papers, folders_exist=folders_exist, connection=current_connection,
                                            exports_dir=Path(ctx.data) / 'mcp-exports')
    access.tasks.readers = access.readers
    access.tasks.translations = TranslationTasks(access.tasks, plan=lambda body, target: translation_plans.translation_plan(ctx, body, target),
                                                 settings=lambda mode, service, target: translation_plans.effective_settings(ctx, mode, service, target),
                                                 current_settings=ctx.get_settings, paper=ctx.paper,
                                                 sources=lambda c, pid, refs: writes._sources(c, {'id': pid}, refs))
    return access


async def no_cache(request, call_next):
    """HTTP middleware: MCP responses are never cached."""
    response = await call_next(request)
    if request.url.path.startswith('/api/mcp/'):
        response.headers['Cache-Control'] = 'no-store'
    return response


def router(access):
    """HTTP routes of one `build()` access object: pairing admin, MCP session/tools and browser readers."""
    api = APIRouter()
    api.include_router(mcp_readers.router(access.readers))

    @api.post('/api/mcp/browser-session')
    def browser_session(request: Request):
        return access.browser_session(request)

    @api.get('/api/mcp/admin')
    def admin(request: Request):
        return access.admin_state(request)

    @api.put('/api/mcp/admin')
    def enabled(request: Request, body: dict):
        return access.enabled(request, body)

    @api.post('/api/mcp/connections')
    def create(request: Request, body: dict):
        return access.create(request, body)

    @api.patch('/api/mcp/connections/{identifier}')
    def modify(identifier: str, request: Request, body: dict):
        return access.modify(request, identifier, body)

    @api.post('/api/mcp/connections/{identifier}/revoke')
    def revoke(identifier: str, request: Request, body: dict):
        return access.modify(request, identifier, body, True)

    @api.post('/api/mcp/connections/{identifier}/configuration')
    def configuration(identifier: str, request: Request, body: dict):
        return access.configuration(request, identifier, body)

    @api.post('/api/mcp/connections/{identifier}/test')
    def test(identifier: str, request: Request, body: dict):
        return access.test(request, identifier, body)

    @api.post('/api/mcp/session')
    def session(request: Request, body: dict):
        return access.session(request, body)

    @api.post('/api/mcp/resources/read')
    def resource(request: Request, body: dict):
        return access.resource(request, body)

    @api.post('/api/mcp/tools/{name}')
    def tool(name: str, request: Request, body: dict):
        return access.tool(request, name, body)

    return api
