from request_key_helpers import request_key
"""Paper sources: one current source tied to the current PDF (PD-LIB-001 / PD-EXT-001 来源记录, PD-RDR-002;
HOF-20261121-002 r2/r3) on isolated data directories.

Covers: a local upload records `local`; the extension records `page_url`, the page the user was on (article page or
the PDF page itself); identical bytes from another page leave the source unchanged; unusable URLs and the retired
`article_url` / `source_url` fields record nothing; a successful replacement (reader Replace PDF, local same-title,
extension same-title, extension Replace on identical bytes) makes its own source current in the replacement's transaction
while keep, identical bytes kept and a failed write leave it unchanged; the paper payload's `source` shape; the one-time upgrade of rows recorded before
`pdf_sha256` keeps every row and marks a current source only where it is proven; backup/restore carries it (also from
a package without the column); deleting a paper removes its rows. MCP imports are covered in test_mcp_tasks.
"""
import hashlib
import io
import json
import os
import sqlite3
import zipfile

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend.app import domain_error, local_only
from backend.shared.errors import DomainError
from backend.context import AppContext
from backend.integrations.extension import routes as extension
from backend.library import pdf_import
from backend.library import routes as library
from backend.library import service as library_service
from backend.reading import routes as reading
from backend.settings import routes as settings
from test_browser_extension import APP, ext, pair, pdf
from test_extension_same_title import titled_pdf
from api_contract_helpers import restore_backup


def make_client(data):
    ctx = AppContext(APP, data)
    ctx.initialize()
    app = FastAPI()
    app.add_exception_handler(DomainError, domain_error)  # as create_app does (ADR-07 D8)
    app.middleware('http')(local_only)
    for domain in (settings, library, extension, reading):
        app.include_router(domain.router(ctx))
    client = TestClient(app)
    client.ctx = ctx
    return client


@pytest.fixture
def server(tmp_path):
    with make_client(tmp_path / 'data') as client:
        yield client


def upload(client, raw, name='paper.pdf', request_id=None):
    request_id = request_key(request_id)
    response = client.post('/api/import', data={'request_id': request_id} if request_id else {}, files={'file': (name, raw, 'application/pdf')})
    assert response.status_code == 200, response.text
    return response.json()


def submit(client, secret, raw, request_id, page_url=None, extra=None):
    request_id = request_key(request_id)
    data = {'request_id': request_id} | ({'page_url': page_url} if page_url is not None else {}) | (extra or {})
    response = client.post('/api/extension/v1/imports', data=data, files={'file': ('p.pdf', raw, 'application/pdf')}, headers=ext(secret))
    assert response.status_code == 200, response.text
    return response.json()


def resolve(client, secret, request_id, action, **extra):
    request_id = request_key(request_id)
    response = client.post('/api/extension/v1/imports/resolve', json={'request_id': request_id, 'action': action, **extra}, headers=ext(secret))
    assert response.status_code == 200, response.text
    return response.json()


def source(client, pid):
    payload = client.get('/api/papers/' + pid).json()
    assert 'sources' not in payload
    return payload['source']


def rows(client, pid):
    with client.ctx.connect() as c:
        # (kind, url, tied to the paper's current PDF): a history row keeps the SHA-256 of its own, earlier PDF or ''.
        return sorted(tuple(r) for r in c.execute('SELECT s.kind,s.url,s.pdf_sha256=p.sha256 FROM paper_sources s JOIN papers p ON p.id=s.paper_id '
                                                  'WHERE s.paper_id=?', (pid,)))


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def test_local_upload_is_local_and_identical_bytes_from_a_page_change_nothing_until_replace(server):
    raw = pdf('Sources')
    pid = upload(server, raw)['paper']['id']
    assert source(server, pid) == {'kind': 'local'}
    assert upload(server, raw, 'renamed.pdf')['status'] == 'existing'
    secret = pair(server)['secret']
    # The extension offers Replace / Keep for identical bytes; Keep leaves the source unchanged.
    held = submit(server, secret, raw, 'req-src-00001', 'https://example.org/abs/1')
    assert held['status'] == 'pending' and held['pending']['same_file'] and source(server, pid) == {'kind': 'local'}
    result = resolve(server, secret, 'req-src-00001', 'keep')
    assert result['status'] == 'existing' and result['paper']['id'] == pid
    assert source(server, pid) == {'kind': 'local'} and rows(server, pid) == [('local', '', 1)]
    # Replace on the identical file writes no bytes but makes the page the current source (the local row is history).
    [candidate] = submit(server, secret, raw, 'req-src-00002', 'https://example.org/abs/2')['pending']['papers']
    assert resolve(server, secret, 'req-src-00002', 'replace', paper_id=pid, revision=candidate['revision'])['status'] == 'replaced'
    assert source(server, pid) == {'kind': 'web', 'url': 'https://example.org/abs/2'}
    assert rows(server, pid) == [('local', '', 0), ('web', 'https://example.org/abs/2', 1)]


