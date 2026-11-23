"""Authors of an imported PDF: the XMP dc:creator list when it starts with the Author metadata name, else the Author
metadata, completed from the PDF's own author line only when that line starts with the same name, ends with "and"/"&"
before the last author (or, Elsevier style, is a comma list closed by a blank line or an affiliation) and every entry
reads as a name (HOF-20261122-023). No network; anything uncertain keeps the metadata value as before. Nothing touches
app/data."""
import pymupdf

from backend.library import rules
from backend.library.pdf_import import read_pdf

CELL_PAGE_1 = 'Authors\nYu-Zheng Xu, Xiang-Rong Wu,\nZi-Yu Qiu, ..., Yi-Zhou Jiang, Ding Ma,\nZhi-Ming Shao\nCorrespondence\nm@x.edu'
CELL_PAGE_2 = ('Article\nDecoding neutrophil spatial heterogeneity\n'
               'Yu-Zheng Xu,1,2,5 Xiang-Rong Wu,1,2,5 Zi-Yu Qiu,1,2,5 Lei-Jie Dai,1,2\n'
               'Minhong Shen,1,2,* Yi-Zhou Jiang,1,2,4,*\nDing Ma,1,2,* and Zhi-Ming Shao1,2,6,*\n'
               '1Department of Breast Surgery, Fudan University\n*Correspondence: m@fudan.edu.cn')
CELL_NAMES = ['Yu-Zheng Xu', 'Xiang-Rong Wu', 'Zi-Yu Qiu', 'Lei-Jie Dai', 'Minhong Shen', 'Yi-Zhou Jiang', 'Ding Ma', 'Zhi-Ming Shao']


def test_first_author_metadata_is_completed_from_the_full_author_line():
    # Page 1 lists an abbreviated "..." line: skipped; page 2 has the full line with affiliation marks.
    assert rules.pdf_authors('Yu-Zheng Xu', [CELL_PAGE_1, CELL_PAGE_2]) == CELL_NAMES


def test_uncertain_lines_keep_the_metadata_name():
    assert rules.pdf_authors('Yu-Zheng Xu', [CELL_PAGE_1]) == ['Yu-Zheng Xu']  # ellipsis, no closing "and"
    assert rules.pdf_authors('Yu-Zheng Xu', ['Yu-Zheng Xu, Xiang-Rong Wu,\nZi-Yu Qiu\nCorrespondence']) == ['Yu-Zheng Xu']
    # The line must start with the metadata author.
    assert rules.pdf_authors('Ding Ma', [CELL_PAGE_2]) == ['Ding Ma']
    # Something that is not a name list (a sentence with "and") is not used.
    assert rules.pdf_authors('Alice Smith', ['Alice Smith studied 3 cohorts and found nothing']) == ['Alice Smith']


def test_metadata_holding_a_whole_list_is_split_into_names():
    assert rules.pdf_authors('A. Smith; B. Jones', []) == ['A. Smith', 'B. Jones']
    assert rules.pdf_authors('Alice Smith and Bob Jones', []) == ['Alice Smith', 'Bob Jones']
    assert rules.pdf_authors('Alice Smith & Bob Jones', []) == ['Alice Smith', 'Bob Jones']
    # "Family, Given" pairs are ambiguous: kept as one value, as before.
    assert rules.pdf_authors('Smith, J., Jones, K.', []) == ['Smith, J., Jones, K.']
    assert rules.pdf_authors('PaperDesk · Demo', []) == ['PaperDesk · Demo']
    assert rules.pdf_authors('', [CELL_PAGE_2]) == []


def test_read_pdf_returns_the_completed_author_list():
    doc = pymupdf.open()
    doc.new_page(width=612, height=792).insert_text((72, 100), 'Decoding neutrophil spatial heterogeneity', fontsize=18)
    page = doc.new_page(width=612, height=792)
    for n, line in enumerate(CELL_PAGE_2.splitlines()):
        page.insert_text((72, 80 + 14 * n), line, fontsize=9)
    doc.set_metadata({'author': 'Yu-Zheng Xu', 'title': 'Decoding neutrophil spatial heterogeneity'})
    raw = doc.tobytes()
    doc.close()
    assert read_pdf(raw, 'x.pdf')['authors'] == CELL_NAMES


