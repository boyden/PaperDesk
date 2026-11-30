"""Unrecognized nonempty reports must not disable startup or become TTL evidence."""
import json
import sqlite3
import subprocess
import sys
import uuid
from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from backend.app import create_app
from backend.context import AppContext
from backend.library import records
from backend.settings import restore
from backend.storage import retention

APP = Path(__file__).resolve().parents[2]
ANCHOR = 1_800_000_000


def prepare(tmp_path):
    ctx = AppContext(APP, tmp_path / 'library')
    ctx.initialize()
    item = records.create_from_metadata(ctx, {'title': 'Unrelated kept paper'})['paper']
    paper = ctx.paper(item['id'])
    point = ctx.data / restore.POINTS_DIR / 'synthetic-verified.sqlite3'
    point.parent.mkdir(exist_ok=True)
    with ctx.connect() as source, sqlite3.connect(point) as target:
        source.backup(target)
    with patch.object(restore.time, 'time', return_value=ANCHOR):
        report = restore._report(ctx, {'id': uuid.uuid4().hex, 'source': {}}, 'completed', point)
    path = next((ctx.data / restore.REPORTS_DIR).glob('*.json'))
    # Exercise original completed-report registration, not _report's direct marker.
    point.with_suffix('.retention.json').unlink()
    ctx.analysis.close()
    return ctx, paper, point, path, report


INVALID_REPORTS = [
    pytest.param([], id='root-array'),
    pytest.param(None, id='root-null'),
    pytest.param(7, id='root-number'),
    pytest.param('nonempty original material', id='root-string'),
    pytest.param({}, id='missing-created'),
    pytest.param({'created': None}, id='null-created'),
    pytest.param({'created': True}, id='boolean-created'),
    pytest.param({'created': 'unknown'}, id='unknown-created'),
    pytest.param({'created': float('nan')}, id='nonfinite-created'),
    pytest.param({'created': ANCHOR, 'source': ['retained original source']}, id='source-array'),
    pytest.param({'created': ANCHOR, 'source': 'retained original source'}, id='source-string'),
    pytest.param({'created': ANCHOR, 'source': 8}, id='source-number'),
    pytest.param({'created': ANCHOR, 'source': None}, id='source-null'),
    pytest.param({'created': ANCHOR, 'source': False}, id='source-boolean'),
]


@pytest.mark.parametrize('invalid', INVALID_REPORTS)
def test_new_process_preserves_unknown_report_and_other_work(tmp_path, invalid):
    ctx, paper, point, path, original_report = prepare(tmp_path)
    material = {**original_report, **invalid} if isinstance(invalid, dict) and invalid else invalid
    raw = json.dumps(material, ensure_ascii=False).encode()
    path.write_bytes(raw)
    protected_point = point.read_bytes()
    # Keep this in an actual fresh process: import-time mocks cannot hide a
    # failure in AppContext.initialize or a subsequent worker cleanup.
    code = '''
import hashlib,json,sys
from pathlib import Path
sys.path.insert(0,sys.argv[1])
from backend.context import AppContext
from backend.settings import edit_drafts
from backend.storage import retention
c=AppContext(Path(sys.argv[1]),Path(sys.argv[2]))
try:
 c.initialize()
 retention.sweep(c,float(sys.argv[4]))
 p=c.paper(sys.argv[3])
 d=edit_drafts.write(c,'paper:'+p['id'],{'expected_revision':None,'value':{'content':'Other paper remains independently editable'}})
 assert edit_drafts.read(c,'paper:'+p['id'])==d
 print(json.dumps({'started':True,'paper_id':p['id'],'draft_revision':d['revision']}))
finally:c.analysis.close()
'''
    result = subprocess.run([sys.executable, '-B', '-c', code, str(APP), str(ctx.data), paper['id'],
                             str(ANCHOR + retention.SECONDS + 1)],
                            capture_output=True, text=True, timeout=20)
    assert result.returncode == 0, result.stderr
    assert json.loads(result.stdout)['paper_id'] == paper['id']
    assert path.read_bytes() == raw
    assert point.read_bytes() == protected_point
    assert not point.with_suffix('.retention.json').exists()
    # Another actual process can reopen, and the other editor keeps its CAS.
    code = '''
import json,sys
from pathlib import Path
sys.path.insert(0,sys.argv[1])
from backend.context import AppContext
from backend.settings import edit_drafts
c=AppContext(Path(sys.argv[1]),Path(sys.argv[2]))
try:
 c.initialize()
 d=edit_drafts.read(c,'paper:'+sys.argv[3])
 print(json.dumps({'revision':d['revision'],'paper_id':c.paper(sys.argv[3])['id']}))
finally:c.analysis.close()
'''
    reopened = subprocess.run([sys.executable, '-B', '-c', code, str(APP), str(ctx.data), paper['id']],
                              capture_output=True, text=True, timeout=20)
    assert reopened.returncode == 0, reopened.stderr
    assert json.loads(reopened.stdout)['revision'] == json.loads(result.stdout)['draft_revision']
    assert path.read_bytes() == raw
    assert point.read_bytes() == protected_point


