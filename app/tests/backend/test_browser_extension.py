from request_key_helpers import request_key
"""Browser-extension pairing and import (PD-EXT-001 to 003) on an isolated data directory.

Covers: settings-only pairing with a one-time code, origin binding, bearer authentication, ordinary web pages and
other extensions rejected, revocation, idempotent request_id (lost response reconciled), byte-hash de-duplication
across URLs (identical bytes wait for Replace / Keep on the paper owning them, never a second paper), PD-LIB-001 limits, HTML pretending to be a PDF, no folder by default and explicit folder add.
"""
import json
import stat
from pathlib import Path

import pymupdf
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend.integrations.extension import access as extension_access
from backend.library import pdf_import as paper_import
from backend.integrations.extension import routes as extension
from backend.library import routes as library
from backend.settings import routes as settings
from backend.app import domain_error, local_only
from backend.shared.errors import DomainError
from backend.context import AppContext

APP = Path(__file__).resolve().parents[2]
EXT = 'chrome-extension://' + 'a' * 32
OTHER_EXT = 'chrome-extension://' + 'b' * 32


def pdf(text='Extension paper', pages=1, encrypt=False):
    doc = pymupdf.open()
    for n in range(pages):
        doc.new_page().insert_text((72, 72), f'{text} page {n + 1}')
    options = {'encryption': pymupdf.PDF_ENCRYPT_AES_256, 'owner_pw': 'o', 'user_pw': 'u'} if encrypt else {}
    data = doc.tobytes(**options)
    doc.close()
    return data


@pytest.fixture
def server(tmp_path):
    # Routers and the real local-only middleware on a private data directory. `create_app` is not used here:
    # domain installs keep one process-wide dependency map, which other test modules share (see test_app_assembly).
    ctx = AppContext(APP, tmp_path / 'data')
    ctx.initialize()
    app = FastAPI()
    app.add_exception_handler(DomainError, domain_error)  # as create_app does (ADR-07 D8)
    app.middleware('http')(local_only)
    for domain in (settings, library, extension):
        app.include_router(domain.router(ctx))
    with TestClient(app) as client:
        client.ctx = ctx
        yield client


def admin_headers(client, csrf=None):
    headers = {'Origin': str(client.base_url).rstrip('/'), 'Sec-Fetch-Site': 'same-origin', 'Sec-Fetch-Mode': 'cors'}
    return headers | ({'X-PaperDesk-CSRF': csrf} if csrf else {})


def admin(client):
    response = client.post('/api/extension/browser-session', headers=admin_headers(client))
    assert response.status_code == 200 and response.headers['cache-control'] == 'no-store'
    return response.json()['csrf']


def new_code(client):
    csrf = admin(client)
    response = client.post('/api/extension/pairing-code', json={}, headers=admin_headers(client, csrf))
    assert response.status_code == 200
    return response.json()['code'], csrf


def pair(client, origin=EXT):
    code, _ = new_code(client)
    response = client.post('/api/extension/v1/pair', json={'code': code.lower(), 'name': 'Chrome test'}, headers={'Origin': origin})
    assert response.status_code == 200, response.text
    return response.json()


def ext(secret, origin=EXT):
    return {'Origin': origin, 'Authorization': 'Bearer ' + secret}


def submit(client, secret, raw, request_id=request_key('req-00000001'), name='paper.pdf', origin=EXT):
    request_id = request_key(request_id)
    return client.post('/api/extension/v1/imports', data={'request_id': request_id},
                       files={'file': (name, raw, 'application/pdf')}, headers=ext(secret, origin))


def decide(client, secret, request_id, action, **extra):
    request_id = request_key(request_id)
    """The user's choice on a pending request (Replace PDF / Keep existing)."""
    response = client.post('/api/extension/v1/imports/resolve', json={'request_id': request_id, 'action': action, **extra}, headers=ext(secret))
    assert response.status_code == 200, response.text
    return response.json()


def replace_same(client, secret, request_id, held):
    request_id = request_key(request_id)
    [candidate] = held['pending']['papers']
    return decide(client, secret, request_id, 'replace', paper_id=candidate['id'], revision=candidate['revision'])


