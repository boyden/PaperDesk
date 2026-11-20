"""MCP write tools (PD-MCP-002/004/005).

Every write runs the web's own business transaction (same validation, history and CAS rules) and records its
operation identity in the same SQLite transaction. The adapter never writes SQLite itself. Only connections the
user granted "organize" in settings reach these tools; reading stays separate in mcp_reads.
"""
import hashlib
import json
import re
import time
import uuid
from urllib.parse import unquote

from fastapi import HTTPException

from backend.notes import service as notes
from backend.integrations.mcp.reads import (HISTORY_SQL, NOTE_COLORS, NOTE_SQL, ReadError, _note, _paper, folder_revision,
                               folders_revision, history_revision, note_revision, note_source_refs, page_ref, revision)

WRITE_TOOLS = ('update_paper', 'create_folder', 'update_folder', 'set_paper_folders',
               'create_note', 'update_note', 'delete_note', 'replay_note_change', 'update_preferences')
OPERATION_TOOLS = ('get_operation',)
RETENTION_SECONDS = 30 * 86400
PAPER_PATCH = ('title', 'authors', 'year', 'journal', 'doi', 'abstract', 'tags', 'status', 'remarks', 'takeaway',
               'importance', 'impact_factor', 'quartile', 'metric_year', 'keywords', 'affiliations')
NOTE_PATCH = ('content', 'tags', 'color', 'page')
CREATE_KINDS = ('summary', 'excerpt', 'vocabulary', 'highlight')
SOURCE_REFS_MAXIMUM, QUOTE_MAXIMUM, BATCH_MAXIMUM = 50, 40000, 100
ARGUMENTS = {
    'update_paper': ({'request_id', 'paper_id', 'patch', 'expected_fields'}, ('paper_id', 'patch', 'expected_fields')),
    'create_folder': ({'request_id', 'name', 'parent_id'}, ('name',)),
    'update_folder': ({'request_id', 'folder_id', 'patch', 'expected_revision'}, ('folder_id', 'patch', 'expected_revision')),
    'set_paper_folders': ({'request_id', 'paper_ids', 'folder_ids', 'mode', 'expected_revisions'}, ('paper_ids', 'folder_ids', 'mode', 'expected_revisions')),
    'create_note': ({'request_id', 'paper_id', 'kind', 'content', 'source_refs', 'translation_result_id', 'tags', 'color', 'page'},
                    ('paper_id', 'kind', 'content')),
    'update_note': ({'request_id', 'note_id', 'patch', 'expected_revision'}, ('note_id', 'patch', 'expected_revision')),
    'delete_note': ({'request_id', 'note_id', 'expected_revision'}, ('note_id', 'expected_revision')),
    'replay_note_change': ({'request_id', 'paper_id', 'action', 'expected_history_revision'}, ('paper_id', 'action', 'expected_history_revision')),
    'update_preferences': ({'request_id', 'patch', 'expected_revision'}, ('patch', 'expected_revision')),
}
LEDGER = '''CREATE TABLE IF NOT EXISTS mcp_operations(operation_id TEXT PRIMARY KEY, connection_id TEXT NOT NULL,
    request_id TEXT NOT NULL, tool TEXT NOT NULL, payload_hash TEXT NOT NULL, status TEXT NOT NULL, result_json TEXT,
    created REAL NOT NULL, expires REAL NOT NULL, UNIQUE(connection_id, request_id))'''
HTTP_CODES = {400: 'VALIDATION_ERROR', 404: 'NOT_FOUND', 409: 'CONFLICT', 413: 'LIMIT_EXCEEDED'}


def migrate(c):
    """Operation identities live in the library database so they commit with the business write."""
    from backend.integrations.mcp.readers import migrate as reader_commands
    from backend.integrations.mcp.tasks import migrate as tasks
    c.execute(LEDGER)
    reader_commands(c)
    tasks(c)


def request_identity(name, args):
    """request_id and payload digest of one write/command/task call (PD-MCP-002)."""
    request_id = args['request_id']
    if not isinstance(request_id, str) or not 8 <= len(request_id) <= 128 or any(ord(char) < 33 or ord(char) == 127 for char in request_id):
        raise _invalid('request_id', 'request_id must be 8 to 128 visible characters, unique per intended write.')
    payload = {key: value for key, value in args.items() if key != 'request_id'}
    return request_id, payload, revision({'tool': name, 'arguments': payload})


