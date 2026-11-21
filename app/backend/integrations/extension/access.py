"""Paired browser-extension PDF import (PD-EXT-001 to 003).

Pairing: the settings page (admin session, `settings_admin`) asks for a one-time pairing code; the user types it
into the extension, which redeems it from its own `chrome-extension://<id>` origin. The server then binds that
origin to a new connection and returns a per-connection secret exactly once; only its SHA-256 is stored, in
`extension-connections.json` inside the data directory (never in library backups). Every later extension call
must come from the bound origin and carry the secret as a bearer token; revoking a connection blocks all further
calls without touching imported papers.

Import: the extension uploads PDF bytes it fetched with the browser's own access. The upload goes through the
same `paper_import.ingest` as the web import (validation, 80 MB / 1500 pages, SHA-256 de-duplication, no
folder). Each upload carries a client `request_id`; its outcome is recorded in `extension_imports` in the same
transaction, so a retry after a lost response returns the recorded result instead of importing again. The optional
`article_url` is the article page the user checked with "检查此页" before importing one of its declared PDFs; it is
recorded as the paper's web source through library.service in that same transaction (PD-EXT-001 来源记录). The PDF's
own address is never sent or stored: a PDF opened directly or downloaded has no known article page and its source
stays unknown. A missing, non-http(s) or over-long value records nothing and never fails the import; the same file
from several article pages keeps each page, and a retried request adds nothing.

The ledger outlives the paper (no cascade): once the user deletes that paper, the same request_id answers `deleted`,
never the old paper as a success and never a silent second import. Importing it again is a new request with a new
request_id, which goes through byte de-duplication like any other upload (HOF-20261119-001 r14).

Same title (PD-EXT-001 同标题冲突, HOF-20261119-001 r15). Every extension upload is validated, then de-duplicated by
its exact bytes as above ("existing", never a replacement). Different bytes are compared by title: the trusted titles
(`library.rules.comparison_titles`: the checked article page's structured title sent as `page_title`, and the PDF's
metadata title and first-page heading; never the file name, tab title or URL) are matched whole against every paper's
title. Without a trusted title, or when the page and the PDF disagree, nothing is created and the request becomes
pending `title` (the user confirms or edits the title, then `check`). When papers with the same title exist, it becomes
pending `same_title` with each candidate (title, authors, year, PDF or not, a revision of its title and file); the user
picks `replace` (PD-REF-003 `replace_pdf` on that paper only), `attach` (that paper has no PDF), or `keep` (nothing is
written). No candidate left (deleted or retitled meanwhile) offers `import`. The final write re-checks under the
library lock right before it writes: a candidate whose revision changed, a vanished one, or a new same-title paper
answers pending again with `changed`, never a silent overwrite; two concurrent same-title uploads create one paper.

A pending request's PDF is staged on the server, `extension-staging/<connection_id>-<token>.pdf` with its decision in
the matching `.json`, so a pending task survives a closed popup and browser or PaperDesk restarts without the
extension holding the bytes. Staging is outside the library and its backups. It is removed by `keep`, by a successful
`check`/`replace`/`attach`/`import`, and at start (`recover_staging`) when it is incomplete, settled in the ledger or
older than STAGING_SECONDS. Every final write records the request in the ledger in its own transaction, so retries and
double clicks replay the recorded outcome instead of writing twice; a failure leaves the library and the staged file as
they were, so the user can retry.
"""
import hashlib
import json
import os
import re
import secrets
import threading
import time
import uuid
from pathlib import Path

from fastapi import HTTPException

from backend.library import folders as library_folders
from backend.library import pdf_import as paper_import
from backend.library import records as library_records
from backend.library import rules as library_rules
from backend.library import service as library_service
from backend.settings.service import SESSION_SECONDS, BrowserAdmin
from backend.shared.errors import Conflict, DomainError, InvalidInput, NotFound, TooLarge

