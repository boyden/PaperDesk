"""Citation endpoints preserve native records, fail honestly, and reuse portable results."""
import hashlib
import io
import json
import sqlite3
import socket
import subprocess
import zipfile
from pathlib import Path
from unittest.mock import patch

import httpx
import pytest
from bibtexparser.bparser import BibTexParser
from fastapi.testclient import TestClient

from backend.app import create_app
from backend.context import AppContext
from backend.library import citations
from backend.library import service
from backend.shared.errors import Unprocessable, UpstreamFailed, UpstreamTimeout
from backend.settings import portable
from api_contract_helpers import update_paper, restore_backup

APP = Path(__file__).resolve().parents[2]
ROOT = APP.parent
BIB = r'''@inproceedings{NativeKey, title={中文 {Nested, braces} and \{literal\} \& text},
 author={Smith, Ada and Chen, Wei and Last, Complete}, doi={10.1000/native},
 booktitle={Proceedings, Volume A}, x_custom={keep {everything, including commas}}, year={2026}}'''
RIS = 'TY  - CPAPER\nTI  - 中文 {braces} & complete\nAU  - Ada Smith\nAU  - Wei Chen\nDO  - 10.1000/native\nXX  - retained custom field\nER  - \n'


@pytest.mark.parametrize('old_cache', [False, True])
def test_publisher_markup_and_existing_cache_share_clean_export_without_losing_raw(library, monkeypatch, old_cache):
    ctx, client, paper = library
    title = r'中文 {Nested} \{literal\} \& <scp>CLDN18</scp> &amp; <i>cells</i> H<sub>2</sub>O x<sup>2</sup>'
    raw = BIB.replace('中文 {Nested, braces} and \\{literal\\} \\& text', title)
    calls = []
    monkeypatch.setattr(citations, 'fetch', lambda *args: (calls.append(args) or raw, 'https://doi.org/10.1000/native'))
    if old_cache:
        with ctx.connect() as c:
            c.execute('INSERT INTO paper_citations VALUES(?,?,?,?,?,?,?)', (paper['id'], 'bib', paper['doi'], paper.get('sha256') or '', raw, 'https://doi.org/10.1000/native', 1))
    before = ctx.paper(paper['id'])
    response = client.get('/api/papers/'+paper['id']+'/citation?style=bib')
    assert response.status_code == 200, response.text
    shown = response.json()['text']
    entry = entries(shown)[0]
    assert entry['ENTRYTYPE'] == 'inproceedings'
    assert entry['author'] == entries(raw)[0]['author'] and entry['x_custom'] == entries(raw)[0]['x_custom']
    assert r'\textsc{CLDN18}' in entry['title'] and r'\emph{cells}' in entry['title']
    assert r'\textsubscript{2}' in entry['title'] and r'\textsuperscript{2}' in entry['title']
    assert r'\{literal\}' in entry['title'] and r'\&' in entry['title']
    assert '<scp>' not in shown and '<i>' not in shown
    assert client.get('/api/papers/'+paper['id']+'/export/bib').text == shown
    assert service.papers_bibtex(ctx, [paper['id']]).data().decode() == shown
    parsed = subprocess.run(['pandoc', '-f', 'biblatex', '-t', 'csljson'], input=shown, text=True, capture_output=True, check=True)
    record = json.loads(parsed.stdout)[0]
    assert record['type'] == 'paper-conference' and len(record['author']) == 3
    assert 'CLDN18' in record['title'] and '中文' in record['title']
    with ctx.connect() as c:
        assert c.execute('SELECT content FROM paper_citations').fetchone()[0] == raw
    assert ctx.paper(paper['id']) == before
    assert len(calls) == (0 if old_cache else 1)


def test_mathml_conversion_and_ris_plain_semantics():
    math = '<math><msup><mi>x</mi><mn>2</mn></msup></math>'
    title = 'A\n    <scp>CLDN18</scp> '+math+' &amp; H<sub>2</sub>O'
    bib = citations.format_bib(BIB.replace('中文 {Nested, braces} and \\{literal\\} \\& text', title))
    assert r'\(x^{2}\)' in entries(bib)[0]['title']
    ris = citations.format_ris(RIS.replace('中文 {braces} & complete', title))
    assert 'TI  - A CLDN18 x² & H₂O\n' in ris and ris.count('AU  -') == 2
    assert 'XX  - retained custom field' in ris


