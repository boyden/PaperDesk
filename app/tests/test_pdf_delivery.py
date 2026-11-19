"""PDF.js receives the unchanged local source PDF with HTTP byte-range support."""
import hashlib

from api_contract_helpers import create_note
from test_workflows import client
from test_reader_details import paper, clean_added_records
from backend.app import ctx


def test_pdf_endpoint_delivers_exact_source_bytes_and_content_type(paper):
    source = (ctx.files / paper['filename']).read_bytes()
    response = client.get('/api/papers/' + paper['id'] + '/pdf')
    assert response.status_code == 200
    assert response.headers['content-type'] == 'application/pdf'
    assert response.headers['accept-ranges'] == 'bytes'
    assert int(response.headers['content-length']) == len(source)
    assert response.content == source
    assert hashlib.sha256(response.content).hexdigest() == paper['sha256']


def test_pdf_ranges_reconstruct_identical_source_including_last_bytes(paper):
    source = (ctx.files / paper['filename']).read_bytes()
    endpoint = '/api/papers/' + paper['id'] + '/pdf'
    split = len(source) // 2
    first = client.get(endpoint, headers={'Range': 'bytes=0-' + str(split - 1)})
    rest = client.get(endpoint, headers={'Range': 'bytes=' + str(split) + '-'})
    for response, start, end in [(first, 0, split - 1), (rest, split, len(source) - 1)]:
        assert response.status_code == 206
        assert response.headers['content-type'] == 'application/pdf'
        assert response.headers['content-range'] == f'bytes {start}-{end}/{len(source)}'
        assert int(response.headers['content-length']) == end - start + 1
    assert first.content + rest.content == source
    suffix = client.get(endpoint, headers={'Range': 'bytes=-128'})
    assert suffix.status_code == 206 and suffix.content == source[-128:]
    assert suffix.headers['content-range'] == f'bytes {len(source) - 128}-{len(source) - 1}/{len(source)}'


def test_invalid_or_stale_range_does_not_return_corrupt_partial_pdf(paper):
    source = (ctx.files / paper['filename']).read_bytes()
    endpoint = '/api/papers/' + paper['id'] + '/pdf'
    response = client.get(endpoint, headers={'Range': f'bytes={len(source) + 10}-'})
    assert response.status_code == 416
    assert response.headers['content-range'] == '*/' + str(len(source))
    full = client.get(endpoint)
    matching = client.get(endpoint, headers={'Range': 'bytes=0-63', 'If-Range': full.headers['etag']})
    assert matching.status_code == 206 and matching.content == source[:64]
    stale = client.get(endpoint, headers={'Range': 'bytes=0-63', 'If-Range': '"stale-source-version"'})
    assert stale.status_code == 200 and stale.content == source


def test_annotations_and_export_do_not_rewrite_pdfjs_source(paper):
    endpoint = '/api/papers/' + paper['id'] + '/pdf'
    before = client.get(endpoint)
    added = create_note(client, {'paper_id': paper['id'], 'page': 1, 'kind': 'highlight',
                                          'quote': 'Reader details', 'rects': [[.08, .07, .3, .03]]})
    assert added.status_code == 200
    annotated = client.get('/api/papers/' + paper['id'] + '/export/pdf')
    assert annotated.status_code == 200 and annotated.content != before.content
    after = client.get(endpoint)
    assert after.content == before.content
    assert after.headers['etag'] == before.headers['etag']
