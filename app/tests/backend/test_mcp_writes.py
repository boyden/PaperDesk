from request_key_helpers import request_key
"""MCP writes, operation ledger, permissions and the new object reads against an isolated synthetic library."""
from unittest.mock import patch

import pytest

from test_mcp_access import pair


@pytest.fixture
def mcp(tmp_path, monkeypatch):
    # test_core_api sets PAPERDESK_DATA to a temporary directory before importing the app.
    from test_core_api import client
    from backend import app as backend
    data = tmp_path / 'isolated data'
    (data / 'pdfs').mkdir(parents=True)
    monkeypatch.setattr(backend.ctx, 'db', data / 'library.sqlite3')
    monkeypatch.setattr(backend.ctx, 'files', data / 'pdfs')
    backend.ctx.initialize()
    access = backend.ctx.mcp_access
    monkeypatch.setattr(access, 'path', data / 'mcp-connections.json')
    monkeypatch.setattr(access, 'browser_sessions', {})
    client.access = access
    connection, auth = pair(client, 'organize')
    paper = client.post('/api/demo').json()['paper']

    def call(tool, args=None, headers=auth):
        if isinstance(args,dict) and 'request_id' in args:args={**args,'request_id':request_key(args['request_id'])}
        response = client.post('/api/mcp/tools/' + tool, headers=headers, json=args or {})
        assert response.status_code == 200, response.text
        return response.json()

    def count(table):
        with backend.ctx.connect() as c:
            return c.execute('SELECT COUNT(*) FROM ' + table).fetchone()[0]

    class Fixture:
        pass
    fixture = Fixture()
    fixture.__dict__.update(client=client, backend=backend, access=access, connection=connection, auth=auth, paper=paper, pid=paper['id'], call=call, count=count)
    return fixture


def page_ref(mcp, page=1):
    result = mcp.call('read_pages', {'paper_id': mcp.pid, 'start_page': page})
    assert result['ok'], result
    return result['data']['pages'][0]


def ok(result):
    assert result['ok'] is True and result['status'] == 'succeeded' and result['error'] is None, result
    return result['data']


def failed(result, code):
    assert result['ok'] is False and result['status'] == 'failed' and result['data'] is None, result
    assert result['error']['code'] == code, result
    return result['error']


def test_permission_level_controls_discovery_and_calls_and_narrowing_applies_immediately(mcp):
    session = mcp.client.post('/api/mcp/session', headers=mcp.auth, json={'client': {'name': 'synthetic', 'version': '1'}}).json()
    assert 'paperdesk_create_note' in session['tools'] and 'paperdesk_get_operation' in session['tools']
    status = ok(mcp.call('get_status'))
    assert status['limitations']['permission'] == 'organize' and 'paperdesk_update_paper' in status['tools']
    reader, reader_auth = pair(mcp.client, 'read', name='Reader only', enable=False)
    tools = mcp.client.post('/api/mcp/session', headers=reader_auth, json={'client': {'name': 'synthetic', 'version': '1'}}).json()['tools']
    assert 'paperdesk_create_note' not in tools and 'paperdesk_get_operation' in tools and 'paperdesk_list_folders' in tools
    notes = mcp.count('notes')
    failed(mcp.call('create_note', {'request_id': request_key('reader-attempt-1'), 'paper_id': mcp.pid, 'kind': 'summary', 'content': 'x'}, reader_auth), 'PERMISSION_DENIED')
    assert mcp.count('notes') == notes and mcp.count('mcp_operations') == 0
    # Narrowing the organizer to read applies to the very next call.
    edited = mcp.client.patch('/api/mcp/connections/' + mcp.connection['id'], headers=mcp.client.admin_headers,
                              json={'name': mcp.connection['name'], 'permission': 'read', 'expected_revision': mcp.connection['scope_revision']})
    assert edited.status_code == 200 and edited.json()['scopes'] == ['read']
    failed(mcp.call('create_folder', {'request_id': request_key('narrowed-call-1'), 'name': 'X'}), 'PERMISSION_DENIED')
    widened = mcp.client.patch('/api/mcp/connections/' + mcp.connection['id'], headers=mcp.client.admin_headers,
                               json={'name': mcp.connection['name'], 'permission': 'organize', 'expected_revision': edited.json()['scope_revision']})
    assert widened.json()['scopes'] == ['read', 'organize']
    ok(mcp.call('create_folder', {'request_id': request_key('widened-call-1'), 'name': 'X'}))
    # Arguments can never widen permission: unknown fields are rejected.
    failed(mcp.call('create_folder', {'request_id': request_key('widen-attempt-1'), 'name': 'Y', 'scopes': ['organize']}), 'VALIDATION_ERROR')
    assert mcp.client.patch('/api/mcp/connections/' + mcp.connection['id'], headers=mcp.client.admin_headers,
                            json={'name': 'n', 'permission': 'admin', 'expected_revision': widened.json()['scope_revision']}).status_code == 400


