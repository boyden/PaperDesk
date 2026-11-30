from request_key_helpers import request_key
"""Venue recognition at import and replacement (PD-LIB-003 Venue 识别, PD-REF-003 替换时的 Venue; HOF-20261121-003 r1/r2).

One rule for the local upload and the browser extension: trusted, paper-matched structured evidence only, no network,
no guessing. A replacement updates an empty or automatic venue, keeps a manual (or pre-existing, unknown) one and
offers the new value as a candidate, and keeps everything when nothing is recognised. Every test uses its own temporary
data directory; nothing touches app/data."""
import sqlite3

import pymupdf

from backend.context import AppContext
from backend.library import rules
from backend.library.pdf_import import read_pdf
from test_browser_extension import pair, server  # noqa: F401  (server is a fixture)
from test_extension_same_title import paper_row, resolve, submit, titled_pdf
from test_pdf_replace import APP, env, replace, upload  # noqa: F401  (env is a fixture)


def venue_pdf(title, header='', footer='', stamp='', body='We study the problem in depth.', meta=None):
    """A one-page PDF with an optional running head (top), footer (bottom) and rotated arXiv margin stamp."""
    doc = pymupdf.open()
    page = doc.new_page(width=612, height=792)
    if header:
        page.insert_text((72, 40), header, fontsize=8)
    if stamp:
        page.insert_text((24, 560), stamp, fontsize=20, rotate=90)
    page.insert_text((72, 150), title, fontsize=20)
    page.insert_text((72, 300), body, fontsize=10)
    if footer:
        page.insert_text((72, 760), footer, fontsize=8)
    doc.set_metadata(meta or {})
    raw = doc.tobytes()
    doc.close()
    return raw


# ---------------------------------------------------------------- the pure rule

def test_pdf_venue_reads_only_trusted_structured_evidence():
    assert rules.pdf_venue(lines=['Published as a conference paper at ICLR 2020']) == 'ICLR'
    assert rules.pdf_venue(lines=['Published in: IEEE Transactions on Medical Imaging ( Volume: 39, Issue: 3, March 2020)']) == 'IEEE Transactions on Medical Imaging'
    assert rules.pdf_venue(lines=['Proceedings of the 58th Annual Meeting of the Association for Computational Linguistics, pages 1–10']) ==\
        'Proceedings of the 58th Annual Meeting of the Association for Computational Linguistics'
    assert rules.pdf_venue(lines=['Journal of Hydrology 590 (2020) 125376']) == 'Journal of Hydrology'
    assert rules.pdf_venue(lines=['NATURE COMMUNICATIONS | (2020) 11:1234 | https://doi.org/10.1038/s41467-020-1']) == 'NATURE COMMUNICATIONS'
    assert rules.pdf_venue(lines=['IEEE TRANSACTIONS ON PATTERN ANALYSIS AND MACHINE INTELLIGENCE, VOL. 40, NO. 3, MARCH 2018']) ==\
        'IEEE TRANSACTIONS ON PATTERN ANALYSIS AND MACHINE INTELLIGENCE'
    assert rules.pdf_venue(lines=['Cite This: J. Am. Chem. Soc. 2020, 142, 1234−1240']) == 'J. Am. Chem. Soc.'
    assert rules.pdf_venue(lines=['PLOS ONE | https://doi.org/10.1371/journal.pone.0123456 March 1, 2020']) == 'PLOS ONE'
    assert rules.pdf_venue(lines=['bioRxiv preprint doi: https://doi.org/10.1101/2020.01.01.123456']) == 'bioRxiv'
    assert rules.pdf_venue(subject='Cell, 183 (2020) 1-15. doi:10.1016/j.cell.2020.01.001') == 'Cell'
    assert rules.pdf_venue(subject='Nature Communications, doi:10.1038/s41467-020-1') == 'Nature Communications'
    assert rules.pdf_venue(xmp='<rdf:Description prism:publicationName="Cancer Cell"/>') == 'Cancer Cell'
    assert rules.pdf_venue(xmp='<prism:publicationName>Lab &amp; Chip</prism:publicationName>') == 'Lab & Chip'
    # arXiv only when confirmed by the identifier stamp or the arXiv DOI; a published venue wins over the stamp.
    assert rules.pdf_venue(stamps=['arXiv:1904.02113v1 [cs.CV] 3 Apr 2019']) == 'arXiv'
    assert rules.pdf_venue(doi='10.48550/arXiv.1904.02113') == 'arXiv'
    assert rules.pdf_venue(lines=['Published as a conference paper at ICLR 2020'], stamps=['arXiv:1904.02113v1 [cs.CV]']) == 'ICLR'


