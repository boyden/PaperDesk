"""Injected, read-only MCP business tools. No application/DB instance is created here."""
import base64
import hashlib
import json
import math
import re
from urllib.parse import quote, unquote

READ_TOOLS = ('get_status', 'list_papers', 'get_paper', 'list_notes', 'get_note', 'read_pages', 'search_text')
PAGE_TEXT_DEFAULT, PAGE_TEXT_MAXIMUM, PAGE_RANGE_MAXIMUM = 20000, 50000, 5
SEARCH_QUERY_MAXIMUM, SEARCH_CONTEXT, SEARCH_MATCH_MAXIMUM = 200, 80, 5000
RESOURCE_TEMPLATES = (
    ('paperdesk://papers/{paper_id}/metadata', 'get_paper'),
    ('paperdesk://papers/{paper_id}/pages/{page}', 'read_pages'),
    ('paperdesk://papers/{paper_id}/notes/{note_id}', 'get_note'),
)
RESOURCE_URI = re.compile(r'paperdesk://papers/([^/?#]+)/(?:(metadata)|pages/([1-9][0-9]{0,5})|notes/([^/?#]+))(?:\?revision=([0-9a-f]{64}))?')
PAPER_SORTS = ('updated_desc', 'title_asc', 'year_desc', 'last_read_desc')
NOTE_KINDS = {'summary', 'excerpt', 'vocabulary', 'highlight', 'screenshot', 'drawing', 'text'}
NOTE_COLORS = {'yellow', 'blue', 'pink', 'purple', 'orange'}
PAPER_FIELDS = ('title', 'authors', 'year', 'journal', 'doi', 'abstract', 'takeaway', 'remarks', 'tags', 'status', 'importance', 'impact_factor', 'quartile', 'metric_year', 'created', 'updated', 'last_read_at', 'reading_progress', 'page', 'pages', 'read_offset', 'note_count', 'folder_ids', 'version_group')
PAPER_LIST_FIELDS = set(PAPER_FIELDS) - {'abstract', 'remarks', 'read_offset', 'version_group', 'impact_factor', 'quartile', 'metric_year'}
NOTE_FIELDS = ('paper_id', 'page', 'kind', 'content', 'quote', 'rects', 'segments', 'geometry', 'color', 'tags', 'created', 'updated', 'sort_order', 'paper_title', 'task_token', 'source_provider', 'translation_target', 'translation_model')
ARGUMENTS = {
    'get_status': set(), 'get_paper': {'paper_id'}, 'get_note': {'note_id'},
    'list_papers': {'query', 'folder_id', 'tags', 'importance_min', 'status', 'sort', 'cursor', 'limit'},
    'list_notes': {'paper_id', 'query', 'kinds', 'tags', 'color', 'cursor', 'limit'},
    'read_pages': {'paper_id', 'start_page', 'end_page', 'max_chars', 'cursor'},
    'search_text': {'paper_id', 'query', 'start_page', 'end_page', 'cursor', 'limit'},
}
REQUIRED = {'get_paper': ('paper_id',), 'get_note': ('note_id',), 'read_pages': ('paper_id', 'start_page'), 'search_text': ('paper_id', 'query')}


class ReadError(Exception):
    def __init__(self, code, message, *, retryable=False, details=None):
        self.code, self.message, self.retryable, self.details = code, message, retryable, details


def revision(value):
    """Opaque content identity; this read release does not advertise write CAS."""
    raw = json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False)
    return hashlib.sha256(raw.encode('utf-8')).hexdigest()


def _string(value, field, *, empty=False):
    if not isinstance(value, str) or (not empty and not value.strip()) or any(ord(char) < 32 for char in value):
        raise ReadError('VALIDATION_ERROR', f'{field} must be a nonempty string.' if not empty else f'{field} must be a string without control characters.', details={'field': field})
    return value


def _array(value, field, allowed=None):
    if not isinstance(value, list) or any(not isinstance(item, str) or not item.strip() for item in value):
        raise ReadError('VALIDATION_ERROR', f'{field} must be an array of nonempty strings.', details={'field': field})
    if len(value) != len(set(value)) or allowed is not None and any(item not in allowed for item in value):
        raise ReadError('VALIDATION_ERROR', f'{field} contains duplicates or unsupported values.', details={'field': field})
    return sorted(value)


