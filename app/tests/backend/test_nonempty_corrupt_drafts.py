"""GEN004: a damaged draft stays preserved without disabling unrelated work."""
import hashlib
import json
import os
import subprocess
import sys
import uuid
from pathlib import Path

import pymupdf
import pytest
from fastapi.testclient import TestClient

from backend.app import create_app
from backend.context import AppContext
from backend.library import pdf_import, records
from backend.notes import service as notes
from backend.settings import edit_drafts

MESSAGE = '未保存的修改尚未恢复，原始材料已保留；已保存内容仍可查看。'


@pytest.fixture(params=['json', 'utf8', 'root-list', 'root-null', 'root-number', 'root-string', 'missing-value'])
def damaged(request, tmp_path):
    app = Path(sys.modules[AppContext.__module__].__file__).resolve().parents[1]
    ctx = AppContext(app, tmp_path / 'library')
    ctx.initialize()
    papers, note_ids, originals = [], [], []
    for label in ('A', 'B'):
        doc = pymupdf.open()
        doc.new_page().insert_text((40, 70), 'Nonempty draft synthetic ' + label)
        raw = doc.tobytes(); doc.close()
        original = tmp_path / ('user-original-' + label + '.pdf')
        original.write_bytes(raw); originals.append(original)
        paper = pdf_import.ingest(ctx, raw, label + '.pdf', source=('local', ''))['paper']
        papers.append(paper)
        note_ids.append(notes.create_note(ctx, {'paper_id': paper['id'], 'kind': 'summary', 'page': 1,
            'content': label + ' confirmed saved content', 'creation_token': uuid.uuid4().hex})['id'])
    a, b = papers
    akey = 'note-new:' + a['id'] + ':' + uuid.uuid4().hex
    bkey = 'paper:' + b['id']
    valid = edit_drafts.write(ctx, akey, {'expected_revision': None,
        'value': {'draft': {'content': 'Pending A input 中文内容', 'title': 'Unconfirmed change'}}})
    bdraft = edit_drafts.write(ctx, bkey, {'expected_revision': None,
        'value': {'draft': {'title': 'B complete pending input'}}})
    path = ctx.data / 'edit-drafts' / (hashlib.sha256(akey.encode()).hexdigest() + '.json')
    raw = path.read_bytes()
    if request.param == 'json':
        broken = raw[:-1]
    elif request.param == 'utf8':
        # Keep only the first byte of the second Chinese multibyte character.
        offset = raw.index('中文'.encode()) + len('中'.encode()) + 1
        broken = raw[:offset]
    elif request.param == 'root-list':
        broken = b'[]'
    elif request.param == 'root-null':
        broken = b'null'
    elif request.param == 'root-number':
        broken = b'7'
    elif request.param == 'root-string':
        broken = b'"nonempty root material"'
    else:
        broken = json.dumps({'revision': valid['revision'], 'key': akey, 'paper_id': a['id'],
                             'unconfirmed_material': 'Tracked nonempty material without a value field'}).encode()
    path.write_bytes(broken)
    protected = {p: p.read_bytes() for p in [*originals, *(ctx.files / p['filename'] for p in papers)]}
    yield {'ctx': ctx, 'a': a, 'b': b, 'note_ids': note_ids, 'akey': akey, 'bkey': bkey,
           'a_revision': valid['revision'], 'bdraft': bdraft, 'path': path, 'broken': broken,
           'protected': protected}
    ctx.analysis.close()


def assert_preserved(case):
    assert case['path'].read_bytes() == case['broken']
    assert all(p.read_bytes() == raw for p, raw in case['protected'].items())


def test_affected_key_reports_unrestored_input_and_cannot_overwrite_or_clear(damaged):
    c = damaged; client = TestClient(create_app(c['ctx']), raise_server_exceptions=False)
    url = '/api/edit-drafts/' + c['akey']
    attempts = [client.get(url),
        client.put(url, json={'expected_revision': None, 'value': {'draft': {'content': 'replacement'}}}),
        client.put(url, json={'expected_revision': c['a_revision'], 'value': {'draft': {'content': 'replacement'}}}),
        client.request('DELETE', url, json={'expected_revision': c['a_revision']})]
    assert all(r.status_code == 500 and r.json() == {'detail': MESSAGE} for r in attempts)
    assert client.get(url).json() == {'detail': MESSAGE}
    assert client.get('/api/edit-drafts/' + c['bkey']).json() == c['bdraft']
    saved = client.get('/api/notes', params={'paper_id': c['a']['id']}).json()
    assert len(saved) == 1 and saved[0]['id'] == c['note_ids'][0]
    assert saved[0]['content'] == 'A confirmed saved content'
    assert_preserved(c)