def prior_operation(c, connection_id, request_id, name, digest, now):
    """The stored operation of this request_id inside the caller's write transaction, or None.

    Expired operations are reduced to tombstones first; a reused key with another payload is rejected and an
    expired key is never executed again."""
    c.execute("UPDATE mcp_operations SET status='expired',result_json=NULL WHERE expires<=? AND status!='expired'", (now,))
    prior = c.execute('SELECT * FROM mcp_operations WHERE connection_id=? AND request_id=?', (connection_id, request_id)).fetchone()
    if prior is None:
        return None
    if prior['tool'] != name or prior['payload_hash'] != digest:
        raise ReadError('CONFLICT', 'This request_id was already used for a different call. Use a new request_id for a new write.',
                        details={'reason': 'REQUEST_ID_REUSED', 'operation_id': prior['operation_id']})
    if prior['status'] == 'expired':
        raise ReadError('OPERATION_EXPIRED', 'The operation for this request_id has expired. It is not executed again; use a new request_id after re-reading.',
                        details={'operation_id': prior['operation_id']})
    return prior


def _failed(error):
    detail = {'code': error.code, 'message': error.message, 'retryable': error.retryable}
    if error.details is not None:
        detail['details'] = error.details
    return {'ok': False, 'status': 'failed', 'data': None, 'error': detail}


def _invalid(field, message):
    return ReadError('VALIDATION_ERROR', message, details={'field': field})


def _text(value, field, *, maximum=None, empty=True):
    if not isinstance(value, str) or (not empty and not value.strip()):
        raise _invalid(field, f'{field} must be a{"" if empty else " nonempty"} string.')
    if maximum is not None and len(value) > maximum:
        raise ReadError('LIMIT_EXCEEDED', f'{field} exceeds {maximum} characters.', details={'field': field, 'maximum': maximum})
    return value


def _identifier(value, field):
    if not isinstance(value, str) or not 1 <= len(value) <= 128 or any(ord(char) < 32 for char in value):
        raise _invalid(field, f'{field} must be an ID returned by a PaperDesk read.')
    return value


def _strings(value, field):
    if not isinstance(value, list) or any(not isinstance(item, str) for item in value):
        raise _invalid(field, f'{field} must be an array of strings.')
    return value


def _unique_ids(value, field, *, minimum=0, maximum=BATCH_MAXIMUM):
    if not isinstance(value, list) or len(value) != len(set(map(json.dumps, value))):
        raise _invalid(field, f'{field} must be an array of unique IDs.')
    if len(value) > maximum:
        raise ReadError('LIMIT_EXCEEDED', f'{field} accepts at most {maximum} IDs.', details={'field': field, 'maximum': maximum})
    if len(value) < minimum:
        raise _invalid(field, f'{field} needs at least {minimum} ID.')
    return [_identifier(item, field) for item in value]


def _patch(value, allowed):
    if not isinstance(value, dict) or not value:
        raise _invalid('patch', 'patch must be a nonempty object.')
    unknown = sorted(set(value) - set(allowed))
    if unknown:
        raise ReadError('VALIDATION_ERROR', 'patch contains fields that this tool cannot change.', details={'field': 'patch', 'unsupported': unknown})
    return value


