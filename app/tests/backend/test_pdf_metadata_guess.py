"""Title and year guesses of an imported PDF (PD-LIB-001; QA B01, hof-20261121-001-r1 item 18).

An arXiv margin stamp ("arXiv:1904.02113v1 [cs.CV] 3 Apr 2019", rotated in the left margin and set larger than the
title) is never the title, the first-page heading or a trusted title of the same-title check, and the year never comes
from the arXiv identifier's digits."""
import pymupdf as fitz

from backend.library import rules
from backend.library.pdf_import import read_pdf


def preprint(stamp, title_lines, body='We propose a new framework for point clouds.'):
    doc = fitz.open()
    page = doc.new_page(width=612, height=792)
    page.insert_text((24, 560), stamp, fontsize=20, rotate=90)
    y = 90
    for line in title_lines:
        page.insert_text((90, y), line, fontsize=17)
        y += 22
    page.insert_text((90, y + 20), 'Loic Landrieu, Mohamed Boussaha', fontsize=12)
    page.insert_text((90, y + 60), body, fontsize=10)
    raw = doc.tobytes()
    doc.close()
    return raw


def test_margin_stamp_is_not_the_title_and_year_is_the_stamp_date():
    parsed = read_pdf(preprint('arXiv:1904.02113v1  [cs.CV]  3 Apr 2019', ['Point Cloud Oversegmentation with Graph-Structured']), 'a.pdf')
    assert parsed['title'] == 'Point Cloud Oversegmentation with Graph-Structured'
    assert parsed['year'] == '2019'
    assert not any(t.startswith('arXiv:') for t in parsed['title_evidence'])


def test_two_line_title_is_joined_and_stamp_never_becomes_a_trusted_title():
    parsed = read_pdf(preprint('arXiv:2407.15362v2  [cs.CV]  5 Aug 2024', ['A Multimodal Knowledge-enhanced Whole-slide Pathology', 'Foundation Model']), 'b.pdf')
    assert parsed['title'] == 'A Multimodal Knowledge-enhanced Whole-slide Pathology Foundation Model'
    assert parsed['year'] == '2024'
    titles = rules.comparison_titles('', parsed['title_evidence'], 'b.pdf')['titles']
    assert titles == ['A Multimodal Knowledge-enhanced Whole-slide Pathology Foundation Model']


def test_arxiv_stamp_rule():
    assert rules.arxiv_stamp('arXiv:1904.02113v1  [cs.CV]  3 Apr 2019')
    assert rules.arxiv_stamp(' arXiv:2407.15362 ')
    assert not rules.arxiv_stamp('Learning from arXiv:1904.02113 preprints')
    assert not rules.usable_title('arXiv:1904.02113v1 [cs.CV] 3 Apr 2019')
    assert rules.comparison_titles('', ['arXiv:1904.02113v1 [cs.CV] 3 Apr 2019'])['reason'] == 'no_title'


def test_year_never_comes_from_an_arxiv_identifier():
    assert rules.pdf_year('', ['arXiv:1904.02113v1 [cs.CV] 3 Apr 2019']) == '2019'
    # No date on the stamp: the identifier's YYMM.
    assert rules.pdf_year('', ['arXiv:1904.02113v1 [cs.CV]']) == '2019'
    # The identifier inside the page text is skipped; a real year later on the page still counts.
    assert rules.pdf_year('Preprint arXiv:1904.02113. Published in CVPR 2019.') == '2019'
    assert rules.pdf_year('Preprint arXiv:1904.02113.') == ''
    assert rules.pdf_year('Nature 2018; 391: 2128') == '2018'
