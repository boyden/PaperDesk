"""Synthetic database tests for the authorized reading-position correction tool."""
import hashlib
import json
from pathlib import Path
import sqlite3
import subprocess
import sys
import time

import pytest

APP = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(APP))
from backend.reading import rules as reading_rules
from backend.reading import service as reading_service
from backend.reading.opening_position import opening_position

SCRIPT = APP / 'scripts/correct_reading_positions.py'
FORMAL_PLAN = APP / 'scripts/reading_position_plans/hof-20261118-005.json'
POSITION = ('page', 'read_offset', 'reading_progress', 'last_read_at', 'read_position_known', 'read_position_evidence')
AFTER = {'page': 1, 'read_offset': 0.0, 'reading_progress': 0.0, 'read_position_known': 0,
         'read_position_evidence': reading_rules.CORRECTED_EVIDENCE}


def derived(pages, last, **changes):
    row = {'status': 'done', 'pages': pages, 'page': pages, 'read_offset': 0.0, 'reading_progress': 100.0,
           'last_read_at': last, 'read_position_known': None, 'read_position_evidence': ''}
    row.update(changes)
    return row


PAPERS = {
    'aaaa': derived(12, 1700000000.0),                                    # legacy derived last page -> fix
    'bbbb': derived(10, 1700000001.0),                                    # later real reading (below) -> skip
    'cccc': derived(9, 1700000002.0, page=4, reading_progress=33.3),      # drifted from recorded values -> skip
    'dddd': derived(8, 1700000003.0),                                     # explicit 50% source -> not the derived rule
    'eeee': derived(7, 1700000004.0),                                     # not in the plan -> untouched
}
SOURCE_PROGRESS = {'aaaa': None, 'bbbb': None, 'cccc': None, 'dddd': 50, 'eeee': None}


@pytest.fixture
def library(tmp_path):
    database = tmp_path / 'library.sqlite3'
    with sqlite3.connect(database) as c:
        c.executescript('''
            CREATE TABLE papers(id TEXT PRIMARY KEY, short_id TEXT, title TEXT, filename TEXT, pages INTEGER,
              status TEXT, page INTEGER DEFAULT 1, read_offset REAL DEFAULT 0, reading_progress REAL DEFAULT 0,
              last_read_at REAL DEFAULT 0, read_position_known INTEGER DEFAULT NULL,
              read_position_evidence TEXT DEFAULT '', updated REAL);
            CREATE TABLE readpaper_sources(source_id TEXT PRIMARY KEY, paper_id TEXT NOT NULL REFERENCES papers(id),
              source_json TEXT NOT NULL);
            CREATE TABLE notes(id TEXT PRIMARY KEY, paper_id TEXT, content TEXT, payload BLOB);''')
        for pid, row in PAPERS.items():
            c.execute('INSERT INTO papers VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',
                      (pid, pid[:3], 'Synthetic ' + pid, pid + '.pdf', row['pages'], row['status'], row['page'],
                       row['read_offset'], row['reading_progress'], row['last_read_at'], row['read_position_known'],
                       row['read_position_evidence'], row['last_read_at'] + 1))
            record = {'readingStatus': 'READ', 'progress': SOURCE_PROGRESS[pid], 'lastReadTime': '2023-11-14T22:13:20Z'}
            c.execute('INSERT INTO readpaper_sources VALUES(?,?,?)', ('s-' + pid, pid, json.dumps([record])))
            c.execute('INSERT INTO notes VALUES(?,?,?,?)', ('n-' + pid, pid, 'note ' + pid, bytes([1, 2, 3])))
        # A later real reading save after the plan was recorded.
        c.execute("UPDATE papers SET page=3,read_offset=.25,reading_progress=22.5,last_read_at=1800000000,"
                  "read_position_known=1,read_position_evidence='pdf:scroll' WHERE id='bbbb'")
    plan = tmp_path / 'plan.json'
    targets = [{'paper_id': pid, 'short_id': pid[:3], 'before': PAPERS[pid]} for pid in ('aaaa', 'bbbb', 'cccc', 'dddd')]
    targets[2]['before'] = derived(9, 1700000002.0)
    targets.append({'paper_id': 'ffff', 'short_id': 'fff', 'before': derived(5, 1.0)})
    plan.write_text(json.dumps({'plan_id': 'TEST', 'require_assessment': 'legacy_derived_needs_review',
                                'after': AFTER, 'targets': targets}))
    return database, plan, tmp_path


