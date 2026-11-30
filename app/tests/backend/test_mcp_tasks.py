from request_key_helpers import request_key
from export_contract_helpers import markdown_text
"""MCP import_pdf, export artifacts and cancel_operation (PD-MCP-004/007/008) against an isolated synthetic library."""
import base64
import hashlib
import json
import os
import threading
import time

import pymupdf
import pytest

from backend.integrations.mcp import tasks as mcp_tasks
from backend.library import citations
from api_contract_helpers import update_paper
from test_mcp_access import pair


def pdf_bytes(label):
    doc = pymupdf.open()
    page = doc.new_page()
    page.insert_text((72, 72), 'MCP import sample ' + label, fontsize=14)
    raw = doc.tobytes()
    doc.close()
    return raw


@pytest.fixture
def mcp(tmp_path, monkeypatch):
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
    monkeypatch.setattr(access.tasks, 'exports', data / 'mcp-exports')
    monkeypatch.setattr(access.readers, 'readers', {})
    monkeypatch.setattr(access.readers, 'opener', lambda url: True)
    client.access = access
    connection, auth = pair(client, 'organize')
    paper = client.post('/api/demo').json()['paper']
    root = tmp_path / 'import root'
    root.mkdir()
    outside = tmp_path / 'outside'
    outside.mkdir()

    def call(tool, args=None, headers=auth):
        if isinstance(args,dict) and 'request_id' in args:args={**args,'request_id':request_key(args['request_id'])}
        response = client.post('/api/mcp/tools/' + tool, headers=headers, json=args or {})
        assert response.status_code == 200, response.text
        return response.json()

    def edit(roots, permission='organize', target=None):
        target = target or connection
        current = next(c for c in access._load()['connections'] if c['id'] == target['id'])
        return client.patch('/api/mcp/connections/' + target['id'], headers=client.admin_headers,
                            json={'name': current['name'], 'permission': permission, 'expected_revision': current['scope_revision'], 'import_roots': roots})

    def finished(operation_id, headers=auth):
        for _ in range(400):
            result = call('get_operation', {'operation_id': operation_id}, headers)
            assert result['ok'], result
            if result['data']['status'] not in mcp_tasks.ACTIVE:
                return result['data']
            time.sleep(.02)
        raise AssertionError('task did not finish')

    def count(table):
        with backend.ctx.connect() as c:
            return c.execute('SELECT COUNT(*) FROM ' + table).fetchone()[0]

    class Fixture:
        pass
    fixture = Fixture()
    fixture.__dict__.update(client=client, backend=backend, access=access, connection=connection, auth=auth, paper=paper, pid=paper['id'],
                            root=root, outside=outside, call=call, edit=edit, finished=finished, count=count, data=data)
    return fixture


def ok(result):
    assert result['ok'] is True and result['error'] is None, result
    return result['data']


def failed(result, code):
    assert result['ok'] is False and result['data'] is None, result
    assert result['error']['code'] == code, result
    return result['error']


def tools(mcp, headers):
    return mcp.client.post('/api/mcp/session', headers=headers, json={'client': {'name': 'synthetic', 'version': '1'}}).json()['tools']