def _arguments(name, args):
    if not isinstance(name, str) or name not in ARGUMENTS or not isinstance(args, dict) or set(args) - ARGUMENTS[name]:
        raise ReadError('VALIDATION_ERROR', 'Unknown tool, argument, or non-object arguments.')
    result = dict(args)
    for required in REQUIRED.get(name, ()):
        if required not in result:
            raise ReadError('VALIDATION_ERROR', f'{required} is required.', details={'field': required})
    for field in ('paper_id', 'note_id', 'folder_id', 'cursor'):
        if field in result:
            _string(result[field], field)
    if 'query' in result:
        result['query'] = _string(result['query'], 'query', empty=name != 'search_text').strip()
        if name == 'search_text' and len(result['query']) > SEARCH_QUERY_MAXIMUM:
            raise ReadError('LIMIT_EXCEEDED', f'query exceeds {SEARCH_QUERY_MAXIMUM} characters.', details={'field': 'query', 'maximum': SEARCH_QUERY_MAXIMUM})
    for field in ('start_page', 'end_page'):
        if field in result and (type(result[field]) is not int or result[field] < 1):
            raise ReadError('VALIDATION_ERROR', f'{field} must be a page number starting at 1.', details={'field': field})
    if 'end_page' in result and result['end_page'] < result.get('start_page', 1):
        raise ReadError('VALIDATION_ERROR', 'end_page must not precede start_page.', details={'field': 'end_page'})
    if name == 'read_pages':
        result['end_page'] = result.get('end_page', result['start_page'])
        if result['end_page'] - result['start_page'] + 1 > PAGE_RANGE_MAXIMUM:
            raise ReadError('LIMIT_EXCEEDED', f'read_pages reads at most {PAGE_RANGE_MAXIMUM} pages per call.', details={'field': 'end_page', 'maximum_pages': PAGE_RANGE_MAXIMUM})
        limit = result.get('max_chars', PAGE_TEXT_DEFAULT)
        if type(limit) is not int or limit < 1:
            raise ReadError('VALIDATION_ERROR', f'max_chars must be an integer from 1 to {PAGE_TEXT_MAXIMUM}.', details={'field': 'max_chars'})
        if limit > PAGE_TEXT_MAXIMUM:
            raise ReadError('LIMIT_EXCEEDED', f'max_chars exceeds {PAGE_TEXT_MAXIMUM}.', details={'field': 'max_chars', 'maximum': PAGE_TEXT_MAXIMUM})
        result['max_chars'] = limit
    if name.startswith('list_') or name == 'search_text':
        limit = result.get('limit', 20)
        if type(limit) is not int or limit < 1:
            raise ReadError('VALIDATION_ERROR', 'limit must be an integer from 1 to 100.', details={'field': 'limit'})
        if limit > 100:
            raise ReadError('LIMIT_EXCEEDED', 'limit exceeds 100.', details={'field': 'limit', 'maximum': 100})
        result['limit'] = limit
    for field in ('tags', 'kinds'):
        if field in result:
            result[field] = _array(result[field], field, NOTE_KINDS if field == 'kinds' else None)
    if 'importance_min' in result and (type(result['importance_min']) is not int or not 0 <= result['importance_min'] <= 5):
        raise ReadError('VALIDATION_ERROR', 'importance_min must be an integer from 0 to 5.', details={'field': 'importance_min'})
    if 'status' in result and result['status'] not in ('unread', 'reading', 'done'):
        raise ReadError('VALIDATION_ERROR', 'Unsupported reading status.', details={'field': 'status'})
    if 'color' in result and (not isinstance(result['color'], str) or result['color'] not in NOTE_COLORS):
        raise ReadError('VALIDATION_ERROR', 'Unsupported note color.', details={'field': 'color'})
    if name == 'list_papers':
        result['sort'] = result.get('sort', 'updated_desc')
        if result['sort'] not in PAPER_SORTS:
            raise ReadError('VALIDATION_ERROR', 'Unsupported paper sort.', details={'field': 'sort'})
    return result


def _number(value):
    try:
        number = float(value or 0)
        return number if math.isfinite(number) else 0
    except (ValueError, TypeError):
        return 0