def test_no_evidence_or_untrusted_evidence_gives_no_venue():
    assert rules.pdf_venue() == ''
    # A DOI prefix names a publisher, not a venue; keywords in Subject and body-like sentences are not citations.
    assert rules.pdf_venue(doi='10.1016/j.cell.2020.01.001') == ''
    assert rules.pdf_venue(subject='deep learning, 3D vision, point clouds') == ''
    assert rules.pdf_venue(lines=['Learning from arXiv:1904.02113 preprints', 'In this paper we propose a method']) == ''
    assert rules.pdf_venue(lines=['Contents lists available at ScienceDirect']) == ''
    for value in ('Elsevier', 'ScienceDirect', 'Springer Nature', 'IEEE Xplore', 'https://www.nature.com', 'www.cell.com',
                  'nature.com', '10.1038/abc', '2020', '', None, 'x', 'Wiley Online Library'):
        assert rules.clean_venue(value) == '', value
    assert rules.clean_venue('  Nature   Medicine. ') == 'Nature Medicine'
    assert rules.clean_venue('arXiv.org') == 'arXiv' and rules.clean_venue('arXiv preprint') == 'arXiv'


def test_venue_change_updates_automatic_and_protects_manual():
    assert rules.venue_change('', '', '', 'Cell') == ({'journal': 'Cell', 'journal_provenance': 'auto', 'journal_candidate': ''}, 'updated')
    assert rules.venue_change('arXiv', 'auto', '', 'Nature') == ({'journal': 'Nature', 'journal_provenance': 'auto', 'journal_candidate': ''}, 'updated')
    assert rules.venue_change('My Journal', 'manual', '', 'Nature') == ({'journal_candidate': 'Nature'}, 'candidate')
    # A venue stored before provenance existed ('') is protected like a manual one.
    assert rules.venue_change('Old Venue', '', '', 'Nature') == ({'journal_candidate': 'Nature'}, 'candidate')
    assert rules.venue_change('My Journal', 'manual', 'Nature', 'Nature') == ({}, 'candidate')
    assert rules.venue_change('nature', 'manual', 'Old', 'Nature') == ({'journal_candidate': ''}, 'unchanged')
    for stored in (('My Journal', 'manual', ''), ('arXiv', 'auto', ''), ('', '', '')):
        assert rules.venue_change(*stored, '') == ({}, 'none')
        assert rules.venue_change(*stored, 'Elsevier') == ({}, 'none')
    # An empty manual venue (the user cleared it) takes a new value.
    assert rules.venue_change('', 'manual', '', 'Cell')[1] == 'updated'


def test_page_venue_is_trusted_only_when_the_page_title_is_this_pdfs_title():
    judged = rules.comparison_titles('A Study of Things', ['A Study of Things'])
    assert rules.page_venue_matches('A Study of Things', judged)
    assert not rules.page_venue_matches('', rules.comparison_titles('', ['A Study of Things']))
    assert not rules.page_venue_matches('Another Paper Entirely', rules.comparison_titles('Another Paper Entirely', ['A Study of Things']))
    assert rules.import_venue('Cell Reports', 'arXiv') == 'Cell Reports'
    assert rules.import_venue('ScienceDirect', 'Journal of Hydrology') == 'Journal of Hydrology'
    assert rules.import_venue('', '') == ''


# ---------------------------------------------------------------- reading a PDF