class WriteTools:
    def __init__(self, *, app_context, connect, lock, update_paper, add_folder, folders, library_rows, memberships, unpack, preferences=None):
        """app_context: the AppContext the notes use cases run against; update_paper/add_folder: app transactions; folders: library_folders."""
        self.app_context, self.connect, self.lock = app_context, connect, lock
        self.update_paper_transaction, self.add_folder_transaction, self.folders = update_paper, add_folder, folders
        self.library_rows, self.memberships, self.unpack = library_rows, memberships, unpack
        self.preferences = preferences  # mcp_preferences.Preferences (settings.json; the ledger row commits right after)
        self.commands = None  # reader command lifecycle (mcp_readers.ReaderHub), attached by mcp_access.install
        self.tasks = None  # background imports/exports (mcp_tasks.TaskTools), attached by mcp_access.install

    # ------------------------------------------------------------------ dispatch and operation ledger
    def call(self, name, args, connection, runtime_info):
        try:
            if name == 'get_operation':
                return self._get_operation(args, connection)
            if name not in ARGUMENTS:
                raise ReadError('PERMISSION_DENIED', 'This tool is not delivered or not authorized.')
            if 'organize' not in connection.get('scopes', []) or name not in runtime_info.get('tools', []):
                raise ReadError('PERMISSION_DENIED', 'This connection may read only. Grant "read, control and organize" in PaperDesk settings to write.')
            allowed, required = ARGUMENTS[name]
            if not isinstance(args, dict) or set(args) - allowed:
                raise ReadError('VALIDATION_ERROR', 'Unknown argument or non-object arguments.', details={'unsupported': sorted(set(args) - allowed) if isinstance(args, dict) else None})
            for field in ('request_id',) + required:
                if field not in args:
                    raise _invalid(field, f'{field} is required.')
            request_id, payload, digest = request_identity(name, args)
            with self.lock:
                c = self.connect()
                try:
                    c.execute('BEGIN IMMEDIATE')
                    now = time.time()
                    try:
                        prior = prior_operation(c, connection['id'], request_id, name, digest, now)
                    except ReadError:
                        c.commit()  # keep the tombstoning; a replay never executes business code
                        raise
                    if prior:
                        c.commit()
                        return {'ok': True, 'status': 'succeeded', 'operation_id': prior['operation_id'],
                                'data': json.loads(prior['result_json']) | {'replayed': True}, 'error': None}
                    data = getattr(self, '_' + name)(c, payload, connection, request_id)
                    operation = uuid.uuid4().hex
                    c.execute('INSERT INTO mcp_operations VALUES(?,?,?,?,?,?,?,?,?)',
                              (operation, connection['id'], request_id, name, digest, 'succeeded', json.dumps(data, ensure_ascii=False), now, now + RETENTION_SECONDS))
                    c.commit()
                except BaseException:
                    c.rollback()
                    raise
                finally:
                    c.close()
            return {'ok': True, 'status': 'succeeded', 'operation_id': operation, 'data': data | {'replayed': False}, 'error': None}
        except ReadError as error:
            return _failed(error)
        except HTTPException as error:
            code = HTTP_CODES.get(error.status_code, 'VALIDATION_ERROR' if error.status_code < 500 else 'INTERNAL_ERROR')
            return _failed(ReadError(code, str(error.detail), retryable=code == 'CONFLICT'))
        except Exception:
            # SQL errors may contain private paths/content; nothing was committed.
            return _failed(ReadError('INTERNAL_ERROR', 'Local write failed and was rolled back. Re-read before retrying.', retryable=True))

    def _get_operation(self, args, connection):
        if not isinstance(args, dict) or set(args) - {'operation_id', 'refresh'} or 'operation_id' not in args:
            raise ReadError('VALIDATION_ERROR', 'get_operation takes operation_id and optional refresh.')
        _identifier(args['operation_id'], 'operation_id')
        if 'refresh' in args and type(args['refresh']) is not bool:
            raise _invalid('refresh', 'refresh must be a boolean.')
        with self.connect() as c:
            row = c.execute('SELECT * FROM mcp_operations WHERE operation_id=? AND connection_id=?', (args['operation_id'], connection['id'])).fetchone()
        if row is None:
            raise ReadError('NOT_FOUND', 'No operation with this ID belongs to this connection.', details={'object': 'operation'})
        identity = dict(operation_id=row['operation_id'], tool='paperdesk_' + row['tool'], request_id=row['request_id'], created=row['created'], expires_at=row['expires'])
        if row['status'] == 'expired' or row['expires'] <= time.time():
            raise ReadError('OPERATION_EXPIRED', 'This operation record has expired; its result is no longer kept.', details=identity)
        if row['status'] == 'task':
            # Imports and exports run in the background; the task row holds their live progress and result.
            return {'ok': True, 'status': 'succeeded', 'data': identity | self.tasks.operation(row['operation_id']), 'error': None}
        if row['status'] == 'command':
            # Reader commands finish only on the page's receipt; refresh reconciles with the reader, never re-applies.
            return {'ok': True, 'status': 'succeeded', 'data': identity | self.commands.operation(row['operation_id'], args.get('refresh', False)), 'error': None}
        # Writes here are synchronous: a recorded operation is committed and terminal. refresh only re-reads it.
        return {'ok': True, 'status': 'succeeded', 'data': identity | dict(status=row['status'], committed=True, result=json.loads(row['result_json'])), 'error': None}

    def _update_preferences(self, c, a, connection, request_id):
        return self.preferences.update(a['patch'], a['expected_revision'])

    # ------------------------------------------------------------------ shared reads inside the write transaction
    def _paper_row(self, c, identifier):
        rows = self.memberships(c, self.library_rows(c, identifier))
        row = next((row for row in rows if identifier in (row['id'], row.get('short_id'))), None)
        if row is None:
            raise ReadError('NOT_FOUND', 'Paper not found.', details={'object': 'paper', 'paper_id': identifier})
        return row

    def _note_row(self, c, note_id):
        row = c.execute(NOTE_SQL + ' WHERE n.id=?', (note_id,)).fetchone()
        return _note(self.unpack(row)) if row else None

    @staticmethod
    def _history(c, paper_id):
        rows = [dict(row) for row in c.execute(HISTORY_SQL + ' WHERE paper_id=? ORDER BY seq', (paper_id,))]
        return history_revision(rows, paper_id), sum(not row['undone'] for row in rows), sum(bool(row['undone']) for row in rows)

    def _note_result(self, c, note_id, paper):
        note = self._note_row(c, note_id)
        rev = note_revision(note)
        history, undo, redo = self._history(c, note['paper_id'])
        refs = note_source_refs(note, paper, rev)
        return note, dict(note_id=note_id, paper_id=note['paper_id'], kind=note['kind'], page=note['page'], revision=rev,
                          history_revision=history, undo_available=undo, redo_available=redo,
                          source_refs=[{'ref': ref['ref'], 'page': ref['page'], 'precision': ref['precision']} for ref in refs])

    # ------------------------------------------------------------------ papers and folders (PD-MCP-004)
    def _update_paper(self, c, a, connection, request_id):
        paper = self._paper_row(c, _identifier(a.get('paper_id'), 'paper_id'))
        patch = _patch(a.get('patch'), PAPER_PATCH)
        expected = a.get('expected_fields')
        if not isinstance(expected, dict) or set(expected) != set(patch):
            raise _invalid('expected_fields', 'expected_fields must contain exactly the patched fields, with the values you read.')
        for field, value in patch.items():
            if field in ('tags', 'authors', 'keywords', 'affiliations'):
                _strings(value, 'patch.' + field)
            elif field == 'importance':
                if type(value) is not int or not 0 <= value <= 5:
                    raise _invalid('patch.importance', 'importance must be an integer from 0 to 5.')
            elif field == 'status':
                if value not in ('unread', 'reading', 'done'):
                    raise _invalid('patch.status', 'status must be unread, reading or done.')
            elif not isinstance(value, str):
                raise _invalid('patch.' + field, field + ' must be a string.')
        try:
            self.update_paper_transaction(c, paper['id'], {**patch, 'expected_fields': expected})
        except HTTPException as error:
            if error.status_code != 409:
                raise
            current = _paper(self._paper_row(c, paper['id']))
            fields = str(error.detail).split('：', 1)[1].split('、') if '：' in str(error.detail) else sorted(patch)
            raise ReadError('CONFLICT', 'The paper changed since you read it. Re-read it, keep your draft and resubmit explicitly.', retryable=False,
                            details={'conflict_fields': fields, 'latest': {field: current.get(field) for field in patch}, 'latest_revision': revision(current)})
        current = _paper(self._paper_row(c, paper['id']))
        return dict(paper=current, revision=revision(current), changed_fields=sorted(patch))

    def _folder_name(self, value, field):
        name = _text(value, field, empty=False).strip()
        if len(name) > 80 or any(ord(char) < 32 for char in name):
            raise ReadError('VALIDATION_ERROR' if len(name) <= 80 else 'LIMIT_EXCEEDED', 'Folder names have 1 to 80 readable characters.', details={'field': field, 'maximum': 80})
        return name

    def _parent(self, c, value, field):
        if value is None:
            return None
        _identifier(value, field)
        if not c.execute('SELECT 1 FROM folders WHERE id=?', (value,)).fetchone():
            raise ReadError('NOT_FOUND', 'Parent folder not found.', details={'object': 'folder', 'field': field})
        return value

    def _create_folder(self, c, a, connection, request_id):
        name = self._folder_name(a['name'], 'name')
        parent = self._parent(c, a.get('parent_id'), 'parent_id')
        row = self.add_folder_transaction(c, {'name': name, 'parent_id': parent})
        return dict(folder_id=row['id'], name=row['name'], parent_id=row['parent_id'], revision=folder_revision(row))

    def _update_folder(self, c, a, connection, request_id):
        fid = _identifier(a.get('folder_id'), 'folder_id')
        patch = _patch(a.get('patch'), ('name', 'parent_id'))
        row = c.execute('SELECT id,name,parent_id FROM folders WHERE id=?', (fid,)).fetchone()
        if row is None:
            raise ReadError('NOT_FOUND', 'Folder not found.', details={'object': 'folder'})
        if folder_revision(row) != a.get('expected_revision'):
            raise ReadError('CONFLICT', 'The folder changed since you read it.', details={'latest_revision': folder_revision(row), 'latest': {'name': row['name'], 'parent_id': row['parent_id'] or None}})
        values = {}
        if 'name' in patch:
            values['name'] = self._folder_name(patch['name'], 'patch.name')
        if 'parent_id' in patch:
            values['parent_id'] = self._parent(c, patch['parent_id'], 'patch.parent_id')
        self.folders.update(c, fid, values)
        row = c.execute('SELECT id,name,parent_id FROM folders WHERE id=?', (fid,)).fetchone()
        return dict(folder_id=fid, name=row['name'], parent_id=row['parent_id'] or None, revision=folder_revision(row), changed_fields=sorted(patch))

    def _set_paper_folders(self, c, a, connection, request_id):
        identifiers = _unique_ids(a.get('paper_ids'), 'paper_ids', minimum=1)
        folder_ids = _unique_ids(a.get('folder_ids'), 'folder_ids', maximum=500)
        mode, expected = a.get('mode'), a.get('expected_revisions')
        if mode not in ('add', 'remove', 'replace'):
            raise _invalid('mode', 'mode must be add, remove or replace.')
        if not isinstance(expected, dict) or set(expected) != set(identifiers):
            raise _invalid('expected_revisions', 'expected_revisions must map every paper_id to the folders_revision you read.')
        missing = [fid for fid in folder_ids if not c.execute('SELECT 1 FROM folders WHERE id=?', (fid,)).fetchone()]
        if missing:
            raise ReadError('NOT_FOUND', 'Folder not found; nothing was changed.', details={'object': 'folder', 'folder_ids': missing})
        papers, conflicts = [], []
        for identifier in identifiers:
            row = self._paper_row(c, identifier)
            current = folders_revision(row['id'], row['folder_ids'])
            if current != expected[identifier]:
                conflicts.append({'paper_id': row['id'], 'latest_revision': current, 'latest_folder_ids': row['folder_ids']})
            papers.append(row)
        if len({row['id'] for row in papers}) != len(papers):
            raise _invalid('paper_ids', 'paper_ids name the same paper more than once.')
        if conflicts:
            raise ReadError('CONFLICT', 'Folder membership changed for some papers; the whole batch was not applied.', details={'conflicts': conflicts})
        items, now = [], time.time()
        for row in papers:
            before = row['folder_ids']
            after = folder_ids if mode == 'replace' else list(dict.fromkeys(before + folder_ids)) if mode == 'add' else [fid for fid in before if fid not in folder_ids]
            if after != before:
                self.folders.replace(c, row['id'], after)
                c.execute('UPDATE papers SET updated=? WHERE id=?', (now, row['id']))
            items.append(dict(paper_id=row['id'], folder_ids=after, folders_revision=folders_revision(row['id'], after), changed=after != before))
        return dict(mode=mode, items=items)

    # ------------------------------------------------------------------ notes (PD-MCP-005)
    def _sources(self, c, paper, refs):
        if not isinstance(refs, list) or not 1 <= len(refs) <= SOURCE_REFS_MAXIMUM:
            raise _invalid('source_refs', f'source_refs must contain 1 to {SOURCE_REFS_MAXIMUM} refs.')
        segments = []
        for index, item in enumerate(refs):
            field = f'source_refs[{index}]'
            if isinstance(item, str):
                ref, start, end = item, None, None
            elif isinstance(item, dict) and set(item) == {'ref', 'start', 'end'} and isinstance(item['ref'], str) and type(item['start']) is int and type(item['end']) is int:
                ref, start, end = item['ref'], item['start'], item['end']
            else:
                raise _invalid(field, 'Each source ref is a ref string or {ref,start,end}.')
            parts = ref.split(':')
            if parts[0] == 'page-text' and len(parts) == 4 and re.fullmatch(r'[1-9][0-9]{0,5}', parts[2]):
                owner, page = unquote(parts[1]), int(parts[2])
                if owner != paper['id']:
                    raise _invalid(field, 'This source ref belongs to another paper.')
                stored = c.execute('SELECT text FROM page_text WHERE paper_id=? AND page=?', (owner, page)).fetchone()
                if stored is None:
                    raise ReadError('NOT_FOUND', 'The source page text no longer exists.', details={'field': field, 'object': 'page_text'})
                text, rects = stored['text'] or '', []
                if page_ref(owner, page, text) != ref:
                    raise ReadError('CONFLICT', 'The page text changed since this ref was read. Read the page again.', details={'field': field, 'reason': 'SOURCE_CHANGED'})
            elif parts[0] == 'note-source' and len(parts) == 6:
                owner, note_id = unquote(parts[1]), unquote(parts[2])
                if owner != paper['id']:
                    raise _invalid(field, 'This source ref belongs to another paper.')
                note = self._note_row(c, note_id)
                if note is None or note['paper_id'] != owner:
                    raise ReadError('NOT_FOUND', 'The note that held this source was deleted.', details={'field': field, 'object': 'note'})
                match = next((value for value in note_source_refs(note, paper, note_revision(note)) if value['ref'] == ref), None)
                if match is None:
                    raise ReadError('CONFLICT', 'The source note changed since this ref was read. Read it again.', details={'field': field, 'reason': 'SOURCE_CHANGED'})
                text, rects, page = match['quote'], match['rects'], match['page']
            else:
                raise _invalid(field, 'Unsupported source ref. Use refs returned by read_pages, search_text or get_note.')
            if start is None:
                start, end = 0, len(text)
            if not 0 <= start < end <= len(text):
                raise _invalid(field, 'start/end must satisfy 0 <= start < end <= length of the referenced text.')
            quote = text[start:end]
            if not quote.strip():
                raise _invalid(field, 'The selected source text is empty.')
            segments.append({'page': page, 'quote': quote, 'rects': rects if (start, end) == (0, len(text)) else []})
        if len('\n\n'.join(segment['quote'] for segment in segments)) > QUOTE_MAXIMUM:
            raise ReadError('LIMIT_EXCEEDED', f'The combined source text exceeds {QUOTE_MAXIMUM} characters.', details={'field': 'source_refs', 'maximum': QUOTE_MAXIMUM})
        return segments

    def _create_note(self, c, a, connection, request_id):
        paper = self._paper_row(c, _identifier(a['paper_id'], 'paper_id'))
        kind = a['kind']
        if kind not in CREATE_KINDS:
            raise _invalid('kind', 'MCP creates summary, excerpt, vocabulary or highlight notes; screenshots and drawings need the reader.')
        body = {'paper_id': paper['id'], 'kind': kind, 'content': _text(a['content'], 'content')}
        if 'tags' in a:
            body['tags'] = _strings(a['tags'], 'tags')
        if 'color' in a:
            if a['color'] not in NOTE_COLORS:
                raise _invalid('color', 'Unsupported note color.')
            body['color'] = a['color']
        if 'translation_result_id' in a:
            if 'source_refs' in a or 'page' in a:
                raise _invalid('translation_result_id', 'translation_result_id cannot be combined with source_refs or page.')
            result_id = _identifier(a['translation_result_id'], 'translation_result_id')
            stored = c.execute('SELECT batch,paper_id FROM translations WHERE id=?', (result_id,)).fetchone()
            if stored is None or stored['paper_id'] != paper['id']:
                raise ReadError('NOT_FOUND', 'Translation result not found in this paper.', details={'object': 'translation'})
            body.update(task_token=stored['batch'], history_result_id=result_id)
        else:
            body['creation_token'] = 'mcp_' + hashlib.sha256((connection['id'] + '\0' + request_id).encode()).hexdigest()[:60]
            if 'source_refs' in a:
                if 'page' in a:
                    raise _invalid('page', 'page cannot be combined with source_refs; the source decides the page.')
                segments = self._sources(c, paper, a['source_refs'])
                body.update(page=segments[0]['page'], quote='\n\n'.join(segment['quote'] for segment in segments), rects=segments[0]['rects'], segments=segments)
            else:
                if kind != 'summary':
                    raise _invalid('source_refs', 'Excerpt, vocabulary and highlight notes need source_refs from read_pages, search_text or get_note.')
                page = a.get('page', 0)
                if type(page) is not int or page < 0:
                    raise _invalid('page', 'page must be 0 (unknown) or a 1-based page of this paper.')
                body['page'] = page  # no page given: stays unknown, never the current reader page
        created = notes.create_note(self.app_context, body, c)
        note, data = self._note_result(c, created['id'], paper)
        return data | dict(reused=bool(created.get('reused')),
                           undo={'tool': 'paperdesk_replay_note_change', 'action': 'undo', 'paper_id': paper['id'], 'expected_history_revision': data['history_revision']})

    def _checked_note(self, c, a):
        note = self._note_row(c, _identifier(a.get('note_id'), 'note_id'))
        if note is None:
            raise ReadError('NOT_FOUND', 'Note not found.', details={'object': 'note'})
        expected = a.get('expected_revision')
        if not isinstance(expected, str):
            raise _invalid('expected_revision', 'expected_revision is the revision returned by get_note or list_notes.')
        latest = note_revision(note)
        if latest != expected:
            raise ReadError('CONFLICT', 'The note changed since you read it. Keep your draft, re-read and resubmit explicitly.',
                            details={'expected_revision': expected, 'latest_revision': latest, 'conflict_fields': self._changed_since(c, note, expected)})
        return note

    def _changed_since(self, c, note, expected):
        """Editable fields that differ from the caller's baseline, found in the shared note history; None if unknown."""
        joined = {key: note[key] for key in ('paper_title', 'task_token', 'source_provider', 'translation_target', 'translation_model') if key in note}
        for row in c.execute('SELECT before_json,after_json FROM note_history WHERE paper_id=? ORDER BY seq DESC', (note['paper_id'],)):
            for snapshot in json.loads(row['after_json'] or '[]') + json.loads(row['before_json'] or '[]'):
                if snapshot.get('id') == note['note_id']:
                    candidate = _note(self.unpack(dict(snapshot)) | joined)
                    if note_revision(candidate) == expected:
                        return [field for field in NOTE_PATCH if candidate.get(field) != note.get(field)]
        return None

    def _update_note(self, c, a, connection, request_id):
        patch = _patch(a.get('patch'), NOTE_PATCH)
        if 'content' in patch:
            _text(patch['content'], 'patch.content')
        if 'tags' in patch:
            _strings(patch['tags'], 'patch.tags')
        if 'color' in patch and patch['color'] not in NOTE_COLORS:
            raise _invalid('patch.color', 'Unsupported note color.')
        if 'page' in patch and (type(patch['page']) is not int or patch['page'] < 0):
            raise _invalid('patch.page', 'page must be an integer page number.')
        note = self._checked_note(c, a)
        notes.update_note(self.app_context, note['note_id'], {**patch, 'expected_fields': {field: note[field] for field in patch}}, c)
        paper = self._paper_row(c, note['paper_id'])
        current, data = self._note_result(c, note['note_id'], paper)
        return data | dict(note=current, changed_fields=sorted(patch))

    def _delete_note(self, c, a, connection, request_id):
        note = self._checked_note(c, a)
        notes.delete_note(self.app_context, note['note_id'], c)
        history, undo, redo = self._history(c, note['paper_id'])
        return dict(note_id=note['note_id'], paper_id=note['paper_id'], deleted=True, history_revision=history, undo_available=undo, redo_available=redo,
                    undo={'tool': 'paperdesk_replay_note_change', 'action': 'undo', 'paper_id': note['paper_id'], 'expected_history_revision': history})

    def _replay_note_change(self, c, a, connection, request_id):
        paper = self._paper_row(c, _identifier(a.get('paper_id'), 'paper_id'))
        if a.get('action') not in ('undo', 'redo'):
            raise _invalid('action', 'action must be undo or redo.')
        current, _, _ = self._history(c, paper['id'])
        if current != a.get('expected_history_revision'):
            raise ReadError('CONFLICT', 'The note history of this paper changed since you read it; another step would be undone.',
                            details={'latest_history_revision': current})
        affected = notes.replay_history(c, paper['id'], a['action'])
        history, undo, redo = self._history(c, paper['id'])
        present = [nid for nid in affected if c.execute('SELECT 1 FROM notes WHERE id=?', (nid,)).fetchone()]
        return dict(paper_id=paper['id'], action=a['action'], affected_note_ids=affected, present_note_ids=present,
                    history_revision=history, undo_available=undo, redo_available=redo)
