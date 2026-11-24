"""PD-LIB-004 field rules enforced by the API for every edit entry (form, in-place cells, reader title)."""

from api_contract_helpers import update_paper
import pytest
from test_core_api import client
from test_reader_details import paper, clean_added_records  # noqa: F401  (fixtures)


def patch(pid, **values):
    if 'expected_fields' in values:
        return client.patch('/api/papers/' + pid, json=values)
    return update_paper(client, '/api/papers/' + pid, values)


@pytest.mark.parametrize('field,value', [('year', '99'), ('year', '2020.5'), ('year', '10000'), ('metric_year', 'last year')])
def test_invalid_years_are_rejected_without_partial_write(paper, field, value):
    before = client.get('/api/papers/' + paper['id']).json()
    response = patch(paper['id'], **{field: value, 'remarks': 'must not save'})
    assert response.status_code == 400
    after = client.get('/api/papers/' + paper['id']).json()
    assert after[field] == before[field] and after['remarks'] == before['remarks']


def test_metrics_need_a_metric_year_and_are_saved_as_one_group(paper):
    assert patch(paper['id'], impact_factor='4.2').status_code == 400
    assert patch(paper['id'], quartile='Q1').status_code == 400
    assert patch(paper['id'], impact_factor='abc', metric_year='2024').status_code == 400
    saved = patch(paper['id'], impact_factor='4.2', quartile='Q1', metric_year='2024')
    assert saved.status_code == 200, saved.text
    assert (saved.json()['impact_factor'], saved.json()['quartile'], saved.json()['metric_year']) == ('4.2', 'Q1', '2024')
    assert patch(paper['id'], metric_year='').status_code == 400, 'cannot drop the year while metrics remain'


def test_doi_is_normalized_and_blank_title_rejected(paper):
    assert patch(paper['id'], doi='https://doi.org/10.1000/XYZ').json()['doi'] == '10.1000/XYZ'
    assert patch(paper['id'], title='   ').status_code == 400
    assert patch(paper['id'], year='', title='Kept title').json()['year'] == ''


def test_in_place_title_edit_keeps_id_reading_position_and_notes(paper):
    before = client.get('/api/papers/' + paper['id']).json()
    response = patch(paper['id'], title='Edited in place', expected_fields={'title': before['title']})
    assert response.status_code == 200
    after = client.get('/api/papers/' + paper['id']).json()
    assert after['title'] == 'Edited in place'
    for field in ('id', 'short_id', 'filename', 'page', 'read_offset', 'note_count', 'pages'):
        assert after[field] == before[field], field
    stale = patch(paper['id'], title='Stale write', expected_fields={'title': before['title']})
    assert stale.status_code == 409
    assert client.get('/api/papers/' + paper['id']).json()['title'] == 'Edited in place'