def test_read_pdf_recognises_header_stamp_and_metadata_but_never_a_body_citation():
    assert read_pdf(venue_pdf('A Header Paper', header='Journal of Hydrology 590 (2020) 125376'), 'a.pdf')['venue'] == 'Journal of Hydrology'
    assert read_pdf(venue_pdf('A Preprint Paper', stamp='arXiv:1904.02113v1  [cs.CV]  3 Apr 2019'), 'b.pdf')['venue'] == 'arXiv'
    assert read_pdf(venue_pdf('A Footer Paper', footer='Published as a conference paper at ICLR 2021'), 'c.pdf')['venue'] == 'ICLR'
    assert read_pdf(venue_pdf('A Subject Paper', meta={'subject': 'Cell, 183 (2020) 1-15'}), 'd.pdf')['venue'] == 'Cell'
    # A citation of another paper in the body is not this paper's venue.
    assert read_pdf(venue_pdf('A Plain Paper', body='Nature 521 (2015) 436'), 'e.pdf')['venue'] == ''
    assert read_pdf(venue_pdf('A Plain Paper Two'), 'f.pdf')['venue'] == ''


# ---------------------------------------------------------------- local upload and replacement

def stored(ctx, pid):
    with ctx.connect() as c:
        return dict(c.execute('SELECT journal,journal_provenance,journal_candidate FROM papers WHERE id=?', (pid,)).fetchone())


def test_local_import_records_an_automatic_venue_or_leaves_it_empty(env):
    ctx, client = env
    arxiv = upload(client, venue_pdf('Local Preprint Paper', stamp='arXiv:2101.00001v1  [cs.LG]  1 Jan 2021'), 'a.pdf')
    assert stored(ctx, arxiv['id']) == {'journal': 'arXiv', 'journal_provenance': 'auto', 'journal_candidate': ''}
    assert arxiv['journal'] == 'arXiv'
    plain = upload(client, venue_pdf('Local Plain Paper'), 'b.pdf')
    assert stored(ctx, plain['id']) == {'journal': '', 'journal_provenance': '', 'journal_candidate': ''}


def test_replace_updates_an_automatic_venue(env):
    ctx, client = env
    pid = upload(client, venue_pdf('Replace Venue Paper', stamp='arXiv:2101.00002v1  [cs.LG]  1 Jan 2021'))['id']
    response = replace(client, pid, venue_pdf('Replace Venue Paper', header='Journal of Hydrology 590 (2020) 125376'))
    assert response.status_code == 200, response.text
    assert response.json()['venue'] == {'outcome': 'updated', 'value': 'Journal of Hydrology'}
    assert stored(ctx, pid) == {'journal': 'Journal of Hydrology', 'journal_provenance': 'auto', 'journal_candidate': ''}


def test_replace_keeps_a_manual_venue_and_offers_the_candidate(env):
    ctx, client = env
    paper = upload(client, venue_pdf('Manual Venue Paper'))
    pid = paper['id']
    edited = client.patch(f'/api/papers/{pid}', json={'journal': 'My Venue', 'expected_fields': {'journal': ''}})
    assert edited.status_code == 200, edited.text
    assert edited.json()['journal_provenance'] == 'manual'
    response = replace(client, pid, venue_pdf('Manual Venue Paper', header='Journal of Hydrology 590 (2020) 125376'))
    assert response.status_code == 200 and response.json()['replaced'] is True
    assert response.json()['venue'] == {'outcome': 'candidate', 'value': 'Journal of Hydrology'}
    assert stored(ctx, pid) == {'journal': 'My Venue', 'journal_provenance': 'manual', 'journal_candidate': 'Journal of Hydrology'}
    assert client.get(f'/api/papers/{pid}').json()['journal_candidate'] == 'Journal of Hydrology'
    # Using the candidate is a manual venue write that settles the offer.
    used = client.patch(f'/api/papers/{pid}', json={'journal': 'Journal of Hydrology', 'expected_fields': {'journal': 'My Venue'}})
    assert used.status_code == 200, used.text
    assert stored(ctx, pid) == {'journal': 'Journal of Hydrology', 'journal_provenance': 'manual', 'journal_candidate': ''}