def test_import_directories_are_set_only_in_settings_and_gate_discovery(mcp):
    assert 'paperdesk_import_pdf' not in tools(mcp, mcp.auth)
    assert {'paperdesk_export', 'paperdesk_cancel_operation'} <= set(tools(mcp, mcp.auth))
    failed(mcp.call('import_pdf', {'request_id': request_key('no-roots-1'), 'paths': [str(mcp.root / 'a.pdf')]}), 'PERMISSION_DENIED')
    file = mcp.root / 'file.txt'
    file.write_text('x')
    for bad in (['relative/dir'], [str(mcp.root / 'missing')], ['/'], [str(file)], 'not-a-list', [str(mcp.root)] * 21):
        assert mcp.edit(bad).status_code == 400, bad
    assert mcp.access._load()['connections'][0]['import_roots'] == []
    edited = mcp.edit([str(mcp.root), str(mcp.root)])
    assert edited.status_code == 200 and edited.json()['import_roots'] == [os.path.realpath(mcp.root)]
    assert 'paperdesk_import_pdf' in tools(mcp, mcp.auth)
    status = ok(mcp.call('get_status'))
    assert status['limitations']['import']['import_roots'] == [os.path.realpath(mcp.root)]
    # Tool arguments can never add a directory.
    failed(mcp.call('import_pdf', {'request_id': request_key('widen-roots-1'), 'paths': [str(mcp.outside / 'a.pdf')], 'import_roots': [str(mcp.outside)]}), 'VALIDATION_ERROR')
    # A read connection never gets import_pdf, even with directories; editing without import_roots keeps them.
    assert mcp.edit([str(mcp.root)], permission='read').status_code == 200
    assert 'paperdesk_import_pdf' not in tools(mcp, mcp.auth) and 'paperdesk_export' in tools(mcp, mcp.auth)
    current = mcp.access._load()['connections'][0]
    kept = mcp.client.patch('/api/mcp/connections/' + current['id'], headers=mcp.client.admin_headers,
                            json={'name': current['name'], 'permission': 'organize', 'expected_revision': current['scope_revision']})
    assert kept.status_code == 200 and kept.json()['import_roots'] == [os.path.realpath(mcp.root)]


def test_connection_files_without_import_roots_are_upgraded_once(mcp):
    state = json.loads(mcp.access.path.read_text())
    for c in state['connections']:
        c.pop('import_roots')
    mcp.access.path.write_text(json.dumps(state))
    assert mcp.access._load()['connections'][0]['import_roots'] == []
    assert all('import_roots' in c for c in json.loads(mcp.access.path.read_text())['connections'])


def test_import_reports_each_file_and_never_leaves_the_allowed_directory(mcp):
    assert mcp.edit([str(mcp.root)]).status_code == 200
    folder = ok(mcp.call('create_folder', {'request_id': request_key('import-folder-1'), 'name': 'Imported'}))['folder_id']
    (mcp.root / 'sub').mkdir()
    (mcp.root / 'sub' / 'new paper.pdf').write_bytes(pdf_bytes('new'))
    (mcp.root / 'same.pdf').write_bytes(mcp.client.get(f'/api/papers/{mcp.pid}/pdf').content)
    (mcp.root / 'broken.pdf').write_bytes(b'not a pdf')
    (mcp.root / 'notes.txt').write_text('text')
    (mcp.outside / 'secret.pdf').write_bytes(pdf_bytes('secret'))
    os.symlink(mcp.outside / 'secret.pdf', mcp.root / 'link.pdf')
    os.symlink(mcp.outside, mcp.root / 'linked dir')
    paths = [str(mcp.root / 'sub' / 'new paper.pdf'), str(mcp.root / 'same.pdf'), str(mcp.root / 'broken.pdf'), str(mcp.root / 'notes.txt'),
             str(mcp.outside / 'secret.pdf'), str(mcp.root / 'link.pdf'), str(mcp.root / 'linked dir' / 'secret.pdf'),
             str(mcp.root / 'sub' / '..' / '..' / 'outside' / 'secret.pdf'), str(mcp.root / 'missing.pdf')]
    papers = mcp.count('papers')
    args = {'request_id': request_key('import-batch-1'), 'paths': paths, 'folder_ids': [folder]}
    started = mcp.call('import_pdf', args)
    assert started['ok'] and started['operation_id']
    task = mcp.finished(started['operation_id'])
    assert task['status'] == 'succeeded' and task['progress'] == {'done': 9, 'total': 9, 'cancel_requested': False}
    items = task['result']['items']
    assert [item['status'] for item in items] == ['imported', 'duplicate', 'failed', 'failed', 'failed', 'failed', 'failed', 'failed', 'failed']
    assert [item['error']['code'] for item in items[2:]] == ['VALIDATION_ERROR', 'VALIDATION_ERROR', 'PERMISSION_DENIED', 'PERMISSION_DENIED',
                                                               'PERMISSION_DENIED', 'PERMISSION_DENIED', 'NOT_FOUND']
    assert items[1]['paper_id'] == mcp.pid and folder in items[1]['folder_ids']
    assert items[0]['name'] == 'new paper.pdf' and folder in items[0]['folder_ids']
    assert task['result']['summary'] == {'imported': 1, 'duplicate': 1, 'failed': 7}
    assert mcp.count('papers') == papers + 1
    # Absolute paths are not kept in the operation record.
    with mcp.backend.ctx.connect() as c:
        stored = ' '.join(row[0] for row in c.execute('SELECT result_json FROM mcp_tasks'))
    assert str(mcp.root) not in stored and str(mcp.outside) not in stored
    # The imported paper is the web's own record: same detail route, page text and folder membership.
    imported = mcp.client.get('/api/papers/' + items[0]['paper_id']).json()
    assert imported['pages'] == 1 and folder in imported['folder_ids']
    # A local-directory MCP import (and the demo guide) is neither an upload nor a web download: no source (unknown).
    assert imported['source'] is None and mcp.count('paper_sources') == 0
    # A retry returns the same operation; a changed payload under the same key is rejected.
    replay = mcp.call('import_pdf', args)
    assert replay['operation_id'] == started['operation_id'] and replay['data']['replayed'] is True
    assert mcp.count('papers') == papers + 1
    failed(mcp.call('import_pdf', {**args, 'paths': paths[:1]}), 'CONFLICT')
    failed(mcp.call('import_pdf', {'request_id': request_key('import-bad-1'), 'paths': ['https://example.org/a.pdf']}), 'VALIDATION_ERROR')
    failed(mcp.call('import_pdf', {'request_id': request_key('import-bad-2'), 'paths': paths[:1], 'folder_ids': ['missing']}), 'NOT_FOUND')