STATE_FILE = 'extension-connections.json'
EXTENSION_ORIGIN = re.compile(r'chrome-extension://[a-p]{32}')
EXTENSION_API = '/api/extension/v1/'
CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
CODE_LENGTH = 8
CODE_SECONDS = 600
CODE_ATTEMPTS = 5
REQUEST_ID = re.compile(r'[A-Za-z0-9._:-]{8,128}')
LEDGER_SECONDS = 180 * 86400
STAGING_DIR = 'extension-staging'
STAGING_SECONDS = 30 * 86400
MAX_PENDING = 50
OUTCOMES = ('imported', 'existing', 'replaced', 'attached')
ACTIONS = ('check', 'replace', 'attach', 'import', 'keep')

DENIED = '请在PaperDesk设置中管理浏览器扩展'
EXPIRED = '浏览器扩展管理会话已失效，请重新打开设置'
CORRUPT = '浏览器扩展连接配置损坏，请保留文件并检查'
UNPAIRED = '扩展尚未连接PaperDesk，请在设置中生成配对码后重新连接'
REVOKED = '此扩展连接已在PaperDesk设置中撤销，请重新配对'
WRONG_ORIGIN = '只有已配对的浏览器扩展可以提交'
BAD_CODE = '配对码无效或已过期，请在PaperDesk设置中重新生成'
NOT_PDF = '文件不是PDF（可能是登录页或错误页面）'
TOO_MANY_PENDING = '待处理的导入过多，请先在扩展中处理已有的待处理任务'


LEDGER_SCHEMA = '''CREATE TABLE {name}(
        connection_id TEXT NOT NULL, request_id TEXT NOT NULL, paper_id TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('imported','existing','replaced','attached')), created REAL NOT NULL,
        PRIMARY KEY(connection_id, request_id))'''


def migrate(c):
    row = c.execute("SELECT sql FROM sqlite_master WHERE type='table' AND name='extension_imports'").fetchone()
    if row is None:
        c.execute(LEDGER_SCHEMA.format(name='extension_imports'))
    elif 'REFERENCES' in row[0] or "'replaced'" not in row[0]:
        # One-time upgrade: the old ledger cascaded with the paper, so a deleted paper's request_id looked unsent, and
        # it knew only imported/existing (a same-title replacement or added PDF is recorded since r15).
        # Rebuilt in one transaction without the cascade and with the current outcomes, keeping every recorded one.
        if not c.in_transaction:
            c.execute('BEGIN')
        c.execute('DROP TABLE IF EXISTS extension_imports_next')
        c.execute(LEDGER_SCHEMA.format(name='extension_imports_next'))
        c.execute('INSERT INTO extension_imports_next SELECT connection_id, request_id, paper_id, status, created FROM extension_imports')
        c.execute('DROP TABLE extension_imports')
        c.execute('ALTER TABLE extension_imports_next RENAME TO extension_imports')


def is_extension_request(request):
    """Middleware exemption: extension API paths called from an extension origin. Authorization is checked later."""
    return request.url.path.startswith(EXTENSION_API) and bool(EXTENSION_ORIGIN.fullmatch(request.headers.get('origin', '')))


def _digest(secret):
    return hashlib.sha256(secret.encode()).hexdigest()


def normalize_code(value):
    return re.sub(r'[^A-Z0-9]', '', value.upper()) if isinstance(value, str) else ''


def _staging(ctx):
    return Path(ctx.data) / STAGING_DIR


def _revision(paper):
    """What the user saw of one same-title candidate: its id, title and current PDF."""
    return hashlib.sha256('\0'.join((paper['id'], paper['title'] or '', paper['sha256'] or '')).encode()).hexdigest()[:16]