def _paper(row):
    item = {field: row[field] for field in PAPER_FIELDS if field in row}
    item.update(paper_id=row['id'], short_id=row.get('short_id') or None, has_pdf=bool(row.get('filename')))
    item['folder_ids'] = list(row.get('folder_ids', []))
    item['reader_url'] = '/papers/' + quote(row.get('short_id') or row['id'], safe='')
    return item


def _note(row):
    return {**{field: row[field] for field in NOTE_FIELDS if field in row}, 'note_id': row['id']}


def _source_rects(value):
    if not isinstance(value, list):
        return []
    for rect in value:
        if not isinstance(rect, list) or len(rect) != 4 or any(type(number) not in (int, float) or not math.isfinite(number) for number in rect) or min(rect) < 0 or rect[0] + rect[2] > 1.01 or rect[1] + rect[3] > 1.01:
            return []
    return value


def _source_geometry(value):
    if not isinstance(value, dict) or value.get('type') not in {'rect', 'ellipse', 'line', 'arrow', 'pen', 'text'}:
        return {}
    points = value.get('points')
    if not isinstance(points, list) or not 1 <= len(points) <= 3000:
        return {}
    if any(not isinstance(point, list) or len(point) != 2 or any(type(number) not in (int, float) or not math.isfinite(number) or not 0 <= number <= 1 for number in point) for point in points):
        return {}
    if value['type'] != 'text' and len(points) < 2:
        return {}
    return value


def note_source_refs(note, paper, note_revision):
    """Only stored provenance becomes a ref. Personal content is never a quote."""
    sources = note.get('segments') or [{'page': note.get('page'), 'quote': note.get('quote', ''), 'rects': note.get('rects', []), 'geometry': note.get('geometry', {})}]
    result = []
    for index, source in enumerate(sources):
        if not isinstance(source, dict):
            continue
        page = source.get('page')
        if type(page) is not int or page < 1 or page > _number(paper.get('pages')):
            continue
        original = source.get('quote') if isinstance(source.get('quote'), str) else ''
        rects, geometry = _source_rects(source.get('rects')), _source_geometry(source.get('geometry'))
        if not original and not rects and not geometry:
            continue
        value = dict(paper_id=note['paper_id'], note_id=note['note_id'], page=page, segment_index=index, quote=original, rects=rects, geometry=geometry, revision=note_revision, precision='region' if rects or geometry else 'page', kind='note_source')
        value['ref'] = 'note-source:' + ':'.join((quote(note['paper_id'], safe=''), quote(note['note_id'], safe=''), str(page), str(index), revision(value)))
        result.append(value)
    return result


def page_ref(paper_id, page, text):
    """Snapshot ref of one stored page text; offsets are Unicode code points into that exact text."""
    return 'page-text:' + ':'.join((quote(paper_id, safe=''), str(page), revision({'paper_id': paper_id, 'page': page, 'text': text})))


