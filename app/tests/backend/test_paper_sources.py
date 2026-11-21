"""Paper sources (PD-LIB-001 来源记录, PD-RDR-002 发表信息与来源) on isolated data directories.

Covers: web upload records a local upload; the extension records the article page (`article_url`) when it knew one
(PD-EXT-001 来源记录) and nothing otherwise; the retired `source_url` field (the PDF's own address) is ignored; the same
file from several article pages keeps each page and a retried request adds nothing; invalid or missing URLs record
nothing; the detail route lists web URLs before the local upload; backup/restore carries the rows and deleting a paper
removes them. MCP imports are covered in test_mcp_tasks (no source recorded).
"""
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend.app import domain_error, local_only
from backend.shared.errors import DomainError
from backend.context import AppContext
from backend.integrations.extension import routes as extension
from backend.library import routes as library
from backend.library import service as library_service
from backend.reading import routes as reading
from backend.settings import routes as settings
from test_browser_extension import APP, EXT, ext, pair, pdf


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


def upload(client, raw, name='paper.pdf'):
    response = client.post('/api/import', files={'file': (name, raw, 'application/pdf')})
    assert response.status_code == 200, response.text
    return response.json()


def submit(client, secret, raw, request_id, article_url=None, extra=None):
    data = {'request_id': request_id} | ({'article_url': article_url} if article_url is not None else {}) | (extra or {})
    response = client.post('/api/extension/v1/imports', data=data, files={'file': ('p.pdf', raw, 'application/pdf')}, headers=ext(secret))
    assert response.status_code == 200, response.text
    return response.json()


def sources(client, pid):
    return client.get('/api/papers/' + pid).json()['sources']


def test_web_upload_records_local_once_and_extension_adds_web_urls_first(server):
    raw = pdf('Sources')
    pid = upload(server, raw)['paper']['id']
    assert sources(server, pid) == [{'kind': 'local', 'url': ''}]
    assert upload(server, raw, 'renamed.pdf')['status'] == 'existing'
    assert sources(server, pid) == [{'kind': 'local', 'url': ''}]
    secret = pair(server)['secret']
    result = submit(server, secret, raw, 'req-src-00001', 'https://example.org/article/1')
    assert result['status'] == 'existing' and result['paper']['id'] == pid
    submit(server, secret, raw, 'req-src-00002', 'http://mirror.example.net/abs/1?x=1')
    # A retry of the same request and a second import from the same page add nothing.
    submit(server, secret, raw, 'req-src-00002', 'http://mirror.example.net/abs/1?x=1')
    submit(server, secret, raw, 'req-src-00003', 'https://example.org/article/1')
    assert sources(server, pid) == [{'kind': 'web', 'url': 'https://example.org/article/1'},
                                    {'kind': 'web', 'url': 'http://mirror.example.net/abs/1?x=1'}, {'kind': 'local', 'url': ''}]


def test_a_pdf_without_a_known_article_page_has_an_unknown_source(server):
    """A directly opened or downloaded PDF sends no article_url; the retired source_url (the PDF address) is ignored."""
    secret = pair(server)['secret']
    result = submit(server, secret, pdf('Direct'), 'req-direct-01', extra={'source_url': 'https://example.org/direct.pdf'})
    assert result['status'] == 'imported' and sources(server, result['paper']['id']) == []
    with server.ctx.connect() as c:
        assert c.execute('SELECT COUNT(*) FROM paper_sources').fetchone()[0] == 0


def test_extension_new_paper_then_local_upload_keeps_the_web_source(server):
    raw = pdf('Web first')
    secret = pair(server)['secret']
    pid = submit(server, secret, raw, 'req-web-00001', 'https://example.org/abs/a')['paper']['id']
    assert sources(server, pid) == [{'kind': 'web', 'url': 'https://example.org/abs/a'}]
    upload(server, raw)
    assert sources(server, pid) == [{'kind': 'web', 'url': 'https://example.org/abs/a'}, {'kind': 'local', 'url': ''}]


@pytest.mark.parametrize('url', [None, '', 'javascript:alert(1)', 'file:///etc/passwd', 'ftp://example.org/a.pdf',
                                 'https://', 'https://example.org/a b.pdf', 'https://example.org/' + 'a' * 2040])
def test_extension_without_a_usable_url_records_nothing_and_still_imports(server, url):
    secret = pair(server)['secret']
    result = submit(server, secret, pdf('No url'), 'req-none-0001', url)
    assert result['status'] == 'imported' and sources(server, result['paper']['id']) == []


def test_url_rule_and_add_are_strict():
    assert library_service.web_url(' https://example.org/a.pdf ') == 'https://example.org/a.pdf'
    assert library_service.web_url('https://example.org/' + 'a' * 2028) and not library_service.web_url('https://example.org/' + 'a' * 2029)
    assert library_service.web_url(None) == '' and library_service.web_url('HTTPS://EXAMPLE.ORG/x') == 'HTTPS://EXAMPLE.ORG/x'
    with pytest.raises(ValueError):
        library_service.add_source(None, 'p', 'web', 'javascript:x')
    with pytest.raises(ValueError):
        library_service.add_source(None, 'p', 'upload', '')


def test_backup_restore_carries_sources_and_delete_cascades(server, tmp_path):
    raw = pdf('Restore')
    pid = upload(server, raw)['paper']['id']
    secret = pair(server)['secret']
    submit(server, secret, raw, 'req-rest-0001', 'https://example.org/article/r')
    expected = sources(server, pid)
    backup = server.get('/api/backup')
    assert backup.status_code == 200
    with make_client(tmp_path / 'restored') as other:
        response = other.post('/api/restore', files={'file': ('backup.zip', backup.content, 'application/zip')})
        assert response.status_code == 200 and response.json()['imported'] == 1
        assert sources(other, pid) == expected
        assert other.post('/api/restore', files={'file': ('backup.zip', backup.content, 'application/zip')}).json()['imported'] == 0
        assert sources(other, pid) == expected
    assert server.delete('/api/papers/' + pid).status_code == 200
    with server.ctx.connect() as c:
        assert c.execute('SELECT COUNT(*) FROM paper_sources').fetchone()[0] == 0


def test_existing_libraries_gain_the_table_without_guessing_sources(tmp_path):
    data = tmp_path / 'data'
    with make_client(data) as client:
        pid = upload(client, pdf('Old'))['paper']['id']
        with client.ctx.connect() as c:
            c.execute('DROP TABLE paper_sources')
    with make_client(data) as client:  # restart: the table is created again, the old paper stays unknown
        assert sources(client, pid) == []