def test_new_process_can_start_keep_bad_material_and_edit_other_paper_then_restart(damaged):
    c = damaged; ctx = c['ctx']
    code = '''
import json,sys
from pathlib import Path
from fastapi.testclient import TestClient
from backend.app import create_app
from backend.context import AppContext
s=json.loads(sys.argv[1]);ctx=AppContext(Path(s['app']),Path(s['data']))
with TestClient(create_app(ctx)) as client:
    assert client.get('/api/health').status_code==200
    assert ctx.draft_migration['damaged']==1
    assert ctx.draft_migration['converted']==0
    assert client.get('/api/papers/'+s['a']).status_code==200
    assert client.get('/api/papers/'+s['b']).status_code==200
    bad=client.get('/api/edit-drafts/'+s['akey'])
    assert bad.status_code==500 and bad.json()=={'detail':s['message']}
    b=client.get('/api/edit-drafts/'+s['bkey']).json()
    note=next(n for n in client.get('/api/notes',params={'paper_id':s['b']}).json() if n['id']==s['bnid'])
    if s['write']:
        assert b==s['bdraft']
        updated=client.put('/api/edit-drafts/'+s['bkey'],json={'expected_revision':b['revision'],'value':{'draft':{'title':'B edited while A is damaged'}}})
        assert updated.status_code==200
        assert updated.json()['revision']!=b['revision']
        assert client.put('/api/edit-drafts/'+s['bkey'],json={'expected_revision':b['revision'],'value':{'draft':{'title':'stale B'}}}).status_code==409
        assert client.patch('/api/notes/'+s['bnid'],json={'content':'B saved independently','expected_fields':{'content':note['content']}}).status_code==200
        b=updated.json()
    else:
        assert b==s['bdraft'] and note['content']=='B saved independently'
    a=client.get('/api/notes',params={'paper_id':s['a']}).json()
    assert len(a)==1 and a[0]['content']=='A confirmed saved content'
    print(json.dumps({'bdraft':b,'started':True,'migration':ctx.draft_migration}))
'''
    spec = {'app': str(ctx.root), 'data': str(ctx.data), 'a': c['a']['id'], 'b': c['b']['id'],
            'akey': c['akey'], 'bkey': c['bkey'], 'bnid': c['note_ids'][1], 'bdraft': c['bdraft'],
            'message': MESSAGE, 'write': True}
    env = {**os.environ, 'PYTHONPATH': str(ctx.root), 'PAPERDESK_DATA': str(ctx.data.parent / 'unused-default')}
    for writing in (True, False):
        spec['write'] = writing
        run = subprocess.run([sys.executable, '-B', '-c', code, json.dumps(spec)],
                             capture_output=True, text=True, env=env, timeout=30)
        assert run.returncode == 0, run.stdout + run.stderr
        result = json.loads(run.stdout)
        assert result['started'] is True
        spec['bdraft'] = result['bdraft']
        assert_preserved(c)


def test_unrelated_paper_delete_does_not_guess_or_delete_corrupt_draft_owner(damaged):
    c = damaged; ctx = c['ctx']
    unknown = ctx.data / 'edit-drafts' / 'unattributed-damaged-material.json'
    unknown.write_bytes(b'{"unknown_nonempty":')
    client = TestClient(create_app(ctx), raise_server_exceptions=False)
    result = client.delete('/api/papers/' + c['b']['id'])
    assert result.status_code == 200, result.text
    assert client.get('/api/papers/' + c['b']['id']).status_code == 404
    assert unknown.read_bytes() == b'{"unknown_nonempty":'
    assert c['path'].read_bytes() == c['broken']
    assert ctx.paper(c['a']['id'])['id'] == c['a']['id']
    assert (ctx.files / c['a']['filename']).read_bytes() == c['protected'][ctx.files / c['a']['filename']]
    for path, value in c['protected'].items():
        if path.parent != ctx.files:
            assert path.read_bytes() == value


