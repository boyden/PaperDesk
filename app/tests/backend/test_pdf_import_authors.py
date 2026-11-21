"""Authors of an imported PDF: the Author metadata, completed from the PDF's own author line only when that line starts
with the same name, ends with "and"/"&" before the last author and every entry reads as a name. No network; anything
uncertain keeps the metadata value as before. Nothing touches app/data."""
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