def test_excerpt_from_real_page_ref_is_idempotent_visible_on_web_and_rejects_reuse_and_stale_sources(mcp):
    page = page_ref(mcp, 1)
    match = ok(mcp.call('search_text', {'paper_id': mcp.pid, 'query': 'context'}))['items'][0]
    args = {'request_id': request_key('create-excerpt-01'), 'paper_id': mcp.pid, 'kind': 'excerpt', 'content': 'AI explanation', 'source_refs': [match['source_ref']], 'tags': ['ai']}
    first = mcp.call('create_note', args)
    data = ok(first)
    assert first['operation_id'] and data['replayed'] is False and data['page'] == 1 and data['kind'] == 'excerpt'
    web = next(note for note in mcp.client.get('/api/notes', params={'paper_id': mcp.pid}).json() if note['id'] == data['note_id'])
    assert web['quote'] == match['text'] and web['content'] == 'AI explanation' and web['segments'] == [{'page': 1, 'quote': match['text'], 'rects': []}]
    retry = mcp.call('create_note', args)
    assert retry['operation_id'] == first['operation_id'] and ok(retry)['replayed'] is True and ok(retry)['note_id'] == data['note_id']
    assert sum(note['id'] == data['note_id'] for note in mcp.client.get('/api/notes').json()) == 1
    assert failed(mcp.call('create_note', {**args, 'content': 'different'}), 'CONFLICT')['details']['reason'] == 'REQUEST_ID_REUSED'
    # Whole-page ref (string form) and a cross-page pair become one multi-segment note.
    second = page_ref(mcp, 2)
    multi = ok(mcp.call('create_note', {'request_id': request_key('create-multi-01'), 'paper_id': mcp.pid, 'kind': 'excerpt', 'content': '',
                                         'source_refs': [{'ref': page['ref'], 'start': 0, 'end': 5}, {'ref': second['ref'], 'start': 0, 'end': 4}]}))
    stored = next(note for note in mcp.client.get('/api/notes').json() if note['id'] == multi['note_id'])
    assert [s['page'] for s in stored['segments']] == [1, 2] and stored['quote'] == page['text'][:5] + '\n\n' + second['text'][:4]
    # Invented ranges, other papers and stale snapshots are refused with zero writes.
    notes = mcp.count('notes')
    failed(mcp.call('create_note', {'request_id': request_key('bad-range-0001'), 'paper_id': mcp.pid, 'kind': 'excerpt', 'content': '', 'source_refs': [{'ref': page['ref'], 'start': 3, 'end': 10 ** 6}]}), 'VALIDATION_ERROR')
    failed(mcp.call('create_note', {'request_id': request_key('bad-ref-00001'), 'paper_id': mcp.pid, 'kind': 'excerpt', 'content': '', 'source_refs': ['page-text:' + 'f' * 32 + ':1:' + 'a' * 64]}), 'VALIDATION_ERROR')
    failed(mcp.call('create_note', {'request_id': request_key('no-source-001'), 'paper_id': mcp.pid, 'kind': 'excerpt', 'content': 'x'}), 'VALIDATION_ERROR')
    failed(mcp.call('create_note', {'request_id': request_key('drawing-0001'), 'paper_id': mcp.pid, 'kind': 'drawing', 'content': 'x'}), 'VALIDATION_ERROR')
    failed(mcp.call('create_note', {'request_id': request_key('mixed-00001'), 'paper_id': mcp.pid, 'kind': 'excerpt', 'content': 'x', 'translation_result_id': 'r', 'source_refs': [page['ref']]}), 'VALIDATION_ERROR')
    with mcp.backend.ctx.connect() as c:
        c.execute('UPDATE page_text SET text=text||? WHERE paper_id=? AND page=1', (' changed', mcp.pid))
    assert failed(mcp.call('create_note', {'request_id': request_key('stale-ref-001'), 'paper_id': mcp.pid, 'kind': 'excerpt', 'content': '', 'source_refs': [page['ref']]}), 'CONFLICT')['details']['reason'] == 'SOURCE_CHANGED'
    assert mcp.count('notes') == notes
    # A free summary without page keeps the page unknown instead of borrowing a reader page.
    free = ok(mcp.call('create_note', {'request_id': request_key('free-summary-1'), 'paper_id': mcp.pid, 'kind': 'summary', 'content': 'Overall take'}))
    assert free['page'] == 0 and free['source_refs'] == []