def latex_ast(text):
    parsed = subprocess.run(['pandoc', '--sandbox', '-f', 'latex', '-t', 'json'],
                            input=text, text=True, capture_output=True, check=True)
    return json.loads(parsed.stdout)


def ast_nodes(value, kind):
    if isinstance(value, dict):
        return ([value] if value.get('t') == kind else []) + [node for child in value.values() for node in ast_nodes(child, kind)]
    return [node for child in value for node in ast_nodes(child, kind)] if isinstance(value, list) else []


@pytest.mark.parametrize('old_cache', [False, True])
@pytest.mark.parametrize('title', [
    r'$x^2$ &amp; y',  # QA-20261126-001/A11 minimal reproduction.
    r'Mass \(E=mc^2\) and <scp>DNA</scp>',
    r'Ratio $\frac{x_1^2}{y}$ &amp; charge',
    r'Energy $$E=mc^2$$ and <scp>DNA</scp>',
    r'Energy \[E=mc^2\] and <scp>DNA</scp>',
])
def test_a11_mixed_markup_keeps_native_math_ast_across_cache_and_all_bibtex_exits(library, monkeypatch, title, old_cache):
    ctx, client, paper = library
    raw = BIB.replace('中文 {Nested, braces} and \\{literal\\} \\& text', title).replace(
        'year={2026}', 'year={2026}, url={https://example.invalid/A?x=1&y=2}, x_literal={A<B and C>D}')
    calls = []
    monkeypatch.setattr(citations, 'fetch', lambda *args: (calls.append(args) or raw, 'https://example.invalid/qa-provider'))
    if old_cache:
        with ctx.connect() as c:
            c.execute('INSERT INTO paper_citations VALUES(?,?,?,?,?,?,?)', (paper['id'], 'bib', paper['doi'], paper.get('sha256') or '', raw, 'https://example.invalid/qa-provider', 1))
    before = ctx.paper(paper['id'])
    fresh = client.get('/api/papers/'+paper['id']+'/citation?style=bib')
    assert fresh.status_code == 200, fresh.text
    cached = client.get('/api/papers/'+paper['id']+'/citation?style=bib')
    assert cached.json() == fresh.json()
    shown = fresh.json()['text']
    assert client.get('/api/papers/'+paper['id']+'/export/bib').text == shown
    assert service.papers_bibtex(ctx, [paper['id']]).data().decode() == shown
    original, actual = entries(raw)[0], entries(shown)[0]
    assert {k:v for k,v in actual.items() if k!='title'} == {k:v for k,v in original.items() if k!='title'}
    source_math = [node['c'] for node in ast_nodes(latex_ast(original['title']), 'Math')]
    assert source_math, 'the native source must independently parse as math'
    assert [node['c'] for node in ast_nodes(latex_ast(actual['title']), 'Math')] == source_math
    assert actual['x_literal'] == 'A<B and C>D' and actual['url'] == original['url']
    assert len(calls) == (0 if old_cache else 1)
    assert ctx.paper(paper['id']) == before
    with ctx.connect() as c:
        assert c.execute('SELECT content,source_url FROM paper_citations').fetchone()[:] == (raw,'https://example.invalid/qa-provider')


def test_mixed_markup_preserves_tex_escapes_and_comment_semantics_in_independent_ast():
    title = 'Before \\% visible % hidden <scp>comment</scp>\nAfter \\emph{important_word} \\{literal\\} &amp; <scp>DNA</scp>'
    raw = BIB.replace('中文 {Nested, braces} and \\{literal\\} \\& text', title)
    cleaned = entries(citations.format_bib(raw))[0]['title']
    assert '% hidden <scp>comment</scp>\n' in cleaned and r'\% visible' in cleaned
    ast = latex_ast(cleaned)
    words = ' '.join(node['c'] for node in ast_nodes(ast, 'Str'))
    assert 'hidden' not in words and 'comment' not in words
    assert '{literal}' in words and 'visible' in words and 'DNA' in words
    assert ast_nodes(ast,'Emph') == [{'t':'Emph','c':[{'t':'Str','c':'important_word'}]}]


