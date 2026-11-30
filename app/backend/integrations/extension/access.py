"""Paired browser-extension PDF import (PD-EXT-001 to 003).

Pairing: the settings page (admin session, `settings_admin`) asks for a one-time pairing code; the user types it
into the extension, which redeems it from its own `chrome-extension://<id>` origin. The server then binds that
origin to a new connection and returns a per-connection secret exactly once; only its SHA-256 is stored, in
`extension-connections.json` inside the data directory (never in library backups). Every later extension call
must come from the bound origin and carry the secret as a bearer token; revoking a connection blocks all further
calls without touching imported papers.

Import: the extension uploads PDF bytes it fetched with the browser's own access, only after the user chose
"保存到文献库" for that PDF (PD-EXT-001 r18: nothing is imported on discovery). The upload goes through the same
`library.pending_imports` judgement as the web import (validation, 80 MB / 1500 pages, SHA-256 de-duplication). The
optional `folder_ids` (a JSON list) are the folders the user chose before saving; none means 未分类. A new paper gets
them in its own transaction; identical bytes wait for Replace / Keep (below) and either choice adds the still existing
ones to the paper already there; a same-title wait keeps them for a new paper only (replace / keep of different bytes
never change memberships); a folder deleted before the save fails the whole save and writes nothing. The folder tree for that choice is read through `folders` (any paired connection; no paper needed).
Each upload carries a client `request_id`; its outcome is recorded in `extension_imports` in the same
transaction, so a retry after a lost response returns the recorded result instead of importing again.
`page_url` is the page the user was on when the PDF was found: the article page (检查此页) or the PDF page itself. Its
safe form (`library.rules.safe_source_url`: credentials and secret parameters removed; a temporary signed link has
none) becomes the current source of the PDF this request writes, in that same transaction (PD-EXT-001 来源记录,
library.service). Never the downloaded file's address, a referrer or a DOI; a missing, non-http(s), signed or over-long
value records nothing (the source stays unknown) and never fails the import.

Update check (PD-EXT-001 同一网址再次检查更新, HOF-20261119-001 r25): the user's "检查更新" on a row already in the library
fetches that URL's current PDF again and uploads it under a new `request_id` with `update_of`, the id of the paper that
row reported. Only a paper this extension install imported (a ledger row of any of its connections, `_owners`) that
still exists may be named; anything else is 404 and nothing is read or written. `folder_ids` cannot be combined with it
(an update check never changes folders). The library judges it (`pending_imports.submit(update_of=...)`): identical
bytes wait as a same-file decision (below); different bytes wait for Replace / Keep on that paper only, with
`title_match`, and never create a paper. A replace records `page_url` as the new current source like any replace.

Same file (HOF-20261119-001, the user's decision to always be offered Replace): this adapter submits with
`ask_same_file`, so a PDF whose exact bytes are already in the library, from a normal save or an update check, waits as
pending kind `same_title` with `same_file: true` and the paper owning those bytes as the only candidate. `replace`
writes no PDF bytes (file, notes and anchors unchanged), makes `page_url` the paper's current source, applies the venue
rule of a replace and records `replaced`; `keep` writes nothing but the ledger row and records `existing` (the row is
"已在文献库" as before). Both add the folders chosen before saving that still exist.

Connections: re-pairing the same extension (its chrome-extension origin) retires its older connection, and the
extension keeps its task list. A recorded outcome is therefore read for any connection of the same origin
(`_owners`), so after "更换连接" earlier imports still answer lookups and folder reads instead of 404 (the folder
loading failure of HOF-20261119-001 r18), and a retry is never imported twice under a new connection.

The ledger outlives the paper (no cascade): once the user deletes that paper, the same request_id answers `deleted`,
never the old paper as a success and never a silent second import. Importing it again is a new request with a new
request_id, which goes through byte de-duplication like any other upload (HOF-20261119-001 r14).

Same title (PD-EXT-001 同标题冲突/冲突交互/后台及并发, HOF-20261119-001 r15/r16). The judgement, the waiting uploads and
their staging belong to the library (`library.pending_imports`), shared with the library's own upload so local and
extension imports follow one rule: bytes first ("existing"), then the trusted titles (the checked article page's
structured title sent as `page_title`, the PDF's metadata title and first-page heading; never the file name), pending
`title` or `same_title` with fresh candidates, and `resolve` with check / replace / attach / import / keep re-checked
under the library lock. This adapter keys a waiting upload by its connection (owner) and request_id, and records every
written outcome in its ledger inside the library write's own transaction, so retries and double clicks replay the
recorded outcome instead of writing twice.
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
from backend.library import pending_imports
from backend.library import pdf_import as paper_import
from backend.library import records as library_records
from backend.library import rules as library_rules
from backend.library import service as library_service
from backend.settings.service import SESSION_SECONDS, BrowserAdmin
from backend.shared.errors import Conflict, DomainError, InvalidInput, TooLarge

STATE_FILE = 'extension-connections.json'
EXTENSION_ORIGIN = re.compile(r'chrome-extension://[a-p]{32}')
EXTENSION_API = '/api/extension/v1/'
CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
CODE_LENGTH = 8
CODE_SECONDS = 600
CODE_ATTEMPTS = 5
REQUEST_ID = re.compile(r'[A-Za-z0-9._:-]{8,128}')
LEDGER_SECONDS = 30 * 86400

DENIED = '请在PaperDesk设置中管理浏览器扩展'
EXPIRED = '浏览器扩展管理会话已失效，请重新打开设置'
CORRUPT = '浏览器扩展连接配置损坏，请保留文件并检查'
UNPAIRED = '扩展尚未连接PaperDesk，请在设置中生成配对码后重新连接'
REVOKED = '此扩展连接已在PaperDesk设置中撤销，请重新配对'
WRONG_ORIGIN = '只有已配对的浏览器扩展可以提交'
BAD_CODE = '配对码无效或已过期，请在PaperDesk设置中重新生成'
NOT_PDF = '文件不是PDF（可能是登录页或错误页面）'


LEDGER_SCHEMA = '''CREATE TABLE {name}(
        connection_id TEXT NOT NULL, request_id TEXT NOT NULL, paper_id TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('imported','existing','replaced','attached','discarded')), created REAL NOT NULL,
        PRIMARY KEY(connection_id, request_id))'''


def migrate(c):
    row = c.execute("SELECT sql FROM sqlite_master WHERE type='table' AND name='extension_imports'").fetchone()
    if row is None:
        c.execute(LEDGER_SCHEMA.format(name='extension_imports'))
    elif 'REFERENCES' in row[0] or "'discarded'" not in row[0]:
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
        from backend.shared import request_identity
        try:
            request_identity.issued_at(value)
        except ValueError as error:
            raise HTTPException(400, str(error))
        return value

    @staticmethod
    def _fresh_request(value):
        from backend.shared import request_identity
        try:
            request_identity.require_executable(value)
        except ValueError as error:
            raise HTTPException(410, str(error))

    def _owners(self, connection):
        """Every connection id of this extension install (same origin, current and retired by re-pairing)."""
        state = self._load()
        return [c['id'] for c in state['connections'] if c['origin'] == connection['origin']] or [connection['id']]

    @staticmethod
    def _outcome(c, owners, request_id):
        """Recorded result of one request under any of `owners` (connection ids): imported/existing with its paper,
        `deleted` once that paper is gone, or None."""
        owners = [owners] if isinstance(owners, str) else list(owners)
        row = c.execute('SELECT status, paper_id FROM extension_imports WHERE request_id=? AND created>? AND connection_id IN (%s) ORDER BY created LIMIT 1'
                        % ','.join('?' * len(owners)), [request_id, time.time() - 30 * 86400, *owners]).fetchone()
        if row is None:
            return None
        if row['status'] == 'discarded':
            return {'request_id': request_id, 'status': 'discarded'}
        paper = library_records.summary(c, row['paper_id'])
        if paper is None:
            return {'request_id': request_id, 'status': 'deleted', 'paper': {'id': row['paper_id']}}
        return {'request_id': request_id, 'status': row['status'],
                'paper': {'id': paper['id'], 'title': paper['title'], 'pages': paper['pages']}}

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
            found = self._outcome(db, self._owners(c), request_id)
        if not found:
            waiting = pending_imports.pending(self.ctx, c['id'], request_id)
            found = waiting and dict(waiting, request_id=request_id)
        with self.ctx.connect() as db:
            if not found and paper_id and not library_records.exists(db, paper_id):
                found = {'request_id': request_id, 'status': 'deleted', 'paper': {'id': paper_id}}
        if found:
            return dict(found, replayed=True)
        # Unknown alone cannot distinguish an executable same-key retry from an
        # expired receipt. Only the server evaluates this window; submit still
        # rechecks it after replaying any result that arrived in the meantime.
        from backend.shared import request_identity
        try:
            request_identity.require_executable(request_id)
            can_submit = True
        except ValueError:
            can_submit = False
        return {'request_id': request_id, 'status': 'unknown', 'can_submit': can_submit}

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

    # Import -------------------------------------------------------------------------------------------------------

    def _recorder(self, connection_id, request_id, outcome):
        """The ledger write run inside the library write's own transaction."""
        def record(db, status, paper):
            db.execute('INSERT OR IGNORE INTO extension_imports VALUES(?,?,?,?,?)',
                       (connection_id, request_id, paper['id'], status, time.time()))
            stored = self._outcome(db, connection_id, request_id)
            if status != 'discarded' and stored['paper']['id'] != paper['id']:
                raise Conflict('此 request_id 已用于另一份 PDF')
            outcome.update(stored)
        return record

    @staticmethod
    def _answer(request_id, result, outcome):
        """The library's result as the extension sees it: the ledger outcome of a write, or the pending/other state."""
        if result['status'] in pending_imports.OUTCOMES:
            return outcome
        return {'request_id': request_id, 'status': result['status'], **({'pending': result['pending']} if 'pending' in result else {})}

    @classmethod
    def _folder_ids(cls, value):
        """The folders chosen before saving: '' (none, 未分类) or a JSON list of up to MAX_TARGETS folder ids."""
        if value in ('', None):
            return []
        try:
            ids = json.loads(value)
        except (TypeError, ValueError):
            ids = None
        if not isinstance(ids, list) or len(ids) > cls.MAX_TARGETS or not all(isinstance(fid, str) and 0 < len(fid) <= 128 for fid in ids):
            raise HTTPException(400, '请选择要加入的文件夹')
        return list(dict.fromkeys(ids))

    def _update_target(self, owners, update_of):
        """The paper an update check names: '' for none; otherwise one this install imported that still exists, else 404."""
        if update_of in ('', None):
            return None
        if not isinstance(update_of, str) or len(update_of) > 128:
            raise HTTPException(400, '扩展参数不正确')
        with self.ctx.connect() as db:
            imported = db.execute('SELECT 1 FROM extension_imports WHERE paper_id=? AND connection_id IN (%s) LIMIT 1' % ','.join('?' * len(owners)),
                                  [update_of, *owners]).fetchone()
            if not imported or not library_records.exists(db, update_of):
                raise HTTPException(404, pending_imports.UPDATE_GONE)
        return update_of

    @staticmethod
    def _page_authors(value):
        if not isinstance(value, str) or not value or len(value) > 200_000:
            return []
        try:
            return library_rules.page_authors(json.loads(value))
        except ValueError:
            return []

    def submit(self, request, request_id, upload, page_url='', page_title='', folder_ids='', page_venue='', update_of='', page_authors=''):
        c = self.authenticate(request)
        request_id = self._request_id(request_id)
        folders = self._folder_ids(folder_ids)
        if update_of and folders:
            raise HTTPException(400, '检查更新不改变文件夹')
        with self.ctx.connect() as db:
            found = self._outcome(db, self._owners(c), request_id)
        if not found:
            waiting = pending_imports.pending(self.ctx, c['id'], request_id)
            found = waiting and dict(waiting, request_id=request_id)
        if found:
            # The earlier attempt was committed (or is pending) and its response was lost. If that paper has been
            # deleted since, the answer is `deleted`: never the old paper as a success and never a re-import under the
            # same request_id.
            return dict(found, replayed=True)
        self._fresh_request(request_id)
        target = self._update_target(self._owners(c), update_of)
        raw = upload.file.read(paper_import.MAX_BYTES + 1)
        name = Path(upload.filename or '').name[:200] or 'document.pdf'
        outcome = {}
        try:
            if len(raw) > paper_import.MAX_BYTES:
                raise TooLarge('单个 PDF 最大 80 MB')
            if b'%PDF-' not in raw[:1024]:
                raise InvalidInput(NOT_PDF)
            # Only the safe address (no credentials, signatures or tokens) ever reaches staging or the library.
            url = library_rules.safe_source_url(page_url)
            # page_venue: the article page's structured venue (optional; PD-LIB-003). Unusable or unmatched values are ignored.
            venue = page_venue if isinstance(page_venue, str) and len(page_venue) <= 1000 else ''
            # page_authors: the article page's author values as a JSON array (optional; PD-EXT-001). Unusable or
            # unmatched values are ignored and the PDF's own authors are used.
            authors = self._page_authors(page_authors)
            result = pending_imports.submit(self.ctx, raw, name, c['id'], request_id, page_title if isinstance(page_title, str) else '',
                                            ('web', url) if url else None, folders=folders, record=self._recorder(c['id'], request_id, outcome),
                                            page_venue=venue, page_authors=authors, update_of=target, ask_same_file=True)
        except DomainError as error:
            self._note(c['id'], error=error.message)
            raise
        answer = self._answer(request_id, result, outcome)
        if answer['status'] != 'pending':
            self._note(c['id'], status=answer['status'])
        return dict(answer, replayed=False)

    def resolve(self, request, body):
        """The user's choice for a pending request (PD-EXT-001 冲突交互): check | replace | attach | import | keep."""
        self._strict(body, ['request_id', 'action', 'paper_id', 'revision', 'title'], ['request_id', 'action'])
        c = self.authenticate(request)
        request_id = self._request_id(body['request_id'])
        if body['action'] not in pending_imports.ACTIONS:
            raise HTTPException(400, '扩展参数不正确')
        for key in ('paper_id', 'revision', 'title'):
            if key in body and (not isinstance(body[key], str) or len(body[key]) > 1200):
                raise HTTPException(400, '扩展参数不正确')
        outcome = {}
        with self.ctx.lock:
            with self.ctx.connect() as db:
                found = self._outcome(db, self._owners(c), request_id)
            if found:
                # Already settled: a retry or a second click writes nothing. A staging left behind by a crash between
                # the ledger commit and its removal is removed now (the ledger is the answer).
                pending_imports.discard(self.ctx, c['id'], request_id)
                return dict(found, replayed=True)
            try:
                result = pending_imports.resolve(self.ctx, c['id'], request_id, body['action'], body.get('paper_id'), body.get('revision'),
                                                 body.get('title'), record=self._recorder(c['id'], request_id, outcome))
            except DomainError as error:
                self._note(c['id'], error=error.message)
                raise
        if result['status'] in pending_imports.OUTCOMES:
            self._note(c['id'], status=result['status'])
        return dict(self._answer(request_id, result, outcome), replayed=result['replayed'])

    MAX_TARGETS = 200

    def _own_paper(self, db, owners, request_id):
        found = self._outcome(db, owners, request_id)
        if not found or found['status'] == 'deleted':
            raise HTTPException(404, '找不到这次导入的文献，可能已在PaperDesk中删除')
        return found

    @staticmethod
    def _membership(db, found):
        """Current truth for one paper: the folder tree plus the ids in paper_folders (never a client cache)."""
        rows = library_folders.tree(db)
        ids = library_folders.paper_folder_ids(db, found['paper']['id'])
        paper = {key: found['paper'][key] for key in ('id', 'title')}
        return {'request_id': found['request_id'], 'paper': paper, 'folders': rows, 'folder_ids': ids}

    def folders(self, request, body):
        """The folder tree for choosing folders before a save (PD-EXT-001 r18): any paired connection, no paper needed."""
        self._strict(body, [])
        self.authenticate(request)
        with self.ctx.connect() as db:
            return {'folders': library_folders.tree(db)}

    def membership(self, request, body):
        """Read the paper's current folder membership and the folder tree (only papers this connection imported)."""
        self._strict(body, ['request_id'], ['request_id'])
        c = self.authenticate(request)
        request_id = self._request_id(body['request_id'])
        with self.ctx.connect() as db:
            return self._membership(db, self._own_paper(db, self._owners(c), request_id))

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
            found = self._own_paper(db, self._owners(c), request_id)
            if not library_records.add_to_folders(db, found['paper']['id'], targets):
                raise HTTPException(409, '所选文件夹已在PaperDesk中删除，未加入任何文件夹，请重新选择')
            return self._membership(db, found)


def migrate_request_keys(c):
    from backend.shared import request_identity
    for row in c.execute('SELECT connection_id,request_id FROM extension_imports').fetchall():
        key=request_identity.upgrade(row['request_id'])
        if key!=row['request_id']:
            c.execute('UPDATE extension_imports SET request_id=? WHERE connection_id=? AND request_id=?', (key,row['connection_id'],row['request_id']))


def expire_imports(c, now):
    c.execute('DELETE FROM extension_imports WHERE created<=?', (now - 30 * 86400,))


def completed_imports(c):
    return {(r[0],r[1]) for r in c.execute('SELECT connection_id,request_id FROM extension_imports')}
