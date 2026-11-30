"""Current three-tier retention, actual local files and one-time migration boundaries."""
import hashlib
import json
import sqlite3
import time
from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from backend.app import create_app
from backend.context import AppContext
from backend.library import records
from backend.settings import edit_drafts
from backend.shared import request_identity
from backend.shared.errors import Conflict, NotFound
from backend.storage import retention, schema_upgrades
from backend.integrations.mcp.writes import prior_operation
from backend.integrations.mcp.reads import ReadError


@pytest.fixture
def ctx(tmp_path):
    result = AppContext(Path(__file__).resolve().parents[2], tmp_path)
    result.initialize()
    return result


def paper(ctx, title='Kept personal work'):
    return records.create_from_metadata(ctx, {'title': title})['paper']


def key(at, digit='a'):
    return f'r1.{int(at * 1000):013d}.' + digit * 32


def operation(c, op, created, *, status='succeeded', expires=None, result=None):
    c.execute('INSERT INTO mcp_operations VALUES(?,?,?,?,?,?,?,?,?)',
              (op, 'connection', key(created), 'create_note', 'digest', status, json.dumps(result or {'saved': True}), created,
               expires if expires is not None else created + retention.SECONDS))


def test_stable_address_upgrade_preserves_ids_fields_and_recovery_bytes(ctx):
    item = paper(ctx)
    original = ctx.paper(item['id'])
    with ctx.connect() as c:
        c.execute('ALTER TABLE papers ADD COLUMN short_id TEXT')
        c.execute("UPDATE papers SET short_id='abcdef'")
        c.execute('CREATE UNIQUE INDEX papers_short_id_unique ON papers(short_id)')
        c.execute('CREATE TABLE paper_short_ids(short_id TEXT PRIMARY KEY,paper_id TEXT)')
        c.execute('INSERT INTO paper_short_ids VALUES(?,?)', ('abcdef', item['id']))
        c.execute('INSERT INTO paper_short_ids VALUES(?,?)', ('ghijkl', 'b'*32))
    report = schema_upgrades.stable_addresses(ctx.db, ctx.data)
    assert ctx.paper(item['id']) == original
    with ctx.connect() as c:
        assert not c.execute("SELECT 1 FROM sqlite_master WHERE name='paper_short_ids'").fetchone()
        assert 'short_id' not in {r[1] for r in c.execute('PRAGMA table_info(papers)')}
    with sqlite3.connect(ctx.data / report['recovery_point']) as c:
        assert c.execute('PRAGMA integrity_check').fetchone()[0] == 'ok'
        assert c.execute('SELECT short_id FROM papers WHERE id=?', (item['id'],)).fetchone()[0] == 'abcdef'
    assert schema_upgrades.stable_addresses(ctx.db, ctx.data) is None
    with TestClient(create_app(ctx)) as browser:
        assert browser.get('/api/papers/' + item['id']).status_code == 200
        assert browser.get('/api/papers/abcdef').status_code == 404
        assert browser.get('/api/papers/' + item['id']).json()['id'] == item['id']


@pytest.mark.parametrize('delta,removed', [(-0.001, False), (0, True), (0.001, True)])
def test_exact_30_day_file_and_receipt_boundary(ctx, delta, removed):
    start = 1_800_000_000
    file = ctx.data / 'restore-reports' / 'report.json'
    file.parent.mkdir(); file.write_text('{"private":"local only"}')
    retention.register(ctx, file, 'report', generated=start, verified=start)
    with ctx.connect() as c:
        operation(c, 'receipt', start)
    retention.sweep(ctx, start + retention.SECONDS + delta)
    assert file.exists() is not removed
    with ctx.connect() as c:
        assert bool(c.execute("SELECT 1 FROM mcp_operations WHERE operation_id='receipt'").fetchone()) is not removed
        assert bool(c.execute('SELECT 1 FROM retention_files').fetchone()) is not removed