def test_extension_records_the_article_page_or_the_pdf_page(server):
    secret = pair(server)['secret']
    article = submit(server, secret, pdf('From abs'), 'req-abs-00001', 'https://arxiv.org/abs/2401.00001')
    assert source(server, article['paper']['id']) == {'kind': 'web', 'url': 'https://arxiv.org/abs/2401.00001'}
    opened = submit(server, secret, pdf('From pdf page'), 'req-pdf-00001', 'https://arxiv.org/pdf/2401.00002')
    assert source(server, opened['paper']['id']) == {'kind': 'web', 'url': 'https://arxiv.org/pdf/2401.00002'}
    # A retry of the same request adds nothing.
    assert submit(server, secret, pdf('From pdf page'), 'req-pdf-00001', 'https://arxiv.org/pdf/2401.00002')['replayed'] is True
    assert rows(server, opened['paper']['id']) == [('web', 'https://arxiv.org/pdf/2401.00002', 1)]


@pytest.mark.parametrize('extra', [{}, {'article_url': 'https://example.org/abs/old'}, {'source_url': 'https://example.org/direct.pdf'},
                                   {'page_url': ''}, {'page_url': 'javascript:alert(1)'}, {'page_url': 'file:///etc/passwd'},
                                   {'page_url': 'ftp://example.org/a.pdf'}, {'page_url': 'https://'}, {'page_url': 'https://example.org/a b.pdf'},
                                   {'page_url': 'https://example.org/' + 'a' * 2040}])
def test_without_a_usable_page_url_nothing_is_recorded_and_the_import_goes_ahead(server, extra):
    secret = pair(server)['secret']
    result = submit(server, secret, pdf('No url'), 'req-none-0001', extra=extra)
    assert result['status'] == 'imported' and source(server, result['paper']['id']) is None
    with server.ctx.connect() as c:
        assert c.execute('SELECT COUNT(*) FROM paper_sources').fetchone()[0] == 0


def test_reader_replace_makes_the_local_upload_current_and_keeps_history(server):
    secret = pair(server)['secret']
    raw = pdf('Replace me')
    pid = submit(server, secret, raw, 'req-rep-00001', 'https://example.org/abs/r')['paper']['id']
    same = server.post('/api/papers/' + pid + '/pdf', files={'file': ('same.pdf', raw, 'application/pdf')}).json()
    assert same['same_file'] is True and source(server, pid) == {'kind': 'web', 'url': 'https://example.org/abs/r'}
    assert server.post('/api/papers/' + pid + '/pdf', files={'file': ('bad.pdf', b'not a pdf', 'application/pdf')}).status_code == 400
    assert source(server, pid) == {'kind': 'web', 'url': 'https://example.org/abs/r'}
    done = server.post('/api/papers/' + pid + '/pdf', files={'file': ('new.pdf', pdf('Replacement'), 'application/pdf')}).json()
    assert done['replaced'] is True and source(server, pid) == {'kind': 'local'}
    assert rows(server, pid) == [('local', '', 1), ('web', 'https://example.org/abs/r', 0)]


def test_a_failed_replacement_write_leaves_pdf_and_source_together(server, monkeypatch):
    pid = upload(server, pdf('Write fails'))['paper']['id']
    secret = pair(server)['secret']
    with server.ctx.connect() as c:
        library_service.record_source(c, pid, 'web', 'https://example.org/abs/w', c.execute('SELECT sha256 FROM papers WHERE id=?', (pid,)).fetchone()[0])
    before = server.ctx.paper(pid)['sha256']

    def boom(*args):
        raise OSError('disk full')
    monkeypatch.setattr(pdf_import.os, 'replace', boom)
    response = server.post('/api/papers/' + pid + '/pdf', files={'file': ('new.pdf', pdf('Never written'), 'application/pdf')})
    monkeypatch.setattr(pdf_import.os, 'replace', os.rename)
    assert response.status_code == 500 and server.ctx.paper(pid)['sha256'] == before
    assert source(server, pid) == {'kind': 'web', 'url': 'https://example.org/abs/w'}
    assert secret