def count(client, table='papers'):
    with client.ctx.connect() as c:
        return c.execute('SELECT COUNT(*) FROM ' + table).fetchone()[0]


def test_pairing_code_is_one_time_bound_to_origin_and_secret_is_only_stored_hashed(server):
    code, csrf = new_code(server)
    assert len(code) == 9 and code[4] == '-'
    state = server.get('/api/extension/admin', headers=admin_headers(server, csrf)).json()
    assert state['pairing']['expires_at'] > 0 and code not in json.dumps(state)
    # Ordinary web pages and same-origin pages without an extension origin cannot redeem a code.
    assert server.post('/api/extension/v1/pair', json={'code': code}, headers={'Origin': 'https://evil.example'}).status_code == 403
    assert server.post('/api/extension/v1/pair', json={'code': code}).status_code == 403
    paired = server.post('/api/extension/v1/pair', json={'code': code, 'name': 'Chrome A'}, headers={'Origin': EXT})
    assert paired.status_code == 200
    secret = paired.json()['secret']
    again = server.post('/api/extension/v1/pair', json={'code': code}, headers={'Origin': OTHER_EXT})
    assert again.status_code == 403  # single use
    stored = (server.ctx.data / extension_access.STATE_FILE)
    assert secret not in stored.read_text() and stat.S_IMODE(stored.stat().st_mode) == 0o600
    listed = server.get('/api/extension/admin', headers=admin_headers(server, csrf)).json()
    assert secret not in json.dumps(listed) and listed['pairing'] is None
    [connection] = listed['connections']
    assert connection['origin'] == EXT and connection['name'] == 'Chrome A' and 'secret_hash' not in connection
    assert server.post('/api/extension/v1/connection', json={}, headers=ext(secret)).json()['connection_id'] == connection['id']


def test_wrong_codes_are_limited_and_expired_codes_fail(server, monkeypatch):
    code, _ = new_code(server)
    for _ in range(extension_access.CODE_ATTEMPTS):
        assert server.post('/api/extension/v1/pair', json={'code': 'AAAA-AAAA'}, headers={'Origin': EXT}).status_code == 403
    assert server.post('/api/extension/v1/pair', json={'code': code}, headers={'Origin': EXT}).status_code == 403
    code, _ = new_code(server)
    monkeypatch.setattr(extension_access.time, 'time', lambda: 10 ** 11)
    assert server.post('/api/extension/v1/pair', json={'code': code}, headers={'Origin': EXT}).status_code == 403


def test_admin_endpoints_require_same_origin_session_and_csrf(server):
    assert server.post('/api/extension/browser-session', headers={'Origin': 'https://evil.example', 'Sec-Fetch-Site': 'cross-site'}).status_code == 403
    assert server.post('/api/extension/browser-session').status_code == 403
    csrf = admin(server)
    assert server.post('/api/extension/pairing-code', json={}, headers=admin_headers(server)).status_code == 403
    assert server.post('/api/extension/pairing-code', json={}, headers=admin_headers(server, 'wrong')).status_code == 403
    # A paired extension's bearer can never act as the settings admin.
    secret = pair(server)['secret']
    bearer = admin_headers(server, csrf) | {'Authorization': 'Bearer ' + secret}
    assert server.post('/api/extension/pairing-code', json={}, headers=bearer).status_code == 403
    assert server.post('/api/extension/pairing-code', json={}, headers={'Origin': EXT, 'X-PaperDesk-CSRF': csrf}).status_code == 403


def test_import_requires_paired_origin_and_secret(server):
    secret = pair(server)['secret']
    raw = pdf()
    assert server.post('/api/extension/v1/imports', data={'request_id': request_key('req-00000001')}, files={'file': ('a.pdf', raw)},
                       headers={'Origin': EXT}).status_code == 401
    assert submit(server, 'x' * 43, raw).status_code == 401
    assert submit(server, secret, raw, origin=OTHER_EXT).status_code == 403  # another extension holding the secret
    # A normal web page is stopped by the local-only middleware before any parsing.
    page = server.post('/api/extension/v1/imports', data={'request_id': request_key('req-00000001')}, files={'file': ('a.pdf', raw)},
                       headers={'Origin': 'https://evil.example', 'Authorization': 'Bearer ' + secret, 'Sec-Fetch-Site': 'cross-site'})
    assert page.status_code == 403 and page.json()['detail'] == '不允许跨站请求'
    assert 'access-control-allow-origin' not in page.headers
    assert count(server) == 0
    ok = submit(server, secret, raw)
    assert ok.status_code == 200 and ok.json()['status'] == 'imported' and 'access-control-allow-origin' not in ok.headers


