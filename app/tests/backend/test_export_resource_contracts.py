"""Actual export bytes and independent citation parsing, using synthetic libraries only."""
import base64
import hashlib
import io
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import zipfile
from unittest.mock import patch

import pymupdf as fitz
import pytest

from api_contract_helpers import create_note, update_paper
from backend.library import citations
from backend.notes.exports import markdown_resources, notes_document
from backend.shared.errors import Unprocessable
from test_core_api import client, ctx
from test_reader_details import paper, clean_added_records


def png_bytes():
    image = fitz.Pixmap(fitz.csRGB, fitz.IRect(0, 0, 3, 2), 0)
    image.clear_with(255)
    return image.tobytes('png')


def data_uri(data):
    return 'data:image/png;base64,' + base64.b64encode(data).decode()


def evidence(name, data):
    root = os.environ.get('PAPERDESK_EXPORT_EVIDENCE')
    if root:
        path = Path(root)
        path.mkdir(parents=True, exist_ok=True)
        (path/name).write_bytes(data)


def test_markdown_zip_is_offline_deduplicated_and_preserves_source(paper):
    image = png_bytes()
    uri = data_uri(image)
    formula = r'$\alpha_{x} + \frac{1}{2}$'
    content = '**完整正文** '+formula+'\n\n![inline]('+uri+')\n\n> ![reference][photo]\n\n[photo]: '+uri+' "caption"\n\n```md\n![literal](../../secret.png)\n```\n'
    created = create_note(client, {'paper_id':paper['id'], 'kind':'summary', 'content':content, 'tags':['证据']})
    assert created.status_code == 200, created.text
    before = client.get('/api/notes', params={'paper_id':paper['id']}).json()
    response = client.get(f"/api/papers/{paper['id']}/export/md")
    assert response.status_code == 200, response.text[:300]
    assert response.headers['content-type'] == 'application/zip'
    assert 'reading-notes.zip' in response.headers['content-disposition']
    filename = 'images/'+hashlib.sha256(image).hexdigest()+'.png'
    with zipfile.ZipFile(io.BytesIO(response.content)) as bundle:
        assert bundle.testzip() is None
        assert set(bundle.namelist()) == {'notes.md', filename}
        assert bundle.read(filename) == image
        text = bundle.read('notes.md').decode()
        assert text.count(']('+filename) == 2 and '[photo]: '+filename in text
        assert formula in text and '**完整正文**' in text and '标签：证据' in text
        assert '```md\n![literal](../../secret.png)\n```' in text
        assert 'data:image' not in text
    assert client.get('/api/notes', params={'paper_id':paper['id']}).json() == before
    export = notes_document(ctx, ctx.paper(paper['id']), 'md')
    assert export.data() == response.content
    assert export.details['complete'] and export.details['image_count'] == 1
    assert export.details['packaging'] == 'zip' and export.details['entrypoint'] == 'notes.md'
    html = client.get(f"/api/papers/{paper['id']}/export/html")
    assert html.status_code == 200 and '<math' in html.text and uri in html.text
    assert "img-src data:" in html.text and '<script>' not in html.text
    evidence('reading-notes.zip', response.content)
    evidence('reading-notes.html', html.content)


@pytest.mark.parametrize('src', ['../../secret.png', '/etc/passwd', 'file:///etc/passwd', 'https://example.invalid/image.png',
                                  'data:image/svg+xml;base64,PHN2Zy8+', 'data:image/png;base64,aGVsbG8=',
                                  'data:image/png;base64,iVBORw0KGgo='])
def test_bad_or_nonlocal_resource_is_never_fetched_or_reported_complete(src, paper):
    with pytest.raises(Unprocessable):
        markdown_resources('![image]('+src+')')
    # Invalid historical note content is possible even if current editing rejects it.
    created = create_note(client, {'paper_id':paper['id'], 'kind':'summary', 'content':'![image]('+src+')'})
    assert created.status_code == 200
    response = client.get(f"/api/papers/{paper['id']}/export/md")
    assert response.status_code == 422 and response.headers['content-type'] == 'application/json'
    assert not notes_document(ctx, ctx.paper(paper['id']), 'html').details['complete']


