"""按 DOI 查找关键词 (PD-LIB-017, HOF-20261123-004): preview of the exact requests -> explicit Send -> candidates by
source and kind -> the user's picks appended to papers.keywords. PubMed (E-utilities) and DataCite are mocked with
trimmed real responses from tests/fixtures/doi-keywords (public DOIs picked for the check, not library papers); the
data directory is the isolated test_core_api one; nothing touches app/data or the network."""

from api_contract_helpers import update_paper
import json
import pathlib
import uuid
from unittest.mock import AsyncMock, patch

import httpx

from backend.library import rules
from test_core_api import client

FIXTURES = pathlib.Path(__file__).resolve().parents[1] / 'fixtures' / 'doi-keywords'
FRAI_DOI = '10.3389/frai.2019.00031'
FRAI_TITLE = 'Analysis of Features Selected by a Deep Learning Model for Differential Treatment Selection in Depression'
ZENODO_DOI = '10.5281/zenodo.22826831'


def fixture(name):
    return (FIXTURES / name).read_bytes()


def reply(url, status=200, body=b'{}', content_type='application/json'):
    return httpx.Response(status, request=httpx.Request('GET', url), content=body, headers={'content-type': content_type})


def sources(esearch='pubmed-esearch-found.json', efetch='pubmed-efetch-author-keywords.xml', datacite='datacite-404.json',
            datacite_status=None, failures=None):
    """A mocked httpx.AsyncClient.get answering by URL; `failures` maps a host part to an exception or status."""
    failures = failures or {}

    async def get(url, **_):
        for part, failure in failures.items():
            if part in url:
                if isinstance(failure, int):
                    return reply(url, failure, b'<html>busy</html>', 'text/html')
                raise failure
        if 'esearch' in url:
            return reply(url, body=esearch if isinstance(esearch, bytes) else fixture(esearch))
        if 'efetch' in url:
            return reply(url, body=efetch if isinstance(efetch, bytes) else fixture(efetch), content_type='text/xml')
        status = datacite_status or (404 if datacite == 'datacite-404.json' else 200)
        return reply(url, status, datacite if isinstance(datacite, bytes) else fixture(datacite))
    return AsyncMock(side_effect=get)


def make(doi=FRAI_DOI, title=FRAI_TITLE, keywords=()):
    title = title or 'Untitled ' + uuid.uuid4().hex[:6]
    p = client.post('/api/metadata', json={'title': title, 'authors': ['A. Author'], 'doi': doi}).json()['paper']
    if keywords:
        update_paper(client, '/api/papers/' + p['id'], {'keywords': list(keywords)})
    return p


def stored(pid):
    return client.get('/api/papers/' + pid).json()


def lookup(p, mock):
    with patch('httpx.AsyncClient.get', new=mock), patch('backend.library.doi_keywords.asyncio.sleep', new=AsyncMock()):
        preview = client.post(f"/api/papers/{p['id']}/doi-keywords/preview")
        assert preview.status_code == 200, preview.text
        preview = preview.json()
        assert mock.await_count == 0  # nothing leaves before Send
        refused = client.post('/api/doi-keywords/run', json={'token': preview['token']})
        assert refused.status_code == 403 and mock.await_count == 0
        result = client.post('/api/doi-keywords/run', json={'token': preview['token'], 'approval': 'Send'}).json()
    return preview, result, [call.args[0] for call in mock.call_args_list]


def by_source(result):
    return {r['source']: r for r in result['results']}


def terms(result, source):
    return [(t['text'], t['state'], t['default']) for g in by_source(result)[source]['groups'] for t in g['terms']]


