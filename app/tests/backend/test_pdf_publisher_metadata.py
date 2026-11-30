"""Publisher metadata fixes use printed evidence; no provider or formal-data writes."""
from backend.library import rules


def test_numeric_entity_damage_requires_matching_printed_name():
    creators = ['First Author', 'Solamp#x000E8;ne Hervamp#x000E9;', 'Jan Bamp#x000F6;hm', 'Unknown amp#x000E8; Author']
    body = ['First Author1, Solène Hervé2, Jan Böhm3', 'Affiliations and other text']
    names = rules.pdf_authors('First Author', body, creators)
    assert names == ['First Author', 'Solène Hervé', 'Jan Böhm', creators[-1]]
    assert rules.pdf_authors('First Author', ['First Author and Jan Böhmann'], creators) == creators
    assert creators[1] == 'Solamp#x000E8;ne Hervamp#x000E9;'
    assert rules.pdf_authors('First Author', ['Other names'], creators) == creators


def test_valid_entities_are_decoded_only_when_printed_match():
    creators = ['First Author', 'Sol&#x00E8;ne Herv&#x00E9;', 'Ampersand & Name']
    assert rules.pdf_authors('First Author', ['First Author and Solène Hervé'], creators) == [
        'First Author', 'Solène Hervé', 'Ampersand & Name']


def test_published_year_is_not_received_or_accepted_year():
    text = 'Received: 25 May 2025\nAccepted: 13 October 2026\nPublished online: 25 November 2026\nNature'
    assert rules.pdf_year(text) == '2026'
    assert rules.pdf_year(text.replace('25 November 2026', 'xx xx xxxx')) == ''
    assert rules.pdf_year('Published online: xx xx xxxx    Cohort 2020') == ''
    assert rules.pdf_year('Received 2025\nPublished online: xx xx xxxx    Other author') == ''


def test_arxiv_and_ordinary_known_venue_years_keep_their_existing_meaning():
    assert rules.pdf_year('Published online: xx xx xxxx', ['arXiv:2407.15362v2 5 Aug 2024']) == '2024'
    assert rules.pdf_year('Nature 2018; 391: 2128') == '2018'


def test_real_extension_submit_persists_pdf_bound_source_and_verified_metadata(tmp_path):
    # A local TestClient and synthetic PDF exercise the current extension import
    # route, not a publisher request or either user's real paper.
    from test_pdf_import_authors import synthetic_pdf
    from test_paper_sources import make_client, submit, source, rows
    from test_browser_extension import pair
    raw = synthetic_pdf('First Author', '\n'.join([
        'First Author, Solène Hervé and Jan Böhm',
        'Received: 25 May 2025', 'Accepted: 13 October 2026',
        'Published online: xx xx xxxx']),
        ['First Author', 'Solamp#x000E8;ne Hervamp#x000E9;', 'Jan Bamp#x000F6;hm'])
    with make_client(tmp_path / 'data') as client:
        secret = pair(client)['secret']
        article = 'https://publisher.example/articles/synthetic-paper'
        result = submit(client, secret, raw, 'req-publisher-0001', article)
        pid = result['paper']['id']
        paper = client.get('/api/papers/' + pid).json()
        assert paper['authors'] == ['First Author', 'Solène Hervé', 'Jan Böhm']
        assert paper['year'] == ''
        assert source(client, pid) == {'kind': 'web', 'url': article}
        assert rows(client, pid) == [('web', article, 1)]
        assert submit(client, secret, raw, 'req-publisher-0001', article)['replayed'] is True
        assert client.get('/api/papers/' + pid).json()['authors'] == paper['authors']
        with client.ctx.connect() as connection:
            assert connection.execute('SELECT COUNT(*) FROM papers').fetchone()[0] == 1