def test_update_note_cas_reports_conflicting_fields_and_succeeds_after_reread(mcp):
    created = ok(mcp.call('create_note', {'request_id': request_key('note-for-edit-1'), 'paper_id': mcp.pid, 'kind': 'summary', 'content': 'v1', 'page': 2}))
    seen = ok(mcp.call('get_note', {'note_id': created['note_id']}))
    assert seen['revision'] == created['revision']
    web = mcp.client.patch('/api/notes/' + created['note_id'], json={'content': 'web edit', 'expected_fields': {'content': 'v1'}})
    assert web.status_code == 200
    error = failed(mcp.call('update_note', {'request_id': request_key('ai-edit-stale-1'), 'note_id': created['note_id'], 'patch': {'content': 'ai'}, 'expected_revision': seen['revision']}), 'CONFLICT')
    assert error['details']['conflict_fields'] == ['content'] and error['details']['latest_revision'] != seen['revision']
    assert mcp.client.get('/api/notes').json()[0]['content'] == 'web edit'
    fresh = ok(mcp.call('get_note', {'note_id': created['note_id']}))
    updated = ok(mcp.call('update_note', {'request_id': request_key('ai-edit-fresh-1'), 'note_id': created['note_id'], 'patch': {'content': 'ai', 'tags': ['x'], 'color': 'blue'}, 'expected_revision': fresh['revision']}))
    assert updated['note_id'] == created['note_id'] and updated['note']['content'] == 'ai' and updated['changed_fields'] == ['color', 'content', 'tags']
    failed(mcp.call('update_note', {'request_id': request_key('ai-edit-bad-01'), 'note_id': created['note_id'], 'patch': {'quote': 'forged'}, 'expected_revision': updated['revision']}), 'VALIDATION_ERROR')
    failed(mcp.call('update_note', {'request_id': request_key('ai-edit-bad-02'), 'note_id': created['note_id'], 'patch': {'color': 'red'}, 'expected_revision': updated['revision']}), 'VALIDATION_ERROR')


