"""Automatic PDF title recovery needs printed evidence; no edits to saved metadata."""
import pymupdf
from backend.library.pdf_import import read_pdf


def titled_pdf(metadata_title, heading, body='Ann Lee and Ben Green'):
    doc = pymupdf.open()
    page = doc.new_page()
    if heading:
        for index, line in enumerate(heading.splitlines()):
            page.insert_text((50, 70 + 25 * index), line, fontsize=20)
    if body:
        page.insert_text((50, 180), body, fontsize=10)
    doc.set_metadata({'title': metadata_title})
    raw = doc.tobytes()
    doc.close()
    return raw


def test_numeric_metadata_uses_distinct_printed_multiline_title():
    heading = 'A printed study of spatial biology\nand clinical histology'
    parsed = read_pdf(titled_pdf('123456789', heading), 'arbitrary-file.pdf')
    assert parsed['title'] == heading.replace('\n', ' ')
    assert '123456789' in parsed['title_evidence']
    assert parsed['title'] in parsed['title_evidence']


def test_numeric_metadata_without_a_reliable_printed_title_is_preserved():
    for heading, body in [('123456789', ''), ('', ''), ('', '1')]:
        parsed = read_pdf(titled_pdf('123456789', heading, body), 'file.pdf')
        assert parsed['title'] == '123456789'


def test_meaningful_metadata_and_numbered_titles_are_not_replaced():
    for title in ['3D spatial biology across tissues', '1984', 'A short study', 'Pi']:
        # A printed title that equals a numeric work name provides no conflicting evidence.
        heading = title if title == '1984' else 'Different printed article title'
        assert read_pdf(titled_pdf(title, heading), 'file.pdf')['title'] == title


def test_smaller_margin_line_numbers_do_not_split_printed_title():
    doc = pymupdf.open()
    page = doc.new_page()
    page.insert_text((72, 80), 'Transforming Histology into Virtual Multiplex', fontsize=16)
    page.insert_text((48, 80), '1', fontsize=12)
    page.insert_text((72, 100), 'Immunofluorescence to Decode Spatial Immunity', fontsize=16)
    page.insert_text((48, 100), '2', fontsize=12)
    page.insert_text((72, 130), 'Author Information', fontsize=14)
    page.insert_text((72, 160), 'Ann Lee and Ben Green', fontsize=10)
    doc.set_metadata({'title': '41686492'})
    raw = doc.tobytes()
    doc.close()
    assert read_pdf(raw, 'manuscript.pdf')['title'] == ('Transforming Histology into Virtual Multiplex '
        'Immunofluorescence to Decode Spatial Immunity')


def test_same_size_body_does_not_supply_a_replacement_title():
    assert read_pdf(titled_pdf('123456789', '', 'Ann Lee and Ben Green'), 'file.pdf')['title'] == '123456789'


def masthead_pdf(font='hebo'):
    doc = pymupdf.open()
    page = doc.new_page()
    for x, y, size, text, face in [
        (72, 60, 28, 'JOURNAL OF QA METHODS', font),
        (72, 110, 18, 'QA Article Heading Below The Masthead', font),
        (72, 155, 11, 'QA Alpha and QA Beta', 'helv'),
        (72, 185, 11, 'This is a self-authored document used for title decision controls.', 'helv')]:
        page.insert_text((x, y), text, fontsize=size, fontname=face)
    doc.set_metadata({'title': '0041686492', 'author': 'QA Alpha; QA Beta'})
    raw = doc.tobytes()
    doc.close()
    return raw


def test_competing_prominent_headings_are_not_guessed_or_trusted_for_import():
    from backend.library.rules import comparison_titles
    for font in ['hebo', 'helv']:
        parsed = read_pdf(masthead_pdf(font), 'article.pdf')
        assert parsed['title'] == '0041686492'
        assert comparison_titles('', parsed['title_evidence'], 'article.pdf')['reason'] == 'no_title'


def test_ambiguous_upload_waits_then_confirmed_manual_title_survives_reopen(tmp_path):
    from test_paper_sources import make_client, source
    data = tmp_path / 'data'
    raw = masthead_pdf()
    with make_client(data) as client:
        response = client.post('/api/import', files={'file': ('article.pdf', raw, 'application/pdf')})
        assert response.status_code == 200, response.text
        held = response.json()
        assert held['status'] == 'pending' and held['pending']['reason'] == 'no_title'
        with client.ctx.connect() as c:
            assert c.execute('SELECT count(*) FROM papers').fetchone()[0] == 0
        confirmed = client.post('/api/imports/pending/' + held['id'], json={
            'action': 'check', 'title': 'User confirmed article title'})
        assert confirmed.status_code == 200, confirmed.text
        paper = confirmed.json()['paper']
        pid = paper['id']
        assert paper['title'] == 'User confirmed article title'
        result = client.patch('/api/papers/' + pid, json={
            'title': 'Manually corrected article title',
            'expected_fields': {'title': paper['title']}})
        assert result.status_code == 200, result.text
        duplicate = client.post('/api/import', files={'file': ('other-name.pdf', raw, 'application/pdf')})
        assert duplicate.status_code == 200, duplicate.text
        assert duplicate.json()['paper']['id'] == pid
        assert duplicate.json()['paper']['title'] == 'Manually corrected article title'
        before_source = source(client, pid)
    with make_client(data) as reopened:
        saved = reopened.get('/api/papers/' + pid).json()
        assert saved['title'] == 'Manually corrected article title'
        assert saved['sha256'] == paper['sha256']
        assert source(reopened, pid) == before_source
