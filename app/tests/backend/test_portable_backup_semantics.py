"""U11–U14 cloneable synthetic-library tests; real QA artifact replay is archived separately."""
import hashlib
import io
import json
import sqlite3
import stat
import uuid
import zipfile
from pathlib import Path
from unittest.mock import patch

import pytest
import test_core_api  # establishes the isolated backend import path before assembly imports
from backend.notes import service as notes_service
from backend.settings import restore
from backend.storage import library_identity
from test_restore_preview_apply import open_app, upload, note, notes, preview, state, dump
from api_contract_helpers import restore_backup, update_note


def apply_preview(client, raw, source_id=None):
    result = preview(client, raw)
    assert result.status_code == 200, result.text
    body = result.json()
    if not body['source']['confirmed']:
        result = client.post('/api/restore/previews/' + body['id'] + '/choices', json={'source_library_id': source_id or 'new'})
        assert result.status_code == 200, result.text
        body = result.json()
    result = client.post('/api/restore/previews/' + body['id'] + '/apply')
    assert result.status_code == 200, result.text
    return body, result.json()


def db_from(raw, tmp_path):
    z = zipfile.ZipFile(io.BytesIO(raw))
    path = tmp_path / (uuid.uuid4().hex + '.sqlite3')
    path.write_bytes(z.read('library.sqlite3'))
    return z, sqlite3.connect(path)


def test_r4_restore_is_consistent_after_delete_merge_clear_prune_restart_and_undo(tmp_path):
    ctx, source = open_app(tmp_path / 'source')
    target_ctx, target = open_app(tmp_path / 'target')
    with source, target:
        p = upload(source, 'Current chain r4')
        a, b = note(source, p['id'], 'A retained'), note(source, p['id'], 'B restored on request')
        first = source.get('/api/backup').content
        apply_preview(target, first)
        assert target.delete('/api/notes/' + b).status_code == 200
        with target_ctx.connect() as db:
            assert db.execute('SELECT count(*) FROM note_origins WHERE local_note_id=?', (b,)).fetchone()[0] == 0
        assert target.post('/api/papers/' + p['id'] + '/history/undo').status_code == 200
        assert b in notes(target, p['id'])
        # Undo must restore the same origin, not mint an unrelated source identity.
        apply_preview(target, first)
        assert set(notes(target, p['id'])) == {a, b}
        assert target.delete('/api/notes/' + b).status_code == 200
        assert target.post('/api/papers/' + p['id'] + '/history/undo').status_code == 200
        assert target.post('/api/papers/' + p['id'] + '/history/redo').status_code == 200
        _, immediate = apply_preview(target, first)
        assert immediate['summary']['notes']['new'] == 1 and set(notes(target, p['id'])) == {a, b}
        c = note(source, p['id'], 'C merged later')
        second = source.get('/api/backup').content
        assert target.delete('/api/notes/' + b).status_code == 200
        _, merged = apply_preview(target, second)
        assert merged['summary']['notes']['new'] == 2 and set(notes(target, p['id'])) == {a, b, c}
        assert target.get('/api/papers/' + p['id'] + '/history').json()['undo'] == 0
        assert target.delete('/api/notes/' + b).status_code == 200
        for index in range(65):
            assert update_note(target, a, {'content': 'A retained' if index == 64 else 'A edit %d' % index}).status_code == 200
        _, pruned = apply_preview(target, second)
        assert pruned['summary']['notes']['new'] == 1
        assert target.delete('/api/notes/' + b).status_code == 200
        with target_ctx.connect() as db:
            notes_service.reset_history(db, [p['id']])
        _, cleared = apply_preview(target, second)
        assert cleared['summary']['notes']['new'] == 1
        exported = target.get('/api/backup').content
        assert target.delete('/api/notes/' + b).status_code == 200
    target_ctx, target = open_app(tmp_path / 'target')
    third_ctx, third = open_app(tmp_path / 'third')
    with target, third:
        _, restarted = apply_preview(target, second)
        assert restarted['summary']['notes']['new'] == 1
        assert set(notes(target, p['id'])) == {a, b, c}
        _, repeated = apply_preview(target, second)
        assert repeated['summary']['notes']['new'] == 0
        apply_preview(third, exported)
        apply_preview(third, second)
        assert set(notes(third, p['id'])) == {a, b, c}
        choice = preview(target, second).json()
        assert set(choice['choices']) == {'settings_fields'}
        assert target.post('/api/restore/previews/' + choice['id'] + '/choices', json={'restore_deleted': [b]}).status_code == 400