def recover_staging(ctx):
    """At start: keep each complete pending upload; remove temporary files, halves of a pair, unreadable decisions,
    requests already settled in the ledger and staging older than STAGING_SECONDS. Returns {'kept': n, 'removed': n}."""
    folder = _staging(ctx)
    if not folder.is_dir():
        return {'kept': 0, 'removed': 0}
    kept = removed = 0
    limit = time.time() - STAGING_SECONDS
    with ctx.connect() as db:
        for path in sorted(folder.iterdir()):
            if path.suffix == '.json' and path.with_suffix('.pdf').is_file():
                try:
                    meta = json.loads(path.read_text())
                    settled = db.execute('SELECT 1 FROM extension_imports WHERE connection_id=? AND request_id=?',
                                         (meta['connection_id'], meta['request_id'])).fetchone()
                    fresh = meta['created'] >= limit and path.with_suffix('.pdf').stat().st_size == meta['size']
                except (OSError, ValueError, KeyError, TypeError):
                    settled, fresh = None, False
                if fresh and not settled:
                    kept += 1
                    continue
                path.with_suffix('.pdf').unlink(missing_ok=True)
                path.unlink(missing_ok=True)
                removed += 2
            elif path.suffix == '.pdf' and path.with_suffix('.json').is_file():
                continue
            elif path.is_file():
                path.unlink(missing_ok=True)
                removed += 1
    return {'kept': kept, 'removed': removed}