def test_extension_same_title_replace_changes_the_source_and_keep_does_not(server):
    secret = pair(server)['secret']
    first = submit(server, secret, titled_pdf('A Same Title Paper', 'one'), 'req-st-000001', 'https://example.org/abs/st')
    pid = first['paper']['id']
    kept = submit(server, secret, titled_pdf('A Same Title Paper', 'two'), 'req-st-000002', 'https://mirror.example.net/pdf/st')
    assert kept['status'] == 'pending'
    assert resolve(server, secret, 'req-st-000002', 'keep')['status'] == 'discarded'
    assert source(server, pid) == {'kind': 'web', 'url': 'https://example.org/abs/st'}
    new = titled_pdf('A Same Title Paper', 'three')
    held = submit(server, secret, new, 'req-st-000003', 'https://mirror.example.net/pdf/st')
    [candidate] = held['pending']['papers']
    done = resolve(server, secret, 'req-st-000003', 'replace', paper_id=pid, revision=candidate['revision'])
    assert done['status'] == 'replaced' and server.ctx.paper(pid)['sha256'] == sha(new)
    assert source(server, pid) == {'kind': 'web', 'url': 'https://mirror.example.net/pdf/st'}
    assert rows(server, pid) == [('web', 'https://example.org/abs/st', 0), ('web', 'https://mirror.example.net/pdf/st', 1)]


def test_local_same_title_replace_shows_uploaded(server):
    secret = pair(server)['secret']
    pid = submit(server, secret, titled_pdf('Local Replace Title', 'one'), 'req-lr-000001', 'https://example.org/abs/lr')['paper']['id']
    held = upload(server, titled_pdf('Local Replace Title', 'two'), request_id='local-lr-0001')
    assert held['status'] == 'pending'
    [candidate] = held['pending']['papers']
    done = server.post('/api/imports/pending/'+request_key('local-lr-0001'), json={'action': 'replace', 'paper_id': pid, 'revision': candidate['revision']}).json()
    assert done['status'] == 'replaced' and source(server, pid) == {'kind': 'local'}


def test_record_source_is_strict_and_one_row_per_pdf_is_current(server):
    with pytest.raises(ValueError):
        library_service.record_source(None, 'p', 'upload', '', 'a' * 64)
    with pytest.raises(ValueError):
        library_service.record_source(None, 'p', 'local', '', '')
    raw = pdf('One current')
    pid = upload(server, raw)['paper']['id']
    with server.ctx.connect() as c:
        # An address without a safe form (not http(s), a temporary signed link) records nothing (HOF-20261122-023).
        library_service.record_source(c, pid, 'web', 'javascript:x', sha(raw))
        library_service.record_source(c, pid, 'web', 'https://s3.example.org/a.pdf?X-Amz-Signature=abc', sha(raw))
        assert rows(server, pid) == [('local', '', 1)]
        library_service.record_source(c, pid, 'web', 'https://example.org/a', sha(raw))
        library_service.record_source(c, pid, 'web', 'https://example.org/a', sha(raw))  # repeating changes nothing
    assert rows(server, pid) == [('local', '', 0), ('web', 'https://example.org/a', 1)]


OLD_TABLE = '''CREATE TABLE paper_sources(paper_id TEXT NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK(kind IN ('web','local')), url TEXT NOT NULL DEFAULT '', created REAL NOT NULL,
    PRIMARY KEY(paper_id,kind,url))'''