def test_delete_then_undo_restores_the_same_id_on_the_shared_web_history(mcp):
    created = ok(mcp.call('create_note', {'request_id': request_key('note-to-delete-1'), 'paper_id': mcp.pid, 'kind': 'summary', 'content': 'keep me', 'page': 1}))
    deleted = ok(mcp.call('delete_note', {'request_id': request_key('delete-note-0001'), 'note_id': created['note_id'], 'expected_revision': created['revision']}))
    assert deleted['deleted'] and created['note_id'] not in {n['id'] for n in mcp.client.get('/api/notes').json()}
    assert mcp.client.get(f"/api/papers/{mcp.pid}/history").json()['undo'] == deleted['undo_available']
    failed(mcp.call('replay_note_change', {'request_id': request_key('undo-stale-0001'), 'paper_id': mcp.pid, 'action': 'undo', 'expected_history_revision': created['history_revision']}), 'CONFLICT')
    undone = ok(mcp.call('replay_note_change', {'request_id': request_key('undo-delete-001'), 'paper_id': mcp.pid, 'action': 'undo', 'expected_history_revision': deleted['history_revision']}))
    assert undone['present_note_ids'] == [created['note_id']]
    assert next(n for n in mcp.client.get('/api/notes').json() if n['id'] == created['note_id'])['content'] == 'keep me'
    # Another entry's later step makes the AI's old history baseline stale.
    mcp.client.patch('/api/notes/' + created['note_id'], json={'content': 'web', 'expected_fields': {'content': 'keep me'}})
    failed(mcp.call('replay_note_change', {'request_id': request_key('undo-stale-0002'), 'paper_id': mcp.pid, 'action': 'undo', 'expected_history_revision': undone['history_revision']}), 'CONFLICT')
    failed(mcp.call('delete_note', {'request_id': request_key('delete-stale-001'), 'note_id': created['note_id'], 'expected_revision': created['revision']}), 'CONFLICT')


def test_update_paper_uses_expected_fields_and_web_field_rules(mcp):
    current = ok(mcp.call('get_paper', {'paper_id': mcp.pid}))['paper']
    title = current['title']
    error = failed(mcp.call('update_paper', {'request_id': request_key('paper-stale-001'), 'paper_id': mcp.pid, 'patch': {'title': 'New'}, 'expected_fields': {'title': 'Not what is stored'}}), 'CONFLICT')
    assert error['details']['conflict_fields'] == ['title'] and error['details']['latest'] == {'title': title}
    assert ok(mcp.call('get_paper', {'paper_id': mcp.pid}))['paper']['title'] == title
    data = ok(mcp.call('update_paper', {'request_id': request_key('paper-edit-0001'), 'paper_id': current['paper_id'], 'patch': {'title': 'New title', 'importance': 4, 'tags': ['a', 'b']},
                                         'expected_fields': {'title': title, 'importance': current['importance'], 'tags': current['tags']}}))
    assert data['paper']['paper_id'] == mcp.pid and data['paper']['title'] == 'New title' and data['paper']['importance'] == 4 and data['changed_fields'] == ['importance', 'tags', 'title']
    assert mcp.client.get(f'/api/papers/{mcp.pid}').json()['title'] == 'New title'
    for patch_value in ({'page': 3}, {'starred': True}, {'importance': 7}, {'year': '12'}, {'folder_ids': []}):
        field = next(iter(patch_value))
        failed(mcp.call('update_paper', {'request_id': 'paper-bad-' + field + '-01', 'paper_id': mcp.pid, 'patch': patch_value, 'expected_fields': {field: current.get(field)}}), 'VALIDATION_ERROR')
    failed(mcp.call('update_paper', {'request_id': request_key('paper-mismatch-1'), 'paper_id': mcp.pid, 'patch': {'journal': 'J'}, 'expected_fields': {}}), 'VALIDATION_ERROR')
    failed(mcp.call('update_paper', {'request_id': request_key('paper-missing-1'), 'paper_id': 'f' * 32, 'patch': {'journal': 'J'}, 'expected_fields': {'journal': ''}}), 'NOT_FOUND')