def test_attach_fills_a_record_without_pdf_and_never_binds_bytes_of_another_paper(mcp):
    assert mcp.edit([str(mcp.root)]).status_code == 200
    record = mcp.client.post('/api/metadata', json={'title': 'Metadata only'}).json()['paper']
    (mcp.root / 'fresh.pdf').write_bytes(pdf_bytes('fresh'))
    (mcp.root / 'same.pdf').write_bytes(mcp.client.get(f'/api/papers/{mcp.pid}/pdf').content)
    failed(mcp.call('import_pdf', {'request_id': request_key('attach-two-1'), 'paths': [str(mcp.root / 'fresh.pdf'), str(mcp.root / 'same.pdf')], 'attach_to': record['id']}), 'VALIDATION_ERROR')
    failed(mcp.call('import_pdf', {'request_id': request_key('attach-has-pdf'), 'paths': [str(mcp.root / 'fresh.pdf')], 'attach_to': mcp.pid}), 'CONFLICT')
    other = mcp.finished(mcp.call('import_pdf', {'request_id': request_key('attach-other-1'), 'paths': [str(mcp.root / 'same.pdf')], 'attach_to': record['id']})['operation_id'])
    item = other['result']['items'][0]
    assert item['status'] == 'needs_user' and item['paper_id'] == mcp.pid and item['reason'] == 'SAME_BYTES_OTHER_PAPER'
    assert not mcp.client.get('/api/papers/' + record['id']).json()['filename']
    attached = mcp.finished(mcp.call('import_pdf', {'request_id': request_key('attach-fresh-1'), 'paths': [str(mcp.root / 'fresh.pdf')], 'attach_to': record['id']})['operation_id'])
    assert attached['result']['items'][0]['status'] == 'attached' and attached['result']['items'][0]['paper_id'] == record['id']
    detail = mcp.client.get('/api/papers/' + record['id']).json()
    assert detail['filename'] and detail['pages'] == 1 and detail['title'] == 'Metadata only'