def test_degrees_and_phrases_are_never_names():
    page = 'Lizhi Shao, PhD, Zhenyu Liu, PhD, and Lili Feng, MD\nAffiliations'
    assert rules.pdf_authors('Lizhi Shao', [page]) == ['Lizhi Shao', 'Zhenyu Liu', 'Lili Feng']
    assert rules.pdf_authors('Jionghui Gu', ['Jionghui Gu and Tong Tong contributed equally.']) == ['Jionghui Gu']
    assert rules.pdf_authors('Ludwig van Beethoven', ['Ludwig van Beethoven and Clara Schumann']) == ['Ludwig van Beethoven', 'Clara Schumann']


def test_comma_separated_metadata_splits_only_full_names():
    assert rules.pdf_authors('Bin Li,  Yin Li,  Kevin W. Eliceiri', []) == ['Bin Li', 'Yin Li', 'Kevin W. Eliceiri']
    assert rules.pdf_authors('Jiabin Tang1, Yuhao Yang2, Wei Wei2', []) == ['Jiabin Tang', 'Yuhao Yang', 'Wei Wei']
    assert rules.pdf_authors('Smith, J., Jones, K.', []) == ['Smith, J., Jones, K.']


def test_organisation_entries_are_dropped():
    assert rules.pdf_authors('Ann Lee; Bo Chen; Salesforce Research', []) == ['Ann Lee', 'Bo Chen']


# HOF-20261122-023: an Elsevier first page (Author metadata = first author only, letter/asterisk affiliation marks, no
# "and"), synthetic names. Eleven authors in order.
ELSEVIER_NAMES = ['Ann Lee', 'Bo Chen', 'Cara Diaz', 'Dan Evans', 'Eve Fox', 'Fay Gold', 'Gus Hale', 'Hana Ito',
                  'Ian Jones', 'Jo Kim', 'Kai Long']
ELSEVIER_PAGE = ('Medical Image Analysis 101 (2025) 103456\nA synthetic title for a multi-author paper\n'
                 'Ann Lee a,1, Bo Chen a,1, Cara Diaz b, Dan Evans a, Eve Fox a, Fay Gold c,\n'
                 'Gus Hale c, Hana Ito a,∗, Ian Jones b ,d, Jo Kim a, Kai Long c,d,∗\n\n'
                 'a School of Things, Some University, City, Country\nb Another Institute, City, Country')


def test_elsevier_comma_list_with_letter_marks_is_read_in_order():
    assert rules.pdf_authors('Ann Lee', [ELSEVIER_PAGE]) == ELSEVIER_NAMES
    # Directly followed by the affiliation line (no blank line) closes the list as well.
    assert rules.pdf_authors('Ann Lee', [ELSEVIER_PAGE.replace('\n\na School', '\na School')]) == ELSEVIER_NAMES


def test_comma_lists_that_are_not_clearly_closed_keep_the_metadata_name():
    # The last line runs straight into more text: not a clear end of the list.
    assert rules.pdf_authors('Ann Lee', ['Ann Lee a, Bo Chen b,\nCara Diaz c\nAbstract text follows here']) == ['Ann Lee']
    # A middle line without a separator is not a list either.
    assert rules.pdf_authors('Ann Lee', ['Ann Lee a, Bo Chen b\nCara Diaz c\n\n']) == ['Ann Lee']
    # An abbreviated list ("..."), a non-name entry, or a list that starts with another name stays unused.
    assert rules.pdf_authors('Ann Lee', ['Ann Lee a, ..., Kai Long c\n\n']) == ['Ann Lee']
    assert rules.pdf_authors('Bo Chen', [ELSEVIER_PAGE]) == ['Bo Chen']


def test_a_single_author_paper_stays_single():
    assert rules.pdf_authors('Ann Lee', ['A synthetic title\nAnn Lee a,∗\n\na School of Things']) == ['Ann Lee']
    assert rules.pdf_authors('Ann Lee', ['A synthetic title\nAnn Lee\nSome University']) == ['Ann Lee']


XMP = ('''<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator><rdf:Seq>%s</rdf:Seq></dc:creator>
</rdf:Description></rdf:RDF></x:xmpmeta>''')


def xmp(names):
    return XMP % ''.join('<rdf:li>%s</rdf:li>' % name for name in names)