def test_folders_create_update_and_all_or_nothing_membership_batches(mcp):
    parent = ok(mcp.call('create_folder', {'request_id': request_key('folder-create-01'), 'name': 'Parent'}))
    child = ok(mcp.call('create_folder', {'request_id': request_key('folder-create-02'), 'name': 'Child', 'parent_id': parent['folder_id']}))
    failed(mcp.call('create_folder', {'request_id': request_key('folder-create-03'), 'name': 'x' * 81}), 'LIMIT_EXCEEDED')
    failed(mcp.call('update_folder', {'request_id': request_key('folder-cycle-001'), 'folder_id': parent['folder_id'], 'patch': {'parent_id': child['folder_id']}, 'expected_revision': parent['revision']}), 'VALIDATION_ERROR')
    renamed = ok(mcp.call('update_folder', {'request_id': request_key('folder-rename-01'), 'folder_id': child['folder_id'], 'patch': {'name': 'Renamed', 'parent_id': None}, 'expected_revision': child['revision']}))
    assert renamed['name'] == 'Renamed' and renamed['parent_id'] is None
    failed(mcp.call('update_folder', {'request_id': request_key('folder-rename-02'), 'folder_id': child['folder_id'], 'patch': {'name': 'Again'}, 'expected_revision': child['revision']}), 'CONFLICT')
    listed = ok(mcp.call('list_folders'))
    assert {item['folder_id']: item['revision'] for item in listed['items']}[child['folder_id']] == renamed['revision']
    other = mcp.client.post('/api/metadata', json={'title': 'Metadata only paper'}).json()['paper']
    papers = {p['paper_id']: p for p in ok(mcp.call('list_papers'))['items']}
    ids = [mcp.pid, other['id']]
    expected = {pid: papers[pid]['folders_revision'] for pid in ids}
    added = ok(mcp.call('set_paper_folders', {'request_id': request_key('membership-add-1'), 'paper_ids': ids, 'folder_ids': [parent['folder_id']], 'mode': 'add', 'expected_revisions': expected}))
    assert [item['folder_ids'] for item in added['items']] == [[parent['folder_id']], [parent['folder_id']]]
    # One stale baseline: the whole batch is refused and nothing changes.
    stale = {mcp.pid: added['items'][0]['folders_revision'], other['id']: expected[other['id']]}
    error = failed(mcp.call('set_paper_folders', {'request_id': request_key('membership-rep-1'), 'paper_ids': ids, 'folder_ids': [child['folder_id']], 'mode': 'replace', 'expected_revisions': stale}), 'CONFLICT')
    assert [c['paper_id'] for c in error['details']['conflicts']] == [other['id']]
    assert ok(mcp.call('get_paper', {'paper_id': mcp.pid}))['paper']['folder_ids'] == [parent['folder_id']]
    removed = ok(mcp.call('set_paper_folders', {'request_id': request_key('membership-rem-1'), 'paper_ids': [mcp.pid], 'folder_ids': [parent['folder_id']], 'mode': 'remove', 'expected_revisions': {mcp.pid: added['items'][0]['folders_revision']}}))
    assert removed['items'][0]['folder_ids'] == []
    failed(mcp.call('set_paper_folders', {'request_id': request_key('membership-bad-1'), 'paper_ids': [mcp.pid], 'folder_ids': ['missing'], 'mode': 'add', 'expected_revisions': {mcp.pid: removed['items'][0]['folders_revision']}}), 'NOT_FOUND')
    failed(mcp.call('set_paper_folders', {'request_id': request_key('membership-bad-2'), 'paper_ids': [mcp.pid], 'folder_ids': [], 'mode': 'move', 'expected_revisions': {mcp.pid: 'x'}}), 'VALIDATION_ERROR')