def test_cancel_stops_before_the_next_file_and_keeps_finished_items(mcp, monkeypatch):
    assert mcp.edit([str(mcp.root)]).status_code == 200
    for n in range(3):
        (mcp.root / f'{n}.pdf').write_bytes(pdf_bytes(str(n)))
    entered, release = threading.Event(), threading.Event()
    original = mcp.access.tasks.ingest

    def slow(*args, **kwargs):
        result = original(*args, **kwargs)
        entered.set()
        release.wait(5)
        return result
    monkeypatch.setattr(mcp.access.tasks, 'ingest', slow)
    papers = mcp.count('papers')
    started = mcp.call('import_pdf', {'request_id': request_key('cancel-import-1'), 'paths': [str(mcp.root / f'{n}.pdf') for n in range(3)]})
    assert started['status'] == 'running'
    assert entered.wait(5)
    cancel = ok(mcp.call('cancel_operation', {'operation_id': started['operation_id']}))
    assert cancel['operation_status'] == 'cancelling' and cancel['stopping'] and not cancel['cancelled']
    release.set()
    task = mcp.finished(started['operation_id'])
    assert task['status'] == 'cancelled' and task['error']['code'] == 'CANCELLED'
    assert [item['status'] for item in task['result']['items']] == ['imported', 'not_started', 'not_started']
    assert mcp.count('papers') == papers + 1
    again = ok(mcp.call('cancel_operation', {'operation_id': started['operation_id']}))
    assert again['operation_status'] == 'cancelled'


def test_revoking_or_narrowing_applies_to_files_not_yet_read(mcp, monkeypatch):
    assert mcp.edit([str(mcp.root)]).status_code == 200
    for n in range(2):
        (mcp.root / f'{n}.pdf').write_bytes(pdf_bytes('narrow' + str(n)))
    entered, release = threading.Event(), threading.Event()
    original = mcp.access.tasks.ingest

    def slow(*args, **kwargs):
        result = original(*args, **kwargs)
        entered.set()
        release.wait(5)
        return result
    monkeypatch.setattr(mcp.access.tasks, 'ingest', slow)
    started = mcp.call('import_pdf', {'request_id': request_key('narrow-import-1'), 'paths': [str(mcp.root / f'{n}.pdf') for n in range(2)]})
    assert entered.wait(5)
    other = mcp.data / 'other root'
    other.mkdir()
    assert mcp.edit([str(other)]).status_code == 200
    release.set()
    task = mcp.finished(started['operation_id'])
    assert [item['status'] for item in task['result']['items']] == ['imported', 'failed']
    assert task['result']['items'][1]['error']['code'] == 'PERMISSION_DENIED'
    # Revocation stops the rest of a running import.
    assert mcp.edit([str(mcp.root)]).status_code == 200
    for n in range(2, 4):
        (mcp.root / f'{n}.pdf').write_bytes(pdf_bytes('revoke' + str(n)))
    entered.clear()
    release.clear()
    started = mcp.call('import_pdf', {'request_id': request_key('revoke-import-1'), 'paths': [str(mcp.root / f'{n}.pdf') for n in range(2, 4)]})
    assert entered.wait(5)
    current = mcp.access._load()['connections'][0]
    assert mcp.client.post(f"/api/mcp/connections/{current['id']}/revoke", headers=mcp.client.admin_headers,
                           json={'expected_revision': current['scope_revision']}).status_code == 200
    release.set()
    for _ in range(400):
        with mcp.backend.ctx.connect() as c:
            row = c.execute('SELECT status,result_json FROM mcp_tasks WHERE operation_id=?', (started['operation_id'],)).fetchone()
        if row['status'] not in mcp_tasks.ACTIVE:
            break
        time.sleep(.02)
    assert row['status'] == 'cancelled'
    assert [item['status'] for item in json.loads(row['result_json'])['items']] == ['imported', 'not_started']


