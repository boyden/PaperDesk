"""PD-LIB-011 / PD-DAT-009: the separate favourite flag is discarded, never converted, with a recovery point."""
import json
import sqlite3

import pytest
from backend.storage import schema_upgrades as schema_upgrades
from test_workflows import client


def old_library(path):
    c = sqlite3.connect(path)
    c.executescript('''
      CREATE TABLE papers(id TEXT PRIMARY KEY, title TEXT, starred INTEGER DEFAULT 0, importance INTEGER DEFAULT 0, page INTEGER DEFAULT 1);
      CREATE TABLE notes(id TEXT PRIMARY KEY, paper_id TEXT, content TEXT);
      CREATE TABLE folders(id TEXT PRIMARY KEY, name TEXT);
      CREATE TABLE paper_folders(paper_id TEXT, folder_id TEXT, PRIMARY KEY(paper_id, folder_id));
    ''')
    rows = [(f'p{star}{importance}', f'Paper {star}/{importance}', star, importance, 3) for star in (0, 1) for importance in (0, 1, 3, 5)]
    c.executemany('INSERT INTO papers VALUES(?,?,?,?,?)', rows)
    c.executemany('INSERT INTO notes VALUES(?,?,?)', [(f'n{i}', rows[i % len(rows)][0], 'keep') for i in range(12)])
    c.execute("INSERT INTO folders VALUES('f','Folder')")
    c.executemany('INSERT INTO paper_folders VALUES(?,?)', [(row[0], 'f') for row in rows[:5]])
    c.commit()
    c.close()
    return {row[0]: row[3] for row in rows}


def test_stars_are_dropped_importance_and_counts_kept_and_a_recovery_point_exists(tmp_path):
    db = tmp_path / 'library.sqlite3'
    importance = old_library(db)
    report = schema_upgrades.remove_starred(db, tmp_path)
    c = sqlite3.connect(db)
    assert 'starred' not in {r[1] for r in c.execute('PRAGMA table_info(papers)')}
    assert dict(c.execute('SELECT id, importance FROM papers')) == importance, 'stars never change importance'
    assert c.execute('SELECT COUNT(*) FROM notes').fetchone()[0] == 12
    assert c.execute('SELECT COUNT(*) FROM paper_folders').fetchone()[0] == 5
    stored = json.loads(c.execute("SELECT report FROM schema_upgrades WHERE id='remove-starred'").fetchone()[0])
    assert stored == report and report['discarded_starred_papers'] == 4 and report['converted_to'] is None
    assert report['counts'] == {'papers': 8, 'notes': 12, 'folders': 1, 'paper_folders': 5}
    recovery = sqlite3.connect(tmp_path / report['recovery_point'])
    assert recovery.execute('SELECT COUNT(*) FROM papers WHERE starred=1').fetchone()[0] == 4, 'old marks stay only in the recovery point'
    assert schema_upgrades.remove_starred(db, tmp_path) is None, 'a second start does nothing'
    assert len(list(tmp_path.glob('before-remove-starred-*.sqlite3'))) == 1


def test_failed_check_rolls_back_and_stops(tmp_path, monkeypatch):
    db = tmp_path / 'library.sqlite3'
    old_library(db)
    digests = iter(['before', 'after-differs'])
    monkeypatch.setattr(schema_upgrades, '_importance_digest', lambda c: next(digests))
    with pytest.raises(schema_upgrades.UpgradeError):
        schema_upgrades.remove_starred(db, tmp_path)
    c = sqlite3.connect(db)
    assert 'starred' in {r[1] for r in c.execute('PRAGMA table_info(papers)')}, 'nothing half-applied'
    assert not c.execute("SELECT name FROM sqlite_master WHERE name='schema_upgrades'").fetchone()


def test_current_app_has_no_star_field_in_schema_api_or_patch():
    from backend import app as backend
    with backend.ctx.connect() as c:
        assert 'starred' not in {r[1] for r in c.execute('PRAGMA table_info(papers)')}
    papers = client.get('/api/library').json()['papers']
    assert all('starred' not in paper for paper in papers)