def test_ended_task_uses_finish_time_and_unfinished_restore_and_inputs_have_no_ttl(ctx):
    now = 1_800_000_000
    with ctx.connect() as c:
        operation(c, 'active', now - retention.SECONDS * 2, status='task')
        c.execute('INSERT INTO mcp_tasks(operation_id,connection_id,kind,status,total,result_json,created,updated) VALUES(?,?,?,?,?,?,?,?)',
                  ('active', 'connection', 'translation', 'running', 1, '{}', now-retention.SECONDS*2, now))
    input_value = {'draft': {'content': 'Unsaved thought with reliable source'}}
    edit_drafts.write(ctx, 'settings-model', {'expected_revision': None, 'value': input_value})
    snapshot = ctx.data / 'unfinished.sqlite3'; snapshot.write_bytes(b'recovery input')
    retention.register(ctx, snapshot, 'restore', generated=now-retention.SECONDS*100)
    retention.sweep(ctx, now)
    assert snapshot.read_bytes() == b'recovery input'
    assert edit_drafts.read(ctx, 'settings-model')['value'] == input_value
    with ctx.connect() as c:
        assert c.execute("SELECT 1 FROM mcp_tasks WHERE operation_id='active'").fetchone()
        c.execute("UPDATE mcp_tasks SET status='succeeded',finished_at=? WHERE operation_id='active'", (now,))
    retention.sweep(ctx, now+retention.SECONDS-.001)
    with ctx.connect() as c:
        assert c.execute("SELECT 1 FROM mcp_tasks WHERE operation_id='active'").fetchone()
    retention.sweep(ctx, now+retention.SECONDS)
    with ctx.connect() as c:
        assert not c.execute("SELECT 1 FROM mcp_tasks WHERE operation_id='active'").fetchone()


def test_key_cannot_execute_after_receipt_removed_but_valid_retry_returns_same(ctx):
    now = 1_800_000_000
    with ctx.connect() as c:
        operation(c, 'old', now-retention.SECONDS)
    retention.sweep(ctx, now)
    with ctx.connect() as c:
        with pytest.raises(ReadError) as failure:
            prior_operation(c, 'connection', key(now-retention.SECONDS), 'create_note', 'digest', now)
        assert failure.value.code == 'OPERATION_EXPIRED'
        assert not c.execute('SELECT * FROM mcp_operations').fetchall()
        operation(c, 'new', now-1)
        assert prior_operation(c, 'connection', key(now-1), 'create_note', 'digest', now)['operation_id'] == 'new'
        with pytest.raises(ReadError):
            prior_operation(c, 'connection', key(now-1), 'create_note', 'another payload', now)
    with pytest.raises(ValueError):
        request_identity.require_executable(key(now+301), now)


def test_clear_removes_actual_file_and_late_clear_keeps_new_input(ctx):
    item = paper(ctx)
    name = 'note-new:' + item['id'] + ':source'
    first = edit_drafts.write(ctx, name, {'expected_revision': None, 'value': {'draft': {'content': 'A'}}})
    assert len(list((ctx.data/'edit-drafts').glob('*.json'))) == 1
    assert edit_drafts.write(ctx, name, {'expected_revision': first['revision']}, clear=True) == {'value': None, 'revision': None}
    assert not list((ctx.data/'edit-drafts').glob('*.json'))
    newer = edit_drafts.write(ctx, name, {'expected_revision': None, 'value': {'draft': {'content': 'B'}}})
    with pytest.raises(Conflict):
        edit_drafts.write(ctx, name, {'expected_revision': first['revision']}, clear=True)
    assert edit_drafts.read(ctx, name) == newer


def test_paper_delete_removes_target_draft_artifact_copies_and_late_write_but_keeps_other_work(ctx):
    target, kept = paper(ctx, 'Target'), paper(ctx, 'Other')
    kept_original = ctx.paper(kept['id'])
    draft = 'paper:' + target['id']
    old = edit_drafts.write(ctx, draft, {'expected_revision': None, 'value': {'draft': {'title': 'Target pending'}}})
    other = edit_drafts.write(ctx, 'paper:'+kept['id'], {'expected_revision': None, 'value': {'draft': {'title': 'Other pending'}}})
    artifact = ctx.data/'mcp-exports'/('a'*32); artifact.mkdir(parents=True);(artifact/'notes.md').write_text('Target and other exported copy')
    with ctx.connect() as c:
        operation(c, 'mixed', time.time(), result={'items':[{'paper_id':target['id'],'content':'Target content'}, {'paper_id':kept['id'],'content':'Other content'}]})
        c.execute('INSERT INTO mcp_artifacts VALUES(?,?,?,?,?,?,?,?,?,?)', ('a'*32,'connection','mixed','notes.md','text/markdown',30,'digest',json.dumps({'paper_ids':[target['id'],kept['id']]}),time.time(),time.time()+retention.SECONDS))
    assert records.delete_paper(ctx, target['id']) == {'ok':True}
    assert not artifact.exists()
    assert ctx.paper(kept['id']) == kept_original
    assert edit_drafts.read(ctx, 'paper:'+kept['id']) == other
    with pytest.raises(NotFound):
        edit_drafts.write(ctx, draft, {'expected_revision': old['revision'], 'value': {'draft': {'title':'late'}}})
    with ctx.connect() as c:
        result=json.loads(c.execute("SELECT result_json FROM mcp_operations WHERE operation_id='mixed'").fetchone()[0])
        assert result == {'items':[{'paper_id':kept['id'],'content':'Other content'}]}
        assert c.execute('SELECT COUNT(*) FROM mcp_artifacts').fetchone()[0] == 0
    assert not any(json.loads(path.read_text()).get('paper_id')==target['id'] for path in (ctx.data/'edit-drafts').glob('*.json'))


