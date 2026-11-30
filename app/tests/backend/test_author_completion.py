"""Batch metadata repair completes a single-author paper's authors from Crossref by DOI (PD-LIB-016): preview -> Send ->
review -> apply. Nothing is sent before Send; only the DOI is sent; the stored name keeps its spelling and place; a
stored name the reliable list does not have (possibly a manual edit) is never overwritten; a change made meanwhile is
not overwritten (stale). Crossref is mocked and the data directory is the isolated test_core_api one; nothing touches
app/data."""
import uuid
from unittest.mock import AsyncMock, patch

import httpx

from test_core_api import client, connect

RELIABLE = [('Ann', 'Lee'), ('Bo', 'Chen'), ('Cara', 'Diaz'), ('Dan', 'Evans')]


def paper(authors):
    title = 'A synthetic hypergraph paper ' + uuid.uuid4().hex[:8]
    doi = '10.1016/j.test.' + uuid.uuid4().hex[:8]
    return client.post('/api/metadata', json={'title': title, 'authors': authors, 'doi': doi, 'year': '2025', 'journal': 'Medical Image Analysis'}).json()['paper']


def crossref(p, people=RELIABLE, doi=None, title=None):
    return httpx.Response(200, request=httpx.Request('GET', 'https://api.crossref.org/works/x'), json={'message': {
        'DOI': doi or p['doi'], 'title': [title or p['title']], 'container-title': ['Medical Image Analysis'],
        'published': {'date-parts': [[2025]]}, 'author': [{'given': g, 'family': f, 'sequence': 'first' if n == 0 else 'additional'} for n, (g, f) in enumerate(people)]}})


def check(p, response):
    with patch('httpx.AsyncClient.get', new_callable=AsyncMock) as get:
        get.return_value = response
        result = client.post('/api/metadata-repair/query', json={'ids': [p['id']]}).json()
        preview = result  # The one query returns the candidate's apply token and source summary.
        sent = [call.args[0] for call in get.call_args_list]
    return preview, result['results'][0], sent


def apply(preview, p):
    return client.post('/api/metadata-repair/apply', json={'token': preview['token'], 'ids': [p['id']]})


def stored(pid):
    return client.get('/api/papers/' + pid).json()


def test_a_single_extracted_author_is_completed_in_order_after_review():
    p = paper(['A. Lee'])
    try:
        preview, result, sent = check(p, crossref(p))
        assert preview['requests'] == [{'paper_id':p['id'], 'title': p['title'], 'source': 'Crossref（DOI 精确查询）', 'query': p['doi']}]
        assert len(sent) == 1 and sent[0].endswith('/works/' + p['doi'].replace('/', '%2F'))
        candidate = result['author_candidate']
        assert result['authors_eligible'] and candidate['status'] == 'complete' and candidate['added'] == [1, 2, 3]
        assert candidate['proposed'] == ['A. Lee', 'Bo Chen', 'Cara Diaz', 'Dan Evans']  # the stored spelling is kept
        assert stored(p['id'])['authors'] == ['A. Lee']  # nothing written before the user's confirmation
        assert apply(preview, p).json() == {'updated': 1, 'stale': 0, 'updated_ids':[p['id']], 'stale_ids':[], 'processed_ids':[p['id']]}
        assert stored(p['id'])['authors'] == ['A. Lee', 'Bo Chen', 'Cara Diaz', 'Dan Evans']
    finally:
        client.delete('/api/papers/' + p['id'])


def test_a_conflicting_or_unconfirmed_record_is_never_written():
    manual = paper(['Manual Person'])
    try:
        preview, result, _ = check(manual, crossref(manual))
        assert not result['authors_eligible'] and result['author_candidate']['status'] == 'conflict'
        assert '不会自动替换' in result['author_reason']
        assert apply(preview, manual).status_code == 400 and stored(manual['id'])['authors'] == ['Manual Person']
    finally:
        client.delete('/api/papers/' + manual['id'])
    p = paper(['Ann Lee'])
    try:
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
        assert apply(preview, p).json() == {'updated': 0, 'stale': 1, 'updated_ids':[], 'stale_ids':[p['id']], 'processed_ids':[p['id']]} and stored(p['id'])['authors'] == ['Ann Lee', 'Edited By Hand']
    finally:
        client.delete('/api/papers/' + p['id'])


def test_only_single_author_papers_with_a_doi_are_author_targets():
    single = paper(['Ann Lee'])
    complete = paper(['Ann Lee', 'Bo Chen'])
    try:
        with patch('httpx.AsyncClient.get', new_callable=AsyncMock, return_value=crossref(single)) as get:
            preview = client.post('/api/metadata-repair/query', json={'ids': [single['id'], complete['id']]}).json()
            assert preview['titles'] == [single['title']] and preview['count'] == 1
            assert client.post('/api/metadata-repair/query', json={'ids': [complete['id']]}).status_code == 400
            assert get.await_count == 1
    finally:
        client.delete('/api/papers/' + single['id'])
        client.delete('/api/papers/' + complete['id'])