def test_markdown_parser_respects_tables_code_math_and_escaped_image_alt():
    uri = data_uri(png_bytes())
    source = 'Before ![a \\] b]('+uri+') after\n\n| image | value |\n| --- | --- |\n| ![same]('+uri+') | 1 |\n\n$![math](not-a-file)$ and `![code](not-a-file)`'
    text, images = markdown_resources(source)
    assert len(images) == 1 and text.count('](images/') == 2
    assert '$![math](not-a-file)$' in text and '`![code](not-a-file)`' in text
    assert '![a \\] b]' in text


def test_screenshot_bytes_are_packed_once_and_old_pdf_is_explicitly_incomplete(paper):
    created = create_note(client, {'paper_id':paper['id'], 'kind':'screenshot', 'page':1,
                                   'rects':[[.1,.1,.2,.2]], 'content':'截图解释'})
    assert created.status_code == 200
    response = client.get(f"/api/papers/{paper['id']}/export/md")
    with zipfile.ZipFile(io.BytesIO(response.content)) as bundle:
        images = [name for name in bundle.namelist() if name.startswith('images/')]
        assert len(images) == 1
        assert fitz.Pixmap(bundle.read(images[0])).width > 0
    # This document is a historical source, never crop it from a replacement PDF.
    from unittest.mock import patch
    row = client.get('/api/notes', params={'paper_id':paper['id']}).json()[0]
    row['old_file_anchor'] = True
    with patch('backend.notes.exports.paper_notes', return_value=[row]):
        with pytest.raises(Unprocessable):
            notes_document(ctx, ctx.paper(paper['id']), 'md')
        assert not notes_document(ctx, ctx.paper(paper['id']), 'html').details['complete']


def test_bibtex_independent_parser_roundtrip_and_ris_field_comparison(paper):
    pandoc = shutil.which('pandoc')
    if not pandoc:
        pytest.skip('Independent Pandoc BibLaTeX parser unavailable; target-tool validation remains unverified')
    title = r'Local R{brace} & 中文 \path "quote" #hash'
    saved = update_paper(client, '/api/papers/'+paper['id'], {'title':title, 'authors':['Ada Researcher'], 'year':'2026', 'doi':'10.1000/example'})
    assert saved.status_code == 200, saved.text
    # This is a simulated provider's native record, not a metadata-to-BibTeX generator.
    native_bib = r'''@inproceedings{ProviderKey, title={Study of \{braces\}, \& 中文 and {nested values}},
      author={Researcher, Ada and Complete, Other}, booktitle={Conference \& Methods},
      doi={10.1000/example}, year={2026}, x_extra={retain {all, fields}}}'''
    native_ris = 'TY  - CPAPER\nTI  - Study of {braces}, & 中文 and nested values\nAU  - Ada Researcher\nAU  - Other Complete\nDO  - 10.1000/example\nER  - \n'
    before = ctx.paper(paper['id'])
    with patch.object(citations, 'fetch', side_effect=lambda doi, style: (native_bib if style=='bib' else native_ris, 'https://doi.org/'+doi)):
        bib = client.get(f"/api/papers/{paper['id']}/export/bib")
        ris = client.get(f"/api/papers/{paper['id']}/citation?style=ris")
        shown = client.get(f"/api/papers/{paper['id']}/citation?style=bib").json()['text']
    assert bib.status_code == ris.status_code == 200 and bib.text == shown
    parsed = subprocess.run([pandoc, '-f', 'biblatex', '-t', 'csljson'], input=bib.content, capture_output=True, check=True)
    original = subprocess.run([pandoc, '-f', 'biblatex', '-t', 'csljson'], input=native_bib.encode(), capture_output=True, check=True)
    record = json.loads(parsed.stdout)[0]
    assert json.loads(parsed.stdout) == json.loads(original.stdout)
    assert record['type'] == 'paper-conference' and record['DOI'] == '10.1000/example'
    assert '{braces}' in record['title'] and '& 中文' in record['title']
    assert citations._parse_bib(shown) == citations._parse_bib(native_bib)
    assert 'x_extra' in shown and ris.text == native_ris
    assert ctx.paper(paper['id']) == before
    evidence('rich-reference.bib', bib.content)
    evidence('rich-reference.ris', ris.content)
    evidence('bibtex-parser.json', parsed.stdout)
    evidence('bibtex-original-parser.json', original.stdout)