@pytest.mark.parametrize('old_cache', [False, True])
def test_ris_native_math_with_entity_has_plain_semantics_and_retains_raw(library, monkeypatch, old_cache):
    ctx, client, paper = library
    raw = RIS.replace('中文 {braces} & complete', '$x^2$ &amp; y')
    monkeypatch.setattr(citations, 'fetch', lambda *_: (raw,'https://example.invalid/qa-provider'))
    if old_cache:
        with ctx.connect() as c:
            c.execute('INSERT INTO paper_citations VALUES(?,?,?,?,?,?,?)', (paper['id'], 'ris', paper['doi'], paper.get('sha256') or '', raw, 'https://example.invalid/qa-provider', 1))
    first = client.get('/api/papers/'+paper['id']+'/citation?style=ris')
    assert first.status_code == 200, first.text
    assert client.get('/api/papers/'+paper['id']+'/citation?style=ris').text == first.text
    fields = citations._ris_fields(first.text)
    assert fields['TI'] == ['x² & y'] and fields['AU'] == ['Ada Smith','Wei Chen']
    assert fields['XX'] == ['retained custom field']
    parsed = subprocess.run(['pandoc','--sandbox','-f','ris','-t','csljson'],input=first.text,text=True,capture_output=True,check=True)
    assert json.loads(parsed.stdout)[0]['title'] == 'x² & y'
    with ctx.connect() as c:
        assert c.execute('SELECT content FROM paper_citations').fetchone()[0] == raw


@pytest.mark.parametrize('markup', ['<img src="https://example.invalid/a">', '<unsupported>text</unsupported>'])
def test_unsupported_conversion_retains_native_response_and_never_fakes_success(library, monkeypatch, markup):
    ctx, client, paper = library
    raw = BIB.replace('Proceedings, Volume A', markup)
    monkeypatch.setattr(citations, 'fetch', lambda *_: (raw, 'https://doi.org/10.1000/native'))
    response = client.get('/api/papers/'+paper['id']+'/citation?style=bib')
    assert response.status_code == 422 and '原始响应已保留' in response.json()['detail']
    with ctx.connect() as c:
        assert c.execute('SELECT content FROM paper_citations').fetchone()[0] == raw


def test_converter_unavailable_is_explicit_and_keeps_raw(library, monkeypatch):
    ctx, client, paper = library
    raw = BIB.replace('Proceedings, Volume A', '<i>Proceedings</i>')
    monkeypatch.setattr(citations, 'fetch', lambda *_: (raw, 'https://doi.org/10.1000/native'))
    monkeypatch.setattr(citations.shutil, 'which', lambda _: None)
    response = client.get('/api/papers/'+paper['id']+'/citation?style=bib')
    assert response.status_code == 422 and 'Pandoc' in response.json()['detail']
    with ctx.connect() as c:
        assert c.execute('SELECT content FROM paper_citations').fetchone()[0] == raw