def test_import_is_idempotent_by_request_id_and_deduplicates_bytes(server):
    secret = pair(server)['secret']
    raw = pdf('Same bytes')
    first = submit(server, secret, raw, request_key('req-first-0001'), 'from-url-a.pdf').json()
    assert first['status'] == 'imported' and first['replayed'] is False
    assert len(first['paper']['id']) == 32 and first['paper']['pages'] == 1 and 'fulltext' not in first['paper']
    # Lost response: the extension asks first, then may resend the same request_id; neither imports again.
    looked = server.post('/api/extension/v1/imports/lookup', json={'request_id': request_key('req-first-0001')}, headers=ext(secret)).json()
    assert looked['status'] == 'imported' and looked['paper']['id'] == first['paper']['id'] and looked['replayed']
    replay = submit(server, secret, raw, request_key('req-first-0001')).json()
    assert replay['status'] == 'imported' and replay['replayed'] and replay['paper']['id'] == first['paper']['id']
    # The same bytes found under another URL become a new request: Replace / Keep on that paper, never a second paper.
    other = submit(server, secret, raw, 'req-second-002', 'from-url-b.pdf').json()
    assert other['status'] == 'pending' and other['pending']['same_file'] is True
    assert [p['id'] for p in other['pending']['papers']] == [first['paper']['id']] and count(server) == 1
    kept = decide(server, secret, 'req-second-002', 'keep')
    assert kept['status'] == 'existing' and kept['paper']['id'] == first['paper']['id'] and count(server) == 1
    csrf = admin(server)
    [summary] = server.get('/api/extension/admin', headers=admin_headers(server, csrf)).json()['connections']
    assert summary['imported'] == 1 and summary['last_import'] and summary['last_error'] == ''
    unknown = server.post('/api/extension/v1/imports/lookup', json={'request_id': request_key('req-never-sent')}, headers=ext(secret)).json()
    assert unknown == {'request_id': request_key('req-never-sent'), 'status': 'unknown', 'can_submit': True}
    assert submit(server, secret, raw, 'bad id!').status_code == 400


def test_existing_paper_keeps_its_pdf_notes_progress_and_folders(server):
    raw = pdf('Existing')
    manual = server.post('/api/import', files={'file': ('manual.pdf', raw, 'application/pdf')}).json()['paper']
    folder = server.post('/api/folders', json={'name': 'Kept'}).json()
    with server.ctx.connect() as c:
        c.execute("UPDATE papers SET page=1, status='reading', title='Edited title' WHERE id=?", (manual['id'],))
        c.execute('INSERT INTO paper_folders VALUES(?,?)', (manual['id'], folder['id']))
        c.execute("INSERT INTO notes(id,paper_id,page,content,created,updated) VALUES('n1',?,1,'my note',1,1)", (manual['id'],))
    with server.ctx.connect() as c:
        before = dict(c.execute('SELECT * FROM papers WHERE id=?', (manual['id'],)).fetchone())
    stored = (server.ctx.files / manual['filename']).read_bytes()
    secret = pair(server)['secret']
    held = submit(server, secret, raw).json()
    assert held['status'] == 'pending' and held['pending']['same_file'] and held['pending']['papers'][0]['id'] == manual['id']
    # "Replace PDF" on the identical file writes no bytes: file, row, notes and reading state stay as they were.
    result = replace_same(server, secret, request_key('req-00000001'), held)
    assert result['status'] == 'replaced' and result['paper']['id'] == manual['id']
    with server.ctx.connect() as c:
        after = dict(c.execute('SELECT * FROM papers WHERE id=?', (manual['id'],)).fetchone())
        memberships = [r[0] for r in c.execute('SELECT folder_id FROM paper_folders WHERE paper_id=?', (manual['id'],))]
    assert after == before and memberships == [folder['id']] and result['paper']['title'] == 'Edited title'
    with server.ctx.connect() as c:
        assert c.execute("SELECT content FROM notes WHERE id='n1'").fetchone()[0] == 'my note'
    assert (server.ctx.files / manual['filename']).read_bytes() == stored