def test_doi_rules():
    for value in ('https://doi.org/10.3389/FRAI.2019.00031', 'http://dx.doi.org/10.3389/frai.2019.00031/',
                  'doi: 10.3389/frai.2019.00031', 'DOI:10.3389/Frai.2019.00031', ' doi.org/10.3389/frai.2019.00031 '):
        assert rules.doi_key(value) == FRAI_DOI
    assert rules.valid_doi(FRAI_DOI) and rules.valid_doi('10.1002/(sici)1097-4636(199706)35:4<443::aid-jbm4>3.0.co;2-h')
    for bad in ('', '10.12/x', '11.1000/x', '10.1000/', '10.1000/a b', 'arxiv:1706.03762', '10.1000/x"y'):
        assert not rules.valid_doi(rules.doi_key(bad))
    assert rules.merge_terms(['Deep  learning', 'MRI'], ['deep learning', 'ＭＲＩ', 'Treatment', 'treatment', ' ']) == \
        (['Deep  learning', 'MRI', 'Treatment'], ['Treatment'])


def test_author_keywords_are_previewed_sent_only_after_send_and_appended_after_the_pick():
    p = make(doi='https://doi.org/10.3389/FRAI.2019.00031', keywords=['Deep Learning', 'My own term'])
    try:
        preview, result, sent = lookup(p, sources())
        assert preview['doi'] == FRAI_DOI and preview['keywords'] == ['Deep Learning', 'My own term']
        assert [r['source'] for r in preview['requests']] == ['PubMed（NCBI E-utilities）', 'DataCite']
        assert preview['requests'][1]['url'] == 'https://api.datacite.org/dois/10.3389%2Ffrai.2019.00031'
        # Only the DOI (and the PMID PubMed returned for it) leaves; the previewed URLs are the ones sent.
        assert sent[0] == preview['requests'][0]['url'] and '%2210.3389%2Ffrai.2019.00031%22%5Bdoi%5D' in sent[0]
        assert sorted(sent[1:]) == sorted([preview['requests'][1]['url'], preview['requests'][0]['then'].replace('<PMID>', '33733120')])
        assert not any(p['id'] in url or 'Author' in url or 'Analysis' in url for url in sent)
        pubmed = by_source(result)['pubmed']
        assert pubmed['status'] == 'found' and pubmed['title_match'] and pubmed['groups'][0]['kind'] == 'author_keywords'
        assert terms(result, 'pubmed') == [('deep learning', 'existing', False), ('depression', 'new', True), ('features', 'new', True),
                                           ('interpretability', 'new', True), ('treatment', 'new', True)]
        assert by_source(result)['datacite']['status'] == 'none'
        assert stored(p['id'])['keywords'] == ['Deep Learning', 'My own term']  # nothing written before the pick
        ids = [t['id'] for t in pubmed['groups'][0]['terms'] if t['text'] in ('depression', 'treatment')]
        applied = client.post('/api/doi-keywords/apply', json={'token': preview['token'], 'ids': ids}).json()
        assert applied['added'] == ['depression', 'treatment']
        assert stored(p['id'])['keywords'] == ['Deep Learning', 'My own term', 'depression', 'treatment']
        # One-shot: the reviewed token cannot be applied twice.
        assert client.post('/api/doi-keywords/apply', json={'token': preview['token'], 'ids': ids}).status_code == 400
        # Citation API text is kept as supplied; local keyword edits cannot be
        # silently injected into a publisher's native record.
        native = 'TY  - JOUR\nTI  - Native reference\nDO  - '+FRAI_DOI+'\nKW  - depression\nER  - \n'
        with patch('backend.library.citations.fetch', return_value=(native, 'https://doi.org/'+FRAI_DOI)):
            ris = client.get(f"/api/papers/{p['id']}/citation?style=ris").text
        assert 'KW  - depression' in ris and 'My own term' not in ris
    finally:
        client.delete('/api/papers/' + p['id'])


def test_no_doi_and_invalid_doi_are_refused_before_anything_is_sent():
    mock = sources()
    with patch('httpx.AsyncClient.get', new=mock):
        none = make(doi='')
        bad = make(doi='not a doi')
        try:
            r = client.post(f"/api/papers/{none['id']}/doi-keywords/preview")
            assert r.status_code == 400 and '还没有 DOI' in r.json()['detail']
            r = client.post(f"/api/papers/{bad['id']}/doi-keywords/preview")
            assert r.status_code == 400 and 'DOI 格式无效' in r.json()['detail']
            assert client.post('/api/papers/' + 'f' * 32 + '/doi-keywords/preview').status_code == 404
        finally:
            client.delete('/api/papers/' + none['id'])
            client.delete('/api/papers/' + bad['id'])
    assert mock.await_count == 0