def test_idle_background_cleans_without_next_request_and_restart_does_not_renew(ctx):
    start = 1_800_000_000
    file = ctx.data/'report.json';file.write_text('ended report')
    retention.register(ctx,file,'report',generated=start,verified=start)
    clock=[start+retention.SECONDS-1]
    worker=retention.Worker(ctx, interval=.02, clock=lambda:clock[0]);worker.start()
    try:
        assert file.exists()
        clock[0]+=1
        deadline=time.monotonic()+2
        while file.exists() and time.monotonic()<deadline:
            time.sleep(.01)
        assert not file.exists()
        assert worker.error is None
    finally:
        worker.close()
    unknown=ctx.data/'before-unknown.sqlite3';unknown.write_bytes(b'unknown original')
    ctx.migrate_retention();retention.sweep(ctx,start+retention.SECONDS*10)
    assert unknown.read_bytes()==b'unknown original'


def test_one_time_request_conversion_keeps_identity_and_original_expiry(ctx):
    original='old-request-uuid'
    with ctx.connect() as c:
        c.execute('INSERT INTO extension_imports VALUES(?,?,?,?,?)', ('connection',original,'a'*32,'imported',1_800_000_000))
    ctx.migrate_retention()
    with ctx.connect() as c:
        row=c.execute('SELECT * FROM extension_imports').fetchone()
        assert row['request_id']==request_identity.upgrade(original) and row['created']==1_800_000_000
    with pytest.raises(ValueError):
        request_identity.require_executable(row['request_id'])
    ctx.migrate_retention()
    with ctx.connect() as c:
        assert c.execute('SELECT COUNT(*) FROM extension_imports').fetchone()[0]==1


@pytest.mark.parametrize('delta,kept', [(-.001, True), (0, False), (.001, False)])
def test_existing_number_mapping_starts_at_actual_delete_not_upgrade_read_or_restart(ctx, delta, kept):
    item=paper(ctx)
    deleted_at=1_800_000_000
    with ctx.connect() as c:
        c.execute('INSERT INTO paper_number_reservations VALUES(?,?,NULL)', ('abcdef',item['id']))
        c.execute('INSERT INTO paper_number_reservations VALUES(?,?,NULL)', ('ghijkl','f'*32))
    with patch('backend.storage.retention.time.time',return_value=deleted_at):
        assert records.delete_paper(ctx,item['id'])['ok']
    ctx.migrate_retention()  # neither viewing nor restarting rewrites the deletion clock
    with ctx.connect() as c:
        assert c.execute("SELECT deleted_at FROM paper_number_reservations WHERE code='abcdef'").fetchone()[0]==deleted_at
    retention.sweep(ctx,deleted_at+retention.SECONDS+delta)
    with ctx.connect() as c:
        assert bool(c.execute("SELECT 1 FROM paper_number_reservations WHERE code='abcdef'").fetchone()) is kept
        assert c.execute("SELECT deleted_at FROM paper_number_reservations WHERE code='ghijkl'").fetchone()[0] is None


def test_future_key_cannot_outlive_the_terminal_receipt_window():
    now=1_800_000_000
    with pytest.raises(ValueError):
        request_identity.require_executable(key(now+.001),now)


def test_web_upload_old_key_cannot_recreate_a_paper_after_delete_or_after_expiry(ctx):
    import pymupdf
    from backend.library import pending_imports
    with pymupdf.open() as pdf:
        page=pdf.new_page();page.insert_text((50,50),'A bounded upload example');pdf.set_metadata({'title':'A bounded upload example'});raw=pdf.tobytes()
    token=key(time.time()-1)
    created=pending_imports.upload(ctx,raw,'original.pdf',token)
    pid=created['paper']['id']
    assert pending_imports.upload(ctx,raw,'original.pdf',token)['paper']['id']==pid
    records.delete_paper(ctx,pid)
    assert pending_imports.upload(ctx,raw,'original.pdf',token)['status']=='deleted'
    with ctx.connect() as c:
        assert c.execute('SELECT COUNT(*) FROM papers').fetchone()[0]==0
        c.execute('DELETE FROM library_uploads')
    old=key(time.time()-retention.SECONDS-1)
    with pytest.raises(Conflict):pending_imports.upload(ctx,raw,'original.pdf',old)
    with ctx.connect() as c:assert c.execute('SELECT COUNT(*) FROM papers').fetchone()[0]==0