def test_synthetic_v1_restore_readds_missing_note_and_deduplicates_across_packages(tmp_path):
    def legacy(raw):
        path = tmp_path / (uuid.uuid4().hex + '.sqlite3')
        out = io.BytesIO()
        with zipfile.ZipFile(io.BytesIO(raw)) as source:
            path.write_bytes(source.read('library.sqlite3'))
            with sqlite3.connect(path) as c:
                c.execute('DROP TABLE IF EXISTS note_origins')
                c.execute('DROP TABLE IF EXISTS library_identity')
                c.execute('PRAGMA user_version=0')
            with zipfile.ZipFile(out, 'w') as target:
                for member in source.infolist():
                    if member.filename not in {'manifest.json', 'settings.json'}:
                        target.writestr(member.filename, path.read_bytes() if member.filename == 'library.sqlite3' else source.read(member.filename))
                target.writestr('manifest.json', json.dumps({'app': 'PaperDesk', 'version': 1, 'created': 1}))
        return out.getvalue()
    _, source = open_app(tmp_path / 'source')
    _, target = open_app(tmp_path / 'target')
    with source, target:
        p = upload(source, 'Synthetic v1 chain')
        a, b = note(source, p['id'], 'A'), note(source, p['id'], 'B')
        first = legacy(source.get('/api/backup').content)
        shown, _ = apply_preview(target, first)
        sid = shown['source']['library_id']
        assert target.delete('/api/notes/' + b).status_code == 200
        c = note(source, p['id'], 'C')
        later = legacy(source.get('/api/backup').content)
        _, merged = apply_preview(target, later, sid)
        assert merged['summary']['notes']['new'] == 2
        assert set(notes(target, p['id'])) == {a, b, c}
        _, repeated = apply_preview(target, later)
        assert repeated['summary']['notes']['new'] == 0
        assert set(notes(target, p['id'])) == {a, b, c}



def test_portable_settings_defaults_choices_revision_credentials_and_rollback(tmp_path):
    source_ctx, source = open_app(tmp_path / 'source')
    target_ctx, target = open_app(tmp_path / 'target')
    configured_ctx, configured = open_app(tmp_path / 'configured')
    with source, target, configured:
        p = upload(source, 'Settings')
        s = source_ctx.get_settings()
        s.update(translation_target='de', selection_action='toolbar', ai_instructions='Restore my exact instruction',
                 provider='custom', base_url='https://new.example/v1', model='model', api_key='SOURCE-KEY-DO-NOT-EXPORT')
        # Use an existing free-address provider, not a new public setting type.
        from backend.translation.transports import MODEL_SERVICES
        provider = next(k for k, v in MODEL_SERVICES.items() if not v.get('fixed_url'))
        s['provider'] = provider
        source_ctx.settings_path.write_text(json.dumps(s))
        raw = source.get('/api/backup').content
        assert b'SOURCE-KEY-DO-NOT-EXPORT' not in zipfile.ZipFile(io.BytesIO(raw)).read('settings.json')
        apply_preview(target, raw)
        current = target_ctx.get_settings()
        assert current['translation_target'] == 'de' and current['selection_action'] == 'toolbar'
        assert current['ai_instructions'] == 'Restore my exact instruction'
        old = configured_ctx.get_settings()
        old.update(provider=provider, base_url='https://old.example/v1', api_key='TARGET-PRIVATE-KEY', translation_target='fr', ai_instructions='keep current')
        configured_ctx.settings_path.write_text(json.dumps(old))
        body = preview(configured, raw).json()
        assert body['choices']['settings_fields'] == []
        assert configured.post('/api/restore/previews/' + body['id'] + '/apply').status_code == 200
        assert configured_ctx.get_settings()['translation_target'] == 'fr'
        body = preview(configured, raw).json()
        selected = ['provider', 'base_url', 'model', 'translation_target', 'ai_instructions']
        result = configured.post('/api/restore/previews/' + body['id'] + '/choices', json={'settings_fields': selected})
        assert result.status_code == 200, result.text
        original = configured_ctx.settings_path.read_bytes()
        real_place = restore._place_settings
        def changed_then_failed(*args):
            real_place(*args)
            raise OSError('controlled failure after the setting file was replaced')
        with patch.object(restore, '_place_settings', side_effect=changed_then_failed):
            result = configured.post('/api/restore/previews/' + body['id'] + '/apply')
        assert result.status_code == 500
        assert configured_ctx.settings_path.read_bytes() == original
        body = preview(configured, raw).json()
        configured.post('/api/restore/previews/' + body['id'] + '/choices', json={'settings_fields': selected})
        newer = configured_ctx.get_settings(); newer['ai_instructions'] = 'changed elsewhere'
        configured_ctx.settings_path.write_text(json.dumps(newer))
        assert configured.post('/api/restore/previews/' + body['id'] + '/apply').status_code == 409
        assert configured_ctx.get_settings()['ai_instructions'] == 'changed elsewhere'
        assert configured.post('/api/restore/previews/' + body['id'] + '/apply').status_code == 200
        new = configured_ctx.get_settings()
        assert new['base_url'] == 'https://new.example/v1' and not new['api_key']
        assert new['model_profiles'][provider]['key'] == 'TARGET-PRIVATE-KEY'
        assert new['model_profiles'][provider]['base_url'] == 'https://old.example/v1'