def test_candidate_can_be_dismissed_but_not_written(env):
    ctx, client = env
    pid = upload(client, venue_pdf('Dismiss Venue Paper'))['id']
    with ctx.connect() as c:
        c.execute("UPDATE papers SET journal='Mine', journal_provenance='manual', journal_candidate='Cell' WHERE id=?", (pid,))
    refused = client.patch(f'/api/papers/{pid}', json={'journal_candidate': 'Other', 'expected_fields': {'journal_candidate': 'Cell'}})
    assert refused.status_code == 400
    dismissed = client.patch(f'/api/papers/{pid}', json={'journal_candidate': '', 'expected_fields': {'journal_candidate': 'Cell'}})
    assert dismissed.status_code == 200, dismissed.text
    assert stored(ctx, pid) == {'journal': 'Mine', 'journal_provenance': 'manual', 'journal_candidate': ''}


def test_replace_without_a_recognised_venue_keeps_the_old_one(env):
    ctx, client = env
    pid = upload(client, venue_pdf('Keep Venue Paper', header='Journal of Hydrology 590 (2020) 125376'))['id']
    response = replace(client, pid, venue_pdf('Keep Venue Paper', body='new version without venue'))
    assert response.status_code == 200 and response.json()['venue'] == {'outcome': 'none', 'value': ''}
    assert stored(ctx, pid) == {'journal': 'Journal of Hydrology', 'journal_provenance': 'auto', 'journal_candidate': ''}


def test_existing_venues_become_protected_by_the_additive_migration(tmp_path):
    data = tmp_path / 'data'
    data.mkdir()
    # A library from before venue provenance: papers has no journal_provenance / journal_candidate columns.
    c = sqlite3.connect(data / 'library.sqlite3')
    c.executescript('''CREATE TABLE papers(id TEXT PRIMARY KEY, title TEXT NOT NULL, authors TEXT DEFAULT '[]', year TEXT DEFAULT '',
        journal TEXT DEFAULT '', doi TEXT DEFAULT '', abstract TEXT DEFAULT '', filename TEXT DEFAULT '', sha256 TEXT UNIQUE,
        pages INTEGER DEFAULT 0, tags TEXT DEFAULT '[]', status TEXT DEFAULT 'unread', page INTEGER DEFAULT 1, created REAL,
        updated REAL, fulltext TEXT DEFAULT '', demo INTEGER DEFAULT 0);
        INSERT INTO papers(id,title,journal,created,updated) VALUES('a'||hex(randomblob(15)),'Old One','Legacy Venue',1,1);
        INSERT INTO papers(id,title,journal,created,updated) VALUES('b'||hex(randomblob(15)),'Old Two','',1,1);''')
    c.commit()
    c.close()
    ctx = AppContext(APP, data)
    ctx.initialize()
    with ctx.connect() as c:
        rows = {r['title']: dict(r) for r in c.execute('SELECT title,journal,journal_provenance,journal_candidate,updated FROM papers')}
    # No row rewritten: the venue, its time stamp and the empty provenance (protected like a manual value) stay.
    assert rows['Old One'] == {'title': 'Old One', 'journal': 'Legacy Venue', 'journal_provenance': '', 'journal_candidate': '', 'updated': 1}
    assert rows['Old Two']['journal'] == '' and rows['Old Two']['journal_provenance'] == ''
    with ctx.connect() as c:
        pid = c.execute("SELECT id FROM papers WHERE title='Old One'").fetchone()[0]
    from backend.library import records
    with ctx.lock, ctx.connect() as c:
        assert records.apply_venue(c, pid, 'Nature') == 'candidate'
    assert stored(ctx, pid) == {'journal': 'Legacy Venue', 'journal_provenance': '', 'journal_candidate': 'Nature'}


# ---------------------------------------------------------------- the browser extension

