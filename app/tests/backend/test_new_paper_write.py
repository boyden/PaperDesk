"""One new-paper write for manual creation, ReadPaper import and restore (ENG-20261120-016 stage C).

Each entry keeps its own author rule and field limits; the stored values below are the ones each entry stored
before the shared `records.new_paper_row` / `records.insert_paper` existed.
"""
import io
import json
import re
import sqlite3
import zipfile
from pathlib import Path

from fastapi.testclient import TestClient

# test_core_api points PAPERDESK_DATA at a temporary directory before the assembly is imported.
import test_core_api  # noqa: F401
from backend.app import create_app
from backend.context import AppContext
from backend.integrations.readpaper.importer import merge_export
from backend.library.readpaper_sources import stable
from backend.library import records
from api_contract_helpers import restore_backup

APP = Path(__file__).resolve().parents[2]
COLUMNS = ('title', 'authors', 'year', 'journal', 'doi', 'abstract', 'tags', 'remarks', 'importance', 'read_position_known', 'read_position_evidence')


def stored(ctx, pid):
    with ctx.connect() as c:
        row = c.execute('SELECT * FROM papers WHERE id=?', (pid,)).fetchone()
    assert re.fullmatch(r'[a-f0-9]{32}', row['id'])
    return {k: row[k] for k in COLUMNS}


def test_author_rules_per_entry():
    assert records.new_paper_row({'authors': [' Ada ', 'Bob']})['authors'] == '["Ada", "Bob"]'
    assert records.new_paper_row({'authors': ['', ' x '], 'tags': ['a', '标签']}, 'source') == {'authors': '["x"]', 'tags': '["a", "标签"]'}
    assert records.new_paper_row({'authors': 'Old, A.; Old B'}, 'legacy')['authors'] == '["Old, A.", "Old B"]'
    assert records.new_paper_row({'title': '  kept  ', 'tags': '[]'}, 'legacy') == {'title': '  kept  ', 'tags': '[]'}


def test_manual_readpaper_and_restore_store_the_same_values_as_before(tmp_path):
    ctx = AppContext(APP, tmp_path / 'lib')
    with TestClient(create_app(ctx)) as client:
        # Manual creation: trimmed title, strict author list, str()-and-cut year/journal/DOI.
        made = client.post('/api/metadata', json={'title': '  Manual  ', 'authors': [' Ada ', 'Bob'], 'year': 20245, 'journal': 'J', 'doi': ' 10.1/x '})
        assert made.status_code == 200 and made.json()['duplicate'] is False
        assert stored(ctx, made.json()['paper']['id']) == dict(title='Manual', authors='["Ada", "Bob"]', year='20245', journal='J', doi='10.1/x',
            abstract='', tags='[]', remarks='', importance=0, read_position_known=None, read_position_evidence='')
        blank = client.post('/api/metadata', json={'title': 'Blank author', 'authors': ['Ada', ' ']})
        assert (blank.status_code, blank.json()['detail']) == (400, '作者姓名不能为空；原资料未修改')
        assert client.post('/api/metadata', json={'title': 'Again', 'authors': [' '], 'doi': '10.1/X'}).json()['duplicate'] is True

        # ReadPaper import without a PDF: source author rule, untruncated title, clamped importance, tag JSON.
        export = tmp_path / 'readpaper.zip'
        doc = {'id': 'rp1', 'docName': '  Imported title  ', 'displayAuthors': [{'given': 'Ada', 'family': 'L'}, ' ', 'Bob '],
               'importanceScore': '9', 'remark': 'note', 'metaDoi': '10.2/y', 'venue': 'V', 'displayPublishDate': 'May 2019',
               'classifyRelations': [{'classifyId': 't'}], 'paper': {'abstract': 'abs'}}
        with zipfile.ZipFile(export, 'w') as z:
            z.writestr('data.json', json.dumps({'docFolders': [], 'docs': [doc], 'classifys': [{'id': 't', 'name': '标签'}]}))
        with ctx.connect() as c:
            assert merge_export(c, export, ctx.data)['added'] == 1
        assert stored(ctx, stable('paper', 'rp1')) == dict(title='Imported title', authors='["Ada L", "Bob"]', year='2019', journal='V', doi='10.2/y',
            abstract='abs', tags='["标签"]', remarks='note', importance=5, read_position_known=0, read_position_evidence='source_progress_missing')

        # Restore: legacy author text converted once, every other content field copied as stored; retired address removed.
        backup = client.get('/api/backup').content
        restored_id = 'ab' * 16
        source, target = io.BytesIO(backup), io.BytesIO()
        with zipfile.ZipFile(source) as old, zipfile.ZipFile(target, 'w') as new:
            for item in old.infolist():
                if item.filename == 'settings.json':
                    continue  # Construct v1 at the import boundary; do not forge a current hash manifest.
                data = old.read(item.filename)
                if item.filename == 'manifest.json':
                    data = json.dumps({'app': 'PaperDesk', 'version': 1, 'created': 1}).encode()
                if item.filename == 'library.sqlite3':
                    path = tmp_path / 'old.sqlite3'
                    path.write_bytes(data)
                    c = sqlite3.connect(path)
                    c.execute('ALTER TABLE papers ADD COLUMN short_id TEXT')
                    c.execute("INSERT INTO papers(id,title,authors,year,importance,tags,short_id) VALUES(?,?,?,?,?,?,?)",
                              (restored_id, '  Restored  ', 'Old, A.; Old B', '19999', 7, '["x"]', 'qwerty'))
                    c.commit()
                    c.close()
                    data = path.read_bytes()
                new.writestr(item, data)
    fresh = AppContext(APP, tmp_path / 'restored')
    with TestClient(create_app(fresh)) as client:
        result = restore_backup(client, target.getvalue(), 'old.zip')
        assert result.json()['summary']['papers']['new'] == 3, result.text
    assert stored(fresh, restored_id) == dict(title='  Restored  ', authors='["Old, A.", "Old B"]', year='19999', journal='', doi='',
        abstract='', tags='["x"]', remarks='', importance=7, read_position_known=None, read_position_evidence='')
    assert stored(fresh, made.json()['paper']['id']) == stored(ctx, made.json()['paper']['id'])
    assert stored(fresh, stable('paper', 'rp1')) == stored(ctx, stable('paper', 'rp1'))
    with fresh.connect() as c:
        assert 'short_id' not in {r[1] for r in c.execute('PRAGMA table_info(papers)')}
