"""Architecture 05 / HOF-20261117-003 M1: paper_folders is the only folder store."""

from api_contract_helpers import update_paper
import io
import json
import sqlite3
import zipfile

from backend.storage import schema_upgrades as schema_upgrades
from test_core_api import client
from test_reader_details import paper, clean_added_records  # noqa: F401  (fixtures)
import pymupdf
from api_contract_helpers import restore_backup


def old_library(path):
    c = sqlite3.connect(path)
    c.executescript('''CREATE TABLE papers(id TEXT PRIMARY KEY, title TEXT, folder_id TEXT DEFAULT '', year TEXT);
      CREATE TABLE notes(id TEXT PRIMARY KEY, paper_id TEXT); CREATE TABLE folders(id TEXT PRIMARY KEY, name TEXT);
      CREATE TABLE paper_folders(paper_id TEXT, folder_id TEXT, PRIMARY KEY(paper_id, folder_id));''')
    c.executemany('INSERT INTO folders VALUES(?,?)', [('f1', 'One'), ('f2', 'Two')])
    c.executemany('INSERT INTO papers VALUES(?,?,?,?)', [('a', 'only column', 'f1', '2020'), ('b', 'both', 'f1', '2021'),
                                                        ('c', 'membership only', '', '2022'), ('d', 'deleted folder', 'gone', '2023')])
    c.executemany('INSERT INTO paper_folders VALUES(?,?)', [('b', 'f2'), ('b', 'f1'), ('c', 'f2')])
    c.commit(); c.close()


def test_old_column_merges_into_memberships_then_is_dropped(tmp_path):
    db = tmp_path / 'library.sqlite3'
    old_library(db)
    report = schema_upgrades.folder_single_source(db, tmp_path)
    c = sqlite3.connect(db)
    assert 'folder_id' not in {r[1] for r in c.execute('PRAGMA table_info(papers)')}
    rows = {}
    for pid, fid in c.execute('SELECT paper_id, folder_id FROM paper_folders ORDER BY rowid'):
        rows.setdefault(pid, []).append(fid)
    assert rows == {'a': ['f1'], 'b': ['f2', 'f1'], 'c': ['f2']}
    assert report['added_memberships'] == ['a'] and report['dangling_old_values'] == ['d']
    assert dict(c.execute('SELECT id, year FROM papers')) == {'a': '2020', 'b': '2021', 'c': '2022', 'd': '2023'}
    assert (tmp_path / report['recovery_point']).exists()
    assert schema_upgrades.folder_single_source(db, tmp_path) is None, 'runs once'


def test_import_into_a_folder_writes_the_membership_and_returns_it():
    folder = client.post('/api/folders', json={'name': 'Import target'}).json()['id']
    doc = pymupdf.open(); doc.new_page().insert_text((50, 70), 'Folder import probe 9f3c'); raw = doc.tobytes(); doc.close()
    response = client.post('/api/import', params={'folder': folder}, files={'file': ('probe.pdf', raw, 'application/pdf')})
    assert response.status_code == 200, response.text
    created = response.json()['paper']
    try:
        assert created['folder_ids'] == [folder] and 'folder_id' not in created
        listed = next(p for p in client.get('/api/library').json()['papers'] if p['id'] == created['id'])
        assert listed['folder_ids'] == [folder]
    finally:
        client.delete('/api/papers/' + created['id']); client.delete('/api/folders/' + folder)


def test_scalar_folder_field_is_rejected_everywhere(paper):
    assert client.patch('/api/papers/' + paper['id'], json={'folder_id': ''}).status_code == 400
    assert client.post('/api/papers/bulk-update', json={'ids': [paper['id']], 'values': {'folder_id': ''}}).status_code == 400


def test_old_backup_with_single_folder_and_text_authors_converts_on_restore(paper):
    folder = client.post('/api/folders', json={'name': 'Old package folder'}).json()['id']
    update_paper(client, '/api/papers/' + paper['id'], {'folder_ids': [folder]})
    backup = client.get('/api/backup').content
    client.delete('/api/papers/' + paper['id'])
    source = io.BytesIO(backup); target = io.BytesIO()
    with zipfile.ZipFile(source) as old, zipfile.ZipFile(target, 'w') as new:
        for item in old.infolist():
            if item.filename == 'settings.json':
                continue  # v1 did not contain portable settings or a current resource manifest.
            data = old.read(item.filename)
            if item.filename == 'manifest.json':
                data = json.dumps({'app': 'PaperDesk', 'version': 1, 'created': 1}).encode()
            if item.filename == 'library.sqlite3':
                import tempfile, pathlib
                with tempfile.TemporaryDirectory() as temp:
                    path = pathlib.Path(temp) / 'db.sqlite3'; path.write_bytes(data)
                    c = sqlite3.connect(path)
                    c.execute("ALTER TABLE papers ADD COLUMN folder_id TEXT DEFAULT ''")
                    c.execute("UPDATE papers SET folder_id=?, authors='Old, A.; Old B' WHERE id=?", (folder, paper['id']))
                    c.execute('DELETE FROM paper_folders WHERE paper_id=?', (paper['id'],))
                    c.commit(); c.close(); data = path.read_bytes()
            new.writestr(item, data)
    assert restore_backup(client, target.getvalue(), 'old.zip').status_code == 200
    restored = client.get('/api/papers/' + paper['id']).json()
    listed = next(p for p in client.get('/api/library').json()['papers'] if p['id'] == paper['id'])
    assert listed['folder_ids'] == [folder] and restored['authors'] == ['Old, A.', 'Old B']
    client.delete('/api/folders/' + folder)