def test_mesh_and_other_keyword_owners_are_subject_headings_not_keywords():
    p = make(doi='10.1186/s13059-014-0550-8', title='Moderated estimation of fold change and dispersion for RNA-seq data with DESeq2')
    try:
        _, result, _ = lookup(p, sources(efetch='pubmed-efetch-mesh-only.xml'))
        pubmed = by_source(result)['pubmed']
        assert pubmed['status'] == 'no_keywords' and pubmed['groups'] == [] and pubmed['excluded']['mesh'] >= 5
    finally:
        client.delete('/api/papers/' + p['id'])
    xml = fixture('pubmed-efetch-author-keywords.xml').replace(
        b'<KeywordList Owner="NOTNLM">', b'<KeywordList Owner="NASA"><Keyword>Space Flight</Keyword></KeywordList><KeywordList Owner="NOTNLM">')
    p = make()
    try:
        _, result, _ = lookup(p, sources(efetch=xml))
        pubmed = by_source(result)['pubmed']
        assert 'Space Flight' not in [t[0] for t in terms(result, 'pubmed')] and pubmed['excluded'] == {'indexer_keywords': 1}
    finally:
        client.delete('/api/papers/' + p['id'])


def test_record_doi_must_equal_the_looked_up_doi():
    # The PMID's record carries another DOI; a DOI only in its reference list does not count.
    xml = fixture('pubmed-efetch-author-keywords.xml').replace(b'>10.3389/frai.2019.00031<', b'>10.3389/frai.2019.99999<')
    xml = xml.replace(b'>10.1080/07853890701769728<', b'>10.3389/frai.2019.00031<')
    datacite = json.dumps({'data': {'attributes': {'doi': '10.3389/other', 'titles': [{'title': FRAI_TITLE}], 'subjects': [{'subject': 'x'}]}}}).encode()
    p = make()
    try:
        preview, result, _ = lookup(p, sources(efetch=xml, datacite=datacite))
        assert by_source(result)['pubmed']['status'] == 'mismatch' and by_source(result)['datacite']['status'] == 'mismatch'
        assert all(r['groups'] == [] for r in result['results'])
        assert client.post('/api/doi-keywords/apply', json={'token': preview['token'], 'ids': ['pubmed:0:author_keywords']}).status_code == 400
    finally:
        client.delete('/api/papers/' + p['id'])


def test_datacite_free_text_subjects_are_a_separate_kind_and_classifications_are_left_out():
    title = 'Supplementary data and reproduction script for "Explainable Machine Learning for Compressive Strength Prediction of Geopolymer Concrete: A Systematic Review of Methods, Interpretability, and Research Gaps"'
    p = make(doi=ZENODO_DOI, title=title, keywords=['SHAP'])
    try:
        _, result, _ = lookup(p, sources(esearch='pubmed-esearch-none.json', datacite='datacite-free-subjects.json'))
        assert by_source(result)['pubmed']['status'] == 'none'
        datacite = by_source(result)['datacite']
        assert datacite['status'] == 'found' and datacite['title_match']
        assert [g['kind'] for g in datacite['groups']] == ['free_subjects'] and not datacite['groups'][0]['author_keywords']
        listed = terms(result, 'datacite')
        assert ('SHAP', 'existing', False) in listed and ('machine learning', 'new', False) in listed  # never ticked by default
    finally:
        client.delete('/api/papers/' + p['id'])
    p = make(doi='10.48550/arXiv.1706.03762', title='Attention Is All You Need')
    try:
        _, result, _ = lookup(p, sources(esearch='pubmed-esearch-none.json', datacite='datacite-classifications.json'))
        datacite = by_source(result)['datacite']
        assert datacite['status'] == 'no_keywords' and datacite['excluded'] == {'classifications': 4}
    finally:
        client.delete('/api/papers/' + p['id'])


