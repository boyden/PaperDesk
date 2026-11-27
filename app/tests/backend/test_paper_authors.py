from export_contract_helpers import markdown_text
"""PD-LIB-016 / PD-DAT-009: authors are one ordered array of names everywhere; old strings convert once."""

from api_contract_helpers import update_paper
import json
import sqlite3

import pytest
from backend.library import rules as library_rules
from backend.storage import schema_upgrades as schema_upgrades
from backend.reading import rules as reading_rules
from test_core_api import client
from test_reader_details import paper, clean_added_records  # noqa: F401  (fixtures)

FIFTY = [f'Author {i:02d}, Jr.' for i in range(50)]


def patch(pid, **values):
    if 'expected_fields' in values:
        return client.patch('/api/papers/' + pid, json=values)
    return update_paper(client, '/api/papers/' + pid, values)


def test_old_strings_convert_once_with_a_recovery_point_and_nothing_else_changes(tmp_path):
    db = tmp_path / 'library.sqlite3'
    c = sqlite3.connect(db)
    c.executescript('''CREATE TABLE papers(id TEXT PRIMARY KEY, title TEXT, authors TEXT DEFAULT '', year TEXT);
      CREATE TABLE notes(id TEXT PRIMARY KEY, paper_id TEXT); CREATE TABLE folders(id TEXT PRIMARY KEY);
      CREATE TABLE paper_folders(paper_id TEXT, folder_id TEXT);''')
    rows = {'a': 'Ada Lovelace; Alan Turing; ', 'b': '', 'c': 'Smith, J., Doe, A.', 'd': 'World Health Organization',
            'e': '["Kept", "Order"]', 'f': 'Same Name; Same Name'}
    c.executemany('INSERT INTO papers VALUES(?,?,?,?)', [(k, 'T' + k, v, '2020') for k, v in rows.items()])
    c.commit(); c.close()
    report = schema_upgrades.authors_list(db, tmp_path, library_rules)
    c = sqlite3.connect(db)
    stored = {pid: json.loads(value) for pid, value in c.execute('SELECT id, authors FROM papers')}
    assert stored == {'a': ['Ada Lovelace', 'Alan Turing'], 'b': [], 'c': ['Smith, J., Doe, A.'], 'd': ['World Health Organization'],
                      'e': ['Kept', 'Order'], 'f': ['Same Name', 'Same Name']}, 'no comma/space guessing; duplicates kept'
    assert report['needs_manual_review'] == ['c'] and report['already_arrays'] == 1 and report['counts']['papers'] == 6
    assert (tmp_path / report['recovery_point']).exists()
    assert dict(c.execute('SELECT id, year FROM papers')) == {k: '2020' for k in rows}
    assert schema_upgrades.authors_list(db, tmp_path, library_rules) is None, 'runs once'


def test_api_takes_and_returns_the_ordered_array_and_rejects_blank_or_text(paper):
    assert paper['authors'] == []
    saved = patch(paper['id'], authors=['  Zed  ', 'Ann', 'Ann'], expected_fields={'authors': []})
    assert saved.status_code == 200, saved.text
    assert saved.json()['authors'] == ['Zed', 'Ann', 'Ann'], 'trimmed, order and duplicates kept'
    assert patch(paper['id'], authors='Zed; Ann').status_code == 400, 'no string protocol'
    assert patch(paper['id'], authors=['Zed', '  ']).status_code == 400, 'blank name is not a deletion'
    conflict = patch(paper['id'], authors=['X'], expected_fields={'authors': ['Ann', 'Zed', 'Ann']})
    assert conflict.status_code == 409, 'order is part of the compare-and-swap'
    assert client.get('/api/papers/' + paper['id']).json()['authors'] == ['Zed', 'Ann', 'Ann']


def test_fifty_authors_with_commas_survive_list_search_and_exports(paper):
    assert patch(paper['id'], authors=FIFTY).status_code == 200
    library = next(p for p in client.get('/api/library').json()['papers'] if p['id'] == paper['id'])
    assert library['authors'] == FIFTY
    # Native BibTeX/RIS no longer synthesizes fields from local metadata.
    assert client.get(f"/api/papers/{paper['id']}/export/bib").status_code == 422
    assert client.get(f"/api/papers/{paper['id']}/citation", params={'style':'ris'}).status_code == 422
    plain = client.get(f"/api/papers/{paper['id']}/citation").json()['text']
    assert ', '.join(FIFTY) in plain
    markdown = client.get(f"/api/papers/{paper['id']}/export/md")
    assert markdown.status_code == 200 and FIFTY[-1] in markdown_text(markdown)


def test_metadata_entry_keeps_every_author_and_rejects_text():
    names = [f'Name {i}' for i in range(40)]
    created = client.post('/api/metadata', json={'title': 'Forty authors', 'authors': names})
    assert created.status_code == 200, created.text
    assert created.json()['paper']['authors'] == names, 'not cut at 30'
    client.delete('/api/papers/' + created.json()['paper']['id'])
    assert client.post('/api/metadata', json={'title': 'Text authors', 'authors': 'A; B'}).status_code == 400


def test_legacy_parser_only_splits_on_the_paperdesk_separator():
    assert library_rules.authors_from_legacy('A; B;') == (['A', 'B'], False)
    assert library_rules.authors_from_legacy('A and B') == (['A and B'], True)
    assert library_rules.authors_from_legacy('   ') == ([], False)


@pytest.mark.parametrize('raw,sent', [
    ('  lack of robustness across\nmedical centers  ', 'lack of robustness across medical centers'),
    ('a\r\nb', 'a b'), ('a\rb', 'a b'), ('a \n\n\t b', 'a b'), ('\t x \t', 'x'),
    ('keep  two\tspaces', 'keep  two\tspaces'), ('literal \\n stays', 'literal \\n stays'), ('co-\nworker', 'co- worker'),
])
def test_selection_send_text_rule(raw, sent):
    assert reading_rules.send_text(raw) == sent
    assert reading_rules.send_text(sent) == sent, 'idempotent'


def test_whitespace_only_selection_is_rejected_before_any_provider(paper):
    response = client.post('/api/translation/preview', json={'paper_id': paper['id'], 'mode': 'translate_selection', 'page': 1, 'selection': ' \n\r\n\t '})
    assert response.status_code == 400