def membership(client, secret, request_id=request_key('req-00000001'), origin=EXT):
    request_id = request_key(request_id)
    return client.post('/api/extension/v1/imports/membership', json={'request_id': request_id}, headers=ext(secret, origin))


def add_folders(client, secret, ids, request_id=request_key('req-00000001'), origin=EXT):
    request_id = request_key(request_id)
    return client.post('/api/extension/v1/imports/folders', json={'request_id': request_id, 'folder_ids': ids}, headers=ext(secret, origin))


def folder_ids(client, paper_id):
    with client.ctx.connect() as c:
        return [r[0] for r in c.execute('SELECT folder_id FROM paper_folders WHERE paper_id=? ORDER BY rowid', (paper_id,))]


def test_new_import_has_no_folder_and_membership_is_read_live(server):
    secret = pair(server)['secret']
    a, b = (server.post('/api/folders', json={'name': n}).json() for n in 'AB')
    result = submit(server, secret, pdf('No folder')).json()
    assert count(server, 'paper_folders') == 0
    read = membership(server, secret).json()
    assert read['folder_ids'] == [] and {f['id'] for f in read['folders']} == {a['id'], b['id']} and read['paper']['id'] == result['paper']['id']
    # A change made from another entry point shows on the next read (no extension-side cache).
    with server.ctx.connect() as c:
        c.execute('INSERT INTO paper_folders VALUES(?,?)', (result['paper']['id'], a['id']))
    assert membership(server, secret).json()['folder_ids'] == [a['id']]
    assert membership(server, secret, 'req-unknown-1').status_code == 404
    other = pair(server, OTHER_EXT)['secret']
    assert membership(server, other, origin=OTHER_EXT).status_code == 404
    assert membership(server, secret, origin=OTHER_EXT).status_code == 403
    assert server.post('/api/extension/v1/imports/membership', json={'request_id': request_key('req-00000001')}, headers={'Origin': EXT}).status_code == 401


def test_multi_add_is_atomic_add_only_idempotent_and_keeps_other_memberships(server):
    secret = pair(server)['secret']
    a, b, c_, d = (server.post('/api/folders', json={'name': n}).json() for n in 'ABCD')
    pid = submit(server, secret, pdf('Multi')).json()['paper']['id']
    assert add_folders(server, secret, [a['id']]).json()['folder_ids'] == [a['id']]
    # A+B+C in one request; D added from another entry point in between is kept; A is not duplicated.
    with server.ctx.connect() as c:
        c.execute('INSERT INTO paper_folders VALUES(?,?)', (pid, d['id']))
    done = add_folders(server, secret, [a['id'], b['id'], c_['id']])
    assert done.status_code == 200 and set(done.json()['folder_ids']) == {a['id'], b['id'], c_['id'], d['id']}
    again = add_folders(server, secret, [b['id'], c_['id']])
    assert again.status_code == 200 and folder_ids(server, pid) == done.json()['folder_ids'] and count(server, 'paper_folders') == 4
    # A deleted/invalid target fails the whole request and writes nothing.
    server.delete('/api/folders/' + c_['id'])
    before = folder_ids(server, pid)
    e = server.post('/api/folders', json={'name': 'E'}).json()
    failed = add_folders(server, secret, [e['id'], c_['id']])
    assert failed.status_code == 409 and '未加入任何文件夹' in failed.json()['detail'] and folder_ids(server, pid) == before
    assert add_folders(server, secret, [e['id'], 'missing']).status_code == 409 and folder_ids(server, pid) == before
    for bad in ([], 'x', [1], [a['id']] * 0):
        assert add_folders(server, secret, bad).status_code == 400