@pytest.mark.parametrize('old_cache', [False, True])
def test_inline_literal_spacing_and_custom_fields_survive_every_bibtex_exit(library, monkeypatch, old_cache):
    ctx, client, paper = library
    title = '中文 title\n    with  deliberate spacing'
    literal = r'Keep \verb|a  b|, \Verb*+c  d+ and \{braces\}'
    custom = '  opaque  value\n    keeps its indentation  '
    raw = BIB.replace('中文 {Nested, braces} and \\{literal\\} \\& text', title).replace(
        'keep {everything, including commas}', custom).replace('year={2026}', 'note={'+literal+'}, year={2026}')
    calls = []
    monkeypatch.setattr(citations, 'fetch', lambda *args: (calls.append(args) or raw, 'https://doi.org/10.1000/native'))
    if old_cache:
        with ctx.connect() as c:
            c.execute('INSERT INTO paper_citations VALUES(?,?,?,?,?,?,?)', (paper['id'], 'bib', paper['doi'], paper.get('sha256') or '', raw, 'https://doi.org/10.1000/native', 1))
    before = ctx.paper(paper['id'])
    shown = client.get('/api/papers/'+paper['id']+'/citation?style=bib')
    assert shown.status_code == 200, shown.text
    entry = entries(shown.json()['text'])[0]
    source = entries(raw)[0]
    assert entry['title'] == '中文 title with  deliberate spacing'
    assert entry['note'] == source['note'] == literal
    assert entry['x_custom'] == source['x_custom']
    assert 'opaque  value' in entry['x_custom'] and entry['x_custom'].endswith('indentation  ')
    assert entry['author'] == source['author'] and entry['ENTRYTYPE'] == source['ENTRYTYPE']
    assert set(entry) == set(source)
    assert client.get('/api/papers/'+paper['id']+'/export/bib').text == shown.json()['text']
    assert service.papers_bibtex(ctx, [paper['id']]).data().decode() == shown.json()['text']
    assert ctx.paper(paper['id']) == before
    with ctx.connect() as c:
        assert c.execute('SELECT content FROM paper_citations').fetchone()[0] == raw
    assert len(calls) == (0 if old_cache else 1)


def test_ris_prose_wrap_is_cleaned_but_literal_spacing_and_custom_continuations_survive():
    raw = RIS.replace('中文 {braces} & complete', '中文  title\n    continues with  spacing').replace(
        'XX  - retained custom field', 'XX  - opaque  value\n    kept continuation')
    result = citations.format_ris(raw)
    fields = citations._ris_fields(result)
    assert fields['TI'] == ['中文  title continues with  spacing']
    assert fields['XX'] == ['opaque  value\n    kept continuation']
    assert fields['AU'] == ['Ada Smith', 'Wei Chen'] and fields['TY'] == ['CPAPER']


def test_publisher_markup_cleanup_keeps_tex_literal_bodies_and_comment_newlines():
    literal = r'\verb|a  <scp>b</scp>  c|'
    title = '<scp>CLDN18</scp> '+literal+' &amp; text'
    raw = BIB.replace('中文 {Nested, braces} and \\{literal\\} \\& text', title)
    cleaned = entries(citations.format_bib(raw))[0]['title']
    assert r'\textsc{CLDN18}' in cleaned and r'\&' in cleaned
    assert literal in cleaned
    comment = 'Before % TeX comment\nAfter  literal spacing'
    raw = BIB.replace('中文 {Nested, braces} and \\{literal\\} \\& text', comment)
    assert entries(citations.format_bib(raw))[0]['title'] == entries(raw)[0]['title']


@pytest.mark.parametrize('old_cache', [False, True])
def test_multiline_tex_literal_block_is_explicitly_unsupported_without_losing_raw(library, monkeypatch, old_cache):
    ctx, client, paper = library
    block = '\\begin{verbatim}\na  b\n  <scp>literal</scp>\n\\end{verbatim}'
    raw = BIB.replace('中文 {Nested, braces} and \\{literal\\} \\& text', block)
    monkeypatch.setattr(citations, 'fetch', lambda *_: (raw, 'https://doi.org/10.1000/native'))
    if old_cache:
        with ctx.connect() as c:
            c.execute('INSERT INTO paper_citations VALUES(?,?,?,?,?,?,?)', (paper['id'], 'bib', paper['doi'], paper.get('sha256') or '', raw, 'https://doi.org/10.1000/native', 1))
    before = ctx.paper(paper['id'])
    response = client.get('/api/papers/'+paper['id']+'/citation?style=bib')
    assert response.status_code == 422 and 'TeX 字面块' in response.json()['detail']
    assert ctx.paper(paper['id']) == before
    with ctx.connect() as c:
        assert c.execute('SELECT content FROM paper_citations').fetchone()[0] == raw


def test_opaque_field_keeps_existing_multiline_tex_literal_guard(library, monkeypatch):
    ctx, client, paper = library
    block = '\\begin{verbatim}\na  b\n  literal indentation\n\\end{verbatim}'
    raw = BIB.replace('keep {everything, including commas}', block)
    monkeypatch.setattr(citations, 'fetch', lambda *_: (raw,'https://example.invalid/qa-provider'))
    response = client.get('/api/papers/'+paper['id']+'/citation?style=bib')
    assert response.status_code == 422 and 'TeX 字面块' in response.json()['detail']
    with ctx.connect() as c:
        assert c.execute('SELECT content FROM paper_citations').fetchone()[0] == raw