def test_export_artifacts_match_the_web_exports_and_belong_to_one_connection(mcp, monkeypatch):
    note = ok(mcp.call('create_note', {'request_id': request_key('export-note-1'), 'paper_id': mcp.pid, 'kind': 'summary', 'content': 'Exported thought'}))
    web = mcp.client.get(f'/api/papers/{mcp.pid}/export/md').content
    args = {'request_id': request_key('export-md-1'), 'kind': 'notes_markdown', 'paper_ids': [mcp.paper['id']]}
    result = mcp.call('export', args)
    if result['status'] != 'succeeded':
        result = {'data': mcp.finished(result['operation_id'])['result']}
    artifact = result['data']['artifact']
    assert artifact['mime_type'] == 'application/zip' and artifact['bytes'] == len(web)
    assert artifact['sha256'] == hashlib.sha256(web).hexdigest() and artifact['scope']['notes'] >= 1
    assert artifact['expires_at'] - time.time() > 23 * 3600 and artifact['scope']['paper_ids'] == [mcp.pid]
    read = mcp.client.post('/api/mcp/resources/read', headers=mcp.auth, json={'uri': artifact['uri']}).json()
    assert read['ok'] and base64.b64decode(read['data']['blob']) == web and 'Exported thought' in markdown_text(mcp.client.get(f'/api/papers/{mcp.pid}/export/md'))
    # The same request_id returns the same artifact without exporting again.
    replay = mcp.call('export', args)
    assert replay['operation_id'] == result.get('operation_id', replay['operation_id']) and replay['data']['artifact']['artifact_id'] == artifact['artifact_id']
    assert len(list((mcp.data / 'mcp-exports').iterdir())) == 1
    # Another connection cannot read it; guessing the ID is NOT_FOUND.
    _, other = pair(mcp.client, 'read', name='Other client', enable=False)
    assert mcp.client.post('/api/mcp/resources/read', headers=other, json={'uri': artifact['uri']}).json()['error']['code'] == 'NOT_FOUND'
    failed(mcp.call('cancel_operation', {'operation_id': replay['operation_id']}, other), 'NOT_FOUND')
    # Read connections may export too; the original PDF is the imported bytes.
    original = mcp.call('export', {'request_id': request_key('export-original-1'), 'kind': 'original_pdf', 'paper_ids': [mcp.pid]}, other)
    data = original['data'] if original['status'] == 'succeeded' else mcp.finished(original['operation_id'], other)['result']
    assert data['artifact']['sha256'] == hashlib.sha256(mcp.client.get(f'/api/papers/{mcp.pid}/pdf').content).hexdigest()
    # Expired artifacts answer ARTIFACT_EXPIRED and their files are removed.
    with mcp.backend.ctx.connect() as c:
        c.execute('UPDATE mcp_artifacts SET created=?,expires=? WHERE artifact_id=?', (time.time() - mcp_tasks.ARTIFACT_SECONDS - 1, time.time() - 1, artifact['artifact_id']))
    assert mcp.client.post('/api/mcp/resources/read', headers=mcp.auth, json={'uri': artifact['uri']}).json()['error']['code'] == 'ARTIFACT_EXPIRED'
    mcp.access.tasks.cleanup()
    assert not (mcp.data / 'mcp-exports' / artifact['artifact_id']).exists()
    assert note['note_id']


