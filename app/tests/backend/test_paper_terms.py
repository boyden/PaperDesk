"""PD-LIB-017: keywords and affiliations are additive, manually edited bibliographic lists."""

from api_contract_helpers import update_paper
import io
import json
import pathlib
import sqlite3
import tempfile
import zipfile

from backend.context import AppContext
from test_core_api import client
from test_reader_details import paper, clean_added_records  # noqa: F401  (fixtures)
from api_contract_helpers import restore_backup


def patch(pid, **values):
    if 'expected_fields' in values:
        return client.patch('/api/papers/' + pid, json=values)
    return update_paper(client, '/api/papers/' + pid, values)


def test_upgrade_only_adds_nullable_columns_and_old_rows_stay_readable(tmp_path):
    data = tmp_path / 'data'
    data.mkdir()
    first = AppContext(tmp_path, data)
    first.initialize()
    with first.connect() as c:
        c.execute('ALTER TABLE papers DROP COLUMN keywords')
        c.execute('ALTER TABLE papers DROP COLUMN affiliations')
        c.execute("INSERT INTO papers(id,title,authors,year,journal,tags) VALUES('old','Old paper','[\"A\"]','2019','J','[\"t\"]')")
        before = dict(c.execute('SELECT * FROM papers WHERE id=?', ('old',)).fetchone())
    ctx = AppContext(tmp_path, data)
    ctx.initialize()
    with ctx.connect() as c:
        columns = {r[1]: r for r in c.execute('PRAGMA table_info(papers)')}
        row = dict(c.execute('SELECT * FROM papers WHERE id=?', ('old',)).fetchone())
        from backend.library.records import library_rows
        listed = library_rows(c)[0]
    assert columns['keywords'][2] == 'TEXT' and columns['keywords'][3] == 0 and columns['keywords'][4] is None
    assert columns['affiliations'][4] is None, 'nullable, no default: no existing row is rewritten'
    assert {k: v for k, v in row.items() if k not in ('keywords', 'affiliations', 'short_id')} == {k: v for k, v in before.items() if k != 'short_id'}
    assert row['keywords'] is None and row['affiliations'] is None
    assert listed['keywords'] == [] and listed['affiliations'] == [] and listed['authors'] == ['A'] and listed['tags'] == ['t']
    assert not list(data.glob('before-*')), 'no recovery point needed: nothing is converted'


def test_edit_cleans_lists_and_uses_compare_and_swap(paper):
    assert paper['keywords'] == [] and paper['affiliations'] == []
    saved = patch(paper['id'], keywords=[' deep learning ', '', 'MRI', 'deep learning'], affiliations=['Dept. A, Univ X'],
                  expected_fields={'keywords': [], 'affiliations': []})
    assert saved.status_code == 200, saved.text
    assert saved.json()['keywords'] == ['deep learning', 'MRI'] and saved.json()['affiliations'] == ['Dept. A, Univ X']
    stale = patch(paper['id'], keywords=['other'], expected_fields={'keywords': []})
    assert stale.status_code == 409 and 'keywords' in stale.text
    assert patch(paper['id'], keywords='deep learning; MRI').status_code == 400, 'no string protocol'
    assert patch(paper['id'], affiliations=['x' * 501]).status_code == 400
    fresh = client.get('/api/papers/' + paper['id']).json()
    assert fresh['keywords'] == ['deep learning', 'MRI'] and fresh['affiliations'] == ['Dept. A, Univ X']
    assert patch(paper['id'], keywords=[], expected_fields={'keywords': ['deep learning', 'MRI']}).json()['keywords'] == []


def test_exports_and_backup_round_trip_keep_the_lists(paper):
    patch(paper['id'], keywords=['MRI', 'Segmentation'], affiliations=['Univ X', 'Hospital Y'])
    # Local list edits remain in the library/backup; unavailable native references
    # must not be manufactured with an assumed publication type.
    assert client.get(f"/api/papers/{paper['id']}/export/bib").status_code == 422
    assert client.get(f"/api/papers/{paper['id']}/citation", params={'style':'ris'}).status_code == 422
    backup = client.get('/api/backup').content
    client.delete('/api/papers/' + paper['id'])
    assert restore_backup(client, backup, 'backup.zip').status_code == 200
    restored = client.get('/api/papers/' + paper['id']).json()
    assert restored['keywords'] == ['MRI', 'Segmentation'] and restored['affiliations'] == ['Univ X', 'Hospital Y']


def test_old_backup_without_the_columns_restores_with_empty_lists(paper):
    backup = client.get('/api/backup').content
    client.delete('/api/papers/' + paper['id'])
    source, target = io.BytesIO(backup), io.BytesIO()
    with zipfile.ZipFile(source) as old, zipfile.ZipFile(target, 'w') as new:
        for item in old.infolist():
            if item.filename == 'settings.json':
                continue
            data = old.read(item.filename)
            if item.filename == 'manifest.json':
                data = json.dumps({'app': 'PaperDesk', 'version': 1, 'created': 1}).encode()
            if item.filename == 'library.sqlite3':
                with tempfile.TemporaryDirectory() as temp:
                    path = pathlib.Path(temp) / 'db.sqlite3'
                    path.write_bytes(data)
                    c = sqlite3.connect(path)
                    c.execute('ALTER TABLE papers DROP COLUMN keywords')
                    c.execute('ALTER TABLE papers DROP COLUMN affiliations')
                    c.commit(); c.close()
                    data = path.read_bytes()
            new.writestr(item, data)
    assert restore_backup(client, target.getvalue(), 'old.zip').status_code == 200
    restored = client.get('/api/papers/' + paper['id']).json()
    assert restored['keywords'] == [] and restored['affiliations'] == [] and restored['title'] == paper['title']


def test_paper_dto_lists_the_fields_for_mcp():
    from backend.integrations.mcp import reads as mcp_reads
    from backend.integrations.mcp import writes as mcp_writes
    assert {'keywords', 'affiliations'} <= set(mcp_reads.PAPER_FIELDS) and {'keywords', 'affiliations'} <= set(mcp_writes.PAPER_PATCH)
    assert json.dumps(mcp_reads._paper({'id': 'x', 'keywords': ['k'], 'affiliations': []}))
