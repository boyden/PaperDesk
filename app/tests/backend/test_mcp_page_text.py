"""MCP page text, search and resource reads against a private synthetic read-only SQLite file."""
import json
import sqlite3
from contextlib import contextmanager

import pytest
from backend.integrations.mcp.reads import ReadTools, READ_TOOLS, RESOURCE_TEMPLATES, page_ref


CONNECTION = {'id': 'synthetic-client', 'name': 'Unit client', 'scopes': ['read'], 'scope_revision': 'scope-1'}
RUNTIME = {'installation_id': 'synthetic-installation', 'server_version': 'test-build', 'tools': list(READ_TOOLS)}
PID, OTHER, BLANK = 'a' * 32, 'b' * 32, 'c' * 32
PAGES = {
    1: 'Intro 😀 alpha. ' * 10,
    2: 'Alpha beta ALPHA gamma alpha delta alpha epsilon alpha.',
    3: '',
    4: 'Résumé of findings: ∑ alpha≈β. ' * 3,
    5: 'Tail page alpha.',
    6: 'Sixth page.',
}


@pytest.fixture
def lib(tmp_path):
    path = tmp_path / 'synthetic.sqlite3'
    with sqlite3.connect(path) as c:
        c.executescript('''
          CREATE TABLE papers(id TEXT PRIMARY KEY,short_id TEXT,title TEXT,tags TEXT,pages INTEGER,filename TEXT,updated REAL,
            last_read_at REAL,page INTEGER,read_offset REAL,reading_progress REAL,status TEXT);
          CREATE TABLE notes(id TEXT PRIMARY KEY,paper_id TEXT,page INTEGER,kind TEXT,content TEXT,quote TEXT,
            rects TEXT,segments TEXT,geometry TEXT,tags TEXT,color TEXT,created REAL,updated REAL,sort_order REAL,anchor_sha TEXT);
          CREATE TABLE translation_task_notes(note_id TEXT,paper_id TEXT,task_token TEXT,provider TEXT,target TEXT,model TEXT);
          CREATE TABLE note_history(seq INTEGER PRIMARY KEY,paper_id TEXT,before_json TEXT,after_json TEXT,undone INTEGER);
          CREATE TABLE folders(id TEXT PRIMARY KEY,name TEXT,parent_id TEXT);
          CREATE TABLE paper_folders(paper_id TEXT,folder_id TEXT);
          CREATE TABLE page_text(paper_id TEXT,page INTEGER,text TEXT,PRIMARY KEY(paper_id,page));
        ''')
        for pid, short, filename, pages in ((PID, 'abc123', 'private.pdf', 6), (OTHER, None, 'other.pdf', 1), (BLANK, None, '', 0)):
            c.execute('INSERT INTO papers VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', (pid, short, 'Paper ' + pid[0], '[]', pages, filename, 1, 7, 2, .25, 40, 'reading'))
        c.executemany('INSERT INTO page_text VALUES(?,?,?)', [(PID, page, text) for page, text in PAGES.items()] + [(OTHER, 1, 'Other alpha.')])
        for nid, pid in (('note-own', PID), ('note-other', OTHER)):
            c.execute('INSERT INTO notes(id,paper_id,page,kind,content,quote,rects,segments,geometry,tags,color,created,updated,sort_order) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)', (nid, pid, 2, 'excerpt', 'Mine', 'alpha', '[]', '[]', '{}', '[]', 'yellow', 1, 1, 0))
        c.execute('ALTER TABLE papers ADD COLUMN sha256 TEXT')  # the current PDF a note anchor is compared with (PD-REF-003)
    state = {'writes': [], 'path': path}

    @contextmanager
    def connect():
        c = sqlite3.connect('file:' + str(path) + '?mode=ro', uri=True)
        c.row_factory = sqlite3.Row

        def authorizer(action, one, two, database, trigger):
            if action in {sqlite3.SQLITE_INSERT, sqlite3.SQLITE_UPDATE, sqlite3.SQLITE_DELETE}:
                state['writes'].append((action, one))
                return sqlite3.SQLITE_DENY
            return sqlite3.SQLITE_OK
        c.set_authorizer(authorizer)
        try:
            yield c
        finally:
            c.close()

    def unpack(row):
        value = dict(row)
        for key in ('tags', 'rects', 'segments', 'geometry'):
            if key in value:
                value[key] = json.loads(value[key])
        return value

    def library_rows(c, identifier=None):
        rows = [unpack(r) for r in c.execute('SELECT * FROM papers' + (' WHERE id=? OR short_id=?' if identifier else ''), (identifier, identifier) if identifier else ())]
        for row in rows:
            row['note_count'] = 0
        return rows

    def memberships(c, papers):
        for row in papers:
            row['folder_ids'] = []
        return papers

    tools = ReadTools(connect=connect, library_rows=library_rows, memberships=memberships, unpack=unpack)
    state['call'] = lambda name, args, runtime=RUNTIME: tools.call_read_tool(name, args, CONNECTION, runtime)
    state['resource'] = lambda uri, runtime=RUNTIME: tools.read_resource(uri, CONNECTION, runtime)
    state['set_text'] = lambda page, text: _write(path, page, text)
    yield state
    assert state['writes'] == []