def test_fresh_projection_excludes_old_text_and_temporary_secret_but_keeps_current_results(tmp_path):
    ctx, client = open_app(tmp_path / 'source')
    with client:
        p = upload(client, 'Projection')
        old = 'UNIQUE-OLD-NOTE-BODY-' + uuid.uuid4().hex
        nid = note(client, p['id'], old)
        assert update_note(client, nid, {'content': 'current published note'}).status_code == 200
        token = 'SECRET-EPHEMERAL-' + uuid.uuid4().hex
        with ctx.connect() as db:
            db.execute('UPDATE note_creation_receipts SET token=? WHERE note_id=?', (token, nid))
            db.execute('CREATE TABLE private_runtime_secret(value TEXT)')
            db.execute('INSERT INTO private_runtime_secret VALUES(?)', (token,))
        raw = client.get('/api/backup').content
        (tmp_path / 'portable-result.zip').write_bytes(raw)
        z, db = db_from(raw, tmp_path)
        with z, db:
            payload = z.read('library.sqlite3')
            assert old.encode() not in payload and token.encode() not in payload
            tables = {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            assert not tables & {'note_history', 'note_creation_receipts', 'restore_operations', 'private_runtime_secret', 'mcp_writes'}
            assert db.execute('SELECT content FROM notes WHERE id=?', (nid,)).fetchone()[0] == 'current published note'
            assert {'note_origins', 'library_identity'} <= tables
            assert not {'note_deletion_decisions', 'notes_ledger_upgrades'} & tables
            manifest = json.loads(z.read('manifest.json'))
            assert manifest['format_version'] == 3 and manifest['database_schema_version'] == 3
            assert {m['path'] for m in manifest['members']} == set(z.namelist()) - {'manifest.json'}
        body = preview(client, raw).json()
        assert client.post('/api/restore/previews/' + body['id'] + '/apply').status_code == 200
        point = next((ctx.data / restore.POINTS_DIR).glob('*.sqlite3'))
        with sqlite3.connect(point) as db:
            assert db.execute('SELECT count(*) FROM note_history').fetchone()[0] > 0
            assert old in ''.join(r[0] for r in db.execute('SELECT before_json FROM note_history'))


@pytest.mark.parametrize('damage', ['size', 'sha', 'extra', 'missing', 'future', 'schema', 'source', 'traversal', 'symlink', 'duplicate', 'truncated', 'unreviewed_columns'])
def test_bad_packages_never_touch_target(tmp_path, damage):
    ctx, client = open_app(tmp_path / 'source')
    target_ctx, target = open_app(tmp_path / 'target')
    with client, target:
        upload(client, 'Manifest')
        original = client.get('/api/backup').content
        with zipfile.ZipFile(io.BytesIO(original)) as z:
            members = {i.filename: z.read(i.filename) for i in z.infolist()}
        manifest = json.loads(members['manifest.json'])
        if damage == 'unreviewed_columns':
            untrusted = tmp_path / 'untrusted.sqlite3'; untrusted.write_bytes(members['library.sqlite3'])
            with sqlite3.connect(untrusted) as db: db.execute('ALTER TABLE notes ADD COLUMN unreviewed_runtime_key TEXT')
            members['library.sqlite3'] = untrusted.read_bytes()
            for row in manifest['members']:
                if row['path'] == 'library.sqlite3': row.update(size=len(members['library.sqlite3']), sha256=hashlib.sha256(members['library.sqlite3']).hexdigest())
        if damage in {'size', 'sha'}: manifest['members'][0][{'size':'size','sha':'sha256'}[damage]] = 42 if damage == 'size' else '0' * 64
        if damage == 'extra': members['extra.txt'] = b'undeclared'
        if damage == 'missing': members.pop(manifest['members'][0]['path'])
        if damage == 'future': manifest['format_version'] = 999
        if damage == 'schema': manifest['database_schema_version'] = 999
        if damage == 'source': manifest['source_library_id'] = 'sha-is-not-a-library-id'
        if damage == 'traversal': members['pdfs/../escape.pdf'] = b'bad'
        members['manifest.json'] = json.dumps(manifest).encode()
        out = io.BytesIO()
        with zipfile.ZipFile(out, 'w') as z:
            for name, value in members.items(): z.writestr(name, value)
            if damage == 'duplicate': z.writestr('settings.json', b'{}')
            if damage == 'symlink':
                info = zipfile.ZipInfo('alias'); info.create_system = 3; info.external_attr = (stat.S_IFLNK | 0o777) << 16
                z.writestr(info, 'library.sqlite3')
        raw = out.getvalue()[:-20] if damage == 'truncated' else out.getvalue()
        before = dump(target_ctx), state(target_ctx), target_ctx.settings_path.exists()
        result = preview(target, raw)
        assert result.status_code == 400, (damage, result.text)
        assert (dump(target_ctx), state(target_ctx), target_ctx.settings_path.exists()) == before


def test_unrelated_sources_with_same_note_id_do_not_collapse(tmp_path):
    one_ctx, one = open_app(tmp_path / 'one')
    two_ctx, two = open_app(tmp_path / 'two')
    target_ctx, target = open_app(tmp_path / 'target')
    with one, two, target:
        p = upload(one, 'Same paper')
        nid = note(one, p['id'], 'same text is not proof of same source')
        raw = one.get('/api/backup').content
        apply_preview(two, raw)
        # A synthetic independently originated row collides in bare id and PDF, not in source identity.
        with two_ctx.connect() as db:
            sid = library_identity.read(db)
            db.execute('DELETE FROM note_origins')
            db.execute('INSERT INTO note_origins VALUES(?,?,?,?,?,?)', (sid, nid, '', nid, p['id'], 'synthetic-independent'))
        other = two.get('/api/backup').content
        apply_preview(target, raw)
        apply_preview(target, other)
        assert len(notes(target, p['id'])) == 2
        apply_preview(target, other)
        assert len(notes(target, p['id'])) == 2


@pytest.mark.parametrize('after_placement', [False, True])
def test_settings_journal_finishes_on_restart_without_losing_original_restore_point(tmp_path, after_placement):
    from test_restore_preview_apply import Stop
    ctx, source = open_app(tmp_path / 'source')
    target_ctx, target = open_app(tmp_path / 'target')
    with source, target:
        upload(source, 'Interrupted settings placement')
        s = ctx.get_settings(); s.update(translation_target='de', ai_instructions='restart restores this exact instruction')
        ctx.settings_path.write_text(json.dumps(s))
        body = preview(target, source.get('/api/backup').content).json()
        real_place = restore._place_settings
        def stop(*args):
            if after_placement: real_place(*args)
            raise Stop()
        with patch.object(restore, '_place_settings', side_effect=stop):
            with pytest.raises(Stop): restore.apply(target_ctx, body['id'])
        assert list((target_ctx.data / restore.STAGING_DIR).glob('*/apply.json'))
        result = restore.recover(target_ctx)
        assert result['finished'] == 1 and result['pending'] == 0
        assert target_ctx.get_settings()['translation_target'] == 'de'
        assert target_ctx.get_settings()['ai_instructions'] == 'restart restores this exact instruction'
        assert restore.recover(target_ctx)['finished'] == 0
        assert list((target_ctx.data / restore.POINTS_DIR).glob('*.settings-absent'))


def test_deleted_conflict_variant_is_restored_once_and_current_original_is_preserved(tmp_path):
    _, source = open_app(tmp_path / 'source')
    ctx, target = open_app(tmp_path / 'target')
    with source, target:
        p = upload(source, 'Conflict variants')
        nid = note(source, p['id'], 'source original')
        first = source.get('/api/backup').content
        apply_preview(target, first)
        assert update_note(target, nid, {'content': 'local current'}).status_code == 200
        _, result = apply_preview(target, first)
        copy = result['note_conflicts'][0]['copy_id']
        assert target.delete('/api/notes/' + copy).status_code == 200
        with ctx.connect() as db: notes_service.reset_history(db, [p['id']])
        apply_preview(target, first)
        saved = notes(target, p['id'])
        assert set(saved) == {nid, copy} and saved[nid]['content'] == 'local current'
        assert saved[copy]['content'] == 'source original'
        apply_preview(target, first)
        assert set(notes(target, p['id'])) == {nid, copy}


def test_portable_remote_tasks_revoke_dispatch_and_preserve_uncertain_unit_without_execution(tmp_path):
    ctx, source = open_app(tmp_path / 'source')
    target_ctx, target = open_app(tmp_path / 'target')
    with source, target:
        p = upload(source, 'Remote task backup')
        task, unit = uuid.uuid4().hex, uuid.uuid4().hex
        with ctx.connect() as db:
            db.execute('''INSERT INTO remote_translation_tasks(id,paper_id,batch,status,plan_json,config_json,
                settings_fingerprint,generation,dispatch_hash,created,updated) VALUES(?,?,?,?,?,?,?,?,?,?,?)''',
                (task, p['id'], task, 'running', '{"mode":"translate_page"}', '{}', 'fingerprint', 3, 'PRIVATE-DISPATCH-CAPABILITY', 1, 1))
            db.execute('''INSERT INTO remote_translation_units(id,task_id,paper_id,seq,page,kind,original,request_json,status)
                VALUES(?,?,?,?,?,?,?,?,?)''', (unit, task, p['id'], 0, 1, 'translation', 'current in-flight text', '{}', 'running'))
        raw = source.get('/api/backup').content
        z, db = db_from(raw, tmp_path)
        with z, db:
            row = db.execute('SELECT status,dispatch_hash,generation FROM remote_translation_tasks').fetchone()
            assert row == ('paused', '', 4)
            assert db.execute('SELECT status FROM remote_translation_units').fetchone()[0] == 'unknown'
            assert b'PRIVATE-DISPATCH-CAPABILITY' not in z.read('library.sqlite3')
        with ctx.connect() as db:
            assert tuple(db.execute('SELECT status,dispatch_hash,generation FROM remote_translation_tasks').fetchone()) == ('running', 'PRIVATE-DISPATCH-CAPABILITY', 3)
        with patch('httpx.AsyncClient') as transport:
            apply_preview(target, raw)
            transport.assert_not_called()
        with target_ctx.connect() as db:
            assert tuple(db.execute('SELECT status,dispatch_hash,generation FROM remote_translation_tasks').fetchone()) == ('paused', '', 5)
            assert db.execute('SELECT status FROM remote_translation_units').fetchone()[0] == 'unknown'


def test_backup_missing_a_note_does_not_delete_target_current_content(tmp_path):
    _, source = open_app(tmp_path / 'source')
    _, target = open_app(tmp_path / 'target')
    with source, target:
        p = upload(source, 'Deletion decision conflict')
        nid = note(source, p['id'], 'retained on target')
        apply_preview(target, source.get('/api/backup').content)
        assert source.delete('/api/notes/' + nid).status_code == 200
        body, report = apply_preview(target, source.get('/api/backup').content)
        assert 'deletion_decision_conflicts' not in body and 'deleted_notes' not in report
        assert notes(target, p['id'])[nid]['content'] == 'retained on target'


def test_inactive_profile_endpoint_conflict_is_visible_and_preserves_credential_binding(tmp_path):
    from backend.translation.transports import MODEL_SERVICES
    source_ctx, source = open_app(tmp_path / 'source')
    ctx, target = open_app(tmp_path / 'target')
    with source, target:
        provider = next(k for k, v in MODEL_SERVICES.items() if not v.get('fixed_url'))
        s = source_ctx.get_settings(); s['model_profiles'] = {provider: {'base_url': 'https://new.example/v1', 'model': 'incoming'}}
        source_ctx.settings_path.write_text(json.dumps(s))
        t = ctx.get_settings(); t['model_profiles'] = {provider: {'base_url': 'https://old.example/v1', 'model': 'retained', 'key': 'keep-private-binding'}}
        ctx.settings_path.write_text(json.dumps(t))
        body = preview(target, source.get('/api/backup').content).json()
        row = next(f for f in body['settings']['fields'] if f['field'] == 'model_profiles')
        assert row['blocked'] and row['default'] == 'keep'
        response = target.post('/api/restore/previews/' + body['id'] + '/choices', json={'settings_fields': ['model_profiles']})
        assert response.status_code == 400
        assert ctx.get_settings()['model_profiles'][provider] == t['model_profiles'][provider]


def test_r4_current_origin_migration_removes_withdrawn_tables_and_orphans_without_losing_notes(tmp_path):
    from backend.notes import origins
    ctx, client = open_app(tmp_path / 'target')
    with client:
        p = upload(client, 'Remove experimental deletion state')
        nid = note(client, p['id'], 'current note retained')
        missing = uuid.uuid4().hex
        with ctx.connect() as c:
            sid = library_identity.read(c)
            c.execute('DROP TABLE note_origins')
            c.execute('''CREATE TABLE note_origins(source_library_id TEXT,source_note_id TEXT,variant TEXT,
                local_note_id TEXT,paper_id TEXT,provenance TEXT,PRIMARY KEY(source_library_id,source_note_id,variant))''')
            c.executemany('INSERT INTO note_origins VALUES(?,?,?,?,?,?)',
                          [(sid, n, '', n, p['id'], 'synthetic-r3') for n in (nid, missing)])
            c.execute('CREATE TABLE note_deletion_decisions(note_id TEXT)')
            c.execute('INSERT INTO note_deletion_decisions VALUES(?)', (missing,))
            c.execute('CREATE TABLE notes_ledger_upgrades(version TEXT)')
            origins.migrate(c)
            origins.migrate(c)
            tables = {r[0] for r in c.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            assert not {'note_deletion_decisions', 'notes_ledger_upgrades', 'note_origins_previous'} & tables
            assert {r[0] for r in c.execute('SELECT local_note_id FROM note_origins')} == {nid}
            assert any(r[2] == 'notes' and r[3] == 'local_note_id' and r[6] == 'CASCADE' for r in c.execute('PRAGMA foreign_key_list(note_origins)'))
        assert notes(client, p['id'])[nid]['content'] == 'current note retained'


def test_r4_deleting_many_notes_keeps_only_current_origin_rows_and_bounded_undo(tmp_path):
    ctx, client = open_app(tmp_path / 'target')
    with client:
        p = upload(client, 'No permanent deletion list')
        retained = note(client, p['id'], 'one current note')
        for index in range(65):
            nid = note(client, p['id'], 'temporary note %d' % index)
            assert client.delete('/api/notes/' + nid).status_code == 200
        with ctx.connect() as c:
            assert {r[0] for r in c.execute('SELECT local_note_id FROM note_origins')} == {retained}
            assert c.execute('SELECT count(*) FROM note_history WHERE paper_id=?', (p['id'],)).fetchone()[0] == 60
            tables = {r[0] for r in c.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            assert not {'note_deletion_decisions', 'notes_ledger_upgrades'} & tables
