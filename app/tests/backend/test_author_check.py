"""核对作者 (HOF-20261122-023, PD-LIB-016): the user's explicit check of a paper's stored authors against Crossref by
DOI, through the metadata repair preview -> Send -> review -> apply flow. Nothing is sent before Send; only DOI is
sent; a stored partial list is completed in order with the stored spellings kept; a stored name the reliable list does
not have (possibly a manual edit) is never overwritten; a change made meanwhile is not overwritten (stale). Crossref is
mocked and the data directory is the isolated test_core_api one; nothing touches app/data."""
import uuid
from unittest.mock import AsyncMock, patch

import httpx

from test_core_api import client, connect

RELIABLE = [('Ann', 'Lee'), ('Bo', 'Chen'), ('Cara', 'Diaz'), ('Dan', 'Evans')]


def paper(authors, year='2025', journal='Medical Image Analysis'):
    title = 'A synthetic hypergraph paper ' + uuid.uuid4().hex[:8]
    doi = '10.1016/j.test.' + uuid.uuid4().hex[:8]
    return client.post('/api/metadata', json={'title': title, 'authors': authors, 'doi': doi, 'year': year, 'journal': journal}).json()['paper']


def crossref(p, people=RELIABLE, doi=None, title=None):
    return httpx.Response(200, request=httpx.Request('GET', 'https://api.crossref.org/works/x'), json={'message': {
        'DOI': doi or p['doi'], 'title': [title or p['title']], 'container-title': ['Medical Image Analysis'],
        'published': {'date-parts': [[2025]]}, 'author': [{'given': g, 'family': f, 'sequence': 'first' if n == 0 else 'additional'} for n, (g, f) in enumerate(people)]}})


def check(p, response):
    with patch('httpx.AsyncClient.get', new_callable=AsyncMock) as get:
        preview = client.post('/api/metadata-repair/preview', json={'ids': [p['id']], 'check_authors': True}).json()
        assert get.await_count == 0  # nothing leaves before Send
        assert client.post('/api/metadata-repair/run', json={'token': preview['token']}).status_code == 403
        get.return_value = response
        result = client.post('/api/metadata-repair/run', json={'token': preview['token'], 'approval': 'Send'}).json()
        sent = [call.args[0] for call in get.call_args_list]
    return preview, result['results'][0], sent


def stored(pid):
    return client.get('/api/papers/' + pid).json()


def test_a_single_extracted_author_is_completed_in_order_after_review():
    p = paper(['Ann Lee'], year='', journal='')
    try:
        preview, result, sent = check(p, crossref(p))
        assert preview['requests'] == [{'title': p['title'], 'source': 'Crossref（DOI 精确查询）', 'query': p['doi']}]
        assert len(sent) == 1 and sent[0].endswith('/works/' + p['doi'].replace('/', '%2F'))
        candidate = result['author_candidate']
        assert result['authors_eligible'] and candidate['status'] == 'complete' and candidate['added'] == [1, 2, 3]
        assert candidate['proposed'] == ['Ann Lee', 'Bo Chen', 'Cara Diaz', 'Dan Evans']
        assert stored(p['id'])['authors'] == ['Ann Lee']  # nothing written before the user's confirmation
        applied = client.post('/api/metadata-repair/apply', json={'token': preview['token'], 'ids': [p['id']], 'only_authors': True}).json()
        assert applied == {'updated': 1, 'stale': 0}
        saved = stored(p['id'])
        assert saved['authors'] == ['Ann Lee', 'Bo Chen', 'Cara Diaz', 'Dan Evans']
        assert saved['year'] == '' and saved['journal'] == ''  # only_authors: the empty fields are not filled here
    finally:
        client.delete('/api/papers/' + p['id'])