@pytest.fixture
def library(tmp_path):
    ctx = AppContext(APP, tmp_path/'data')
    ctx.initialize()
    client = TestClient(create_app(ctx))
    paper = client.post('/api/metadata', json={'title': 'Native test', 'doi': '10.1000/native'}).json()['paper']
    yield ctx, client, paper
    client.close()


def entries(text):
    parser = BibTexParser(common_strings=True, interpolate_strings=False)
    parser.ignore_nonstandard_types = False
    parser.homogenise_fields = False
    return parser.parse(text).entries


def test_inline_file_and_batch_share_native_type_all_fields_and_cache(library, monkeypatch):
    ctx, client, paper = library
    calls = []
    def fetch(doi, style):
        calls.append((doi, style))
        return (BIB if style == 'bib' else RIS), 'https://doi.org/'+doi
    monkeypatch.setattr(citations, 'fetch', fetch)
    before = ctx.paper(paper['id'])
    response = client.get('/api/papers/'+paper['id']+'/citation?style=bib')
    assert response.status_code == 200, response.text
    shown = response.json()['text']
    assert entries(shown) == entries(BIB)
    assert '\n  title = ' in shown and entries(shown)[0]['ENTRYTYPE'] == 'inproceedings'
    assert 'Last, Complete' in shown and 'x_custom' in shown
    assert client.get('/api/papers/'+paper['id']+'/export/bib').text == shown
    assert client.get('/api/export/bibtex?ids='+paper['id']).text == shown
    assert service.papers_bibtex(ctx, [paper['id']]).data().decode() == shown
    ris = client.get('/api/papers/'+paper['id']+'/citation?style=ris')
    assert ris.status_code == 200 and ris.text == RIS
    assert 'XX  - retained custom field' in ris.text and ris.text.count('AU  -') == 2
    assert calls == [('10.1000/native', 'bib'), ('10.1000/native', 'ris')]
    assert ctx.paper(paper['id']) == before


def test_missing_doi_has_explicit_failure_without_network_or_fake_types(library, monkeypatch):
    ctx, client, paper = library
    assert update_paper(client, '/api/papers/'+paper['id'], {'doi': ''}).status_code == 200
    monkeypatch.setattr(citations, 'fetch', lambda *_: pytest.fail('missing DOI must not search'))
    for endpoint in ('citation?style=bib', 'citation?style=ris', 'export/bib'):
        response = client.get('/api/papers/'+paper['id']+'/'+endpoint)
        assert response.status_code == 422 and '未取得可靠引用' in response.json()['detail']
    assert client.get('/api/papers/'+paper['id']+'/citation').json()['format'].startswith('简式')


@pytest.mark.parametrize('bad', [
    '<html>unavailable</html>', BIB.replace('10.1000/native', '10.1000/another'),
    BIB.replace('@inproceedings', '@unknown'), BIB[:-2], BIB+'\n'+BIB,
])
def test_invalid_native_result_never_cached_or_substituted(library, monkeypatch, bad):
    ctx, client, paper = library
    monkeypatch.setattr(citations, 'fetch', lambda *_: (bad, 'https://doi.org/10.1000/native'))
    response = client.get('/api/papers/'+paper['id']+'/citation?style=bib')
    assert response.status_code == 422, response.text
    with ctx.connect() as c:
        assert c.execute('SELECT COUNT(*) FROM paper_citations').fetchone()[0] == 0