def test_real_report_writer_registers_once_and_expires_at_original_boundary(tmp_path):
    ctx, paper, point, path, report = prepare(tmp_path)
    ctx.initialize()
    marker = point.with_suffix('.retention.json')
    assert json.loads(marker.read_text()) == {'verified': ANCHOR}
    before = marker.read_bytes()
    report_before = path.read_bytes()
    restore.register_retention(ctx)
    ctx.initialize()
    assert marker.read_bytes() == before
    retention.sweep(ctx, ANCHOR + retention.SECONDS - .001)
    assert path.read_bytes() == report_before
    assert point.is_file()
    assert ctx.paper(paper['id']) == paper
    retention.sweep(ctx, ANCHOR + retention.SECONDS)
    assert not path.exists()
    assert not point.exists()
    assert not marker.exists()
    assert ctx.paper(paper['id']) == paper
    ctx.analysis.close()


def test_unknown_latest_report_does_not_replace_real_writer_report(tmp_path):
    ctx, paper, point, path, report = prepare(tmp_path)
    original = path.read_bytes()
    unknown = path.parent / 'zzzz-unknown-array.json'
    unknown.write_bytes(b'[]')
    with TestClient(create_app(AppContext(APP, ctx.data))) as client:
        response = client.get('/api/restore/reports')
        assert response.status_code == 200
        assert response.json()['reports'] == [report]
        assert restore.reports(ctx, limit=1)['reports'] == [report]
    assert path.read_bytes() == original
    assert unknown.read_bytes() == b'[]'
    assert ctx.paper(paper['id']) == paper


def test_unknown_reports_do_not_consume_valid_result_limit(tmp_path):
    ctx, paper, point, path, report = prepare(tmp_path)
    original = path.read_bytes()
    unknowns = [path.parent / ('zzzz-unknown-array-' + str(index) + '.json') for index in range(10)]
    for unknown in unknowns:
        unknown.write_bytes(b'[]')
    with TestClient(create_app(AppContext(APP, ctx.data))) as client:
        response = client.get('/api/restore/reports')
        assert response.status_code == 200
        assert response.json()['reports'] == [report]
        assert restore.reports(ctx, limit=1)['reports'] == [report]
    assert path.read_bytes() == original
    assert all(unknown.read_bytes() == b'[]' for unknown in unknowns)
    assert ctx.paper(paper['id']) == paper


def test_unproven_existing_marker_cannot_expire_unknown_report_snapshot(tmp_path):
    ctx, paper, point, path, report = prepare(tmp_path)
    report['source'] = None
    path.write_text(json.dumps(report))
    # Reproduce the exact marker previously derived by register_retention's
    # source=None -> {} coercion; it is not new proof of this report's validity.
    restore._point_deadline(point, ANCHOR)
    marker = point.with_suffix('.retention.json')
    protected = {p: p.read_bytes() for p in (path, point, marker)}
    for now in (ANCHOR + retention.SECONDS - .001, ANCHOR + retention.SECONDS,
                ANCHOR + retention.SECONDS + .001):
        ctx.initialize()
        restore.cleanup_retention(ctx, now)
        assert all(p.read_bytes() == raw for p, raw in protected.items())
        assert ctx.paper(paper['id']) == paper
    ctx.analysis.close()


@pytest.mark.parametrize('material', [
    pytest.param({'created': 10**400, 'source': {}, 'original': 'unknown huge timestamp'}, id='huge-integer'),
    pytest.param({'created': 1_700_000_000, 'original': 'unknown nonempty material, no writer identity'}, id='finite-non-report'),
    pytest.param({'created': float('inf'), 'source': {}, 'original': 'unknown infinite timestamp'}, id='infinity'),
    pytest.param({'created': float('nan'), 'source': {}, 'original': 'unknown NaN timestamp'}, id='nan'),
])
def test_given_unknown_materials_survive_startup_and_do_not_break_report_api(tmp_path, material):
    ctx, paper, point, path, report = prepare(tmp_path)
    unknown = path.parent / 'zzzz-unknown-material.json'
    raw = json.dumps(material).encode()
    unknown.write_bytes(raw)
    with TestClient(create_app(AppContext(APP, ctx.data))) as client:
        response = client.get('/api/restore/reports')
        assert response.status_code == 200
        assert response.json()['reports'] == [report]
        assert unknown.read_bytes() == raw
        assert client.get('/api/papers/' + paper['id']).status_code == 200
    restore.cleanup_retention(ctx, ANCHOR + retention.SECONDS)
    assert unknown.read_bytes() == raw
    assert not path.exists() and not point.exists()
    assert ctx.paper(paper['id']) == paper