def test_browser_checkpoint_preserves_actual_preferences_and_expires_from_verification(ctx):
    from backend.settings import client_state
    identity='c'*32
    values={'paperdesk.reader.zoom.'+'a'*32:'{"mode":"manual","scale":150}', 'paperdesk.reader.layout.'+'b'*32:'布局'}
    start=1_800_000_000
    with patch('backend.settings.client_state.time.time',return_value=start):
        response=client_state.checkpoint(ctx,identity,{'preferences':values})
    path=ctx.data/'client-migration-points'/(identity+'.json')
    actual=json.loads(path.read_text());assert actual['preferences']==values
    expected=hashlib.sha256(json.dumps(values,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()).hexdigest()
    assert response['sha256']==expected
    # A repeated ensure cannot replace the preserved original.
    assert client_state.checkpoint(ctx,identity,{'preferences':{}})['sha256']==expected
    retention.sweep(ctx,start+retention.SECONDS*2);assert path.exists()
    with patch('backend.settings.client_state.time.time',return_value=start+100):
        client_state.checkpoint(ctx,identity,{'verified':True})
    with patch('backend.settings.client_state.time.time',return_value=start+200):
        client_state.checkpoint(ctx,identity,{'verified':True});client_state.recover(ctx)
    retention.sweep(ctx,start+100+retention.SECONDS-.001);assert path.exists()
    retention.sweep(ctx,start+100+retention.SECONDS);assert not path.exists()


def test_active_request_remains_queryable_beyond_start_window_and_terminal_expiry_is_exact(ctx):
    from backend.integrations.mcp.retention import operation_expired
    now=1_800_000_000
    with ctx.connect() as c:
        operation(c,'long',now-retention.SECONDS*2,status='task')
        c.execute('INSERT INTO mcp_tasks(operation_id,connection_id,kind,status,total,result_json,created,updated) VALUES(?,?,?,?,?,?,?,?)',
                  ('long','connection','import_pdf','running',1,'{}',now-retention.SECONDS*2,now))
        row=c.execute("SELECT * FROM mcp_operations WHERE operation_id='long'").fetchone()
        assert not operation_expired(c,row,now)
        assert prior_operation(c,'connection',row['request_id'],'create_note','digest',now)['operation_id']=='long'
        c.execute("UPDATE mcp_tasks SET status='failed',finished_at=? WHERE operation_id='long'",(now,))
        assert not operation_expired(c,row,now+retention.SECONDS-.001)
        assert operation_expired(c,row,now+retention.SECONDS)


def test_failed_cache_cleanup_is_retried_without_restoring_deleted_paper_or_touching_another(ctx,monkeypatch):
    from backend.analysis import service
    target,kept=paper(ctx,'Target'),paper(ctx,'Keep')
    with ctx.connect() as c:c.execute('UPDATE papers SET sha256=? WHERE id=?',('a'*64,target['id']))
    real=ctx.analysis.forget
    def fail(_):raise OSError('controlled locked cache')
    monkeypatch.setattr(ctx.analysis,'forget',fail)
    deleted=records.delete_paper(ctx,target['id'])
    assert deleted['deleted'] and not deleted['ok']
    with ctx.connect() as c:assert c.execute('SELECT sha256 FROM analysis_deletions').fetchone()[0]=='a'*64
    assert ctx.paper(kept['id'])['id']==kept['id']
    monkeypatch.setattr(ctx.analysis,'forget',real)
    retention.sweep(ctx)
    with ctx.connect() as c:assert not c.execute('SELECT 1 FROM analysis_deletions').fetchone()


def test_conflicting_historical_numbers_abort_upgrade_and_keep_original_model(ctx):
    item=paper(ctx)
    with ctx.connect() as c:
        c.execute('ALTER TABLE papers ADD COLUMN short_id TEXT')
        c.execute("UPDATE papers SET short_id='abcdef'")
        c.execute('CREATE TABLE paper_short_ids(short_id TEXT PRIMARY KEY,paper_id TEXT)')
        c.execute('INSERT INTO paper_short_ids VALUES(?,?)',('abcdef','f'*32))
    with pytest.raises(schema_upgrades.UpgradeError):schema_upgrades.stable_addresses(ctx.db,ctx.data)
    with ctx.connect() as c:
        assert c.execute('SELECT short_id FROM papers WHERE id=?',(item['id'],)).fetchone()[0]=='abcdef'
        assert c.execute('SELECT paper_id FROM paper_short_ids').fetchone()[0]=='f'*32


def test_bad_browser_recovery_copy_is_preserved_and_cannot_be_marked_verified(ctx):
    from backend.settings import client_state
    from backend.shared.errors import OperationFailed
    identity='d'*32
    client_state.checkpoint(ctx,identity,{'preferences':{}})
    path=ctx.data/'client-migration-points'/(identity+'.json')
    path.write_bytes(b'broken original checkpoint')
    with pytest.raises(OperationFailed):client_state.checkpoint(ctx,identity,{'verified':True})
    client_state.recover(ctx)
    retention.sweep(ctx,time.time()+retention.SECONDS*10)
    assert path.read_bytes()==b'broken original checkpoint'


def test_converted_legacy_backup_copy_expires_after_settlement_but_user_original_remains(ctx,tmp_path):
    from backend.settings import restore
    original=tmp_path/'my-backup.zip';original.write_bytes(b'user owned backup')
    digest=hashlib.sha256(original.read_bytes()).hexdigest()
    folder=ctx.data/'restore-staging'/('e'*32);folder.mkdir(parents=True)
    (folder/'original.zip').write_bytes(original.read_bytes())
    state={'operation_id':'completed','meta':{'source':{'legacy':True,'original_sha256':digest}}}
    at=1_800_000_000
    with patch('backend.settings.restore.time.time',return_value=at):restore._settle(ctx,folder,state)
    kept=ctx.data/'restore-reports'/'imports'/(digest+'.zip')
    restore.cleanup_retention(ctx,at+retention.SECONDS-.001);assert kept.exists()
    restore.cleanup_retention(ctx,at+retention.SECONDS);assert not kept.exists()
    assert original.read_bytes()==b'user owned backup'


def test_deleting_paper_redacts_ended_mcp_receipt_without_extending_its_deadline(ctx):
    from backend.integrations.mcp import retention as mcp_retention
    item=paper(ctx);ended=1_800_000_000
    with ctx.connect() as c:
        operation(c,'reader',ended-100,status='command')
        # Only the fields read by the retention owner matter here; use the actual current schema defaults.
        columns={r[1] for r in c.execute('PRAGMA table_info(mcp_reader_commands)')}
        assert 'finished_at' in columns
        # Translation bindings also tie an operation to its paper with a terminal task.
        c.execute('INSERT INTO mcp_tasks(operation_id,connection_id,kind,status,total,result_json,created,updated,finished_at) VALUES(?,?,?,?,?,?,?,?,?)',
                  ('reader','connection','translation','succeeded',1,'{}',ended-100,ended,ended))
        c.execute('INSERT INTO mcp_translation_bindings(operation_id,connection_id,paper_id,task_id) VALUES(?,?,?,?)',
                  ('reader','connection',item['id'],'gone-task'))
        with patch('backend.integrations.mcp.retention.time.time',return_value=ended+retention.SECONDS+1):mcp_retention.delete_paper(ctx,c,item['id'])
        row=c.execute("SELECT expires,result_json FROM mcp_operations WHERE operation_id='reader'").fetchone()
        assert row['expires']==ended+retention.SECONDS and json.loads(row['result_json'])=={'deleted':True}


def test_a_matching_pdf_does_not_prove_an_undecided_upload_has_finished(ctx):
    from backend.library import pending_imports
    item=paper(ctx)
    raw=b'%PDF-1.4 still waiting for a user decision'
    digest=hashlib.sha256(raw).hexdigest()
    with ctx.connect() as c:c.execute('UPDATE papers SET sha256=? WHERE id=?',(digest,item['id']))
    token=key(time.time()-1)
    folder=ctx.data/pending_imports.STAGING_DIR;folder.mkdir()
    path=pending_imports._path(ctx,pending_imports.LOCAL,token)
    original={'owner':pending_imports.LOCAL,'key':token,'size':len(raw),'created':1,'sha256':digest,'folder_ids':['unsaved-choice']}
    path.write_text(json.dumps(original));path.with_suffix('.pdf').write_bytes(raw)
    assert pending_imports.recover(ctx,ctx.completed_imports())=={'kept':1,'removed':0}
    ctx.initialize()
    assert json.loads(path.read_text())==original and path.with_suffix('.pdf').read_bytes()==raw