def test_multi_add_only_for_own_papers_with_paired_origin(server):
    secret = pair(server)['secret']
    a = server.post('/api/folders', json={'name': 'A'}).json()
    submit(server, secret, pdf('Own'))
    other = pair(server, OTHER_EXT)['secret']
    assert add_folders(server, other, [a['id']], origin=OTHER_EXT).status_code == 404
    assert add_folders(server, secret, [a['id']], 'req-unknown-1').status_code == 404
    assert add_folders(server, secret, [a['id']], origin=OTHER_EXT).status_code == 403
    assert server.post('/api/extension/v1/imports/folders', json={'request_id': request_key('req-00000001'), 'folder_ids': [a['id']]}, headers={'Origin': EXT}).status_code == 401
    assert server.post('/api/extension/v1/imports/folders', json={'request_id': request_key('req-00000001'), 'folder_ids': [a['id']], 'x': 1}, headers=ext(secret)).status_code == 400
    assert count(server, 'paper_folders') == 0


def test_concurrent_multi_adds_keep_every_membership(server):
    from concurrent.futures import ThreadPoolExecutor
    secret = pair(server)['secret']
    ids = [server.post('/api/folders', json={'name': n}).json()['id'] for n in 'ABCD']
    pid = submit(server, secret, pdf('Race')).json()['paper']['id']
    with ThreadPoolExecutor(4) as pool:
        codes = list(pool.map(lambda pair_: add_folders(server, secret, list(pair_)).status_code, [ids[:2], ids[1:3], ids[2:], [ids[0], ids[3]]]))
    assert codes == [200] * 4 and set(folder_ids(server, pid)) == set(ids)


@pytest.mark.parametrize('raw, status, detail', [
    (b'<!doctype html><html><title>Sign in</title></html>', 400, extension_access.NOT_PDF),
    (b'%PDF-1.7\n this is not really a pdf', 400, '无法读取 PDF 文件'),
    (pdf(encrypt=True), 400, '请先解密 PDF；空白文档无法导入'),
])
def test_html_corrupt_and_encrypted_files_fail_without_creating_papers(server, raw, status, detail):
    secret = pair(server)['secret']
    response = submit(server, secret, raw)
    assert response.status_code == status and response.json()['detail'] == detail
    assert count(server) == 0 and count(server, 'extension_imports') == 0
    assert not list(server.ctx.files.iterdir())
    lookup = server.post('/api/extension/v1/imports/lookup', json={'request_id': request_key('req-00000001')}, headers=ext(secret)).json()
    assert lookup['status'] == 'unknown'
    csrf = admin(server)
    assert server.get('/api/extension/admin', headers=admin_headers(server, csrf)).json()['connections'][0]['last_error'] == detail


def test_size_and_page_limits_follow_library_import(server, monkeypatch):
    secret = pair(server)['secret']
    monkeypatch.setattr(paper_import, 'MAX_BYTES', 2000)
    assert submit(server, secret, b'%PDF-1.4' + b'0' * 2100).status_code == 413
    monkeypatch.setattr(paper_import, 'MAX_BYTES', 80 * 1024 * 1024)
    monkeypatch.setattr(paper_import, 'MAX_PAGES', 2)
    response = submit(server, secret, pdf(pages=3), 'req-pages-0001')
    assert response.status_code == 400 and response.json()['detail'] == '单份文档最多 1500 页'
    assert count(server) == 0


def test_revocation_blocks_future_calls_but_keeps_imported_papers(server):
    secret = pair(server)['secret']
    first = submit(server, secret, pdf('Before revoke')).json()
    csrf = admin(server)
    [connection] = server.get('/api/extension/admin', headers=admin_headers(server, csrf)).json()['connections']
    stale = server.post(f"/api/extension/connections/{connection['id']}/revoke", json={'expected_revision': 'old'}, headers=admin_headers(server, csrf))
    assert stale.status_code == 409
    revoked = server.post(f"/api/extension/connections/{connection['id']}/revoke", json={'expected_revision': connection['revision']}, headers=admin_headers(server, csrf))
    assert revoked.status_code == 200 and revoked.json()['revoked'] is True
    for response in (submit(server, secret, pdf('After revoke'), 'req-after-0001'),
                     server.post('/api/extension/v1/connection', json={}, headers=ext(secret)),
                     server.post('/api/extension/v1/imports/lookup', json={'request_id': request_key('req-00000001')}, headers=ext(secret))):
        assert response.status_code == 403 and response.json()['detail'] == extension_access.REVOKED
    assert [p['id'] for p in server.get('/api/library').json()['papers']] == [first['paper']['id']]