def test_unrepresentable_or_nonfinite_marker_time_preserves_point_without_raising(tmp_path):
    for index, value in enumerate((10**400, float('inf'), float('nan'))):
        ctx, paper, point, path, report = prepare(tmp_path / str(index))
        marker = point.with_suffix('.retention.json')
        raw = json.dumps({'verified': value}).encode()
        marker.write_bytes(raw)
        original = point.read_bytes()
        restore.cleanup_retention(ctx, ANCHOR + retention.SECONDS)
        assert point.read_bytes() == original
        assert marker.read_bytes() == raw
        assert ctx.paper(paper['id']) == paper
        ctx.analysis.close()


@pytest.mark.parametrize('status', [[], {}])
def test_non_string_status_is_unknown_material_not_report_api_error(tmp_path, status):
    ctx, paper, point, path, report = prepare(tmp_path)
    unknown = path.parent / 'zzzz-unknown-status.json'
    raw = json.dumps({**report, 'status': status}).encode()
    unknown.write_bytes(raw)
    with TestClient(create_app(AppContext(APP, ctx.data))) as client:
        response = client.get('/api/restore/reports')
        assert response.status_code == 200
        assert response.json()['reports'] == [report]
    assert unknown.read_bytes() == raw
    assert ctx.paper(paper['id']) == paper


def test_report_reader_skips_symlink_without_touching_link_or_original(tmp_path):
    ctx, paper, point, path, report = prepare(tmp_path)
    original = tmp_path / 'user-original-report.json'
    raw = path.read_bytes()
    original.write_bytes(raw)
    link = path.parent / 'zzzz-external-report.json'
    link.symlink_to(original)
    with TestClient(create_app(AppContext(APP, ctx.data))) as client:
        response = client.get('/api/restore/reports')
        assert response.status_code == 200
        assert response.json()['reports'] == [report]
    assert original.read_bytes() == raw
    assert link.is_symlink()
    assert ctx.paper(paper['id']) == paper


@pytest.mark.parametrize('kind', ['identity-only', 'incomplete-summary'])
def test_report_identity_or_incomplete_view_alone_cannot_grant_expiry(tmp_path, kind):
    ctx, paper, point, path, report = prepare(tmp_path)
    if kind == 'identity-only':
        material = {key: report[key] for key in ('id', 'status', 'source', 'created')}
        material['created'] = 1_700_000_000
    else:
        material = {**report, 'summary': {}, 'items': [], 'note_conflicts': [],
                    'attachment_conflicts': [], 'history_reset': []}
    unknown = path.parent / 'zzzz-unknown-report-shape.json'
    raw = json.dumps(material).encode()
    unknown.write_bytes(raw)
    with TestClient(create_app(AppContext(APP, ctx.data))) as client:
        response = client.get('/api/restore/reports')
        assert response.status_code == 200
        assert response.json()['reports'] == [report]
    restore.cleanup_retention(ctx, ANCHOR + retention.SECONDS)
    assert unknown.read_bytes() == raw
    assert ctx.paper(paper['id']) == paper


def test_completed_failed_and_quarantine_writer_reports_remain_readable(tmp_path):
    ctx, paper, point, path, completed = prepare(tmp_path)
    failed = restore._report(ctx, {'id': uuid.uuid4().hex}, 'failed', error='Synthetic restore failure')
    old = ctx.data / restore.STAGING_DIR / uuid.uuid4().hex
    old.mkdir(parents=True)
    raw = b'Unknown old recovery journal retained for review'
    (old / 'original-material').write_bytes(raw)
    identity = old.name
    restore._quarantine(ctx, old)
    with TestClient(create_app(AppContext(APP, ctx.data))) as client:
        response = client.get('/api/restore/reports')
        assert response.status_code == 200
        reports = {report['id']: report for report in response.json()['reports']}
        assert reports[completed['id']] == completed
        assert reports[failed['id']] == failed
        assert reports[identity]['status'] == 'failed'
    assert (ctx.data / restore.QUARANTINE_DIR / identity / 'original-material').read_bytes() == raw
    assert ctx.paper(paper['id']) == paper