def test_upgrade_keeps_every_historic_row_and_marks_only_a_proven_current_source(tmp_path):
    data = tmp_path / 'data'
    with make_client(data) as client:
        ids = [upload(client, pdf('Old %d' % n))['paper']['id'] for n in range(4)]
        with client.ctx.connect() as c:
            c.execute('DROP TABLE paper_sources')
            c.execute(OLD_TABLE)
            updated = {pid: c.execute('SELECT updated FROM papers WHERE id=?', (pid,)).fetchone()[0] for pid in ids}
            one, several, older, none = ids
            # one row recorded after the paper last changed: provably the current PDF's source
            c.execute("INSERT INTO paper_sources VALUES(?,'web','https://example.org/abs/1',?)", (one, updated[one] + 1))
            # two rows recorded after the last change (same bytes from two pages): ambiguous, never picked by order
            c.executemany('INSERT INTO paper_sources VALUES(?,?,?,?)', [(several, 'web', 'https://example.org/abs/2', updated[several] + 1),
                                                                         (several, 'local', '', updated[several] + 2)])
            # the only row is older than the paper's last change (e.g. a replacement that recorded nothing): unknown
            c.execute("INSERT INTO paper_sources VALUES(?,'web','https://example.org/abs/3',?)", (older, updated[older] - 10))
            before = c.execute('SELECT COUNT(*) FROM paper_sources').fetchone()[0]
    with make_client(data) as client:  # PaperDesk starts again: the one-time upgrade runs
        with client.ctx.connect() as c:
            assert c.execute('SELECT COUNT(*) FROM paper_sources').fetchone()[0] == before == 4
        assert source(client, one) == {'kind': 'web', 'url': 'https://example.org/abs/1'}
        assert source(client, several) is None and len(rows(client, several)) == 2
        assert source(client, older) is None and rows(client, older) == [('web', 'https://example.org/abs/3', 0)]
        assert source(client, none) is None
    with make_client(data) as client:  # a later start changes nothing
        assert source(client, one) == {'kind': 'web', 'url': 'https://example.org/abs/1'} and source(client, several) is None


def test_backup_restore_carries_the_current_source_and_history(server, tmp_path):
    secret = pair(server)['secret']
    pid = submit(server, secret, pdf('Restore'), 'req-rest-0001', 'https://example.org/article/r')['paper']['id']
    server.post('/api/papers/' + pid + '/pdf', files={'file': ('new.pdf', pdf('Restore v2'), 'application/pdf')})
    expected, history = source(server, pid), rows(server, pid)
    assert expected == {'kind': 'local'}
    backup = server.get('/api/backup')
    assert backup.status_code == 200
    with make_client(tmp_path / 'restored') as other:
        response = restore_backup(other, backup.content, 'backup.zip')
        assert response.status_code == 200 and response.json()['summary']['papers']['new'] == 1
        assert source(other, pid) == expected and rows(other, pid) == history
        assert restore_backup(other, backup.content, 'backup.zip').json()['summary']['papers']['new'] == 0
        assert source(other, pid) == expected and rows(other, pid) == history
    assert server.delete('/api/papers/' + pid).status_code == 200
    with server.ctx.connect() as c:
        assert c.execute('SELECT COUNT(*) FROM paper_sources').fetchone()[0] == 0


def test_a_package_from_before_pdf_sha256_restores_rows_and_proves_the_current_one(server, tmp_path):
    secret = pair(server)['secret']
    pid = submit(server, secret, pdf('Old package'), 'req-oldp-001', 'https://example.org/abs/old')['paper']['id']
    package = server.get('/api/backup').content
    # Rewrite the package's database as an older PaperDesk wrote it: paper_sources without pdf_sha256.
    source_zip = zipfile.ZipFile(io.BytesIO(package))
    db_name = next(n for n in source_zip.namelist() if n.endswith('.sqlite3') or n.endswith('.db'))
    db_path = tmp_path / 'old.sqlite3'
    db_path.write_bytes(source_zip.read(db_name))
    with sqlite3.connect(db_path) as c:
        c.execute('CREATE TABLE ps_old AS SELECT paper_id,kind,url,created FROM paper_sources')
        c.execute('DROP TABLE paper_sources')
        c.execute(OLD_TABLE)
        c.execute('INSERT INTO paper_sources SELECT * FROM ps_old')
        c.execute('DROP TABLE ps_old')
    out = io.BytesIO()
    with zipfile.ZipFile(out, 'w') as z:
        for info in source_zip.infolist():
            if info.filename == 'settings.json':
                continue
            data = (json.dumps({'app': 'PaperDesk', 'version': 1, 'created': 1}).encode() if info.filename == 'manifest.json'
                    else db_path.read_bytes() if info.filename == db_name else source_zip.read(info.filename))
            z.writestr(info, data)
    with make_client(tmp_path / 'restored') as other:
        response = restore_backup(other, out.getvalue(), 'old.zip')
        assert response.status_code == 200, response.text
        assert source(other, pid) == {'kind': 'web', 'url': 'https://example.org/abs/old'}


