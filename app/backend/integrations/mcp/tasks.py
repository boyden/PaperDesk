"""MCP background tasks: import_pdf (PD-MCP-004), export artifacts (PD-MCP-007), cancel_operation and translation tasks (PD-MCP-008).

A task is an MCP operation (same mcp_operations ledger and request_id rules, ledger status 'task') whose live state
lives in mcp_tasks: pending -> running -> (cancelling) -> succeeded | failed | cancelled, and execution_unknown when a
translation unit may have reached its service without a confirmed answer (mcp_translations). Imports reuse the web's own
paper_import.ingest and commit every file together with its progress entry, so after a restart the report is exact.
Exports reuse the web's export functions; the bytes are stored as a connection-owned artifact in PaperDesk's own
export directory and read back through paperdesk://artifacts/ resources. Nothing here reaches another computer.
"""
import base64
import hashlib
import json
import os
import re
import shutil
import stat
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from backend.shared.errors import DomainError, InvalidInput

from backend.integrations.mcp.reads import ReadError, domain_error, revision

# Translation tasks are offered only to "organize" connections on which the user allowed translation tasks.
TRANSLATION_TOOLS = ('prepare_translation', 'execute_translation', 'retry_translation')
TASK_TOOLS = ('import_pdf', 'export', 'cancel_operation') + TRANSLATION_TOOLS
# import_pdf is offered only to "organize" connections that the user gave at least one import directory.
IMPORT_TOOLS = ('import_pdf',)
EXPORT_KINDS = ('original_pdf', 'annotated_pdf', 'notes_markdown', 'notes_html', 'bibtex', 'ris', 'bilingual_pdf', 'table_csv')
UNSUPPORTED_KINDS = ('ris',)  # PD-EXP-003 RIS has no PaperDesk export yet; never substituted by another format
PATHS_MAXIMUM, PAPERS_MAXIMUM, FOLDERS_MAXIMUM, ROOTS_MAXIMUM, PATH_CHARS = 100, 100, 100, 20, 4096
ARTIFACT_SECONDS = RETENTION_SECONDS = 30 * 86400
PART_BYTES, ARTIFACT_MAXIMUM = 8 * 1024 * 1024, 128 * 1024 * 1024
WAIT_SECONDS = 1.5  # a short task answers in the call itself; longer ones are polled with get_operation
ACTIVE = ('pending', 'running', 'cancelling')
ENDED = ('succeeded', 'failed', 'cancelled', 'execution_unknown')
TASKS = '''CREATE TABLE IF NOT EXISTS mcp_tasks(operation_id TEXT PRIMARY KEY, connection_id TEXT NOT NULL, kind TEXT NOT NULL,
    status TEXT NOT NULL, total INTEGER NOT NULL, done INTEGER NOT NULL DEFAULT 0, cancel_requested INTEGER NOT NULL DEFAULT 0,
    result_json TEXT NOT NULL, error_json TEXT, created REAL NOT NULL, updated REAL NOT NULL, finished_at REAL)'''
ARTIFACTS = '''CREATE TABLE IF NOT EXISTS mcp_artifacts(artifact_id TEXT PRIMARY KEY, connection_id TEXT NOT NULL,
    operation_id TEXT NOT NULL, filename TEXT NOT NULL, mime_type TEXT NOT NULL, bytes INTEGER NOT NULL, sha256 TEXT NOT NULL,
    scope_json TEXT NOT NULL, created REAL NOT NULL, expires REAL NOT NULL)'''
ARTIFACT_URI = re.compile(r'paperdesk://artifacts/([0-9a-f]{32})(?:/parts/([1-9][0-9]{0,3}))?')
ARGUMENTS = {
    'import_pdf': ({'request_id', 'paths', 'folder_ids', 'attach_to'}, ('request_id', 'paths')),
    'export': ({'request_id', 'kind', 'paper_ids', 'batch', 'figure_id'}, ('request_id', 'kind', 'paper_ids')),
    'cancel_operation': ({'operation_id'}, ('operation_id',)),
    'prepare_translation': ({'paper_id', 'mode', 'source_refs', 'page_range', 'target_language', 'service'}, ('paper_id', 'mode')),
    'execute_translation': ({'request_id', 'snapshot_token'}, ('request_id', 'snapshot_token')),
    'retry_translation': ({'request_id', 'operation_id', 'expected_revision', 'scope'}, ('request_id', 'operation_id', 'expected_revision', 'scope')),
}


def translation_allowed(connection):
    """The user chose "organize" and ticked "allow translation tasks" for this connection in settings."""
    return bool(connection) and 'organize' in connection.get('scopes', []) and connection.get('allow_translation') is True