class ReadTools:
    def __init__(self, *, connect, library_rows, memberships, unpack):
        self.connect, self.library_rows, self.memberships, self.unpack = connect, library_rows, memberships, unpack

    def call_read_tool(self, name, args, connection, runtime_info):
        """Return business results; authentication/revocation stays in the caller."""
        try:
            args = _arguments(name, args)
            if not isinstance(connection, dict) or not isinstance(connection.get('scopes'), list) or 'read' not in connection['scopes']:
                raise ReadError('PERMISSION_DENIED', 'This connection does not allow reading.')
            allowed = [tool for tool in READ_TOOLS if tool in runtime_info.get('tools', [])]
            if name not in allowed:
                raise ReadError('PERMISSION_DENIED', 'This tool is not enabled for this connection.')
            if name == 'get_status':
                public_tools = ['paperdesk_' + tool for tool in allowed]
                data = dict(connection_id=connection.get('id'), scope_revision=connection.get('scope_revision'), tools=public_tools, installation_id=runtime_info.get('installation_id'), server_version=runtime_info.get('server_version'), limitations={'read_only': True, 'implemented_tools': public_tools, 'default_limit': 20, 'maximum_limit': 100, 'paper_sorts': list(PAPER_SORTS), 'note_sort': 'created_desc', 'page_text': {'source': 'stored_extracted_text', 'maximum_pages': PAGE_RANGE_MAXIMUM, 'default_chars': PAGE_TEXT_DEFAULT, 'maximum_chars': PAGE_TEXT_MAXIMUM, 'offsets': 'unicode_code_points', 'geometry': 'not_returned', 'ocr': 'not_performed'}, 'resource_templates': [uri for uri, tool in RESOURCE_TEMPLATES if tool in allowed], 'source_refs': 'stored_note_provenance_and_page_text_snapshots', 'unimplemented': ['writes', 'reader_control', 'figures_references_attachments_translations', 'translation_execution', 'exports']})
            else:
                with self.connect() as c:
                    if not c.in_transaction:
                        c.execute('BEGIN')
                    note_sql = '''SELECT n.*,p.title paper_title,COALESCE(t.task_token,'') task_token,
                        COALESCE(t.provider,'') source_provider,COALESCE(t.target,'') translation_target,
                        COALESCE(t.model,'') translation_model FROM notes n JOIN papers p ON p.id=n.paper_id
                        LEFT JOIN translation_task_notes t ON t.note_id=n.id AND t.paper_id=n.paper_id'''
                    if name in ('read_pages', 'search_text'):
                        papers = self.memberships(c, self.library_rows(c, args['paper_id']))
                        paper = next((row for row in papers if args['paper_id'] in (row['id'], row.get('short_id'))), None)
                        if paper is None:
                            raise ReadError('NOT_FOUND', 'Paper not found.', details={'object': 'paper'})
                        texts = {row['page']: row['text'] or '' for row in c.execute('SELECT page,text FROM page_text WHERE paper_id=? ORDER BY page', (paper['id'],))}
                        data = self._page_text(name, args, connection, runtime_info, paper, texts)
                        return {'ok': True, 'status': 'succeeded', 'data': data, 'error': None}
                    if name == 'get_paper':
                        papers = self.memberships(c, self.library_rows(c, args['paper_id']))
                        notes = []
                    elif name == 'get_note':
                        notes = [self.unpack(row) for row in c.execute(note_sql + ' WHERE n.id=? ORDER BY n.id', (args['note_id'],))]
                        papers = self.memberships(c, self.library_rows(c, notes[0]['paper_id'])) if notes else []
                    else:
                        papers = self.memberships(c, self.library_rows(c))
                        notes = [self.unpack(row) for row in c.execute(note_sql + ' ORDER BY n.id')]
                    history_sql = 'SELECT seq,paper_id,before_json,after_json,undone FROM note_history'
                    if name in ('get_paper', 'get_note'):
                        history = [dict(row) for row in c.execute(history_sql + ' WHERE paper_id=? ORDER BY seq', (papers[0]['id'] if papers else '',))]
                        folders = []
                    else:
                        history = [dict(row) for row in c.execute(history_sql + ' ORDER BY seq')]
                        folders = [dict(row) for row in c.execute('SELECT id,name,parent_id FROM folders ORDER BY id')]
                    data = self._read(name, args, connection, runtime_info, papers, notes, history, folders)
            return {'ok': True, 'status': 'succeeded', 'data': data, 'error': None}
        except ReadError as error:
            detail = {'code': error.code, 'message': error.message, 'retryable': error.retryable}
            if error.details is not None:
                detail['details'] = error.details
            return {'ok': False, 'status': 'failed', 'data': None, 'error': detail}
        except Exception:
            # SQL errors and injected exceptions may contain private paths/content.
            return {'ok': False, 'status': 'failed', 'data': None, 'error': {'code': 'INTERNAL_ERROR', 'message': 'Local read failed. Retry or inspect the PaperDesk diagnostics.', 'retryable': True}}

    def _read(self, name, args, connection, runtime, papers, notes, history, folders):
        def find_paper(identifier):
            row = next((paper for paper in papers if identifier in (paper['id'], paper.get('short_id'))), None)
            if row is None:
                raise ReadError('NOT_FOUND', 'Paper not found.', details={'object': 'paper'})
            return row

        def history_revision(pid):
            return revision({'paper_id': pid, 'history': [row for row in history if row['paper_id'] == pid]})

        if name == 'get_paper':
            paper = _paper(find_paper(args['paper_id']))
            rev = revision(paper)
            return dict(paper=paper, revision=rev, history_revision=history_revision(paper['paper_id']), ref='paperdesk://papers/' + quote(paper['paper_id'], safe='') + '/metadata?revision=' + rev, reader_url=paper['reader_url'])
        if name == 'get_note':
            row = next((note for note in notes if note['id'] == args['note_id']), None)
            if row is None:
                raise ReadError('NOT_FOUND', 'Note not found.', details={'object': 'note'})
            note = _note(row)
            rev = revision(note)
            return dict(note=note, revision=rev, history_revision=history_revision(note['paper_id']), refs=note_source_refs(note, find_paper(note['paper_id']), rev))

        snapshot = revision({'papers': sorted((_paper(paper) for paper in papers), key=lambda row: row['paper_id']), 'notes': [_note(note) for note in notes], 'history': history, 'folders': folders, 'installation_id': runtime.get('installation_id')})
        filters = {key: value for key, value in args.items() if key not in {'limit', 'cursor', 'sort'}}
        if name == 'list_papers':
            if 'folder_id' in filters and not any(folder['id'] == filters['folder_id'] for folder in folders):
                raise ReadError('NOT_FOUND', 'Folder not found.', details={'object': 'folder'})
            query = filters.get('query', '').casefold()
            rows = [paper for paper in papers if (not query or query in '\n'.join('\n'.join(value) if isinstance(value := paper.get(key, ''), list) else str(value) for key in ('title', 'authors', 'doi', 'takeaway', 'tags')).casefold())
                    and ('folder_id' not in filters or filters['folder_id'] in paper.get('folder_ids', []))
                    and all(tag in paper.get('tags', []) for tag in filters.get('tags', []))
                    and ('importance_min' not in filters or _number(paper.get('importance')) >= filters['importance_min'])
                    and ('status' not in filters or paper.get('status') == filters['status'])]
            sort = args['sort']
            rows.sort(key=lambda paper: paper['id'])
            rows.sort(key=(lambda paper: str(paper.get('title', '')).casefold()) if sort == 'title_asc' else (lambda paper: _number(paper.get({'updated_desc': 'updated', 'year_desc': 'year', 'last_read_desc': 'last_read_at'}[sort]))), reverse=sort != 'title_asc')
            items = []
            for row in rows:
                paper = _paper(row)
                rev = revision(paper)
                items.append({key: value for key, value in paper.items() if key in PAPER_LIST_FIELDS or key in {'paper_id', 'short_id', 'has_pdf', 'reader_url'}} | {'revision': rev, 'ref': 'paperdesk://papers/' + quote(paper['paper_id'], safe='') + '/metadata?revision=' + rev})
        else:
            if 'paper_id' in filters:
                filters['paper_id'] = find_paper(filters['paper_id'])['id']
            query = filters.get('query', '').casefold()
            rows = [note for note in notes if ('paper_id' not in filters or note['paper_id'] == filters['paper_id'])
                    and (not query or query in '\n'.join(str(note.get(key, '')) for key in ('content', 'quote', 'tags', 'paper_title')).casefold())
                    and ('kinds' not in filters or note.get('kind') in filters['kinds'])
                    and all(tag in note.get('tags', []) for tag in filters.get('tags', []))
                    and ('color' not in filters or note.get('color') == filters['color'])]
            rows.sort(key=lambda note: note['id'])
            rows.sort(key=lambda note: _number(note.get('created')), reverse=True)
            sort = 'created_desc'
            items = []
            for row in rows:
                note = _note(row)
                rev = revision(note)
                text = str(note.get('content') or note.get('quote') or '')
                refs = note_source_refs(note, find_paper(note['paper_id']), rev)
                items.append({key: value for key, value in note.items() if key not in {'content', 'quote', 'rects', 'segments', 'geometry'}} | {'summary': text[:240], 'summary_truncated': len(text) > 240, 'revision': rev, 'source_summary': [{'ref': source['ref'], 'page': source['page'], 'segment_index': source['segment_index'], 'precision': source['precision']} for source in refs]})
        binding = revision({'tool': name, 'filters': filters, 'sort': sort, 'connection_id': connection.get('id'), 'scope_revision': connection.get('scope_revision')})
        offset = self._cursor(args.get('cursor'), binding, snapshot)
        if offset > len(items):
            raise ReadError('CURSOR_EXPIRED', 'The list snapshot is no longer valid. Start the listing again.', retryable=True, details={'reason': 'CURSOR_EXPIRED', 'action': 'restart_listing'})
        end = min(offset + args['limit'], len(items))
        cursor = self._encode_cursor({'offset': end, 'binding': binding, 'snapshot': snapshot}) if end < len(items) else None
        return dict(items=items[offset:end], next_cursor=cursor, total=len(items), filters=filters, sort=sort, snapshot_revision=snapshot)

    def _page_text(self, name, args, connection, runtime, row, texts):
        paper = _paper(row)
        pid = paper['paper_id']
        page_count = int(_number(row.get('pages'))) or (max(texts) if texts else 0)
        if not paper['has_pdf'] or not texts:
            raise ReadError('NOT_FOUND', 'This paper has no extracted PDF page text.', details={'object': 'page_text', 'has_pdf': paper['has_pdf'], 'reason': 'no_pdf' if not paper['has_pdf'] else 'not_extracted'})
        start = args.get('start_page', 1)
        end = args.get('end_page', page_count)
        for field, value in (('start_page', start), ('end_page', end)):
            if value > page_count:
                raise ReadError('VALIDATION_ERROR', f'{field} is beyond the last page.', details={'field': field, 'maximum': page_count})
        numbers = range(start, end + 1)
        snapshot = revision({'paper_id': pid, 'pages': [[number, page_ref(pid, number, texts.get(number, ''))] for number in numbers], 'installation_id': runtime.get('installation_id')})
        identity = dict(paper_id=pid, short_id=paper['short_id'], title=paper.get('title', ''), reader_url=paper['reader_url'], page_count=page_count)
        if name == 'read_pages':
            binding = revision({'tool': name, 'paper_id': pid, 'start_page': start, 'end_page': end, 'max_chars': args['max_chars'], 'connection_id': connection.get('id'), 'scope_revision': connection.get('scope_revision')})
            position = self._cursor(args.get('cursor'), binding, snapshot)
            total = sum(len(texts.get(number, '')) for number in numbers)
            if position > total:
                raise ReadError('CURSOR_EXPIRED', 'The page text snapshot is no longer valid. Read the pages again.', retryable=True, details={'reason': 'CURSOR_EXPIRED', 'action': 'restart_read'})
            budget, base, pages = args['max_chars'], 0, []
            for number in numbers:
                text = texts.get(number, '')
                length = len(text)
                if budget == 0 or base + length < position or (length and base + length == position):
                    base += length
                    if budget == 0:
                        break
                    continue
                local = position - base
                take = min(length - local, budget)
                entry = dict(page=number, text=text[local:local + take], start=local, end=local + take, page_length=length, complete=local == 0 and take == length, has_text=bool(text.strip()), ref=page_ref(pid, number, text), precision='text_offset')
                if not entry['has_text']:
                    entry.update(notice='NO_EXTRACTABLE_TEXT', page_image_available=True)
                pages.append(entry)
                position, budget, base = position + take, budget - take, base + length
                if local + take < length:
                    break
            remaining = position < total or any(number > pages[-1]['page'] for number in numbers) if pages else position < total
            cursor = self._encode_cursor({'offset': position, 'binding': binding, 'snapshot': snapshot}) if remaining else None
            return identity | dict(start_page=start, end_page=end, pages=pages, returned_chars=args['max_chars'] - budget, total_chars=total, truncated=cursor is not None, next_cursor=cursor, snapshot_revision=snapshot)
        matches = []
        pattern = re.compile(re.escape(args['query']), re.IGNORECASE)
        for number in numbers:
            text = texts.get(number, '')
            ref = page_ref(pid, number, text)
            for match in pattern.finditer(text):
                if len(matches) >= SEARCH_MATCH_MAXIMUM:
                    raise ReadError('LIMIT_EXCEEDED', f'More than {SEARCH_MATCH_MAXIMUM} matches. Use a more specific query or page range.', details={'field': 'query', 'maximum_matches': SEARCH_MATCH_MAXIMUM})
                a, b = match.span()
                matches.append(dict(match_id=revision({'ref': ref, 'start': a, 'end': b})[:32], page=number, text=match.group(), start=a, end=b, before=text[max(0, a - SEARCH_CONTEXT):a], after=text[b:b + SEARCH_CONTEXT], source_ref={'ref': ref, 'start': a, 'end': b}, precision='text_offset'))
        filters = {'paper_id': pid, 'query': args['query'], 'start_page': start, 'end_page': end}
        binding = revision({'tool': name, 'filters': filters, 'connection_id': connection.get('id'), 'scope_revision': connection.get('scope_revision')})
        offset = self._cursor(args.get('cursor'), binding, snapshot)
        if offset > len(matches):
            raise ReadError('CURSOR_EXPIRED', 'The page text snapshot is no longer valid. Search again.', retryable=True, details={'reason': 'CURSOR_EXPIRED', 'action': 'restart_listing'})
        stop = min(offset + args['limit'], len(matches))
        cursor = self._encode_cursor({'offset': stop, 'binding': binding, 'snapshot': snapshot}) if stop < len(matches) else None
        return identity | dict(items=matches[offset:stop], next_cursor=cursor, total=len(matches), filters=filters, sort='page_offset_asc', snapshot_revision=snapshot)

    def read_resource(self, uri, connection, runtime_info):
        """Resources reuse the same tools, permissions and size limits; nested objects must belong to the paper."""
        def failed(code, message, details=None):
            error = {'code': code, 'message': message, 'retryable': False} | ({'details': details} if details else {})
            return {'ok': False, 'status': 'failed', 'data': None, 'error': error}

        match = RESOURCE_URI.fullmatch(uri) if isinstance(uri, str) and len(uri) <= 1024 else None
        if not match:
            return failed('VALIDATION_ERROR', 'Unsupported PaperDesk resource URI.', {'field': 'uri'})
        paper_id, metadata, page, note_id, wanted = unquote(match[1]), match[2], match[3], match[4] and unquote(match[4]), match[5]
        if wanted and not metadata:
            return failed('VALIDATION_ERROR', 'Only metadata resources accept a revision.', {'field': 'uri'})
        if metadata:
            result = self.call_read_tool('get_paper', {'paper_id': paper_id}, connection, runtime_info)
            if result['ok'] and wanted and result['data']['revision'] != wanted:
                return failed('CONFLICT', 'The paper changed since this resource reference was issued.', {'latest_revision': result['data']['revision']})
        elif page:
            result = self.call_read_tool('read_pages', {'paper_id': paper_id, 'start_page': int(page), 'max_chars': PAGE_TEXT_MAXIMUM}, connection, runtime_info)
        else:
            result = self.call_read_tool('get_note', {'note_id': note_id}, connection, runtime_info)
            if result['ok']:
                owner = self.call_read_tool('get_paper', {'paper_id': paper_id}, connection, runtime_info)
                if not owner['ok'] or owner['data']['paper']['paper_id'] != result['data']['note']['paper_id']:
                    return failed('NOT_FOUND', 'Note not found in this paper.', {'object': 'note'})
        if not result['ok']:
            return result
        return {'ok': True, 'status': 'succeeded', 'data': {'uri': uri, 'mime_type': 'application/json', 'content': result['data']}, 'error': None}

    @staticmethod
    def _encode_cursor(value):
        payload = json.dumps(value, sort_keys=True, separators=(',', ':')).encode('ascii')
        return base64.urlsafe_b64encode(payload).decode('ascii').rstrip('=') + '.' + hashlib.sha256(payload).hexdigest()[:24]

    @staticmethod
    def _cursor(cursor, binding, snapshot):
        if cursor is None:
            return 0
        try:
            if len(cursor) > 4096:
                raise ValueError()
            encoded, checksum = cursor.split('.')
            payload = base64.b64decode(encoded + '=' * (-len(encoded) % 4), altchars=b'-_', validate=True)
            value = json.loads(payload)
            if checksum != hashlib.sha256(payload).hexdigest()[:24] or not isinstance(value, dict) or set(value) != {'offset', 'binding', 'snapshot'} or type(value['offset']) is not int or value['offset'] < 0 or any(not isinstance(value[key], str) or len(value[key]) != 64 for key in ('binding', 'snapshot')):
                raise ValueError()
        except (ValueError, TypeError, KeyError, UnicodeError):
            raise ReadError('VALIDATION_ERROR', 'Malformed pagination cursor.', details={'field': 'cursor'})
        if value['binding'] != binding or value['snapshot'] != snapshot:
            raise ReadError('CURSOR_EXPIRED', 'The query or library snapshot changed. Start the listing again.', retryable=True, details={'reason': 'CURSOR_EXPIRED', 'action': 'restart_listing'})
        return value['offset']