def test_get_operation_is_per_connection_and_expired_keys_cannot_execute_after_receipts_are_deleted(mcp):
    first = mcp.call('create_folder', {'request_id': request_key('ledger-folder-01'), 'name': 'Ledger'})
    operation = ok(mcp.call('get_operation', {'operation_id': first['operation_id']}))
    assert operation['committed'] and operation['tool'] == 'paperdesk_create_folder' and operation['result']['folder_id'] == ok(first)['folder_id']
    _, other_auth = pair(mcp.client, 'organize', name='Other client', enable=False)
    failed(mcp.call('get_operation', {'operation_id': first['operation_id']}, other_auth), 'NOT_FOUND')
    # The same request_id on another connection is an independent operation.
    assert mcp.call('create_folder', {'request_id': request_key('ledger-folder-01'), 'name': 'Ledger other'}, other_auth)['operation_id'] != first['operation_id']
    folders = mcp.count('folders')
    import backend.integrations.mcp.writes as writes
    later = writes.time.time() + writes.RETENTION_SECONDS + 1
    with patch('backend.integrations.mcp.writes.time.time', return_value=later):
        failed(mcp.call('get_operation', {'operation_id': first['operation_id']}), 'OPERATION_EXPIRED')
        failed(mcp.call('create_folder', {'request_id': request_key('ledger-folder-01'), 'name': 'Ledger'}), 'OPERATION_EXPIRED')
    assert mcp.count('folders') == folders
    with mcp.backend.ctx.connect() as c:
        row = c.execute('SELECT status,result_json,payload_hash FROM mcp_operations WHERE operation_id=?', (first['operation_id'],)).fetchone()
    assert row is None


def test_failed_business_write_rolls_back_without_ledger_entry(mcp):
    operations, folders = mcp.count('mcp_operations'), mcp.count('folders')
    failed(mcp.call('create_folder', {'request_id': request_key('missing-parent-1'), 'name': 'Orphan', 'parent_id': 'nope'}), 'NOT_FOUND')
    failed(mcp.call('create_folder', {'request_id': 'short'}), 'VALIDATION_ERROR')
    assert mcp.count('mcp_operations') == operations and mcp.count('folders') == folders


def test_object_reads_figures_references_attachments_translations_and_translation_resource(mcp):
    from backend import app as backend
    from backend.translation import service as translation_service
    with backend.ctx.connect() as c:
        translation_service.save_translation(c, mcp.pid, 1, 'Original sentence.', 'Translated sentence.', 'microsoft', 'batch-synthetic-1', target='zh-Hans',
                                             source_quote='Original sentence.', source_page=1, mode='translate_selection', source_segments=[{'page': 1, 'quote': 'Original sentence.', 'rects': []}])
    listed = ok(mcp.call('list_translations', {'paper_id': mcp.pid}))
    assert listed['total'] == 1 and listed['items'][0]['mode'] == 'translate_selection' and 'translated' not in listed['items'][0]
    result_id = listed['items'][0]['result_id']
    full = ok(mcp.call('get_translation', {'paper_id': mcp.pid, 'result_id': result_id}))['translation']
    assert full['translated'] == 'Translated sentence.' and full['provider'] == 'microsoft' and full['target'] == 'zh-Hans'
    resource = mcp.client.post('/api/mcp/resources/read', headers=mcp.auth, json={'uri': f'paperdesk://papers/{mcp.pid}/translations/{result_id}'}).json()
    assert resource['ok'] and resource['data']['content']['translation']['result_id'] == result_id
    failed(mcp.call('get_translation', {'paper_id': mcp.pid, 'result_id': 'missing'}), 'NOT_FOUND')
    # A stored translation result saves as a note through the same history identity, once.
    saved = ok(mcp.call('create_note', {'request_id': request_key('save-translation-1'), 'paper_id': mcp.pid, 'kind': 'excerpt', 'content': 'Mine', 'translation_result_id': result_id}))
    again = ok(mcp.call('create_note', {'request_id': request_key('save-translation-2'), 'paper_id': mcp.pid, 'kind': 'excerpt', 'content': 'Mine again', 'translation_result_id': result_id}))
    assert again['note_id'] == saved['note_id'] and again['reused'] is True
    attachments = ok(mcp.call('list_attachments', {'paper_id': mcp.pid}))
    assert attachments['items'] == [] and attachments['paper_id'] == mcp.pid
    # Figures/references come from the background analysis (06 D4): until ready the read says so, retryable.
    def ready(name):
        import time
        for _ in range(300):
            result = mcp.call(name, {'paper_id': mcp.pid})
            if result['ok']:
                return result
            assert result['error']['code'] == 'APP_UNAVAILABLE' and result['error']['retryable'] is True, result
            assert result['error']['details']['object'] in ('figures', 'references')
            time.sleep(.1)
        raise AssertionError('analysis did not finish')
    figures = ok(ready('list_figures'))
    assert all(item['figure_id'] and item['page'] >= 1 and item['kind'] in ('image', 'table') for item in figures['items'])
    if figures['items']:
        one = ok(mcp.call('get_figure', {'paper_id': mcp.pid, 'figure_id': figures['items'][0]['figure_id']}))['figure']
        assert one['image'] is None and 'cells' in one
    failed(mcp.call('get_figure', {'paper_id': mcp.pid, 'figure_id': 'missing'}), 'NOT_FOUND')
    references = ok(ready('list_references'))
    assert isinstance(references['items'], list) and references['style']
    metadata = mcp.client.post('/api/metadata', json={'title': 'No PDF'}).json()['paper']
    assert failed(mcp.call('list_figures', {'paper_id': metadata['id']}), 'NOT_FOUND')['details']['reason'] == 'no_pdf'