def test_failure_retry_and_identity_changes(library, monkeypatch):
    ctx, client, paper = library
    with patch.object(citations, 'fetch', side_effect=[UpstreamTimeout('超时'), (BIB, 'https://doi.org/10.1000/native')]) as fetch:
        assert client.get('/api/papers/'+paper['id']+'/citation?style=bib').status_code == 504
        assert client.get('/api/papers/'+paper['id']+'/citation?style=bib').status_code == 200
        assert fetch.call_count == 2
    assert update_paper(client, '/api/papers/'+paper['id'], {'doi':'10.1000/changed'}).status_code == 200
    with patch.object(citations, 'fetch', return_value=(BIB, 'https://doi.org/10.1000/native')) as fetch:
        assert client.get('/api/papers/'+paper['id']+'/citation?style=bib').status_code == 422
        fetch.assert_called_once_with('10.1000/changed', 'bib')
    assert update_paper(client, '/api/papers/'+paper['id'], {'doi':'10.1000/native'}).status_code == 200
    with ctx.connect() as c:
        c.execute('UPDATE papers SET sha256=? WHERE id=?', ('new-pdf', paper['id']))
    with patch.object(citations, 'fetch', return_value=(BIB, 'https://doi.org/10.1000/native')) as fetch:
        assert client.get('/api/papers/'+paper['id']+'/citation?style=bib').status_code == 200
        fetch.assert_called_once()


def test_changed_while_fetching_never_binds_result_to_new_identity(library, monkeypatch):
    ctx, client, paper = library
    def fetch(*_):
        with ctx.connect() as c:
            c.execute('UPDATE papers SET doi=? WHERE id=?', ('10.1000/changed', paper['id']))
        return BIB, 'https://doi.org/10.1000/native'
    monkeypatch.setattr(citations, 'fetch', fetch)
    assert client.get('/api/papers/'+paper['id']+'/citation?style=bib').status_code == 409
    with ctx.connect() as c:
        assert c.execute('SELECT COUNT(*) FROM paper_citations').fetchone()[0] == 0


def test_portable_backup_restore_reuses_native_citation(library, tmp_path, monkeypatch):
    ctx, client, paper = library
    monkeypatch.setattr(citations, 'fetch', lambda *_: (BIB, 'https://doi.org/10.1000/native'))
    shown = client.get('/api/papers/'+paper['id']+'/citation?style=bib').json()['text']
    backup = client.get('/api/backup')
    assert backup.status_code == 200
    with zipfile.ZipFile(io.BytesIO(backup.content)) as z:
        dbfile = tmp_path/'portable.sqlite3'
        dbfile.write_bytes(z.read('library.sqlite3'))
    target = AppContext(APP, tmp_path/'restored')
    target.initialize()
    with sqlite3.connect(dbfile) as src:
        assert src.execute('SELECT content FROM paper_citations').fetchone()[0] == BIB  # Preserve native bytes, render on read.
    restored_client = TestClient(create_app(target))
    result = restore_backup(restored_client, backup.content)
    assert result.status_code == 200, result.text
    with target.connect() as c:
        assert c.execute('SELECT COUNT(*) FROM paper_citations').fetchone()[0] == 1
    monkeypatch.setattr(citations, 'fetch', lambda *_: pytest.fail('restored native citation must be reused'))
    assert restored_client.get('/api/papers/'+paper['id']+'/citation?style=bib').json()['text'] == shown
    restored_client.close()


def test_batch_missing_result_is_not_silently_skipped_and_keys_stay_unique(library, monkeypatch):
    ctx, client, paper = library
    second = client.post('/api/metadata', json={'title':'Second', 'doi':'10.1000/second'}).json()['paper']
    monkeypatch.setattr(citations, 'fetch', lambda doi, _: (BIB.replace('10.1000/native', doi), 'https://doi.org/'+doi))
    response = client.get('/api/export/bibtex?ids='+paper['id']+','+second['id'])
    assert response.status_code == 200
    result = entries(response.text)
    assert len(result) == 2 and len({r['ID'] for r in result}) == 2
    assert all(r['ENTRYTYPE'] == 'inproceedings' for r in result)
    assert client.get('/api/export/bibtex?ids='+paper['id']+','+second['id']).text == response.text
    assert update_paper(client, '/api/papers/'+second['id'], {'doi':''}).status_code == 200
    assert client.get('/api/export/bibtex?ids='+paper['id']+','+second['id']).status_code == 422