def run(*args):
    return subprocess.run([sys.executable, str(SCRIPT), *map(str, args)], capture_output=True, text=True, timeout=60)


def rows(database):
    with sqlite3.connect(database) as c:
        c.row_factory = sqlite3.Row
        return {r['id']: dict(r) for r in c.execute('SELECT * FROM papers')}


def dump(database):
    with sqlite3.connect(database) as c:
        return list(c.iterdump())


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def statuses(report):
    return {i['paper_id']: (i['status'], i.get('reason')) for i in report['items']}


EXPECTED = {'bbbb': ('skipped', 'local_reading_evidence'), 'cccc': ('skipped', 'before_mismatch'),
            'dddd': ('skipped', 'assessment_mismatch'), 'ffff': ('skipped', 'paper_missing')}


def test_dry_run_is_read_only(library):
    database, plan, tmp = library
    before = sha(database)
    done = run('--database', database, '--plan', plan, '--report', tmp / 'dry.json')
    assert done.returncode == 0, done.stderr
    report = json.loads((tmp / 'dry.json').read_text())
    assert report['mode'] == 'dry_run' and report['applied'] == 0 and report['connection_changes'] == 0
    assert report['integrity_check'] == 'ok' and sha(database) == before
    found = statuses(report)
    assert found['aaaa'] == ('would_apply', None)
    assert {k: v for k, v in found.items() if k != 'aaaa'} == EXPECTED
    assert next(i for i in report['items'] if i['paper_id'] == 'cccc')['fields'] == ['page', 'reading_progress']


def test_apply_backs_up_changes_only_position_fields_and_is_idempotent(library):
    database, plan, tmp = library
    original, original_dump = rows(database), dump(database)
    done = run('--database', database, '--plan', plan, '--report', tmp / 'apply.json', '--backup', tmp / 'backup.sqlite3', '--apply')
    assert done.returncode == 0, done.stderr
    report = json.loads((tmp / 'apply.json').read_text())
    assert report['applied'] == 1 and statuses(report)['aaaa'] == ('applied', None)
    assert all(report['verification'].values()) and report['integrity_check_after'] == 'ok'
    assert report['foreign_key_violations'] == 0
    assert dump(tmp / 'backup.sqlite3') == original_dump and report['backup']['matches_pre_apply_digest']
    assert report['backup']['sha256'] == sha(tmp / 'backup.sqlite3')
    current = rows(database)
    fixed = current['aaaa']
    for field, value in AFTER.items():
        assert fixed[field] == value
    for field in set(fixed) - set(AFTER):
        assert fixed[field] == original['aaaa'][field]  # last_read_at, status, updated, title...
    assert {k: v for k, v in current.items() if k != 'aaaa'} == {k: v for k, v in original.items() if k != 'aaaa'}

    # The corrected paper opens at page 1 top without a resume prompt or warning,
    # and the read-only impact review no longer lists it as needing review.
    with sqlite3.connect(database) as c:
        c.row_factory = sqlite3.Row
        records, error = reading_service.source_records(c, 'aaaa')
        assessment = reading_rules.position_evidence(fixed, records, error)
        review = {i['paper_id']: i['action'] for i in reading_service.impact_review(c)['items']}
    assert assessment == {'known': False, 'evidence': 'legacy_derived_corrected', 'warnings': []}
    opened = opening_position(fixed, server_now=time.time(), position_known=assessment['known'])
    assert (opened['initial_page'], opened['initial_offset'], opened['resume'], opened['reason']) == (1, 0, None, 'unknown_position')
    assert review['aaaa'] == 'no_recorded_position'

    # Second run: nothing to write, no backup, byte-identical database.
    stable = sha(database)
    again = run('--database', database, '--plan', plan, '--report', tmp / 'again.json', '--backup', tmp / 'backup-2.sqlite3', '--apply')
    assert again.returncode == 0, again.stderr
    second = json.loads((tmp / 'again.json').read_text())
    assert second['applied'] == 0 and second['backup'] is None and not (tmp / 'backup-2.sqlite3').exists()
    assert statuses(second)['aaaa'] == ('already_corrected', None) and sha(database) == stable