def test_actual_read_oserror_is_not_silently_classified_as_corrupt_json(damaged, monkeypatch):
    c = damaged; original = Path.read_text
    def denied(path, *args, **kwargs):
        if path == c['path']:
            raise PermissionError('controlled file read denied')
        return original(path, *args, **kwargs)
    monkeypatch.setattr(Path, 'read_text', denied)
    with pytest.raises(PermissionError):
        edit_drafts.migrate(c['ctx'])
    assert_preserved(c)


@pytest.mark.parametrize('variant', ['missing-revision', 'null-revision', 'bool-revision', 'negative-revision',
    'invalid-uuid', 'uuid-null', 'legacy-null-with-extra-material', 'unknown-current-outer-field',
    'object-key', 'object-paper-id', 'wrong-key-hash', 'wrong-paper-owner'])
def test_invalid_serialized_record_never_becomes_empty_or_overwrites_input(tmp_path, variant):
    app = Path(sys.modules[AppContext.__module__].__file__).resolve().parents[1]
    ctx = AppContext(app, tmp_path / 'library'); ctx.initialize()
    a, b, target = [records.create_from_metadata(ctx, {'title': 'Shape ' + label})['paper']
                    for label in ('A', 'B', 'independent delete target')]
    key = 'paper:' + a['id']; bkey = 'paper:' + b['id']
    edit_drafts.write(ctx, key, {'expected_revision': None, 'value': {'draft': {'title': 'A original'}}})
    bdraft = edit_drafts.write(ctx, bkey, {'expected_revision': None, 'value': {'draft': {'title': 'B input'}}})
    path = ctx.data / 'edit-drafts' / (hashlib.sha256(key.encode()).hexdigest() + '.json')
    stored = json.loads(path.read_bytes())
    if variant == 'missing-revision': stored.pop('revision')
    elif variant == 'null-revision': stored['revision'] = None
    elif variant == 'bool-revision': stored['revision'] = True
    elif variant == 'negative-revision': stored['revision'] = -1
    elif variant == 'invalid-uuid': stored['revision'] = 'not-a-revision'
    elif variant == 'uuid-null': stored['value'] = None
    elif variant == 'legacy-null-with-extra-material': stored = {'revision': 2, 'value': None, 'tracked_input': 'must retain'}
    elif variant == 'unknown-current-outer-field': stored['tracked_input'] = 'must retain unknown outer content'
    elif variant == 'object-key': stored['key'] = {'key': key}
    elif variant == 'object-paper-id': stored['paper_id'] = {'id': a['id']}
    elif variant == 'wrong-key-hash': stored['key'] = bkey
    elif variant == 'wrong-paper-owner': stored['paper_id'] = b['id']
    raw = json.dumps(stored).encode(); path.write_bytes(raw)
    migrated = edit_drafts.migrate(ctx)
    assert migrated['damaged'] == 1 and migrated['converted'] == migrated['empty'] == 0
    assert path.read_bytes() == raw
    client = TestClient(create_app(ctx), raise_server_exceptions=False)
    url = '/api/edit-drafts/' + key
    assert client.get(url).json() == {'detail': MESSAGE}
    assert client.put(url, json={'expected_revision': None, 'value': {}}).json() == {'detail': MESSAGE}
    assert client.request('DELETE', url, json={'expected_revision': None}).json() == {'detail': MESSAGE}
    assert client.delete('/api/papers/' + target['id']).status_code == 200
    assert path.read_bytes() == raw
    assert edit_drafts.read(ctx, bkey) == bdraft
    assert ctx.paper(a['id'])['id'] == a['id'] and ctx.paper(b['id'])['id'] == b['id']
    ctx.analysis.close()


@pytest.mark.parametrize('revision', [0, 3])
def test_documented_legacy_clear_record_is_empty_only_with_exact_old_writer_shape(tmp_path, revision):
    app = Path(sys.modules[AppContext.__module__].__file__).resolve().parents[1]
    ctx = AppContext(app, tmp_path / 'library'); ctx.initialize()
    key = 'settings-model'; folder = ctx.data / 'edit-drafts'; folder.mkdir(exist_ok=True)
    path = folder / (hashlib.sha256(key.encode()).hexdigest() + '.json')
    path.write_text(json.dumps({'revision': revision, 'value': None}))
    result = edit_drafts.migrate(ctx)
    assert result['empty'] == 1 and result['damaged'] == result['converted'] == 0
    assert not path.exists()
    assert edit_drafts.read(ctx, key) == {'revision': None, 'value': None}
    ctx.analysis.close()


