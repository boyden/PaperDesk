"""Deep-link requests must serve the app without turning API/asset 404s into HTML."""

from api_contract_helpers import update_paper
from test_core_api import client
from test_reader_details import paper, clean_added_records


def test_deep_link_can_be_loaded_directly_and_refreshed(paper):
    url = '/papers/' + paper['id']
    root = client.get('/')
    short = '/papers/' + paper['short_id']
    for address in (url, url + '?page=2', url + '/', short, short + '?page=2', short + '/'):
        response = client.get(address)
        assert response.status_code == 200
        assert response.headers['content-type'].startswith('text/html')
        assert response.headers['cache-control'] == 'no-cache'
        assert response.content == root.content
    assert client.head(url).status_code == 200
    assert not client.head(url).content


def test_missing_paper_has_an_app_screen_but_missing_apis_and_assets_stay_404():
    assert client.get('/papers/' + '0' * 32).status_code == 200
    for path in ['/papers/invalid', '/api/does-not-exist', '/assets/missing.js', '/papers/' + '0' * 32 + '/pdf']:
        assert client.get(path).status_code == 404


def test_metadata_changes_and_duplicate_imports_keep_the_same_identifier(paper):
    pid = paper['id']
    source = client.get('/api/papers/' + pid + '/pdf').content
    renamed = update_paper(client, '/api/papers/' + pid, {'title': 'Updated title', 'tags': ['fixed address']}).json()
    assert renamed['id'] == pid
    duplicate = client.post('/api/import', files={'file': ('renamed.pdf', source, 'application/pdf')}).json()
    assert duplicate['status'] == 'existing'
    assert duplicate['paper']['id'] == pid
    assert renamed['short_id'] == duplicate['paper']['short_id'] == paper['short_id']
    assert client.get('/papers/' + pid).status_code == 200