def test_preferences_read_allowed_fields_and_update_through_settings_with_revision(mcp, tmp_path, monkeypatch):
    monkeypatch.setattr(mcp.backend.ctx, 'settings_path', tmp_path / 'isolated settings.json')  # never the shared test settings
    read_connection, read_auth = pair(mcp.client, 'read', name='Preference reader', enable=False)
    prefs = ok(mcp.call('get_preferences', {}, read_auth))
    assert set(prefs) == {'translation_provider', 'translation_target', 'dictionary_provider', 'selection_action', 'revision',
                          'translation_providers', 'dictionary_providers', 'selection_actions'}
    text = str(prefs)
    assert 'http' not in text and 'api_key' not in text and 'data_dir' not in text and 'url' not in text
    failed(mcp.call('update_preferences', {'request_id': request_key('prefs-read-01'), 'patch': {'selection_action': 'toolbar'}, 'expected_revision': prefs['revision']}, read_auth), 'PERMISSION_DENIED')
    for index, change in enumerate([{'translation_url': 'https://evil.test'}, {'api_key': 'x'}, {'selection_action': 'shout'}, {}, {'translation_target': 3}]):
        failed(mcp.call('update_preferences', {'request_id': f'prefs-bad-{index:02}', 'patch': change, 'expected_revision': prefs['revision']}), 'VALIDATION_ERROR')
    assert mcp.client.get('/api/settings').json()['selection_action'] == prefs['selection_action']
    args = {'request_id': request_key('prefs-update-01'), 'patch': {'selection_action': 'toolbar', 'translation_target': 'en'}, 'expected_revision': prefs['revision']}
    result = mcp.call('update_preferences', args)
    data = ok(result)
    assert data['selection_action'] == 'toolbar' and data['translation_target'] == 'en' and data['changed'] == ['selection_action', 'translation_target']
    web = mcp.client.get('/api/settings').json()
    assert web['selection_action'] == 'toolbar' and web['translation_target'] == 'en'
    assert mcp.call('update_preferences', args)['operation_id'] == result['operation_id']  # a retry replays, no second save
    failed(mcp.call('update_preferences', args | {'request_id': request_key('prefs-stale-01')}), 'CONFLICT')  # the old revision is stale now