class ExtensionAccess:
    def __init__(self, ctx):
        self.ctx = ctx
        self.path = Path(ctx.data) / STATE_FILE
        self.manifest_path = Path(ctx.root) / 'extension' / 'manifest.json'
        self.lock = threading.RLock()
        self.admin = BrowserAdmin('paperdesk_extension_admin', '/api/extension', DENIED, EXPIRED)
        self.pairing = None  # {'digest', 'expires', 'attempts'}; only in memory, never persisted

    # Connection store ------------------------------------------------------------------------------------------

    def _load(self):
        if not self.path.exists():
            return {'connections': []}
        try:
            state = json.loads(self.path.read_text())
        except (ValueError, OSError):
            raise HTTPException(503, CORRUPT)
        keys = {'id', 'name', 'origin', 'secret_hash', 'revoked', 'revision', 'created', 'last_import', 'imported', 'last_error'}
        valid = isinstance(state, dict) and isinstance(state.get('connections'), list) and all(
            isinstance(c, dict) and set(c) == keys and all(isinstance(c[k], str) for k in ('id', 'name', 'origin', 'secret_hash', 'revision', 'last_error'))
            and type(c['revoked']) is bool and isinstance(c['created'], (int, float)) and type(c['imported']) is int
            and (c['last_import'] is None or isinstance(c['last_import'], (int, float)))
            for c in state['connections'])
        if not valid:
            raise HTTPException(503, CORRUPT)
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
    def _public(c):
        return {key: c[key] for key in ('id', 'name', 'origin', 'revoked', 'revision', 'created', 'last_import', 'imported', 'last_error')}

    @staticmethod
    def _strict(body, keys, required=()):
        if not isinstance(body, dict) or set(body) - set(keys) or set(required) - set(body):
            raise HTTPException(400, '扩展参数不正确')

    def _manifest(self):
        try:
            manifest = json.loads(self.manifest_path.read_text())
        except (OSError, ValueError):
            return None
        return {key: manifest.get(key) for key in ('name', 'version', 'minimum_chrome_version', 'permissions', 'host_permissions', 'optional_host_permissions')}

    # Settings (admin session) ----------------------------------------------------------------------------------

    def admin_state(self, request):
        self.admin.check(request)
        with self.lock:
            state = self._load()
            pending = self.pairing if self.pairing and self.pairing['expires'] > time.time() else None
            return {'connections': [self._public(c) for c in state['connections']],
                    'pairing': {'expires_at': pending['expires']} if pending else None,
                    'extension': {'path': str(self.manifest_path.parent), 'manifest': self._manifest()}}

    def create_code(self, request, body):
        self.admin.check(request)
        self._strict(body, [])
        code = ''.join(secrets.choice(CODE_ALPHABET) for _ in range(CODE_LENGTH))
        with self.lock:
            self.pairing = {'digest': _digest(code), 'expires': time.time() + CODE_SECONDS, 'attempts': 0}
            return {'code': code[:4] + '-' + code[4:], 'expires_at': self.pairing['expires']}

    def cancel_code(self, request, body):
        self.admin.check(request)
        self._strict(body, [])
        with self.lock:
            self.pairing = None
        return {'pairing': None}

    def revoke(self, request, identifier, body):
        self.admin.check(request)
        self._strict(body, ['expected_revision'], ['expected_revision'])
        with self.lock:
            state = self._load()
            c = next((c for c in state['connections'] if c['id'] == identifier), None)
            if not c:
                raise HTTPException(404, '扩展连接不存在')
            if c['revision'] != body['expected_revision']:
                raise HTTPException(409, '扩展连接已在其他入口修改，请重新载入')
            if c['revoked']:
                raise HTTPException(409, '此扩展连接已撤销')
            c.update(revoked=True, revision=uuid.uuid4().hex)
            self._save(state)
            return self._public(c)

    # Extension side ----------------------------------------------------------------------------------------------

    @staticmethod
    def _origin(request):
        origin = request.headers.get('origin', '')
        if not EXTENSION_ORIGIN.fullmatch(origin):
            raise HTTPException(403, WRONG_ORIGIN)
        return origin

    def pair(self, request, body):
        origin = self._origin(request)
        self._strict(body, ['code', 'name'], ['code'])
        name = body.get('name', 'Chrome')
        if not isinstance(name, str) or not name.strip() or len(name.strip()) > 80 or any(ord(ch) < 32 for ch in name):
            raise HTTPException(400, '扩展名称需为1至80个可读字符')
        code = normalize_code(body['code'])
        with self.lock:
            pending = self.pairing
            if not pending or pending['expires'] < time.time():
                self.pairing = None
                raise HTTPException(403, BAD_CODE)
            if len(code) != CODE_LENGTH or not secrets.compare_digest(_digest(code), pending['digest']):
                pending['attempts'] += 1
                if pending['attempts'] >= CODE_ATTEMPTS:
                    self.pairing = None  # Too many wrong guesses: the user must generate a new code.
                raise HTTPException(403, BAD_CODE)
            self.pairing = None
            state = self._load()
            # One extension install holds one secret: re-pairing the same origin retires its older connection.
            for c in state['connections']:
                if c['origin'] == origin and not c['revoked']:
                    c.update(revoked=True, revision=uuid.uuid4().hex)
            secret = secrets.token_urlsafe(32)
            connection = {'id': uuid.uuid4().hex, 'name': name.strip(), 'origin': origin, 'secret_hash': _digest(secret),
                          'revoked': False, 'revision': uuid.uuid4().hex, 'created': time.time(), 'last_import': None,
                          'imported': 0, 'last_error': ''}
            state['connections'].append(connection)
            self._save(state)
        return {'connection_id': connection['id'], 'name': connection['name'], 'secret': secret}

    def authenticate(self, request):
        origin = self._origin(request)
        token = request.headers.get('authorization', '')
        if not token.startswith('Bearer ') or not 20 <= len(token[7:]) <= 200:
            raise HTTPException(401, UNPAIRED)
        digest = _digest(token[7:])
        state = self._load()
        c = next((c for c in state['connections'] if secrets.compare_digest(c['secret_hash'], digest)), None)
        if not c:
            raise HTTPException(401, UNPAIRED)
        if c['revoked']:
            raise HTTPException(403, REVOKED)
        if c['origin'] != origin:
            raise HTTPException(403, WRONG_ORIGIN)
        return c

    def connection(self, request, body):
        self._strict(body, [])
        c = self.authenticate(request)
        return {'connection_id': c['id'], 'name': c['name']}

    @staticmethod
    def _request_id(value):
        if not isinstance(value, str) or not REQUEST_ID.fullmatch(value):
            raise HTTPException(400, 'request_id 需为8至128个字母、数字或 ._:- 字符')
        return value

    @staticmethod
    def _outcome(c, connection_id, request_id):
        """Recorded result of one request: imported/existing with its paper, `deleted` once that paper is gone, or None."""
        row = c.execute('SELECT status, paper_id FROM extension_imports WHERE connection_id=? AND request_id=?',
                        (connection_id, request_id)).fetchone()
        if row is None:
            return None
        paper = library_records.summary(c, row['paper_id'])
        if paper is None:
            return {'request_id': request_id, 'status': 'deleted', 'paper': {'id': row['paper_id']}}
        return {'request_id': request_id, 'status': row['status'],
                'paper': {'id': paper['id'], 'short_id': paper['short_id'], 'title': paper['title'], 'pages': paper['pages']}}

    def lookup(self, request, body):
        """Current state of one request: imported/existing/replaced/attached, deleted, pending (with its fresh
        candidates), or unknown (never received, or record expired).

        `paper_id`, the paper this request reported earlier, lets a request whose ledger row was lost with the old
        cascading ledger still be confirmed as deleted. It never confirms a paper as present by itself.
        """
        self._strict(body, ['request_id', 'paper_id'], ['request_id'])
        c = self.authenticate(request)
        request_id = self._request_id(body['request_id'])
        paper_id = body.get('paper_id')
        if paper_id is not None and (not isinstance(paper_id, str) or not 0 < len(paper_id) <= 128):
            raise HTTPException(400, '扩展参数不正确')
        with self.ctx.connect() as db:
            found = self._outcome(db, c['id'], request_id)
            if not found:
                staged = self._read_staged(c['id'], request_id)
                if staged:
                    found = self._pending(db, staged)
            if not found and paper_id and not library_records.exists(db, paper_id):
                found = {'request_id': request_id, 'status': 'deleted', 'paper': {'id': paper_id}}
        return dict(found, replayed=True) if found else {'request_id': request_id, 'status': 'unknown'}

    def _note(self, connection_id, status='', error=''):
        """Connection summary for settings: last accepted submission, count of new papers, last failure."""
        with self.lock:
            state = self._load()
            c = next((c for c in state['connections'] if c['id'] == connection_id), None)
            if c is None:
                return
            if status:
                c.update(last_import=time.time(), imported=c['imported'] + (status == 'imported'), last_error='')
            else:
                c['last_error'] = error[:200]
            self._save(state)

    # Staged pending uploads -----------------------------------------------------------------------------------------

    def _staged_path(self, connection_id, request_id):
        token = hashlib.sha256(request_id.encode()).hexdigest()[:32]
        return _staging(self.ctx) / (connection_id + '-' + token + '.json')

    def _read_staged(self, connection_id, request_id):
        """The decision of one pending upload, or None (no complete staging for this request)."""
        path = self._staged_path(connection_id, request_id)
        try:
            meta = json.loads(path.read_text())
            if meta['request_id'] != request_id or path.with_suffix('.pdf').stat().st_size != meta['size']:
                return None
        except (OSError, ValueError, KeyError, TypeError):
            return None
        return meta

    @staticmethod
    def _write_file(path, data):
        temporary = path.with_name(path.name + '.tmp')
        fd = os.open(temporary, os.O_CREAT | os.O_TRUNC | os.O_WRONLY, 0o600)
        try:
            with os.fdopen(fd, 'wb') as output:
                output.write(data)
                output.flush()
                os.fsync(output.fileno())
            os.replace(temporary, path)
        finally:
            temporary.unlink(missing_ok=True)

    def _save_staged(self, meta):
        meta['updated'] = time.time()
        self._write_file(self._staged_path(meta['connection_id'], meta['request_id']), json.dumps(meta, ensure_ascii=False).encode())

    def _stage(self, raw, meta):
        """Keep the PDF and its decision until the user settles it: the PDF first, the decision last (what makes it pending)."""
        folder = _staging(self.ctx)
        folder.mkdir(exist_ok=True)
        path = self._staged_path(meta['connection_id'], meta['request_id'])
        if not path.exists() and len(list(folder.glob(meta['connection_id'] + '-*.json'))) >= MAX_PENDING:
            raise Conflict(TOO_MANY_PENDING)
        self._write_file(path.with_suffix('.pdf'), raw)
        meta['created'] = time.time()
        self._save_staged(meta)

    def _discard(self, connection_id, request_id):
        """Remove only this request's staged files; a failed removal is left to the next start."""
        path = self._staged_path(connection_id, request_id)
        for item in (path, path.with_suffix('.pdf')):
            try:
                item.unlink(missing_ok=True)
            except OSError:
                pass

    def _pending(self, db, meta, changed=False):
        """A pending request as the extension shows it; same-title candidates are read fresh from the library."""
        papers = library_records.same_title(db, meta['titles']) if meta['kind'] == 'same_title' else []
        return {'request_id': meta['request_id'], 'status': 'pending', 'pending': {
            'kind': meta['kind'], 'reason': meta['reason'], 'title': meta['titles'][0] if meta['titles'] else meta['suggestion'],
            'suggestion': meta['suggestion'], 'alternatives': meta['alternatives'], 'filename': meta['filename'], 'changed': changed,
            'papers': [{'id': p['id'], 'short_id': p['short_id'], 'title': p['title'], 'authors': p['authors'][:3],
                        'more_authors': len(p['authors']) > 3, 'year': p['year'], 'has_pdf': p['has_pdf'], 'revision': _revision(p)}
                       for p in papers]}}

    # Import -------------------------------------------------------------------------------------------------------

    def _recorder(self, connection_id, request_id, outcome, status, source_url=''):
        """The ledger write run inside the library write's own transaction; `status(result)` names the outcome."""
        def record(db, result):
            db.execute('DELETE FROM extension_imports WHERE created<?', (time.time() - LEDGER_SECONDS,))
            db.execute('INSERT OR IGNORE INTO extension_imports VALUES(?,?,?,?,?)',
                       (connection_id, request_id, result['paper']['id'], status(result), time.time()))
            stored = self._outcome(db, connection_id, request_id)
            if stored['paper']['id'] != result['paper']['id']:
                raise Conflict('此 request_id 已用于另一份 PDF')
            if source_url:
                library_service.add_source(db, result['paper']['id'], 'web', source_url)
            outcome.update(stored)
        return record

    def _ingest(self, connection_id, request_id, raw, name, url, **options):
        """Import as a new paper (or the byte duplicate) with the ledger row; returns the recorded outcome."""
        outcome = {}
        record = self._recorder(connection_id, request_id, outcome, lambda result: 'existing' if result['duplicate'] else 'imported')
        paper_import.ingest(self.ctx, raw, name, record=record, source=('web', url) if url else None, **options)
        return outcome

    def submit(self, request, request_id, upload, article_url='', page_title=''):
        c = self.authenticate(request)
        request_id = self._request_id(request_id)
        with self.ctx.connect() as db:
            found = self._outcome(db, c['id'], request_id)
            staged = None if found else self._read_staged(c['id'], request_id)
            if staged:
                found = self._pending(db, staged)
        if found:
            # The earlier attempt was committed (or is pending) and its response was lost. If that paper has been
            # deleted since, the answer is `deleted`: never the old paper as a success and never a re-import under the
            # same request_id.
            return dict(found, replayed=True)
        raw = upload.file.read(paper_import.MAX_BYTES + 1)
        name = Path(upload.filename or '').name[:200] or 'document.pdf'
        try:
            if len(raw) > paper_import.MAX_BYTES:
                raise TooLarge('单个 PDF 最大 80 MB')
            if b'%PDF-' not in raw[:1024]:
                raise InvalidInput(NOT_PDF)
            outcome = self._decide(c['id'], request_id, raw, name, library_service.web_url(article_url),
                                   page_title if isinstance(page_title, str) else '')
        except DomainError as error:
            self._note(c['id'], error=error.message)
            raise
        if outcome['status'] != 'pending':
            self._note(c['id'], status=outcome['status'])
        return dict(outcome, replayed=False)

    def _decide(self, connection_id, request_id, raw, name, url, page_title):
        """Bytes first (same file: existing), then the title: pending title, pending same_title, or a new paper."""
        digest = hashlib.sha256(raw).hexdigest()
        with self.ctx.connect() as db:
            known = library_records.with_pdf(db, digest)
        if known:
            return self._ingest(connection_id, request_id, raw, name, url)
        parsed = paper_import.read_pdf(raw, name)  # validation: readable, unencrypted, page limit
        judged = library_rules.comparison_titles(page_title, parsed['title_evidence'], name)
        meta = {'connection_id': connection_id, 'request_id': request_id, 'sha256': digest, 'size': len(raw), 'filename': name,
                'article_url': url, 'titles': judged['titles'], 'reason': judged['reason'], 'suggestion': judged['suggestion'],
                'alternatives': judged['alternatives'], 'kind': 'title' if judged['reason'] else 'same_title'}
        if meta['kind'] == 'same_title':
            # Atomic re-check right before the write: two same-title uploads cannot both create a paper.
            with self.ctx.lock:
                with self.ctx.connect() as db:
                    held = not library_records.with_pdf(db, digest) and library_records.same_title(db, judged['titles'])
                if not held:
                    return self._ingest(connection_id, request_id, raw, name, url, parsed=parsed)
        self._stage(raw, meta)
        with self.ctx.connect() as db:
            return self._pending(db, meta)

    def resolve(self, request, body):
        """The user's choice for a pending request (PD-EXT-001 冲突交互): check | replace | attach | import | keep."""
        self._strict(body, ['request_id', 'action', 'paper_id', 'revision', 'title'], ['request_id', 'action'])
        c = self.authenticate(request)
        request_id = self._request_id(body['request_id'])
        action = body['action']
        if action not in ACTIONS:
            raise HTTPException(400, '扩展参数不正确')
        for key in ('paper_id', 'revision', 'title'):
            if key in body and (not isinstance(body[key], str) or len(body[key]) > 1200):
                raise HTTPException(400, '扩展参数不正确')
        with self.ctx.lock:
            with self.ctx.connect() as db:
                found = self._outcome(db, c['id'], request_id)
            if found:
                return dict(found, replayed=True)  # already settled: a retry or a second click writes nothing
            staged = self._read_staged(c['id'], request_id)
            if staged is None:
                status = 'discarded' if action == 'keep' else 'unknown'
                return {'request_id': request_id, 'status': status, 'replayed': True}
            if action == 'keep':
                self._discard(c['id'], request_id)
                return {'request_id': request_id, 'status': 'discarded', 'replayed': False}
            try:
                outcome = self._settle(c['id'], staged, body)
            except DomainError as error:
                self._note(c['id'], error=error.message)
                raise
        if outcome['status'] in OUTCOMES:
            self._discard(c['id'], request_id)
            self._note(c['id'], status=outcome['status'])
        return dict(outcome, replayed=False)

    def _settle(self, connection_id, staged, body):
        """Runs under the library lock: re-checks the bytes, the title and the chosen paper, then writes once."""
        request_id, name, url = staged['request_id'], staged['filename'], staged['article_url']
        try:
            raw = self._staged_path(connection_id, request_id).with_suffix('.pdf').read_bytes()
        except OSError:
            raw = b''
        if hashlib.sha256(raw).hexdigest() != staged['sha256']:
            self._discard(connection_id, request_id)
            return {'request_id': request_id, 'status': 'unknown'}  # the staged file is gone or changed: fetch again
        with self.ctx.connect() as db:
            if library_records.with_pdf(db, staged['sha256']):
                # The same file reached the library meanwhile: byte de-duplication wins, nothing is replaced.
                return self._ingest(connection_id, request_id, raw, name, url)
            action = body['action']
            if action == 'check':
                if staged['kind'] != 'title':
                    raise Conflict('这项导入不需要确认标题')
                title = re.sub(r'\s+', ' ', body.get('title', '')).strip()
                if not library_rules.title_key(title) or len(title) > library_rules.MAX_TITLE:
                    raise InvalidInput('请填写论文的实际标题（最多 600 字）')
                staged.update(kind='same_title', titles=[title], reason='', suggestion=title, alternatives=[])
                if library_records.same_title(db, [title]):
                    self._save_staged(staged)
                    return self._pending(db, staged)
                return self._ingest(connection_id, request_id, raw, name, url, title=title)
            if staged['kind'] != 'same_title':
                raise Conflict('请先确认论文标题')
            matches = library_records.same_title(db, staged['titles'])
            if action == 'import':
                if matches:
                    return self._pending(db, staged, changed=True)
                return self._ingest(connection_id, request_id, raw, name, url)
            target = next((p for p in matches if p['id'] == body.get('paper_id')), None)
            if target is None or _revision(target) != body.get('revision') or target['has_pdf'] != (action == 'replace'):
                return self._pending(db, staged, changed=True)
        outcome = {}
        if action == 'replace':
            record = self._recorder(connection_id, request_id, outcome, lambda result: 'replaced', url)
            paper_import.replace_pdf(self.ctx, target['id'], raw, name, record=record)
        else:
            record = self._recorder(connection_id, request_id, outcome, lambda result: 'existing' if result['duplicate'] else 'attached')
            paper_import.ingest(self.ctx, raw, name, attach_to=target['id'], record=record, source=('web', url) if url else None)
        if not outcome:
            raise NotFound('文献不存在')
        return outcome

    MAX_TARGETS = 200

    def _own_paper(self, db, connection_id, request_id):
        found = self._outcome(db, connection_id, request_id)
        if not found or found['status'] == 'deleted':
            raise HTTPException(404, '找不到这次导入的文献，可能已在PaperDesk中删除')
        return found

    @staticmethod
    def _membership(db, found):
        """Current truth for one paper: the folder tree plus the ids in paper_folders (never a client cache)."""
        rows = library_folders.tree(db)
        ids = library_folders.paper_folder_ids(db, found['paper']['id'])
        paper = {key: found['paper'][key] for key in ('id', 'short_id', 'title')}
        return {'request_id': found['request_id'], 'paper': paper, 'folders': rows, 'folder_ids': ids}

    def membership(self, request, body):
        """Read the paper's current folder membership and the folder tree (only papers this connection imported)."""
        self._strict(body, ['request_id'], ['request_id'])
        c = self.authenticate(request)
        request_id = self._request_id(body['request_id'])
        with self.ctx.connect() as db:
            return self._membership(db, self._own_paper(db, c['id'], request_id))

    def add_to_folders(self, request, body):
        """Explicit user action in the extension: add several folders to a paper this connection imported.

        All targets are validated and written in one transaction: any missing target fails the whole request and
        nothing is written. Only adds: existing memberships (including ones added elsewhere meanwhile) are never
        removed, and repeating the request changes nothing. Returns the fresh membership read after the write.
        """
        self._strict(body, ['request_id', 'folder_ids'], ['request_id', 'folder_ids'])
        c = self.authenticate(request)
        request_id = self._request_id(body['request_id'])
        targets = body['folder_ids']
        if not isinstance(targets, list) or not targets or len(targets) > self.MAX_TARGETS or not all(isinstance(fid, str) and fid for fid in targets):
            raise HTTPException(400, '请选择要加入的文件夹')
        targets = list(dict.fromkeys(targets))
        with self.ctx.lock, self.ctx.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            found = self._own_paper(db, c['id'], request_id)
            if not library_records.add_to_folders(db, found['paper']['id'], targets):
                raise HTTPException(409, '所选文件夹已在PaperDesk中删除，未加入任何文件夹，请重新选择')
            return self._membership(db, found)