def test_export_kind_rules_and_large_artifacts_in_parts(mcp, monkeypatch):
    second = mcp.client.post('/api/metadata', json={'title': 'Second', 'doi': '10.1000/second'}).json()['paper']
    unknown = failed(mcp.call('export', {'request_id': request_key('export-bogus-1'), 'kind': 'bogus', 'paper_ids': [mcp.pid]}), 'VALIDATION_ERROR')
    assert unknown['details'] == {'field': 'kind'} and unknown['message'] == 'kind must be one of ' + ', '.join(mcp_tasks.EXPORT_KINDS) + '.'
    assert mcp.count('mcp_tasks') == 0
    failed(mcp.call('export', {'request_id': request_key('export-ris-1'), 'kind': 'ris', 'paper_ids': [mcp.pid]}), 'UNSUPPORTED_CAPABILITY')
    failed(mcp.call('export', {'request_id': request_key('export-two-1'), 'kind': 'notes_html', 'paper_ids': [mcp.pid, second['id']]}), 'LIMIT_EXCEEDED')
    failed(mcp.call('export', {'request_id': request_key('export-batch-1'), 'kind': 'notes_html', 'paper_ids': [mcp.pid], 'batch': 'x'}), 'VALIDATION_ERROR')
    failed(mcp.call('export', {'request_id': request_key('export-csv-1'), 'kind': 'table_csv', 'paper_ids': [mcp.pid]}), 'VALIDATION_ERROR')
    failed(mcp.call('export', {'request_id': request_key('export-pdf-1'), 'kind': 'annotated_pdf', 'paper_ids': [second['id']]}), 'NOT_FOUND')
    failed(mcp.call('export', {'request_id': request_key('export-missing-1'), 'kind': 'bibtex', 'paper_ids': [mcp.pid, 'missing']}), 'NOT_FOUND')
    assert update_paper(mcp.client, '/api/papers/'+mcp.pid, {'doi':'10.1000/first'}).status_code == 200
    def native(doi, style):
        title = 'Second' if doi.endswith('/second') else 'A calmer way'
        return '@inproceedings{'+doi.rsplit('/',1)[-1]+', title={'+title+'}, doi={'+doi+'}}', 'https://doi.org/'+doi
    monkeypatch.setattr(citations, 'fetch', native)
    bib = mcp.call('export', {'request_id': request_key('export-bib-1'), 'kind': 'bibtex', 'paper_ids': [second['id'], mcp.pid]})
    data = bib['data'] if bib['status'] == 'succeeded' else mcp.finished(bib['operation_id'])['result']
    text = base64.b64decode(mcp.client.post('/api/mcp/resources/read', headers=mcp.auth, json={'uri': data['artifact']['uri']}).json()['data']['blob']).decode()
    assert text.count('@inproceedings{') == 2 and text.index('Second') < text.index('A calmer way')
    assert data['artifact']['scope']['papers'] == 2 and data['artifact']['scope']['citation_source'] == 'native'
    # A failed export (missing batch) reports the business error and keeps no artifact.
    missing = mcp.call('export', {'request_id': request_key('export-bilingual-1'), 'kind': 'bilingual_pdf', 'paper_ids': [mcp.pid], 'batch': 'missing'})
    final = mcp.finished(missing['operation_id']) if missing['ok'] else None
    assert (final or {}).get('status', 'failed') == 'failed'
    # Artifacts larger than one resource read are delivered in ordered parts.
    monkeypatch.setattr(mcp_tasks, 'PART_BYTES', 4096)
    pdf = mcp.call('export', {'request_id': request_key('export-annotated-1'), 'kind': 'annotated_pdf', 'paper_ids': [mcp.pid]})
    data = pdf['data'] if pdf['status'] == 'succeeded' else mcp.finished(pdf['operation_id'])['result']
    artifact = data['artifact']
    assert len(artifact['part_uris']) > 1 and 'complete' in artifact['scope']
    whole = mcp.client.post('/api/mcp/resources/read', headers=mcp.auth, json={'uri': artifact['uri']}).json()
    assert whole['error']['code'] == 'LIMIT_EXCEEDED' and whole['error']['details']['part_uris'] == artifact['part_uris']
    joined = b''.join(base64.b64decode(mcp.client.post('/api/mcp/resources/read', headers=mcp.auth, json={'uri': uri}).json()['data']['blob']) for uri in artifact['part_uris'])
    assert hashlib.sha256(joined).hexdigest() == artifact['sha256'] and joined.startswith(b'%PDF')


def test_mcp_citation_artifact_reuses_the_web_cleaned_native_record(mcp, monkeypatch):
    from test_citation_api import BIB, entries
    raw = BIB.replace('Proceedings, Volume A', '<i>Proceedings</i> &amp; <scp>CLDN18</scp>')
    assert update_paper(mcp.client, '/api/papers/'+mcp.pid, {'doi': '10.1000/native'}).status_code == 200
    calls = []
    monkeypatch.setattr(citations, 'fetch', lambda *args: (calls.append(args) or raw, 'https://doi.org/10.1000/native'))
    shown = mcp.client.get('/api/papers/'+mcp.pid+'/citation?style=bib').json()['text']
    operation = mcp.call('export', {'request_id': request_key('clean-native-bib'), 'kind': 'bibtex', 'paper_ids': [mcp.pid]})
    assert operation['ok'], operation
    result = operation['data'] if operation['status'] == 'succeeded' else mcp.finished(operation['operation_id'])['result']
    artifact = result['artifact']
    response = mcp.client.post('/api/mcp/resources/read', headers=mcp.auth, json={'uri': artifact['uri']}).json()
    content = base64.b64decode(response['data']['blob']).decode()
    assert content == shown and entries(content)[0]['ENTRYTYPE'] == 'inproceedings'
    assert r'\textsc{CLDN18}' in content and r'\emph{Proceedings}' in content
    assert len(calls) == 1
    with mcp.backend.ctx.connect() as c:
        assert c.execute('SELECT content FROM paper_citations WHERE paper_id=?', (mcp.pid,)).fetchone()[0] == raw