def test_repairing_same_extension_retires_its_old_secret_but_other_extensions_stay(server):
    old = pair(server)['secret']
    other = pair(server, OTHER_EXT)['secret']
    new = pair(server)['secret']
    assert server.post('/api/extension/v1/connection', json={}, headers=ext(old)).status_code == 403
    assert server.post('/api/extension/v1/connection', json={}, headers=ext(new)).status_code == 200
    assert server.post('/api/extension/v1/connection', json={}, headers=ext(other, OTHER_EXT)).status_code == 200


def lookup(client, secret, request_id=request_key('req-00000001'), **extra):
    request_id = request_key(request_id)
    return client.post('/api/extension/v1/imports/lookup', json={'request_id': request_id, **extra}, headers=ext(secret)).json()


def test_deleted_paper_reports_deleted_and_a_new_request_imports_it_again(server):
    secret = pair(server)['secret']
    raw = pdf('Deleted later')
    first = submit(server, secret, raw).json()
    old = first['paper']['id']
    folder = server.post('/api/folders', json={'name': 'Kept folder'}).json()
    assert add_folders(server, secret, [folder['id']]).status_code == 200
    assert server.delete('/api/papers/' + old).status_code == 200
    # The old request is confirmed deleted, never replayed as the old paper and never silently imported again.
    assert lookup(server, secret) == {'request_id': request_key('req-00000001'), 'status': 'deleted', 'paper': {'id': old}, 'replayed': True}
    replay = submit(server, secret, raw).json()
    assert replay['status'] == 'deleted' and replay['replayed'] and count(server) == 0
    assert membership(server, secret).status_code == 404
    assert add_folders(server, secret, [folder['id']]).status_code == 404
    # Importing again is a new request: one new paper, no folder and no restored notes.
    again = submit(server, secret, raw, 'req-again-0002').json()
    assert again['status'] == 'imported' and again['paper']['id'] != old and count(server) == 1
    assert folder_ids(server, again['paper']['id']) == [] and count(server, 'notes') == 0
    # Byte de-duplication still holds: the same PDF from another URL offers only the re-imported paper.
    other = submit(server, secret, raw, 'req-other-0003', 'mirror.pdf').json()
    assert other['status'] == 'pending' and other['pending']['papers'][0]['id'] == again['paper']['id'] and count(server) == 1
    assert decide(server, secret, 'req-other-0003', 'keep')['status'] == 'existing' and count(server) == 1
    assert lookup(server, secret)['status'] == 'deleted'


def test_lookup_confirms_deletion_by_paper_id_only_when_the_paper_is_gone(server):
    secret = pair(server)['secret']
    present = submit(server, secret, pdf('Still here')).json()['paper']['id']
    # A ledger row lost with the old cascading ledger: only the paper id the extension kept can confirm a deletion.
    assert lookup(server, secret, request_key('req-lost-row-1'), paper_id='gone-paper-id') == {
        'request_id': request_key('req-lost-row-1'), 'status': 'deleted', 'paper': {'id': 'gone-paper-id'}, 'replayed': True}
    assert lookup(server, secret, request_key('req-lost-row-1'), paper_id=present)['status'] == 'unknown'
    assert lookup(server, secret, request_key('req-lost-row-1'))['status'] == 'unknown'