def test_revert_plan_restores_exact_before_values(library):
    database, plan, tmp = library
    original_dump = dump(database)
    assert run('--database', database, '--plan', plan, '--report', tmp / 'apply.json', '--backup', tmp / 'b1.sqlite3', '--apply').returncode == 0
    revert = tmp / 'apply.revert-plan.json'
    assert json.loads(revert.read_text())['targets'][0]['after']['page'] == 12
    done = run('--database', database, '--plan', revert, '--report', tmp / 'revert.json', '--backup', tmp / 'b2.sqlite3', '--apply')
    assert done.returncode == 0, done.stderr
    assert json.loads((tmp / 'revert.json').read_text())['applied'] == 1
    assert dump(database) == original_dump


def test_drift_between_plan_and_apply_is_never_overwritten(library):
    database, plan, tmp = library
    with sqlite3.connect(database) as c:
        c.execute("UPDATE papers SET page=5,read_offset=.5,read_position_known=1,read_position_evidence='pdf:selection' WHERE id='aaaa'")
    snapshot = sha(database)
    done = run('--database', database, '--plan', plan, '--report', tmp / 'apply.json', '--backup', tmp / 'b.sqlite3', '--apply')
    assert done.returncode == 0, done.stderr
    report = json.loads((tmp / 'apply.json').read_text())
    assert report['applied'] == 0 and statuses(report)['aaaa'] == ('skipped', 'local_reading_evidence')
    assert sha(database) == snapshot and not (tmp / 'b.sqlite3').exists()


def test_cli_refuses_unsafe_arguments(library, tmp_path):
    database, plan, tmp = library
    assert run('--database', database, '--plan', plan, '--report', tmp / 'r.json', '--apply').returncode != 0
    (tmp / 'exists.json').write_text('{}')
    assert run('--database', database, '--plan', plan, '--report', tmp / 'exists.json').returncode != 0
    (tmp / 'old.sqlite3').write_bytes(b'')
    assert run('--database', database, '--plan', plan, '--report', tmp / 'r2.json', '--backup', tmp / 'old.sqlite3', '--apply').returncode != 0
    bad = tmp / 'bad-plan.json'
    bad.write_text(json.dumps({'after': {'title': 'x'}, 'targets': [{'paper_id': 'aaaa', 'before': PAPERS['aaaa']}]}))
    assert run('--database', database, '--plan', bad, '--report', tmp / 'r3.json').returncode != 0


def test_formal_plan_targets_only_the_authorized_seven():
    plan = json.loads(FORMAL_PLAN.read_text())
    assert plan['plan_id'] == 'HOF-20261118-005' and plan['after'] == AFTER
    assert plan['require_assessment'] == 'legacy_derived_needs_review'
    assert sorted(t['paper_id'] for t in plan['targets']) == [
        '12e82ea477785da59f663f868a7ebb8f', '314619dc7ef6506a988f278f6f1cfda8', '526ba8ab6897533ea055534775418704',
        '69a5777df59b5ea4bb3c8c2ff4c22905', '7313d15e4de85ee0bbdaf72be3dca489', 'b303a5fa24a95437ae8dc61a2a9c8eb0',
        'cf7f08a6316e53ccaef5750137d81d9e']
    for target in plan['targets']:
        before = target['before']
        assert before['status'] == 'done' and before['page'] == before['pages'] and before['read_offset'] == 0
        assert before['reading_progress'] == 100 and before['read_position_known'] is None
        assert before['read_position_evidence'] == '' and before['last_read_at'] > 0