def test_extension_uses_the_matched_page_venue(server):
    from test_browser_extension import EXT
    secret = pair(server)['secret']
    headers = {'Origin': EXT, 'Authorization': 'Bearer ' + secret}
    raw = titled_pdf('Structured Page Paper Title', 'body', meta_title='Structured Page Paper Title')
    response = server.post('/api/extension/v1/imports', data={'request_id': request_key('req-venue-0001'), 'page_title': 'Structured Page Paper Title',
                                                              'page_venue': 'Cell Reports', 'page_url': 'https://journal.example/a'},
                           files={'file': ('paper.pdf', raw, 'application/pdf')}, headers=headers)
    assert response.status_code == 200, response.text
    pid = response.json()['paper']['id']
    row = paper_row(server, pid)
    assert (row['journal'], row['journal_provenance']) == ('Cell Reports', 'auto')
    # Without page_venue (an older extension) the import is unchanged and the venue stays empty.
    plain = submit(server, secret, titled_pdf('Another Plain Paper Title', 'x', meta_title='Another Plain Paper Title'), 'req-venue-0002',
                   page_title='Another Plain Paper Title')
    assert paper_row(server, plain['paper']['id'])['journal'] == ''
    # A publisher name is not a venue; nothing is recorded and the import still succeeds.
    response = server.post('/api/extension/v1/imports', data={'request_id': request_key('req-venue-0003'), 'page_title': 'Publisher Named Paper Title',
                                                              'page_venue': 'ScienceDirect'},
                           files={'file': ('paper.pdf', titled_pdf('Publisher Named Paper Title', 'y', meta_title='Publisher Named Paper Title'),
                                           'application/pdf')}, headers=headers)
    assert response.status_code == 200 and paper_row(server, response.json()['paper']['id'])['journal'] == ''


def test_extension_ignores_the_venue_of_a_page_that_is_not_this_paper(server):
    from test_browser_extension import EXT
    secret = pair(server)['secret']
    headers = {'Origin': EXT, 'Authorization': 'Bearer ' + secret}
    raw = titled_pdf('The Actual Paper Heading Here', 'body', meta_title='The Actual Paper Heading Here')
    response = server.post('/api/extension/v1/imports', data={'request_id': request_key('req-venue-0004'), 'page_title': 'Some Other Article Entirely',
                                                              'page_venue': 'Cell Reports'},
                           files={'file': ('paper.pdf', raw, 'application/pdf')}, headers=headers)
    assert response.status_code == 200 and response.json()['status'] == 'pending'
    done = resolve(server, secret, request_key('req-venue-0004'), 'check', title='The Actual Paper Heading Here')
    assert done['status'] == 'imported'
    assert paper_row(server, done['paper']['id'])['journal'] == ''


def test_extension_replace_offers_the_page_venue_against_a_manual_value(server):
    from test_browser_extension import EXT
    secret = pair(server)['secret']
    headers = {'Origin': EXT, 'Authorization': 'Bearer ' + secret}
    first = submit(server, secret, titled_pdf('Replaced Through Extension Title', 'old', meta_title='Replaced Through Extension Title'),
                   'req-venue-0005', page_title='Replaced Through Extension Title')['paper']
    with server.ctx.connect() as c:
        c.execute("UPDATE papers SET journal='Typed By Me', journal_provenance='manual' WHERE id=?", (first['id'],))
    response = server.post('/api/extension/v1/imports', data={'request_id': request_key('req-venue-0006'), 'page_title': 'Replaced Through Extension Title',
                                                              'page_venue': 'Nature Medicine'},
                           files={'file': ('paper.pdf', titled_pdf('Replaced Through Extension Title', 'new', meta_title='Replaced Through Extension Title'),
                                           'application/pdf')}, headers=headers)
    held = response.json()
    assert held['status'] == 'pending'
    [candidate] = held['pending']['papers']
    done = resolve(server, secret, request_key('req-venue-0006'), 'replace', paper_id=first['id'], revision=candidate['revision'])
    assert done['status'] == 'replaced'
    row = paper_row(server, first['id'])
    assert (row['journal'], row['journal_provenance'], row['journal_candidate']) == ('Typed By Me', 'manual', 'Nature Medicine')


def test_subject_compact_journal_citation_is_recognised_without_a_comma():
    for subject in ('The Journal of Example Pathology 2026.270:497-506',
                    'The Journal of Example Pathology 2026.270:497–506',
                    'The Journal of Example Pathology 2026; 270(6):e497-e506.'):
        assert rules.pdf_venue(subject=subject)=='The Journal of Example Pathology'
    raw=venue_pdf('A Synthetic Spatial Study',header='Journal of Example Pathology',meta={'subject':'The Journal of Example Pathology 2026.270:497-506'})
    assert read_pdf(raw,'synthetic.pdf')['venue']=='The Journal of Example Pathology'