def test_stored_spellings_are_kept_and_a_conflicting_list_is_never_written():
    p = paper(['A. Lee', 'Dan Evans'])
    try:
        preview, result, _ = check(p, crossref(p))
        assert result['author_candidate']['proposed'] == ['A. Lee', 'Bo Chen', 'Cara Diaz', 'Dan Evans']
        assert client.post('/api/metadata-repair/apply', json={'token': preview['token'], 'ids': [p['id']], 'only_authors': True}).json()['updated'] == 1
        assert stored(p['id'])['authors'] == ['A. Lee', 'Bo Chen', 'Cara Diaz', 'Dan Evans']
    finally:
        client.delete('/api/papers/' + p['id'])
    manual = paper(['Ann Lee', 'Manual Coauthor'])
    try:
        preview, result, _ = check(manual, crossref(manual))
        assert not result['authors_eligible'] and result['author_candidate']['status'] == 'conflict'
        assert '不会自动替换' in result['author_reason']
        response = client.post('/api/metadata-repair/apply', json={'token': preview['token'], 'ids': [manual['id']], 'only_authors': True})
        assert response.status_code == 400 and stored(manual['id'])['authors'] == ['Ann Lee', 'Manual Coauthor']
    finally:
        client.delete('/api/papers/' + manual['id'])


def test_a_complete_list_is_left_alone_and_an_unconfirmed_record_offers_nothing():
    p = paper(['Ann Lee', 'Bo Chen', 'Cara Diaz', 'Dan Evans'])
    try:
        _, result, _ = check(p, crossref(p))
        assert not result['authors_eligible'] and result['author_candidate']['status'] == 'same'
        _, other, _ = check(p, crossref(p, title='An entirely different paper about something else'))
        assert not other['authors_eligible'] and other['author_candidate'] is None and other['author_reason']
        _, wrong, _ = check(p, crossref(p, doi='10.9999/other'))
        assert not wrong['authors_eligible'] and wrong['author_candidate'] is None
    finally:
        client.delete('/api/papers/' + p['id'])


def test_authors_changed_after_the_preview_are_not_overwritten():
    p = paper(['Ann Lee'])
    try:
        preview, result, _ = check(p, crossref(p))
        assert result['authors_eligible']
        with connect() as c:
            c.execute('UPDATE papers SET authors=? WHERE id=?', ('["Ann Lee", "Edited By Hand"]', p['id']))
        applied = client.post('/api/metadata-repair/apply', json={'token': preview['token'], 'ids': [p['id']], 'only_authors': True}).json()
        assert applied == {'updated': 0, 'stale': 1} and stored(p['id'])['authors'] == ['Ann Lee', 'Edited By Hand']
    finally:
        client.delete('/api/papers/' + p['id'])


def test_batch_repair_also_checks_single_author_papers_with_a_doi_and_validates_the_flag():
    single = paper(['Ann Lee'])
    complete = paper(['Ann Lee', 'Bo Chen'])
    try:
        preview = client.post('/api/metadata-repair/preview', json={'ids': [single['id'], complete['id']]}).json()
        assert preview['titles'] == [single['title']] and preview['count'] == 1
        assert client.post('/api/metadata-repair/preview', json={'ids': [complete['id']]}).status_code == 400
        assert client.post('/api/metadata-repair/preview', json={'ids': [complete['id']], 'check_authors': 'yes'}).status_code == 400
        # An explicit check works for a paper with several authors too.
        assert client.post('/api/metadata-repair/preview', json={'ids': [complete['id']], 'check_authors': True}).json()['count'] == 1
    finally:
        client.delete('/api/papers/' + single['id'])
        client.delete('/api/papers/' + complete['id'])


def test_without_a_doi_or_clue_the_check_sends_nothing_and_says_why():
    p = client.post('/api/metadata', json={'title': 'No identifier paper ' + uuid.uuid4().hex[:8], 'authors': ['Ann Lee'], 'year': '2025', 'journal': 'Some Journal'}).json()['paper']
    try:
        preview = client.post('/api/metadata-repair/preview', json={'ids': [p['id']], 'check_authors': True}).json()
        assert preview['requests'] == [] and preview['unresolved_authors'] == [p['title']]
    finally:
        client.delete('/api/papers/' + p['id'])