def test_old_cascading_ledger_is_rebuilt_once_keeping_outcomes(tmp_path):
    ctx = AppContext(APP, tmp_path / 'data')
    ctx.initialize()
    with ctx.connect() as c:
        c.execute('DROP TABLE extension_imports')
        c.execute('''CREATE TABLE extension_imports(connection_id TEXT NOT NULL, request_id TEXT NOT NULL,
            paper_id TEXT NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
            status TEXT NOT NULL CHECK(status IN ('imported','existing')), created REAL NOT NULL,
            PRIMARY KEY(connection_id, request_id))''')
        c.execute("INSERT INTO papers(id,title) VALUES('p-old','Old')")
        c.execute("INSERT INTO extension_imports VALUES('c1','req-kept-0001','p-old','imported',1)")
    ctx.initialize()
    with ctx.connect() as c:
        assert 'REFERENCES' not in c.execute("SELECT sql FROM sqlite_master WHERE name='extension_imports'").fetchone()[0]
        c.execute("DELETE FROM papers WHERE id='p-old'")
        assert c.execute('SELECT request_id FROM extension_imports').fetchall()[0][0] == __import__('backend.shared.request_identity',fromlist=['upgrade']).upgrade('req-kept-0001')


def test_corrupt_connection_file_is_kept_and_reported(server):
    path = server.ctx.data / extension_access.STATE_FILE
    path.write_text('{"connections": [{"id": 1}]}')
    response = server.post('/api/extension/v1/connection', json={}, headers=ext('x' * 43))
    assert response.status_code == 503 and path.read_text() == '{"connections": [{"id": 1}]}'


def test_admin_state_reports_the_tracked_manifest_permissions(server):
    csrf = admin(server)
    state = server.get('/api/extension/admin', headers=admin_headers(server, csrf)).json()
    manifest = json.loads((APP / 'extension/manifest.json').read_text())
    assert state['extension']['manifest']['permissions'] == manifest['permissions']
    assert state['extension']['manifest']['host_permissions'] == manifest['host_permissions']
    assert state['extension']['manifest']['optional_host_permissions'] == manifest['optional_host_permissions']
    assert state['extension']['path'].endswith('extension')


def test_extension_origin_reaches_only_the_extension_api(server):
    secret = pair(server)['secret']
    for method, path in (('get', '/api/library'), ('post', '/api/import'), ('get', '/api/extension/admin'), ('post', '/api/extension/pairing-code')):
        response = getattr(server, method)(path, headers=ext(secret))
        assert response.status_code == 403 and response.json()['detail'] == '不允许跨站请求'
    # Look-alike origins get no exemption.
    assert server.post('/api/extension/v1/connection', json={}, headers=ext(secret, 'chrome-extension://' + 'z' * 32)).status_code == 403
    assert server.post('/api/extension/v1/connection', json={}, headers=ext(secret, EXT + '.evil.example')).status_code == 403


def save(client, secret, raw, request_id, folder_ids=None, origin=EXT):
    request_id = request_key(request_id)
    """The user's "保存到文献库" with the folders chosen first (PD-EXT-001 r18); None sends no choice (未分类)."""
    data = {'request_id': request_id} | ({'folder_ids': json.dumps(folder_ids)} if folder_ids is not None else {})
    return client.post('/api/extension/v1/imports', data=data, files={'file': ('paper.pdf', raw, 'application/pdf')}, headers=ext(secret, origin))


def test_folder_tree_is_read_without_a_paper_and_only_by_a_paired_extension(server):
    secret = pair(server)['secret']
    assert server.post('/api/extension/v1/folders', json={}, headers=ext(secret)).json() == {'folders': []}
    a = server.post('/api/folders', json={'name': 'A'}).json()
    b = server.post('/api/folders', json={'name': 'B', 'parent_id': a['id']}).json()
    tree = server.post('/api/extension/v1/folders', json={}, headers=ext(secret)).json()['folders']
    assert {(f['id'], f['parent_id']) for f in tree} == {(a['id'], None), (b['id'], a['id'])}
    assert server.post('/api/extension/v1/folders', json={}, headers={'Origin': EXT}).status_code == 401
    assert server.post('/api/extension/v1/folders', json={}, headers=ext(secret, OTHER_EXT)).status_code == 403
    assert server.post('/api/extension/v1/folders', json={'x': 1}, headers=ext(secret)).status_code == 400