def test_http_content_negotiation_redirect_and_utf8(monkeypatch):
    requests = []
    def handle(request):
        requests.append(request)
        if request.url.host == 'doi.org':
            return httpx.Response(302, headers={'location':'https://api.crossref.org/native'})
        return httpx.Response(200, text=RIS, headers={'content-type':citations.MIME['ris']})
    original = httpx.Client
    monkeypatch.setattr(citations, '_public_https_url', lambda url: url)
    monkeypatch.setattr(httpx, 'Client', lambda **kwargs: original(transport=httpx.MockTransport(handle), **kwargs))
    text, source = citations.fetch('10.1000/native', 'ris')
    assert text == RIS and source == 'https://api.crossref.org/native'
    assert all(r.headers['accept'] == citations.MIME['ris'] for r in requests)
    assert all('cookie' not in r.headers and 'authorization' not in r.headers for r in requests)
    assert str(requests[0].url) == 'https://doi.org/10.1000/native'


@pytest.mark.parametrize('url', ['http://doi.org/x', 'https://user:secret@doi.org/x', 'https://doi.org:8443/x', 'https://127.0.0.1/x', 'https://[::1]/x'])
def test_redirect_security_rejects_nonpublic_or_credentials(monkeypatch, url):
    monkeypatch.setattr(socket, 'getaddrinfo', lambda *_args, **_kw: [(socket.AF_INET, socket.SOCK_STREAM, 6, '', ('127.0.0.1',443))])
    with pytest.raises(UpstreamFailed):
        citations._public_https_url(url)


@pytest.mark.parametrize('status,content', [(429,'rate limited'), (200,'<html>error</html>')])
def test_http_error_or_html_is_explicit_failure(monkeypatch, status, content):
    original = httpx.Client
    monkeypatch.setattr(citations, '_public_https_url', lambda url: url)
    monkeypatch.setattr(httpx, 'Client', lambda **kwargs: original(transport=httpx.MockTransport(lambda _: httpx.Response(status,text=content)), **kwargs))
    with pytest.raises((UpstreamFailed, Unprocessable)):
        citations.fetch('10.1000/native', 'bib')


@pytest.mark.parametrize('style', ['bib', 'ris'])
@pytest.mark.parametrize('local_version,api_version,expected', [('1','2',422), ('2','2',200), ('1',None,200), (None,'2',200)])
def test_only_explicit_arxiv_versions_conflict(library, monkeypatch, style, local_version, api_version, expected):
    ctx, client, paper = library
    doi = '10.48550/arXiv.2001.07685'
    assert update_paper(client, '/api/papers/'+paper['id'], {'doi':doi}).status_code == 200
    page = 'arXiv:2001.07685v'+local_version+' [cs.LG]\nLocal title' if local_version else 'Local title without a version'
    with ctx.connect() as c:
        c.execute('INSERT INTO page_text(paper_id,page,text) VALUES(?,?,?)', (paper['id'],1,page))
    eprint = '2001.07685'+('v'+api_version if api_version else '')
    native = ('@misc{Source, title={Native}, doi={'+doi+'}, eprint={'+eprint+'}}' if style == 'bib'
              else 'TY  - ELEC\nTI  - Native\nDO  - '+doi+'\nUR  - https://arxiv.org/abs/'+eprint+'\nER  - \n')
    monkeypatch.setattr(citations, 'fetch', lambda *_: (native, 'https://doi.org/'+doi))
    endpoint = '/api/papers/'+paper['id']+'/citation?style='+style
    response = client.get(endpoint)
    assert response.status_code == expected, response.text
    if expected == 422:
        assert '版本与当前 PDF 不一致' in response.json()['detail']
        with ctx.connect() as c:
            assert c.execute('SELECT COUNT(*) FROM paper_citations').fetchone()[0] == 0
    else:
        # Reuse checks the same first-page fact, without fetching again.
        monkeypatch.setattr(citations, 'fetch', lambda *_: pytest.fail('must reuse cached citation'))
        assert client.get(endpoint).status_code == 200
        if api_version:
            with ctx.connect() as c:
                c.execute('UPDATE page_text SET text=? WHERE paper_id=? AND page=1', ('arXiv:2001.07685v9',paper['id']))
            assert client.get(endpoint).status_code == 422