def test_legacy_nonempty_migrates_once_and_current_unattributed_metadata_remains_readable(tmp_path):
    app = Path(sys.modules[AppContext.__module__].__file__).resolve().parents[1]
    ctx = AppContext(app, tmp_path / 'library'); ctx.initialize()
    key = 'settings-model'; folder = ctx.data / 'edit-drafts'; folder.mkdir(exist_ok=True)
    path = folder / (hashlib.sha256(key.encode()).hexdigest() + '.json')
    value = {'draft': {'title': 'Legacy exact pending input'}}
    path.write_text(json.dumps({'revision': 2, 'value': value}))
    client = TestClient(create_app(ctx), raise_server_exceptions=False)
    assert client.get('/api/edit-drafts/' + key).json() == {'detail': MESSAGE}
    assert edit_drafts.migrate(ctx)['converted'] == 1
    current = edit_drafts.read(ctx, key)
    assert current['value'] == value and len(current['revision']) == 32
    original = path.read_bytes()
    assert edit_drafts.migrate(ctx)['converted'] == 0 and path.read_bytes() == original
    # An already migrated, reliably content-preserved record may have no owner.
    stored = json.loads(original); stored.update(key=None, paper_id=None)
    path.write_text(json.dumps(stored)); unattributed = path.read_bytes()
    assert edit_drafts.migrate(ctx)['unattributed'] == 1
    assert path.read_bytes() == unattributed and edit_drafts.read(ctx, key) == current
    ctx.analysis.close()


@pytest.mark.parametrize('owner_matches', [True, False], ids=['recognized-positive-int-control', 'wrong-owner-stays-unknown'])
def test_recognized_positive_int_metadata_control_migrates_once_only_with_reliable_owner(tmp_path, owner_matches):
    app = Path(sys.modules[AppContext.__module__].__file__).resolve().parents[1]
    ctx = AppContext(app, tmp_path / 'library'); ctx.initialize()
    a, b = [records.create_from_metadata(ctx, {'title': 'Integer upgrade ' + label})['paper'] for label in ('A', 'B')]
    key = 'paper:' + a['id']; bkey = 'paper:' + b['id']
    value = {'draft': {'title': 'Recognized revision seven pending material'}}
    edit_drafts.write(ctx, key, {'expected_revision': None, 'value': value})
    bdraft = edit_drafts.write(ctx, bkey, {'expected_revision': None, 'value': {'draft': {'title': 'B stays exact'}}})
    path = ctx.data / 'edit-drafts' / (hashlib.sha256(key.encode()).hexdigest() + '.json')
    stored = json.loads(path.read_bytes()); stored['revision'] = 7
    if not owner_matches: stored['paper_id'] = b['id']
    raw = json.dumps(stored).encode(); path.write_bytes(raw)
    client = TestClient(create_app(ctx), raise_server_exceptions=False)
    assert client.get('/api/edit-drafts/' + key).json() == {'detail': MESSAGE}
    result = edit_drafts.migrate(ctx)
    if owner_matches:
        assert result['converted'] == 1 and result['empty'] == result['damaged'] == 0
        after = json.loads(path.read_bytes())
        assert {k: v for k, v in after.items() if k != 'revision'} == {k: v for k, v in stored.items() if k != 'revision'}
        assert isinstance(after['revision'], str) and len(after['revision']) == 32
        assert edit_drafts.read(ctx, key) == {'revision': after['revision'], 'value': value}
        assert edit_drafts.migrate(ctx)['converted'] == 0 and json.loads(path.read_bytes()) == after
    else:
        assert result['damaged'] == 1 and result['converted'] == result['empty'] == 0
        assert path.read_bytes() == raw
        assert client.get('/api/edit-drafts/' + key).json() == {'detail': MESSAGE}
    assert edit_drafts.read(ctx, bkey) == bdraft
    ctx.analysis.close()
