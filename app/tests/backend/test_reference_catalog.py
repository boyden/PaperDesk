"""Offline bibliography links, positioning, column ordering and cautious metadata."""
import hashlib
import uuid

import pymupdf as fitz
import pytest
from backend.analysis.references import parse, safe_url, with_local_matches, _metadata, _columns
from test_core_api import client
from api_contract_helpers import analysis


def line(page,y,text,x=45,size=10):page.insert_text((x,y),text,fontsize=size)


def test_numbered_entries_wrapped_doi_and_appendix_stop():
    doc=fitz.open();page=doc.new_page(width=600,height=800)
    line(page,80,'References')
    line(page,110,'[1] Smith, J. et al. A reliable test article. Journal 2, 20 (2024).')
    line(page,125,'https://doi.org/10.')
    line(page,140,'48550/arXiv.2401.04088')
    line(page,175,'[2] Jane Miller and Alex Green. Testing local references. Nature 1 (2023).')
    line(page,200,'Appendix')
    line(page,225,'[3] This is appendix text and must not become a reference.')
    items=parse(doc)['items'];doc.close()
    assert [v['label'] for v in items]==['1','2']
    assert items[0]['doi']=='10.48550/arXiv.2401.04088'
    assert items[0]['arxiv']=='2401.04088'
    assert items[0]['title']=='A reliable test article'
    assert items[0]['authors']=='Smith, J. et al'
    assert items[0]['author_key']=='smith' and items[0]['year']=='2024'
    assert items[0]['links'][0]['url']=='https://doi.org/10.48550/arXiv.2401.04088'
    assert items[1]['title']=='Testing local references' and items[1]['author_key']=='miller'


def test_two_columns_follow_column_order_and_separate_label_baseline():
    doc=fitz.open();page=doc.new_page(width=600,height=800)
    for i in range(6):line(page,80+i*20,'Earlier body content before references.',45)
    line(page,510,'References',45)
    for number,y in [(1,540),(2,610)]:
        line(page,y+.2,f'{number}.',45)
        line(page,y,f'Smith, J. et al. Left article {number}.',65)
        line(page,y+15,'Journal of Tests 12, 20 (2024).',65)
    for number,y in [(3,80),(4,150),(5,220)]:
        line(page,y,f'{number}. Miller, A. et al. Right article {number}.',315)
        line(page,y+15,'Journal of Tests 12, 20 (2023).',330)
    items=parse(doc)['items'];doc.close()
    assert [v['label'] for v in items]==['1','2','3','4','5']
    assert 'Left article 1' in items[0]['text'] and 'Left article 2' not in items[0]['text']
    assert items[2]['rect'][0]>.5


def test_reference_continues_across_pages_and_link_annotation_matches_its_region():
    doc=fitz.open();page=doc.new_page(width=600,height=800)
    line(page,660,'References')
    line(page,690,'[1] Smith, J. et al. An article continued across pages.')
    line(page,710,'Journal of Tests, volume 12,')
    page=doc.new_page(width=600,height=800)
    line(page,70,'pages 1-9 (2024). DOI available through this link.')
    page.insert_link({'kind':fitz.LINK_URI,'from':fitz.Rect(45,58,280,74),'uri':'https://doi.org/10.1234/real-article'})
    line(page,110,'[2] Green, A. et al. The next article. Journal of Tests (2023).')
    # An unrelated publisher header link must not be attributed to reference 2.
    page.insert_link({'kind':fitz.LINK_URI,'from':fitz.Rect(45,10,280,25),'uri':'https://doi.org/10.9999/wrong'})
    doc=fitz.open(stream=doc.tobytes(),filetype='pdf')
    items=parse(doc)['items'];doc.close()
    assert len(items)==2 and {p['page'] for p in items[0]['positions']}=={1,2}
    assert items[0]['doi']=='10.1234/real-article'
    assert items[1]['doi']=='' and items[1]['links']==[]


def test_author_year_entries_and_exact_local_library_match():
    doc=fitz.open();page=doc.new_page(width=600,height=800)
    line(page,70,'References')
    line(page,105,'Smith, J. (2024). The exact title of an important local article. Journal 2.')
    line(page,140,'Miller, A. (2023). Another independently verified title. Journal 3.')
    library=[{'id':'other','title':'The exact title of an important local article','doi':''}, {'id':'source','title':'Another independently verified title','doi':''}]
    result=with_local_matches(parse(doc),library,'source');doc.close()
    assert result['style']=='author_year' and len(result['items'])==2
    item=result['items'][0]
    assert item['number'] is None and item['author_key']=='smith' and item['year']=='2024'
    assert item['title']=='The exact title of an important local article'
    assert item['local_matches']==[{'id':'other','title':library[0]['title'],'match':'title'}]
    assert result['items'][1]['local_matches']==[]