def test_the_xmp_creator_sequence_is_the_ordered_list_when_it_starts_with_the_metadata_author():
    names = ['Ann Lee', 'Bo&#160;Chen', 'Prof Cara Diaz MD', 'TCGA Research Network', 'Dan  O&apos;Neil Jr.']
    assert rules.xmp_creators(xmp(names)) == ['Ann Lee', 'Bo Chen', 'Prof Cara Diaz MD', 'TCGA Research Network', "Dan O'Neil Jr."]
    expected = ['Ann Lee', 'Bo Chen', 'Cara Diaz', 'TCGA Research Network', "Dan O'Neil Jr."]
    assert rules.pdf_authors('Ann Lee', [], rules.xmp_creators(xmp(names))) == expected
    assert rules.pdf_authors('', [], rules.xmp_creators(xmp(names))) == expected  # no metadata author
    assert rules.pdf_authors('Lee, A.', [], rules.xmp_creators(xmp(names))) == expected  # same person, other form
    # Not used: a list that starts with someone else, a single entry, or junk entries.
    assert rules.pdf_authors('Zoe Young', [], rules.xmp_creators(xmp(names))) == ['Zoe Young']
    assert rules.pdf_authors('Ann Lee', [], rules.xmp_creators(xmp(['Ann Lee']))) == ['Ann Lee']
    assert rules.pdf_authors('Ann Lee', [], rules.xmp_creators(xmp(['Ann Lee', 'https://x.org']))) == ['Ann Lee']
    assert rules.xmp_creators('') == [] and rules.xmp_creators(None) == []


def synthetic_pdf(author, page_text, creators=None):
    doc = pymupdf.open()
    page = doc.new_page(width=612, height=792)
    for n, line in enumerate(page_text.splitlines()):
        page.insert_text((72, 80 + 14 * n), line, fontsize=9)
    doc.set_metadata({'author': author, 'title': 'A synthetic title for a multi-author paper'})
    if creators:
        doc.set_xml_metadata(xmp(creators))
    raw = doc.tobytes()
    doc.close()
    return raw


def test_read_pdf_reads_the_xmp_list_and_the_elsevier_line():
    assert read_pdf(synthetic_pdf('Ann Lee', 'A synthetic title\nAnn Lee a\n\n', ELSEVIER_NAMES), 'x.pdf')['authors'] == ELSEVIER_NAMES
    # Elsevier-style first page without XMP; '*' stands in for the asterisk mark the built-in font can draw.
    assert read_pdf(synthetic_pdf('Ann Lee', ELSEVIER_PAGE.replace('∗', '*')), 'x.pdf')['authors'] == ELSEVIER_NAMES
    assert read_pdf(synthetic_pdf('Ann Lee', 'A synthetic title\nAnn Lee a,*\n\na School of Things'), 'x.pdf')['authors'] == ['Ann Lee']


def test_names_compare_loosely_and_completion_keeps_stored_spellings():
    assert rules.same_author('Y. Niu', 'Yi Niu') and rules.same_author('Niu, Yi', 'Yi Niu') and rules.same_author('NIU Yi', 'Yi Niu')
    assert rules.same_author('Ramón Viñas', 'Ramon Vinas') and rules.same_author('Jia-Qiang Ma', 'Jiaqiang Ma')
    assert rules.same_author('Nasir M. Rajpoot', 'Nasir Rajpoot')
    assert not rules.same_author('Yi Niu', 'Yu Niu') and not rules.same_author('Yi Niu', 'Yi Liu') and not rules.same_author('', 'Yi Niu')
    reliable = ['Yi Niu', 'Jia Liu', 'Ying Zhan', 'Zeyu Gao']
    assert rules.author_completion(['Yi Niu'], reliable) == {'status': 'complete', 'proposed': reliable, 'added': [1, 2, 3]}
    assert rules.author_completion(['Y. Niu', 'Zeyu Gao'], reliable) == {'status': 'complete', 'proposed': ['Y. Niu', 'Jia Liu', 'Ying Zhan', 'Zeyu Gao'], 'added': [1, 2]}
    assert rules.author_completion([], reliable)['status'] == 'complete'
    assert rules.author_completion(reliable, reliable) == {'status': 'same', 'proposed': reliable, 'added': []}
    # A stored name the reliable list lacks, or the wrong order: possibly a manual edit, never completed.
    assert rules.author_completion(['Yi Niu', 'Someone Else'], reliable)['status'] == 'conflict'
    assert rules.author_completion(['Zeyu Gao', 'Yi Niu'], reliable)['status'] == 'conflict'
    assert rules.author_completion(['Yi Niu'], [])['status'] == 'unconfirmed'