def migrate(c):
    from backend.integrations.mcp import translations as mcp_translations
    c.execute(TASKS)
    c.execute(ARTIFACTS)
    mcp_translations.migrate(c)
    # Tasks run inside this process. At startup an unfinished one was interrupted: files already imported stay
    # (each committed with its report entry); unprocessed files are reported as not started, never as done. A
    # translation request that was in flight may have reached its service: execution_unknown, never re-sent.
    now = time.time()
    for row in c.execute("SELECT operation_id,kind,result_json FROM mcp_tasks WHERE status IN ('pending','running','cancelling')").fetchall():
        result = json.loads(row['result_json'])
        unknown = False
        if row['kind'] == 'translation':
            unknown = mcp_translations.interrupted(c, row['operation_id'], result)
        else:
            for item in result.get('items', []):
                if item['status'] == 'pending':
                    item['status'] = 'not_started'
        error = {'code': 'APP_UNAVAILABLE', 'message': 'PaperDesk stopped before this task finished. Completed items are kept; the rest were not processed. Use a new request_id to continue.',
                 'retryable': True, 'details': {'reason': 'INTERRUPTED'}}
        if unknown:
            error = {'code': 'EXECUTION_UNKNOWN', 'message': 'PaperDesk stopped while a translation request was in flight; whether the service processed it is unknown, so it is not re-sent automatically. Completed results are kept.',
                     'retryable': False, 'details': {'reason': 'INTERRUPTED'}}
        c.execute('UPDATE mcp_tasks SET status=?,result_json=?,error_json=?,updated=?,finished_at=? WHERE operation_id=?',
                  ('execution_unknown' if unknown else 'failed', json.dumps(_summarized(result), ensure_ascii=False), json.dumps(error), now, now, row['operation_id']))


def _invalid(field, message):
    return ReadError('VALIDATION_ERROR', message, details={'field': field})


def _error(error):
    detail = {'code': error.code, 'message': error.message, 'retryable': error.retryable}
    if error.details is not None:
        detail['details'] = error.details
    return detail


def _domain_error(error):
    return domain_error(error, retryable=('CONFLICT', 'UNAVAILABLE'))


def _summarized(result):
    if 'items' in result:
        counts = {}
        for item in result['items']:
            counts[item['status']] = counts.get(item['status'], 0) + 1
        result['summary'] = counts
    return result


# ---------------------------------------------------------------------- import directories (PD-MCP-001/004)
def normalize_roots(values):
    """Import directories chosen by the user in settings: existing absolute directories, stored as real paths."""
    if not isinstance(values, list) or len(values) > ROOTS_MAXIMUM or any(not isinstance(value, str) for value in values):
        raise InvalidInput('导入目录需为最多20个本机绝对路径')
    roots = []
    for value in values:
        if not value or len(value) > PATH_CHARS or '\0' in value or not os.path.isabs(value):
            raise InvalidInput('导入目录必须是本机绝对路径')
        real = os.path.realpath(value)
        if not os.path.isdir(real):
            raise InvalidInput('导入目录不存在或不是文件夹')
        if os.path.dirname(real) == real:
            raise InvalidInput('不能把整个磁盘根目录设为导入目录')
        if real not in roots:
            roots.append(real)
    return roots


def read_allowed(path, roots):
    """Bytes of one PDF inside an allowed import directory, without following any symbolic link out of it.

    The path is resolved first and must lie under a root; then every component is opened from the root's own
    directory handle with O_NOFOLLOW, so a link swapped in after the check cannot escape either."""
    if not isinstance(path, str) or not path or len(path) > PATH_CHARS or '\0' in path or not os.path.isabs(path):
        raise ReadError('VALIDATION_ERROR', 'Each path must be an absolute local file path inside an allowed import directory.')
    real = os.path.realpath(path)
    root = next((root for root in roots if os.path.commonpath([root, real]) == root and real != root), None) if roots else None
    if root is None:
        raise ReadError('PERMISSION_DENIED', 'This path is outside the import directories allowed for this connection in PaperDesk settings.')
    if not real.lower().endswith('.pdf'):
        raise ReadError('VALIDATION_ERROR', 'Only .pdf files can be imported.')
    parts = Path(os.path.relpath(real, root)).parts
    if any(part in ('..', '.') for part in parts):
        raise ReadError('PERMISSION_DENIED', 'This path is outside the allowed import directories.')
    directory_flags = os.O_RDONLY | getattr(os, 'O_DIRECTORY', 0) | getattr(os, 'O_NOFOLLOW', 0)
    descriptors = []
    try:
        try:
            descriptors.append(os.open(root, os.O_RDONLY | getattr(os, 'O_DIRECTORY', 0)))
            for part in parts[:-1]:
                descriptors.append(os.open(part, directory_flags, dir_fd=descriptors[-1]))
            handle = os.open(parts[-1], os.O_RDONLY | getattr(os, 'O_NOFOLLOW', 0), dir_fd=descriptors[-1])
        except FileNotFoundError:
            raise ReadError('NOT_FOUND', 'No file at this path in the allowed import directory.')
        except OSError:
            raise ReadError('PERMISSION_DENIED', 'This file cannot be opened without leaving the allowed import directory.')
        with os.fdopen(handle, 'rb') as file:
            info = os.fstat(file.fileno())
            if not stat.S_ISREG(info.st_mode):
                raise ReadError('VALIDATION_ERROR', 'This path is not a regular file.')
            if info.st_size > 80 * 1024 * 1024:
                raise ReadError('LIMIT_EXCEEDED', 'A PDF may be at most 80 MB.', details={'maximum_bytes': 80 * 1024 * 1024})
            return file.read(80 * 1024 * 1024 + 1), os.path.basename(real)
    finally:
        for descriptor in descriptors:
            os.close(descriptor)