def _write(path, page, text):
    with sqlite3.connect(path) as c:
        c.execute('UPDATE page_text SET text=? WHERE paper_id=? AND page=?', (text, PID, page))


def _ok(result):
    assert result['ok'] is True and result['error'] is None, result
    return result['data']


def _err(result, code):
    assert result['ok'] is False and result['data'] is None and result['error']['code'] == code, result
    return result['error']


def test_read_pages_returns_exact_text_refs_and_paper_identity_by_short_id(lib):
    data = _ok(lib['call']('read_pages', {'paper_id': 'abc123', 'start_page': 2}))
    assert data['paper_id'] == PID and data['short_id'] == 'abc123' and data['reader_url'] == '/papers/abc123' and data['page_count'] == 6
    [page] = data['pages']
    assert page['text'] == PAGES[2] and (page['start'], page['end'], page['complete']) == (0, len(PAGES[2]), True)
    assert page['ref'] == page_ref(PID, 2, PAGES[2]) and page['precision'] == 'text_offset'
    assert data['truncated'] is False and data['next_cursor'] is None and data['total_chars'] == len(PAGES[2])


def test_read_pages_cursor_covers_all_code_points_once_including_emoji_and_empty_pages(lib):
    args = {'paper_id': PID, 'start_page': 1, 'end_page': 5, 'max_chars': 37}
    pieces, seen_pages, cursor = {}, [], None
    for _ in range(100):
        data = _ok(lib['call']('read_pages', args | ({'cursor': cursor} if cursor else {})))
        assert data['returned_chars'] <= 37
        for page in data['pages']:
            seen_pages.append(page['page'])
            assert PAGES[page['page']][page['start']:page['end']] == page['text']
            pieces.setdefault(page['page'], []).append((page['start'], page['end']))
        cursor = data['next_cursor']
        assert data['truncated'] is (cursor is not None)
        if not cursor:
            break
    for number in range(1, 6):
        spans = pieces[number]
        assert spans[0][0] == 0 and spans[-1][1] == len(PAGES[number])
        assert all(left[1] == right[0] for left, right in zip(spans, spans[1:]))
    assert seen_pages.count(3) == 1


def test_empty_page_is_reported_without_inventing_ocr_text(lib):
    [page] = _ok(lib['call']('read_pages', {'paper_id': PID, 'start_page': 3}))['pages']
    assert page['text'] == '' and page['has_text'] is False and page['notice'] == 'NO_EXTRACTABLE_TEXT'


@pytest.mark.parametrize('args,code,field', [
    ({'paper_id': PID, 'start_page': 0}, 'VALIDATION_ERROR', 'start_page'),
    ({'paper_id': PID, 'start_page': True}, 'VALIDATION_ERROR', 'start_page'),
    ({'paper_id': PID, 'start_page': 7}, 'VALIDATION_ERROR', 'start_page'),
    ({'paper_id': PID, 'start_page': 3, 'end_page': 2}, 'VALIDATION_ERROR', 'end_page'),
    ({'paper_id': PID, 'start_page': 1, 'end_page': 6}, 'LIMIT_EXCEEDED', 'end_page'),
    ({'paper_id': PID, 'start_page': 1, 'max_chars': 50001}, 'LIMIT_EXCEEDED', 'max_chars'),
    ({'paper_id': PID, 'start_page': 1, 'max_chars': 0}, 'VALIDATION_ERROR', 'max_chars'),
    ({'paper_id': PID}, 'VALIDATION_ERROR', 'start_page'),
    ({'paper_id': PID, 'query': 'x'}, 'VALIDATION_ERROR', None),
])
def test_read_pages_rejects_invalid_ranges_and_limits(lib, args, code, field):
    error = _err(lib['call']('read_pages', args), code)
    if field:
        assert error['details']['field'] == field


def test_paper_without_pdf_and_missing_paper_fail_explicitly(lib):
    assert _err(lib['call']('read_pages', {'paper_id': BLANK, 'start_page': 1}), 'NOT_FOUND')['details'] == {'object': 'page_text', 'has_pdf': False, 'reason': 'no_pdf'}
    assert _err(lib['call']('search_text', {'paper_id': 'missing', 'query': 'a'}), 'NOT_FOUND')['details'] == {'object': 'paper'}


def test_search_returns_every_case_insensitive_match_on_the_same_page_with_true_offsets(lib):
    data = _ok(lib['call']('search_text', {'paper_id': PID, 'query': 'alpha', 'start_page': 2, 'end_page': 2}))
    assert data['total'] == 5 and [item['page'] for item in data['items']] == [2] * 5
    for item in data['items']:
        assert PAGES[2][item['start']:item['end']] == item['text'] and item['text'].casefold() == 'alpha'
        assert item['source_ref'] == {'ref': page_ref(PID, 2, PAGES[2]), 'start': item['start'], 'end': item['end']}
        assert PAGES[2][:item['start']].endswith(item['before']) and PAGES[2][item['end']:].startswith(item['after'])
    assert len({item['match_id'] for item in data['items']}) == 5