@pytest.mark.parametrize('url',['javascript:alert(1)','file:///etc/passwd','https://user:pass@example.org/article','http://127.0.0.1/admin','https://example.org/\nsecret','https://localhost/paper','http://[::1]/','data:text/html,a'])
def test_unsafe_document_links_are_rejected(url):assert safe_url(url) is None


def test_endpoint_keeps_unlinked_references_uncertain_and_source_pdf_unchanged():
    doc=fitz.open();page=doc.new_page(width=600,height=800)
    line(page,45,uuid.uuid4().hex)
    line(page,70,'References')
    line(page,105,'[1] Smith, J. et al. A study without any direct article identifier. Journal (2024).')
    raw=doc.tobytes();doc.close()
    response=client.post('/api/import',files={'file':('references.pdf',raw,'application/pdf')})
    assert response.status_code==200,response.text
    pid=response.json()['paper']['id']
    try:
        item=analysis(client,pid,'references')['items'][0]
        assert item['url']=='' and item['doi']=='' and item['links']==[] and item['verified_online'] is False
        assert item['search_url'].startswith('https://scholar.google.com/scholar?q=')
        assert item['page']==1 and item['positions']
        assert hashlib.sha256(client.get(f'/api/papers/{pid}/pdf').content).digest()==hashlib.sha256(raw).digest()
    finally:client.delete('/api/papers/'+pid)


@pytest.mark.parametrize('text,title,last_author',[
    ('[3] Ming Y. Lu, Bowen Chen, Drew F. K. Williamson, Richard J. Chen, and Faisal Mahmood. A visual-language foundation model for computational pathology. Nature Medicine, 30(3):863–874, March 2024. doi: 10.1038/s41591-024-02856-4.', 'A visual-language foundation model for computational pathology','Faisal Mahmood'),
    ('[4] Jinxi Xiang, Xiyue Wang, Jeffrey J. Nirschl, Sen Yang, and Ruijiang Li. A vision–language foundation model for precision oncology. Nature, 638(8051):769–778, February 2025. doi: 10.1038/s41586-024-08378-w.', 'A vision–language foundation model for precision oncology','Ruijiang Li')])
def test_real_author_initials_and_short_surname_do_not_swallow_article_title(text,title,last_author):
    metadata=_metadata(text)
    assert metadata['title']==title and metadata['authors'].endswith(last_author)
    assert 'foundation model' not in metadata['authors']


def test_journal_volume_pages_are_not_reported_as_an_article_title():
    assert _metadata('[1] Smith, J. et al. Nature Medicine, 30(3):863–874, March 2024.')['title']==''


def test_bare_numbered_lancet_list_in_two_then_three_columns():
    """Lancet / Vancouver style (QA B02): "1 Locker GY, …" without a period or bracket, hanging indent, continuation
    lines that start with a volume number, and a following page set in three columns with the label as its own
    line. Only the next number in sequence starts an entry."""
    doc=fitz.open();page=doc.new_page(width=595,height=800)
    for i in range(20):line(page,80+i*12,'Body text of the article that precedes the list of references.',37,8)
    line(page,228,'References',344,8)
    y=245
    for n in range(1,9):
        line(page,y,f'{n} Author{n} GY, Hamilton S, et al. Test article number {n} on',344,7)
        line(page,y+8,'colorectal cancer outcomes. J Clin Oncol 2006;',359,7)
        line(page,y+16,f'{20+n}: 5313–27.',359,7)
        line(page,y+24,'2 vols, second printing.' if n==1 else 'Additional wrapped line of the entry.',359,7)
        y+=34
    page=doc.new_page(width=595,height=800)
    for column,x in enumerate((37,230,420)):
        y=129
        for k in range(3):
            n=9+column*3+k
            line(page,y,str(n),x,7)
            line(page,y,f'Writer{n} B, Bindea G, et al. Three column article {n}.',x+14,7)
            line(page,y+8,'Sci Transl Med 2014; 6: 228ra37.',x+14,7)
            y+=20
    items=parse(doc)['items'];doc.close()
    assert [v['label'] for v in items]==[str(n) for n in range(1,18)]
    assert items[0]['text'].startswith('1 Author1 GY') and '2 vols' in items[0]['text'] and 'Author2' not in items[0]['text']
    assert items[0]['author_key']=='author1' and items[0]['year']=='2006'
    assert items[0]['title']=='Test article number 1 on colorectal cancer outcomes'
    assert 'Three column article 9.' in items[8]['text'] and 'article 12' not in items[8]['text']
    assert items[11]['page']==2 and items[11]['rect'][0]>.35