def test_save_with_none_one_or_several_folders_and_a_deleted_folder_writes_nothing(server):
    secret = pair(server)['secret']
    a, b = (server.post('/api/folders', json={'name': n}).json() for n in 'AB')
    none = save(server, secret, pdf('Saved none'), 'req-save-0001').json()
    assert none['status'] == 'imported' and folder_ids(server, none['paper']['id']) == []
    one = save(server, secret, pdf('Saved one'), 'req-save-0002', [a['id']]).json()
    assert folder_ids(server, one['paper']['id']) == [a['id']]
    both = save(server, secret, pdf('Saved both'), 'req-save-0003', [a['id'], b['id'], a['id']]).json()
    assert folder_ids(server, both['paper']['id']) == [a['id'], b['id']]
    before = count(server)
    gone = save(server, secret, pdf('Folder gone'), 'req-save-0004', [a['id'], 'missing-folder'])
    assert gone.status_code == 400 and gone.json()['detail'] == '文件夹不存在' and count(server) == before
    # The same request can be retried once the user changed the choice; nothing was recorded for it.
    assert save(server, secret, pdf('Folder gone'), 'req-save-0004', [b['id']]).json()['status'] == 'imported'
    for bad in ('not json', '{"a": 1}', json.dumps([1]), json.dumps(['x' * 200])):
        response = server.post('/api/extension/v1/imports', data={'request_id': request_key('req-save-bad1'), 'folder_ids': bad},
                               files={'file': ('p.pdf', pdf('Bad'), 'application/pdf')}, headers=ext(secret))
        assert response.status_code == 400


def test_identical_bytes_saved_with_folders_add_them_to_the_paper_already_there(server):
    secret = pair(server)['secret']
    a = server.post('/api/folders', json={'name': 'A'}).json()
    raw = pdf('Already there')
    b = server.post('/api/folders', json={'name': 'B'}).json()
    c_ = server.post('/api/folders', json={'name': 'C'}).json()
    first = save(server, secret, raw, 'req-dup-00001').json()
    pid = first['paper']['id']
    # Nothing is added while the decision waits; Keep adds the chosen folders (PD-LIB-002) and writes nothing else.
    held = save(server, secret, raw, 'req-dup-00002', [a['id']]).json()
    assert held['status'] == 'pending' and held['pending']['same_file'] and folder_ids(server, pid) == []
    kept = decide(server, secret, 'req-dup-00002', 'keep')
    assert kept['status'] == 'existing' and kept['paper']['id'] == pid
    assert folder_ids(server, pid) == [a['id']] and count(server) == 1
    # Replace on the identical file adds them too; a folder deleted while waiting is skipped, never a failure.
    held = save(server, secret, raw, 'req-dup-00003', [b['id'], c_['id']]).json()
    assert server.delete('/api/folders/' + c_['id']).status_code == 200
    assert replace_same(server, secret, 'req-dup-00003', held)['status'] == 'replaced'
    assert folder_ids(server, pid) == [a['id'], b['id']] and count(server) == 1


def test_after_re_pairing_earlier_imports_still_read_folders_and_answer_lookups(server):
    """Root cause of the folder loading failure (HOF-20261119-001 r18): the extension keeps its task list across
    "更换连接", but outcomes were read only under the new connection id, so every earlier task got 404."""
    first = pair(server)['secret']
    a = server.post('/api/folders', json={'name': 'A'}).json()
    pid = submit(server, first, pdf('Before re-pair')).json()['paper']['id']
    second = pair(server)['secret']  # same extension origin: the first connection is retired
    assert server.post('/api/extension/v1/connection', json={}, headers=ext(first)).status_code == 403
    read = membership(server, second)
    assert read.status_code == 200 and read.json()['paper']['id'] == pid
    assert add_folders(server, second, [a['id']]).json()['folder_ids'] == [a['id']]
    found = server.post('/api/extension/v1/imports/lookup', json={'request_id': request_key('req-00000001')}, headers=ext(second)).json()
    assert found['status'] == 'imported' and found['paper']['id'] == pid
    # A retry of that request under the new connection replays it instead of importing again.
    assert submit(server, second, pdf('Before re-pair')).json()['replayed'] is True and count(server) == 1
    # Another extension install (another origin) still cannot read it.
    other = pair(server, OTHER_EXT)['secret']
    assert membership(server, other, origin=OTHER_EXT).status_code == 404