def test_compact_citation_rule_does_not_turn_body_references_or_publishers_into_venues():
    assert rules.pdf_venue(lines=['The Journal of Example Pathology 2026.270:497-506'])==''
    for subject in ('The Journal of Example Pathology','The Journal of Example Pathology 2026',
                    'A method in 2026.270:497-506 improves results','Wiley Online Library 2026.270:497-506',
                    'Elsevier 2026.270:497-506','deep learning, 2026.270:497-506'):
        assert rules.pdf_venue(subject=subject)=='',subject


def test_local_import_uses_compact_subject_citation_as_an_automatic_venue(env):
    ctx,client=env
    paper=upload(client,venue_pdf('A Synthetic Subject Citation Paper',meta={'subject':'The Journal of Example Pathology 2026.270:497-506'}))
    assert stored(ctx,paper['id'])=={'journal':'The Journal of Example Pathology','journal_provenance':'auto','journal_candidate':''}


def covered_pdf(footers, body=False, subject=''):
    doc=pymupdf.open()
    for index,footer in enumerate(footers):
        page=doc.new_page(width=612,height=792)
        page.insert_text((72,140),'A Synthetic Covered Article' if index==0 else 'Article continuation',fontsize=16)
        if footer:page.insert_text((72,350 if body else 765),footer,fontsize=10)
    doc.set_metadata({'title':'A Synthetic Covered Article','subject':subject})
    raw=doc.tobytes();doc.close();return raw


def test_cover_fallback_uses_two_consistent_running_citations():
    raw=covered_pdf(['','JUNE 2022 JOURNAL OF EXAMPLE PATHOLOGY | 1519','1520 | JOURNAL OF EXAMPLE PATHOLOGY JUNE 2022'])
    assert read_pdf(raw,'cover.pdf')['venue']=='JOURNAL OF EXAMPLE PATHOLOGY'
    # Existing explicit metadata wins, even when later running heads are different.
    assert read_pdf(covered_pdf(['','JUNE 2022 EXAMPLE JOURNAL | 2','3 | EXAMPLE JOURNAL JUNE 2022'],subject='Other Venue, 183 (2020) 1-15'),'priority.pdf')['venue']=='Other Venue'


def test_cover_fallback_does_not_trust_body_or_single_or_conflicting_headers():
    footers=['','JUNE 2022 EXAMPLE JOURNAL | 2','3 | EXAMPLE JOURNAL JUNE 2022']
    assert read_pdf(covered_pdf(footers,body=True),'body.pdf')['venue']==''
    assert read_pdf(covered_pdf(footers[:2]),'single.pdf')['venue']==''
    assert read_pdf(covered_pdf(['','JUNE 2022 EXAMPLE JOURNAL | 2','3 | OTHER JOURNAL JUNE 2022']),'mixed.pdf')['venue']==''
    assert read_pdf(covered_pdf(['','JUNE 2022 EXAMPLE JOURNAL | 2','2 | EXAMPLE JOURNAL JUNE 2022']),'duplicate-page.pdf')['venue']==''
    assert read_pdf(covered_pdf(['','','','JUNE 2022 EXAMPLE JOURNAL | 4','5 | EXAMPLE JOURNAL JUNE 2022']),'late.pdf')['venue']==''
    assert rules.pdf_running_venue([['JUNE 2022 Elsevier | 1'],['2 | Elsevier JUNE 2022']])==''


def test_local_import_handles_an_article_cover_without_adding_another_record(env):
    ctx,client=env
    raw=covered_pdf(['','JUNE 2022 EXAMPLE JOURNAL | 2','3 | EXAMPLE JOURNAL JUNE 2022'])
    first=upload(client,raw);second=upload(client,raw)
    assert first['id']==second['id']
    assert stored(ctx,first['id'])['journal']=='EXAMPLE JOURNAL'