def test_a_failing_source_does_not_hide_the_other_and_each_failure_is_named():
    p = make()
    try:
        for failure, status in ((httpx.ConnectError('down'), 'network'), (httpx.ReadTimeout('slow'), 'timeout'),
                                (429, 'rate_limited'), (503, 'network')):
            _, result, _ = lookup(p, sources(failures={'datacite': failure}))
            assert by_source(result)['datacite']['status'] == status
            assert by_source(result)['pubmed']['status'] == 'found' and len(terms(result, 'pubmed')) == 5
        # An HTML error page with status 200 is not a record.
        _, result, _ = lookup(p, sources(esearch=b'<html>Service Temporarily Unavailable</html>'))
        assert by_source(result)['pubmed']['status'] == 'unreadable'
    finally:
        client.delete('/api/papers/' + p['id'])


def test_duplicates_across_sources_and_a_title_mismatch_are_shown_but_not_preselected():
    datacite = json.dumps({'data': {'attributes': {'doi': FRAI_DOI, 'titles': [{'title': FRAI_TITLE}],
                                                    'subjects': [{'subject': 'Depression'}, {'subject': 'Psychiatry'}, {'subject': 'psychiatry'}]}}}).encode()
    p = make(title='FedDepress')  # a short alias title is the user's choice; the DOI still identifies the record
    try:
        _, result, _ = lookup(p, sources(datacite=datacite))
        pubmed = by_source(result)['pubmed']
        assert not pubmed['title_match'] and pubmed['title'].startswith('Analysis of Features')
        assert all(not t[2] for t in terms(result, 'pubmed'))
        assert terms(result, 'datacite') == [('Depression', 'repeat', False), ('Psychiatry', 'new', False)]
    finally:
        client.delete('/api/papers/' + p['id'])


def test_a_change_after_the_preview_is_not_overwritten():
    p = make(keywords=['Mine'])
    try:
        preview, result, _ = lookup(p, sources())
        ids = [t['id'] for g in by_source(result)['pubmed']['groups'] for t in g['terms'] if t['state'] == 'new']
        update_paper(client, '/api/papers/' + p['id'], {'keywords': ['Mine', 'Edited elsewhere']})
        r = client.post('/api/doi-keywords/apply', json={'token': preview['token'], 'ids': ids})
        assert r.status_code == 409 and '已被修改' in r.json()['detail']
        assert stored(p['id'])['keywords'] == ['Mine', 'Edited elsewhere']
        preview, result, _ = lookup(p, sources())
        update_paper(client, '/api/papers/' + p['id'], {'doi': '10.1000/changed'})
        ids = [t['id'] for g in by_source(result)['pubmed']['groups'] for t in g['terms'] if t['state'] == 'new']
        assert client.post('/api/doi-keywords/apply', json={'token': preview['token'], 'ids': ids}).status_code == 409
        assert stored(p['id'])['keywords'] == ['Mine', 'Edited elsewhere']
    finally:
        client.delete('/api/papers/' + p['id'])


def test_only_listed_new_candidates_can_be_applied():
    p = make(keywords=['deep learning'])
    try:
        preview, result, _ = lookup(p, sources())
        existing = [t['id'] for g in by_source(result)['pubmed']['groups'] for t in g['terms'] if t['state'] == 'existing']
        for ids in ([], existing, ['pubmed:99:author_keywords'], 'x'):
            assert client.post('/api/doi-keywords/apply', json={'token': preview['token'], 'ids': ids}).status_code == 400
        assert stored(p['id'])['keywords'] == ['deep learning']
        assert client.post('/api/doi-keywords/apply', json={'token': 'nope', 'ids': existing}).status_code == 400
    finally:
        client.delete('/api/papers/' + p['id'])