# Safe source addresses (HOF-20261122-023, PD-EXT-001 来源记录): no credentials, temporary signatures or tokens are
# ever stored, staged or shown; a signed PDF link with no safe address leaves the source unknown.
SIGNED = ('https://pdf.publisher-assets.example/1-s2.0-S1361841525000001/main.pdf?X-Amz-Security-Token=SECRETTOKEN'
          '&X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Date=20261122T000000Z&X-Amz-SignedHeaders=host&X-Amz-Expires=300'
          '&X-Amz-Credential=SECRETCRED&X-Amz-Signature=SECRETSIG&hash=SECRETHASH&host=abc&pii=S1361841525000001&tid=SECRETTID&sid=SECRETSID&type=client')


def _stored_text(server):
    with server.ctx.connect() as c:
        return repr(c.execute('SELECT * FROM paper_sources').fetchall())


@pytest.mark.parametrize('page_url', [SIGNED, SIGNED.replace('main.pdf?', 'main.pdf?a=1&') + 'x' * 3000])
def test_a_signed_pdf_link_is_never_stored_and_the_source_is_unknown(server, page_url):
    secret = pair(server)['secret']
    result = submit(server, secret, pdf('Signed link'), 'req-sig-00001', page_url)
    assert result['status'] == 'imported' and source(server, result['paper']['id']) is None
    assert 'SECRET' not in _stored_text(server) and 'SECRET' not in repr(result)


def test_secret_parameters_and_credentials_are_removed_and_the_rest_of_the_page_kept(server):
    secret = pair(server)['secret']
    result = submit(server, secret, pdf('Token page'), 'req-tok-00001',
                    'https://user:SECRETPW@www.journal.example/doi/full/10.1000/x?access_token=SECRETAT&sessionid=SECRETS&lang=en#sec2')
    assert source(server, result['paper']['id']) == {'kind': 'web', 'url': 'https://www.journal.example/doi/full/10.1000/x?lang=en'}
    assert 'SECRET' not in _stored_text(server)
    # The plain article page and a stable PDF link with a non-secret identifier are kept as they are.
    kept = 'https://www.cell.com/action/showPdf?pii=S1535-6108%2826%2900471-X'
    assert source(server, submit(server, secret, pdf('Cell page'), 'req-tok-00002', kept)['paper']['id']) == {'kind': 'web', 'url': kept}


def test_a_waiting_same_title_upload_stages_only_the_safe_address(server):
    secret = pair(server)['secret']
    pid = submit(server, secret, titled_pdf('Staged Source Title', 'one'), 'req-stg-00001', 'https://example.org/abs/s')['paper']['id']
    held = submit(server, secret, titled_pdf('Staged Source Title', 'two'), 'req-stg-00002', SIGNED)
    assert held['status'] == 'pending'
    staged = ''.join(path.read_text(errors='ignore') for path in (server.ctx.data / 'import-staging').iterdir() if path.suffix != '.pdf')
    assert staged and 'SECRET' not in staged
    [candidate] = held['pending']['papers']
    assert resolve(server, secret, 'req-stg-00002', 'replace', paper_id=pid, revision=candidate['revision'])['status'] == 'replaced'
    # The new PDF came from a signed link: its source is unknown; the earlier page stays as history.
    assert source(server, pid) is None and rows(server, pid) == [('web', 'https://example.org/abs/s', 0)]


def test_an_older_stored_row_with_secrets_is_shown_safely_and_never_rewritten(server):
    raw = pdf('Legacy row')
    pid = upload(server, raw)['paper']['id']
    with server.ctx.connect() as c:
        c.execute("UPDATE paper_sources SET pdf_sha256='' WHERE paper_id=?", (pid,))
        c.execute('INSERT INTO paper_sources(paper_id,kind,url,created,pdf_sha256) VALUES(?,?,?,?,?)', (pid, 'web', SIGNED, 1e10, sha(raw)))
    assert source(server, pid) is None
    with server.ctx.connect() as c:
        c.execute("UPDATE paper_sources SET url=? WHERE paper_id=? AND kind='web'", ('https://example.org/p?token=SECRET&id=7', pid))
    assert source(server, pid) == {'kind': 'web', 'url': 'https://example.org/p?id=7'}
    assert ('web', 'https://example.org/p?token=SECRET&id=7', 1) in rows(server, pid)