def test_two_columns_survive_a_stray_overlap_and_resume_after_left_column_back_matter():
    """Wiley-style geometry: supporting notes at the bottom left overhang a narrow gutter,
    while numbered references continue at the top right. These are separate reading columns."""
    doc=fitz.open();page=doc.new_page(width=600,height=800)
    line(page,80,'References',56,8)
    for number,y in [(1,110),(2,160)]:
        line(page,y,f'{number}. Left A, Name B. Left article number {number}.',56,8)
        line(page,y+12,'Journal of Tests 2024; 5: 12-19.',70,8)
        line(page,y+24,'A continuation belonging to the left article.',70,8)
    line(page,215,'Supporting information',56,9)
    bridge='A supplementary description of another supporting table.'
    size=(310-56)/fitz.get_text_length(bridge,fontsize=1)
    line(page,232,bridge,56,size)
    for number,y in [(3,75),(4,130)]:
        line(page,y,f'{number}. Right C, Author D. Right article number {number}.',306,8)
        line(page,y+12,'Another Journal 2023; 6: 20-30.',320,8)
        line(page,y+24,'A continuation belonging to the right article.',320,8)
    line(page,210,'Appendix',306,9)
    line(page,230,'5. Methods. This is not another reference.',306,8)
    page=doc.new_page(width=600,height=800)
    line(page,80,'5. Methods. Another numbered appendix paragraph.')
    items=parse(doc)['items'];doc.close()
    assert [item['number'] for item in items]==[1,2,3,4]
    for item in items:
        side='Left' if item['number']<3 else 'Right'
        assert item['title']==f'{side} article number {item["number"]}'
        assert 'supporting' not in item['text'].lower() and 'Appendix' not in item['text']
        assert ('Right' not in item['text']) if side=='Left' else ('Left' not in item['text'])
    assert all(position['rect'][0]>.5 for item in items[2:] for position in item['positions'])
    assert items[0]['search_url'].endswith('Left%20article%20number%201')


def test_indented_lines_do_not_turn_a_wide_single_column_into_two():
    lines=[{'rect':fitz.Rect(45,80+i*20,540,90+i*20)} for i in range(8)]
    lines += [{'rect':fitz.Rect(260,90+i*20,530,100+i*20)} for i in range(8)]
    assert _columns(lines,600)==[float('-inf')]


@pytest.mark.parametrize('authors',['Yatabe Y, Mitsudomi T','O\'Neill D, Smith J','Davis JD, Wypych TP'])
def test_vancouver_author_initials_end_before_the_title(authors):
    item=_metadata(authors+'. An independent title about lung cancer. Journal 2024; 4: 12-19.')
    assert item['authors']==authors and item['title']=='An independent title about lung cancer'
    assert item['year']=='2024'


@pytest.mark.parametrize('text,authors,title,year',[
    ('21. Buccitelli C, Selbach M. mRNAs, proteins and the emerging principles of gene expression control. Nat Rev Genet 2020; 21: 630–644.', 'Buccitelli C, Selbach M', 'mRNAs, proteins and the emerging principles of gene expression control', '2020'),
    ('25. Mullard A. FDA approves first claudin18.2-targeted antibody for gastric cancer. Nat Rev Drug Discov 2024; 23: 884.', 'Mullard A', 'FDA approves first claudin18.2-targeted antibody for gastric cancer', '2024'),
    ('1. O\'Neill D. eIF4E regulates translation initiation. Journal 2023; 2: 1–9.', "O'Neill D", 'eIF4E regulates translation initiation', '2023')])
def test_vancouver_single_author_and_lowercase_title_boundaries(text,authors,title,year):
    item=_metadata(text)
    assert item['authors']==authors
    assert item['title']==title
    assert item['year']==year
    assert 'Nat Rev' not in item['title']


def test_ordinary_sentence_is_not_accepted_as_vancouver_author_list():
    from backend.analysis.references import _vancouver_author_end
    for text in ['An ordinary sentence. Next article words.', 'Some title without initials. More words.']:
        assert _vancouver_author_end(text) is None


@pytest.mark.parametrize('author_text',['Ming Y. Lu, Bowen Chen, et al.', 'Ming Y. Lu, Bowen Chen.', 'Ming Y. Lu et al.', 'David A. Smith.'])
def test_full_name_middle_initial_is_not_a_single_vancouver_author(author_text):
    item=_metadata(author_text+' A study of preserved original author boundaries. Journal 2024; 4: 1–9.')
    assert item['authors']==author_text.rstrip('.')
    assert item['title']=='A study of preserved original author boundaries'


@pytest.mark.parametrize('authors',['Mullard A','Buccitelli C, Selbach M'])
@pytest.mark.parametrize('title',['mRNAs, proteins and regulation','Cancer, immunity and response',
                                  'cancer immunity and response','Cancer immunity and response'])
def test_vancouver_author_count_and_title_case_comma_are_independent(authors,title):
    item=_metadata(authors+'. '+title+'. Journal 2024; 4: 1–9.')
    assert item['authors']==authors
    assert item['title']==title