def test_cancel_operation_reports_the_true_state_of_writes_and_reader_commands(mcp):
    write = mcp.call('create_folder', {'request_id': request_key('cancel-write-1'), 'name': 'Kept'})
    cancel = ok(mcp.call('cancel_operation', {'operation_id': write['operation_id']}))
    assert cancel['operation_status'] == 'succeeded' and not cancel['cancelled'] and cancel['operation_kind'] == 'write'
    command = mcp.call('open_reader', {'request_id': request_key('cancel-reader-1'), 'paper_id': mcp.pid})
    assert command['status'] == 'pending'
    cancel = ok(mcp.call('cancel_operation', {'operation_id': command['operation_id']}))
    assert cancel['operation_kind'] == 'reader_command' and cancel['cancelled']
    assert mcp.call('get_operation', {'operation_id': command['operation_id']})['data']['status'] == 'cancelled'
    failed(mcp.call('cancel_operation', {'operation_id': 'f' * 32}), 'NOT_FOUND')


def test_unfinished_tasks_are_reported_as_interrupted_after_a_restart(mcp):
    with mcp.backend.ctx.connect() as c:
        now = time.time()
        c.execute('INSERT INTO mcp_operations VALUES(?,?,?,?,?,?,?,?,?)', ('a' * 32, mcp.connection['id'], 'restart-key-1', 'import_pdf', 'x', 'task', 'null', now, now + 60))
        c.execute('INSERT INTO mcp_tasks(operation_id,connection_id,kind,status,total,done,result_json,created,updated) VALUES(?,?,?,?,?,?,?,?,?)',
                  ('a' * 32, mcp.connection['id'], 'import', 'running', 2, 1,
                   json.dumps({'kind': 'import', 'items': [{'index': 0, 'name': 'a.pdf', 'status': 'imported'}, {'index': 1, 'name': 'b.pdf', 'status': 'pending'}]}), now, now))
    mcp.backend.ctx.initialize()
    task = ok(mcp.call('get_operation', {'operation_id': 'a' * 32}))
    assert task['status'] == 'failed' and task['error']['details']['reason'] == 'INTERRUPTED'
    assert [item['status'] for item in task['result']['items']] == ['imported', 'not_started']


def test_export_ownership_commits_before_file_write_and_partial_bytes_never_become_a_result(mcp,monkeypatch):
    from pathlib import Path
    original=Path.write_bytes
    observed=[]
    def interrupted(path,content):
        if path.parent.parent == mcp.data/'mcp-exports':
            with mcp.backend.ctx.connect() as c:
                row=c.execute('SELECT * FROM mcp_artifacts WHERE artifact_id=?',(path.parent.name,)).fetchone()
                assert row is not None and row['sha256']=='' and row['bytes']==0
                observed.append(dict(row))
            original(path,content[:12])
            response=mcp.client.post('/api/mcp/resources/read',headers=mcp.auth,json={'uri':'paperdesk://artifacts/'+path.parent.name}).json()
            assert not response['ok'] and response['error']['code']=='NOT_FOUND'
            raise OSError('controlled interrupted write')
        return original(path,content)
    monkeypatch.setattr(Path,'write_bytes',interrupted)
    result=mcp.call('export',{'request_id':request_key('export-interrupted-artifact'),'kind':'original_pdf','paper_ids':[mcp.pid]})
    finished=result if result['status']=='failed' else mcp.finished(result['operation_id'])
    assert finished['status']=='failed' and len(observed)==1
    assert not (mcp.data/'mcp-exports'/observed[0]['artifact_id']).exists()
    # Even an interrupted placeholder has the original generation deadline.
    with mcp.backend.ctx.connect() as c:
        c.execute('UPDATE mcp_artifacts SET created=0,expires=?',(mcp_tasks.ARTIFACT_SECONDS,))
    mcp.access.tasks.cleanup()
    assert mcp.count('mcp_artifacts')==0