def test_search_offsets_are_code_points_after_non_ascii_text(lib):
    items = _ok(lib['call']('search_text', {'paper_id': PID, 'query': 'ALPHA≈β', 'start_page': 4, 'end_page': 4}))['items']
    assert len(items) == 3 and all(PAGES[4][item['start']:item['end']] == 'alpha≈β' for item in items)


def test_search_pagination_is_complete_and_text_change_expires_cursor(lib):
    args = {'paper_id': PID, 'query': 'alpha', 'limit': 4}
    first = _ok(lib['call']('search_text', args))
    total, ids, cursor = first['total'], [item['match_id'] for item in first['items']], first['next_cursor']
    while cursor:
        page = _ok(lib['call']('search_text', args | {'cursor': cursor}))
        ids += [item['match_id'] for item in page['items']]
        cursor = page['next_cursor']
    assert len(ids) == len(set(ids)) == total > 4
    lib['set_text'](5, 'Changed alpha alpha.')
    _err(lib['call']('search_text', args | {'cursor': first['next_cursor']}), 'CURSOR_EXPIRED')
    _err(lib['call']('search_text', args | {'query': 'beta', 'cursor': first['next_cursor']}), 'CURSOR_EXPIRED')


def test_search_rejects_blank_and_overlong_queries(lib):
    _err(lib['call']('search_text', {'paper_id': PID, 'query': '   '}), 'VALIDATION_ERROR')
    _err(lib['call']('search_text', {'paper_id': PID, 'query': 'x' * 201}), 'LIMIT_EXCEEDED')
    _err(lib['call']('search_text', {'paper_id': PID, 'query': 'a', 'limit': 101}), 'LIMIT_EXCEEDED')


def test_tools_are_denied_when_not_enabled_for_the_connection(lib):
    runtime = RUNTIME | {'tools': ['get_status', 'get_paper']}
    _err(lib['call']('read_pages', {'paper_id': PID, 'start_page': 1}, runtime), 'PERMISSION_DENIED')
    _err(lib['resource']('paperdesk://papers/%s/pages/1' % PID, runtime), 'PERMISSION_DENIED')
    status = _ok(lib['call']('get_status', {}, runtime))
    assert status['limitations']['resource_templates'] == ['paperdesk://papers/{paper_id}/metadata']


def test_resources_reuse_tool_reads_and_check_nested_ownership(lib):
    assert [uri for uri, _tool in RESOURCE_TEMPLATES] == _ok(lib['call']('get_status', {}))['limitations']['resource_templates']
    meta = _ok(lib['resource']('paperdesk://papers/abc123/metadata'))
    assert meta['mime_type'] == 'application/json' and meta['content']['paper']['paper_id'] == PID
    pinned = _ok(lib['resource']('paperdesk://papers/%s/metadata?revision=%s' % (PID, meta['content']['revision'])))
    assert pinned['content'] == meta['content']
    assert _err(lib['resource']('paperdesk://papers/%s/metadata?revision=%s' % (PID, '0' * 64)), 'CONFLICT')['details']['latest_revision'] == meta['content']['revision']
    page = _ok(lib['resource']('paperdesk://papers/%s/pages/2' % PID))['content']
    assert page['pages'][0]['text'] == PAGES[2]
    assert _ok(lib['resource']('paperdesk://papers/%s/notes/note-own' % PID))['content']['note']['note_id'] == 'note-own'
    _err(lib['resource']('paperdesk://papers/%s/notes/note-other' % PID), 'NOT_FOUND')
    _err(lib['resource']('paperdesk://papers/%s/pages/9' % PID), 'VALIDATION_ERROR')


@pytest.mark.parametrize('uri', ['https://example.com', 'paperdesk://papers/x/files', 'paperdesk://papers/x/pages/0',
                                 'paperdesk://papers/x/notes/n?revision=' + '0' * 64, 'paperdesk://papers//metadata', 42])
def test_unsupported_resource_uris_are_rejected(lib, uri):
    _err(lib['resource'](uri), 'VALIDATION_ERROR')


def test_reads_never_change_any_row(lib):
    before = sqlite3.connect(lib['path']).execute('SELECT * FROM papers ORDER BY id').fetchall()
    lib['call']('read_pages', {'paper_id': PID, 'start_page': 1, 'end_page': 5})
    lib['call']('search_text', {'paper_id': PID, 'query': 'alpha'})
    lib['resource']('paperdesk://papers/%s/pages/1' % PID)
    assert sqlite3.connect(lib['path']).execute('SELECT * FROM papers ORDER BY id').fetchall() == before
