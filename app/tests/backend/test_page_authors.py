from request_key_helpers import request_key
"""Authors at import (PD-EXT-001, PD-LIB-016): the article page's author list sent by the extension is used for a new
paper only when the page title matches the PDF; a metadata Author value with degrees still matches its XMP list; a
metadata name the PDF never prints is not recorded. No network; nothing touches app/data."""
from backend.library import rules
from test_browser_extension import EXT, pair, server  # noqa: F401  (server is a fixture)
from test_extension_same_title import paper_row, resolve, titled_pdf
from test_pdf_import_authors import xmp


def test_page_author_values_are_cleaned_in_order():
    assert rules.page_authors(['Smith, John A.', 'Jane  Roe', 'Dr Ann Lee', '', 'Jane Roe', 'TCGA Research Network', 3, '42']) == [
        'John A. Smith', 'Jane Roe', 'Ann Lee', 'TCGA Research Network']
    assert rules.page_authors('Ann Lee') == [] and rules.page_authors(None) == []
    assert rules.import_authors(['Ann Lee'], ['Someone Else']) == ['Ann Lee']
    assert rules.import_authors([], ['Someone Else']) == ['Someone Else']


def test_a_metadata_author_with_degrees_still_matches_its_xmp_list():
    creators = rules.xmp_creators(xmp(['Liron Pantanowitz MD', 'Gabriela M Quiroga-Garza MD', 'Prof Lilach Bien PhD']))
    expected = ['Liron Pantanowitz', 'Gabriela M Quiroga-Garza', 'Lilach Bien']
    assert rules.pdf_authors('Liron Pantanowitz MD', [], creators) == expected
    assert rules.pdf_authors('Prof Liron Pantanowitz MD', [], creators) == expected


BODY = ('A synthetic study of things\nJane Roe and Bo Chen\nDepartment of Things, Some University\n'
        'Abstract We study the problem in depth across several cohorts and report what we found in detail here. '
        'The methods, data and results are described below with enough text to count as a real text layer.')


def test_a_metadata_name_the_pdf_never_prints_is_not_recorded():
    assert rules.pdf_authors('Administrator', [BODY]) == []
    assert rules.pdf_authors('747045398@qq.com', [BODY]) == []
    assert rules.pdf_authors('Jane Roe', [BODY]) == ['Jane Roe', 'Bo Chen']  # printed: kept and completed from its line
    assert rules.pdf_authors('Chen Bo', [BODY]) == ['Chen Bo']  # printed family name first
    assert rules.pdf_authors('Jane Roe PhD', [BODY]) == ['Jane Roe']
    # A scanned PDF without a text layer cannot be checked: the value stays.
    assert rules.pdf_authors('Administrator', ['', '']) == ['Administrator']


def post(server, secret, request_id, title, page_title, authors):
    request_id = request_key(request_id)
    headers = {'Origin': EXT, 'Authorization': 'Bearer ' + secret}
    data = {'request_id': request_id, 'page_title': page_title}
    if authors is not None:
        data['page_authors'] = authors
    raw = titled_pdf(title, 'body', meta_title=title)
    response = server.post('/api/extension/v1/imports', data=data, files={'file': ('paper.pdf', raw, 'application/pdf')}, headers=headers)
    assert response.status_code == 200, response.text
    return response.json()


def test_extension_uses_the_page_authors_when_the_page_is_this_paper(server):
    secret = pair(server)['secret']
    done = post(server, secret, 'req-auth-0001', 'Structured Author Page Title', 'Structured Author Page Title',
                '["Roe, Jane", "Bo Chen", "Cara  Diaz"]')
    assert paper_row(server, done['paper']['id'])['authors'] == '["Jane Roe", "Bo Chen", "Cara Diaz"]'
    # Not JSON or not a list: ignored, the import goes ahead with the PDF's own (here none).
    done = post(server, secret, 'req-auth-0002', 'Broken Author Field Paper', 'Broken Author Field Paper', 'Jane Roe; Bo Chen')
    assert done['status'] == 'imported' and paper_row(server, done['paper']['id'])['authors'] in ('', '[]')


def test_extension_ignores_the_authors_of_a_page_that_is_not_this_paper(server):
    secret = pair(server)['secret']
    held = post(server, secret, 'req-auth-0003', 'The Actual Paper Heading Here', 'Some Other Article Entirely', '["Jane Roe"]')
    assert held['status'] == 'pending'
    done = resolve(server, secret, 'req-auth-0003', 'check', title='The Actual Paper Heading Here')
    assert done['status'] == 'imported' and paper_row(server, done['paper']['id'])['authors'] in ('', '[]')