class TaskTools:
    def __init__(self, *, connect, lock, ingest, export, papers, folders_exist, connection, exports_dir):
        """ingest: paper_import.ingest for this library; export(kind, paper_ids, batch, figure_id) -> shared.export.Export;
        papers(c, ids) -> rows or NOT_FOUND; connection(id) -> current public connection or None when revoked/disabled."""
        self.connect, self.lock, self.ingest, self.export_function = connect, lock, ingest, export
        self.papers, self.folders_exist, self.connection, self.exports = papers, folders_exist, connection, Path(exports_dir)
        self.readers = None  # mcp_readers.ReaderHub for cancelling reader commands, attached by mcp_access.build
        self.translations = None  # mcp_translations.TranslationTasks, attached by mcp_access.build
        self.pool = ThreadPoolExecutor(max_workers=2, thread_name_prefix='paperdesk-mcp-task')
        self.events = {}
        self.mutex = threading.Lock()

    # ------------------------------------------------------------------ tools
    def call(self, name, args, connection, runtime_info):
        try:
            if name not in ARGUMENTS or name not in runtime_info.get('tools', []):
                raise ReadError('PERMISSION_DENIED', 'This tool is not delivered or not authorized for this connection.')
            if name in IMPORT_TOOLS and ('organize' not in connection.get('scopes', []) or not connection.get('import_roots')):
                raise ReadError('PERMISSION_DENIED', 'Importing needs the "read, control and organize" permission and an import directory chosen in PaperDesk settings.')
            if name in TRANSLATION_TOOLS and not translation_allowed(connection):
                raise ReadError('PERMISSION_DENIED', 'Translation tasks need the "read, control and organize" permission and "allow translation tasks" ticked for this connection in PaperDesk settings.')
            allowed, required = ARGUMENTS[name]
            if not isinstance(args, dict) or set(args) - allowed:
                raise ReadError('VALIDATION_ERROR', 'Unknown argument or non-object arguments.', details={'unsupported': sorted(set(args) - allowed) if isinstance(args, dict) else None})
            for field in required:
                if field not in args:
                    raise _invalid(field, f'{field} is required.')
            if name == 'cancel_operation':
                return self._cancel(args['operation_id'], connection)
            if name in TRANSLATION_TOOLS:
                return self.translations.call(name, args, connection)
            return self._start(name, args, connection)
        except ReadError as error:
            return {'ok': False, 'status': 'failed', 'data': None, 'error': _error(error)}
        except DomainError as error:
            return {'ok': False, 'status': 'failed', 'data': None, 'error': _error(_domain_error(error))}
        except Exception:
            return {'ok': False, 'status': 'failed', 'data': None,
                    'error': {'code': 'INTERNAL_ERROR', 'message': 'Local task could not be started; nothing was changed. Retry with the same request_id.', 'retryable': True}}

    def _start(self, name, args, connection):
        from backend.integrations.mcp.writes import prior_operation, request_identity
        request_id, payload, digest = request_identity(name, args)
        work = self._validate_import(payload) if name == 'import_pdf' else self._validate_export(payload)
        with self.lock:
            c = self.connect()
            try:
                c.execute('BEGIN IMMEDIATE')
                now = time.time()
                try:
                    prior = prior_operation(c, connection['id'], request_id, name, digest, now)
                except ReadError:
                    c.commit()
                    raise
                if prior:
                    c.commit()
                    return self.view(prior['operation_id'], replayed=True)
                if name == 'import_pdf':
                    # The report names files by position and file name only; absolute paths are not stored.
                    result = {'kind': 'import', 'items': [{'index': index, 'name': os.path.basename(path), 'status': 'pending'} for index, path in enumerate(work['paths'])]}
                    total = len(work['paths'])
                else:
                    result = {'kind': 'export', 'export_kind': work['kind'], 'paper_ids': work['paper_ids'], 'artifact': None}
                    total = 1
                operation = uuid.uuid4().hex
                c.execute('INSERT INTO mcp_operations VALUES(?,?,?,?,?,?,?,?,?)',
                          (operation, connection['id'], request_id, name, digest, 'task', 'null', now, now + RETENTION_SECONDS))
                c.execute('INSERT INTO mcp_tasks(operation_id,connection_id,kind,status,total,result_json,created,updated) VALUES(?,?,?,?,?,?,?,?)',
                          (operation, connection['id'], result['kind'], 'pending', total, json.dumps(_summarized(result), ensure_ascii=False), now, now))
                c.commit()
            except BaseException:
                c.rollback()
                raise
            finally:
                c.close()
        with self.mutex:
            self.events[operation] = threading.Event()
        runner = self._run_import if name == 'import_pdf' else self._run_export
        self.pool.submit(self._guarded, runner, operation, connection['id'], work)
        return self.view(operation, replayed=False)

    def wait(self, result):
        """Let a just-started short task finish inside the call; outside any lock, at most WAIT_SECONDS."""
        operation = result.get('operation_id')
        if result.get('status') not in ('pending', 'running') or not operation:
            return result
        with self.mutex:
            event = self.events.get(operation)
        if event is not None:
            event.wait(WAIT_SECONDS)
        return self.view(operation, replayed=result['data'].get('replayed', False) if result.get('data') else False)

    # ------------------------------------------------------------------ validation
    def _validate_import(self, a):
        paths = a['paths']
        if not isinstance(paths, list) or not 1 <= len(paths) <= PATHS_MAXIMUM or len(set(map(str, paths))) != len(paths):
            raise _invalid('paths', f'paths must be 1 to {PATHS_MAXIMUM} distinct absolute file paths.')
        for index, path in enumerate(paths):
            if not isinstance(path, str) or not path or len(path) > PATH_CHARS or '\0' in path or not os.path.isabs(path):
                raise _invalid(f'paths[{index}]', 'Each path must be an absolute local file path (no URL, no ~).')
        folders = a.get('folder_ids', [])
        if not isinstance(folders, list) or len(folders) > FOLDERS_MAXIMUM or len(set(map(str, folders))) != len(folders) or any(not isinstance(f, str) or not 1 <= len(f) <= 128 for f in folders):
            raise _invalid('folder_ids', f'folder_ids must be up to {FOLDERS_MAXIMUM} distinct folder IDs from list_folders.')
        missing = self.folders_exist(folders)
        if missing:
            raise ReadError('NOT_FOUND', 'Folder not found; nothing was imported.', details={'object': 'folder', 'folder_ids': missing})
        attach = a.get('attach_to')
        if attach is not None:
            if len(paths) != 1:
                raise _invalid('attach_to', 'attach_to binds exactly one PDF; give a single path.')
            with self.connect() as c:
                row = self.papers(c, [attach])[0]
            if row['filename']:
                raise ReadError('CONFLICT', 'This paper already has a PDF; attach_to only fills a record without one.', details={'paper_id': row['id']})
            attach = row['id']
        return {'paths': paths, 'folders': folders, 'attach_to': attach}

    def _validate_export(self, a):
        kind = a['kind']
        if kind not in EXPORT_KINDS:
            raise _invalid('kind', 'kind must be one of ' + ', '.join(EXPORT_KINDS) + '.')
        if kind in UNSUPPORTED_KINDS:
            raise ReadError('UNSUPPORTED_CAPABILITY', 'PaperDesk cannot export RIS yet; no other format is substituted.', details={'kind': kind})
        ids = a['paper_ids']
        maximum = PAPERS_MAXIMUM if kind == 'bibtex' else 1
        if not isinstance(ids, list) or not 1 <= len(ids) <= maximum or len(set(map(str, ids))) != len(ids) or any(not isinstance(i, str) or not 1 <= len(i) <= 128 for i in ids):
            if isinstance(ids, list) and len(ids) > maximum:
                raise ReadError('LIMIT_EXCEEDED', f'{kind} exports {"1 to 100 papers" if maximum > 1 else "exactly one paper"}; nothing is exported for only the first.',
                                details={'field': 'paper_ids', 'maximum': maximum})
            raise _invalid('paper_ids', f'paper_ids must be 1 to {maximum} distinct paper IDs.')
        for field, needed in (('batch', 'bilingual_pdf'), ('figure_id', 'table_csv')):
            if kind == needed and field not in a:
                raise _invalid(field, f'{kind} needs {field} of this paper.')
            if kind != needed and field in a:
                raise _invalid(field, f'{field} applies only to {needed}.')
            if field in a and (not isinstance(a[field], str) or not 1 <= len(a[field]) <= 128):
                raise _invalid(field, f'{field} must be an ID returned by a PaperDesk read.')
        with self.connect() as c:
            rows = self.papers(c, ids)
        if len({row['id'] for row in rows}) != len(rows):
            raise _invalid('paper_ids', 'paper_ids name the same paper more than once.')
        if kind in ('original_pdf', 'annotated_pdf', 'bilingual_pdf') and not rows[0]['filename']:
            raise ReadError('NOT_FOUND', 'This paper has no PDF yet.', details={'object': 'pdf', 'paper_id': rows[0]['id']})
        return {'kind': kind, 'paper_ids': [row['id'] for row in rows], 'batch': a.get('batch'), 'figure_id': a.get('figure_id')}

    # ------------------------------------------------------------------ state
    def _row(self, c, operation_id):
        return c.execute('SELECT * FROM mcp_tasks WHERE operation_id=?', (operation_id,)).fetchone()

    def _update(self, operation_id, **values):
        with self.lock:
            c = self.connect()
            try:
                c.execute('BEGIN IMMEDIATE')
                row = self._update_in(c, operation_id, **values)
                c.commit()
                return row
            except BaseException:
                c.rollback()
                raise
            finally:
                c.close()

    def _update_in(self, c, operation_id, *, result=None, error=None, **values):
        values['updated'] = time.time()
        if result is not None:
            values['result_json'] = json.dumps(_summarized(result), ensure_ascii=False)
        if error is not None:
            values['error_json'] = json.dumps(_error(error))
        if values.get('status') in ENDED:
            values['finished_at'] = values['updated']
            c.execute('UPDATE mcp_operations SET expires=? WHERE operation_id=?', (values['updated'] + RETENTION_SECONDS, operation_id))
        c.execute('UPDATE mcp_tasks SET ' + ','.join(key + '=?' for key in values) + ' WHERE operation_id=?', (*values.values(), operation_id))
        return self._row(c, operation_id)

    def _begin(self, operation_id):
        """pending -> running unless it was cancelled before a worker took it."""
        with self.lock:
            c = self.connect()
            try:
                c.execute('BEGIN IMMEDIATE')
                row = self._row(c, operation_id)
                started = row['status'] == 'pending'
                if started:
                    self._update_in(c, operation_id, status='running')
                c.commit()
                return started
            except BaseException:
                c.rollback()
                raise
            finally:
                c.close()

    def _stop_reason(self, operation_id, connection_id, allowed):
        """Why the task must stop before its next unit: a cancel request, or the connection lost its permission
        (allowed(connection) is false, or it was revoked / MCP turned off)."""
        with self.connect() as c:
            row = self._row(c, operation_id)
        if row['cancel_requested']:
            return ReadError('CANCELLED', 'Cancelled by the MCP client. Completed items are kept; the rest were not processed.')
        connection = self.connection(connection_id)
        if connection is None or not allowed(connection):
            return ReadError('CANCELLED', 'The MCP connection was revoked, narrowed or MCP was turned off. Completed items are kept; the rest were not processed.')
        return None

    def _guarded(self, runner, operation_id, connection_id, work):
        try:
            runner(operation_id, connection_id, work)
        except Exception as cause:
            if isinstance(cause, ReadError):
                error = cause
            elif isinstance(cause, DomainError):
                error = _domain_error(cause)
            else:
                error = ReadError('INTERNAL_ERROR', 'The local task stopped unexpectedly. Completed items are kept; check get_operation before retrying with a new request_id.', retryable=True)
            try:
                if error.code == 'CANCELLED':
                    self._finish_stopped(operation_id, error)
                else:
                    self._update(operation_id, status='failed', error=error)
            except Exception:
                pass
        finally:
            with self.mutex:
                event = self.events.pop(operation_id, None)
            if event is not None:
                event.set()

    # ------------------------------------------------------------------ import worker
    def _run_import(self, operation_id, connection_id, work):
        if not self._begin(operation_id):
            return
        for index, path in enumerate(work['paths']):
            stop = self._stop_reason(operation_id, connection_id, lambda c: 'organize' in c['scopes'])
            if stop is not None:
                return self._finish_stopped(operation_id, stop)
            # Narrowed directories apply to every file not yet read (PD-MCP-001).
            roots = (self.connection(connection_id) or {}).get('import_roots') or []

            def record(c, outcome, index=index):
                paper = outcome['paper']
                if not outcome['duplicate']:
                    status = 'attached' if work['attach_to'] else 'imported'
                elif work['attach_to'] and paper['id'] != work['attach_to']:
                    status = 'needs_user'  # same bytes already belong to another record; not bound
                else:
                    status = 'duplicate'
                item = {'status': status, 'paper_id': paper['id'], 'title': paper['title'],
                        'folder_ids': paper.get('folder_ids', [])}
                if status == 'needs_user':
                    item.update(reason='SAME_BYTES_OTHER_PAPER', attach_to=work['attach_to'],
                                message='These bytes already belong to another paper; nothing was attached. Decide in PaperDesk which record should keep the PDF.')
                self._item(c, operation_id, index, item)

            try:
                raw, name = read_allowed(path, roots)
                self.ingest(raw, name, work['folders'], work['attach_to'], record=record)
            except ReadError as error:
                self._item_alone(operation_id, index, {'status': 'failed', 'error': _error(error)})
            except DomainError as error:
                self._item_alone(operation_id, index, {'status': 'failed', 'error': _error(_domain_error(error))})
        # Every file was processed (a cancel that arrived during the last file had nothing left to stop).
        self._update(operation_id, status='succeeded')

    def _item(self, c, operation_id, index, item):
        row = self._row(c, operation_id)
        result = json.loads(row['result_json'])
        result['items'][index].update(item)
        self._update_in(c, operation_id, result=result, done=row['done'] + 1)

    def _item_alone(self, operation_id, index, item):
        with self.lock:
            c = self.connect()
            try:
                c.execute('BEGIN IMMEDIATE')
                self._item(c, operation_id, index, item)
                c.commit()
            except BaseException:
                c.rollback()
                raise
            finally:
                c.close()

    def _finish_stopped(self, operation_id, error):
        with self.lock:
            c = self.connect()
            try:
                c.execute('BEGIN IMMEDIATE')
                row = self._row(c, operation_id)
                result = json.loads(row['result_json'])
                for item in result.get('items', []):
                    if item['status'] == 'pending':
                        item['status'] = 'not_started'
                self._update_in(c, operation_id, status='cancelled', result=result, error=error)
                c.commit()
            except BaseException:
                c.rollback()
                raise
            finally:
                c.close()

    # ------------------------------------------------------------------ export worker
    def _run_export(self, operation_id, connection_id, work):
        if not self._begin(operation_id):
            return
        self.cleanup()
        try:
            export = self.export_function(work['kind'], work['paper_ids'], work['batch'], work['figure_id'])
            content = export.data()
        except ReadError as error:
            return self._update(operation_id, status='failed', error=error)
        except DomainError as error:
            return self._update(operation_id, status='failed', error=_domain_error(error))
        if len(content) > ARTIFACT_MAXIMUM:
            return self._update(operation_id, status='failed', error=ReadError('LIMIT_EXCEEDED', 'The export is larger than MCP artifacts allow.', details={'bytes': len(content), 'maximum_bytes': ARTIFACT_MAXIMUM}))
        artifact_id = uuid.uuid4().hex
        folder = self.exports / artifact_id
        generated = time.time()
        scope = {'kind': work['kind'], 'paper_ids': work['paper_ids']} | ({'batch': work['batch']} if work['batch'] else {}) | (
            {'figure_id': work['figure_id']} if work['figure_id'] else {}) | export.details
        # Commit ownership before producing any file. A crash during the write must
        # leave a dated, paper-owned record, never an untracked directory. An empty
        # digest means incomplete and cannot be read as a finished artifact.
        with self.lock, self.connect() as c:
            self.papers(c, work['paper_ids'])
            c.execute('INSERT INTO mcp_artifacts VALUES(?,?,?,?,?,?,?,?,?,?)',
                      (artifact_id, connection_id, operation_id, export.filename, export.media_type, 0, '',
                       json.dumps(scope, ensure_ascii=False), generated, generated + ARTIFACT_SECONDS))
        # Keep deletion and final publication serialized with the file write.
        stop = self._stop_reason(operation_id, connection_id, lambda c: 'read' in c['scopes'])
        with self.lock:
            c = self.connect()
            try:
                c.execute('BEGIN IMMEDIATE')
                row = self._row(c, operation_id)
                artifact = c.execute('SELECT artifact_id FROM mcp_artifacts WHERE artifact_id=?', (artifact_id,)).fetchone()
                if stop is None:
                    try:
                        self.papers(c, work['paper_ids'])
                    except ReadError as error:
                        stop = error
                if stop is not None or row['status'] == 'cancelling' or artifact is None:
                    self._update_in(c, operation_id, status='cancelled', error=stop or ReadError('CANCELLED', 'Cancelled by the MCP client; no artifact was kept.'))
                    c.execute('DELETE FROM mcp_artifacts WHERE artifact_id=?', (artifact_id,))
                    c.commit()
                    shutil.rmtree(folder, ignore_errors=True)
                    return
                folder.mkdir(parents=True, mode=0o700)
                (folder / export.filename).write_bytes(content)
                digest = hashlib.sha256(content).hexdigest()
                c.execute('UPDATE mcp_artifacts SET bytes=?,sha256=? WHERE artifact_id=?', (len(content), digest, artifact_id))
                result = json.loads(row['result_json']) | {'artifact': self._artifact(artifact_id, export.filename, export.media_type, len(content), digest, scope, generated + ARTIFACT_SECONDS)}
                self._update_in(c, operation_id, status='succeeded', result=result, done=1)
                c.commit()
            except BaseException:
                c.rollback()
                shutil.rmtree(folder, ignore_errors=True)
                raise
            finally:
                c.close()

    @staticmethod
    def _artifact(artifact_id, filename, mime_type, size, digest, scope, expires):
        uri = 'paperdesk://artifacts/' + artifact_id
        parts = max(1, -(-size // PART_BYTES))
        return {'artifact_id': artifact_id, 'uri': uri, 'part_uris': [uri + '/parts/%d' % n for n in range(1, parts + 1)] if parts > 1 else [],
                'filename': filename, 'mime_type': mime_type, 'bytes': size, 'sha256': digest, 'scope': scope, 'expires_at': expires}

    def cleanup(self):
        """The shared retention clock also runs at startup and while idle."""
        from backend.integrations.mcp import retention
        from types import SimpleNamespace
        with self.lock, self.connect() as c:
            retention.expire_artifacts(c, SimpleNamespace(data=self.exports.parent), time.time())

    # ------------------------------------------------------------------ views, cancel, artifacts
    @staticmethod
    def _shape(row):
        result = json.loads(row['result_json'])
        error = json.loads(row['error_json']) if row['error_json'] else None
        progress = {'done': row['done'], 'total': row['total'], 'cancel_requested': bool(row['cancel_requested'])}
        return result, error, progress

    @classmethod
    def revision(cls, row):
        """Opaque identity of a task's current state; retry_translation compares it as expected_revision."""
        result, error, progress = cls._shape(row)
        return revision({'status': row['status'], 'progress': progress, 'result': result, 'error': error})

    def view(self, operation_id, replayed=None):
        """Tool-shaped result of a task in its current state."""
        with self.connect() as c:
            row = self._row(c, operation_id)
        result, error, progress = self._shape(row)
        if row['status'] in ('failed', 'cancelled'):
            details = (error.get('details') or {}) | {'operation_id': operation_id, 'progress': progress, 'partial_result': result, 'revision': self.revision(row)}
            return {'ok': False, 'status': row['status'], 'operation_id': operation_id, 'data': None, 'error': error | {'details': details}}
        status = 'running' if row['status'] == 'cancelling' else row['status']
        data = result | {'progress': progress, 'task_status': row['status'], 'revision': self.revision(row)}
        if row['status'] == 'execution_unknown' and error:
            data['unknown'] = error  # why the outcome cannot be confirmed; nothing is re-sent automatically
        if replayed is not None:
            data['replayed'] = replayed
        return {'ok': True, 'status': status, 'operation_id': operation_id, 'data': data, 'error': None}

    def operation(self, operation_id):
        """get_operation for a task; reading never re-runs anything."""
        with self.connect() as c:
            row = self._row(c, operation_id)
        result, error, progress = self._shape(row)
        return {'status': row['status'], 'committed': row['status'] == 'succeeded', 'result': result, 'error': error, 'progress': progress,
                'revision': self.revision(row)}

    def _cancel(self, operation_id, connection):
        if not isinstance(operation_id, str) or not 1 <= len(operation_id) <= 128:
            raise _invalid('operation_id', 'operation_id must come from a PaperDesk tool result.')
        with self.lock:
            c = self.connect()
            try:
                c.execute('BEGIN IMMEDIATE')
                operation = c.execute('SELECT * FROM mcp_operations WHERE operation_id=? AND connection_id=?', (operation_id, connection['id'])).fetchone()
                if operation is None:
                    raise ReadError('NOT_FOUND', 'No operation with this ID belongs to this connection.', details={'object': 'operation'})
                from backend.integrations.mcp.retention import operation_expired
                if operation_expired(c, operation, time.time()):
                    raise ReadError('OPERATION_EXPIRED', 'This operation record has expired.', details={'operation_id': operation_id})
                status, kind = operation['status'], 'write'
                if status == 'task':
                    row = self._row(c, operation_id)
                    kind, status = row['kind'], row['status']
                    if status == 'pending':
                        status = self._update_in(c, operation_id, status='cancelled', cancel_requested=1,
                                                 error=ReadError('CANCELLED', 'Cancelled by the MCP client before it started; nothing was processed.'))['status']
                    elif status == 'running':
                        # Stop before the next file; the file in progress finishes and stays.
                        status = self._update_in(c, operation_id, status='cancelling', cancel_requested=1)['status']
                c.commit()
            except BaseException:
                c.rollback()
                raise
            finally:
                c.close()
        if status == 'command':
            kind, status = 'reader_command', self.readers.cancel(operation_id)
        note = {'cancelled': 'Cancelled; nothing further runs.', 'cancelling': 'Stopping after the unit in progress; poll get_operation for the final state.',
                'succeeded': 'Already completed and committed; cancelling cannot undo it.', 'failed': 'Already ended without success.',
                'running': 'The reader is already applying this command; it cannot be recalled. Poll get_operation.',
                'execution_unknown': 'The reader started this command and its outcome is unknown; it cannot be recalled. Use get_operation with refresh=true.'}
        if kind == 'translation':
            note['execution_unknown'] = 'A translation request of this task may have reached its service without a confirmed answer; it cannot be recalled and is not re-sent automatically.'
        return {'ok': True, 'status': 'succeeded', 'data': {'operation_id': operation_id, 'operation_kind': kind, 'operation_status': status,
                'cancelled': status == 'cancelled', 'stopping': status == 'cancelling', 'message': note.get(status, 'Current state: ' + status)}, 'error': None}

    def read_artifact(self, uri, connection, runtime_info):
        def failed(code, message, details=None):
            return {'ok': False, 'status': 'failed', 'data': None, 'error': {'code': code, 'message': message, 'retryable': False} | ({'details': details} if details else {})}
        if 'export' not in runtime_info.get('tools', []):
            return failed('PERMISSION_DENIED', 'This connection cannot read export artifacts.')
        match = ARTIFACT_URI.fullmatch(uri) if isinstance(uri, str) else None
        if not match:
            return failed('VALIDATION_ERROR', 'Unsupported PaperDesk artifact URI.', {'field': 'uri'})
        with self.connect() as c:
            row = c.execute('SELECT * FROM mcp_artifacts WHERE artifact_id=? AND connection_id=?', (match[1], connection['id'])).fetchone()
        if row is None:
            return failed('NOT_FOUND', 'No artifact with this ID belongs to this connection.', {'object': 'artifact'})
        if not row['sha256']:
            return failed('NOT_FOUND', 'This artifact did not finish and is unavailable.', {'object': 'artifact'})
        path = self.exports / row['artifact_id'] / row['filename']
        if row['expires'] <= time.time() or not path.is_file():
            return failed('ARTIFACT_EXPIRED', 'This export artifact has expired. Export again with a new request_id.', {'artifact_id': row['artifact_id'], 'expired_at': row['expires']})
        parts = max(1, -(-row['bytes'] // PART_BYTES))
        part = int(match[2]) if match[2] else None
        if part is None and parts > 1:
            return failed('LIMIT_EXCEEDED', 'This artifact is larger than one resource read; read its part URIs in order.',
                          {'bytes': row['bytes'], 'part_bytes': PART_BYTES, 'part_uris': [uri + '/parts/%d' % n for n in range(1, parts + 1)]})
        if part is not None and part > parts:
            return failed('NOT_FOUND', 'This artifact has fewer parts.', {'parts': parts})
        with open(path, 'rb') as file:
            file.seek(((part or 1) - 1) * PART_BYTES)
            chunk = file.read(PART_BYTES)
        return {'ok': True, 'status': 'succeeded', 'data': {'uri': uri, 'mime_type': row['mime_type'], 'blob': base64.b64encode(chunk).decode('ascii'),
                'filename': row['filename'], 'bytes': len(chunk), 'artifact_bytes': row['bytes'], 'artifact_sha256': row['sha256'],
                'part': part or 1, 'parts': parts, 'expires_at': row['expires']}, 'error': None}
