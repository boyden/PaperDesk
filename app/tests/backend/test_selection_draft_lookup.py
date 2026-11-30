"""An existing translation identifies its private draft only when Edit opens."""
import hashlib
import json
import sys
import uuid
from pathlib import Path
import pymupdf
import pytest
from fastapi.testclient import TestClient
from backend.app import create_app
from backend.context import AppContext
from backend.library import pdf_import
from backend.settings import edit_drafts
from backend.shared.errors import Conflict, NotFound
from backend.translation import service as translation


@pytest.fixture
def case(tmp_path):
    app = Path(sys.modules[AppContext.__module__].__file__).resolve().parents[1]
    ctx = AppContext(app, tmp_path / 'library'); ctx.initialize()
    papers, rows = [], []
    for name in ('A', 'B'):
        doc = pymupdf.open(); doc.new_page().insert_text((40, 70), 'Selection draft lookup synthetic ' + name)
        raw = doc.tobytes(); doc.close()
        p = pdf_import.ingest(ctx, raw, name + '.pdf', source=('local', ''))['paper']; papers.append(p)
        with ctx.connect() as c:
            translation.save_translation(c, p['id'], 1, 'Original selected evidence.', 'Stored translation ' + name,
                'synthetic-model', uuid.uuid4().hex, mode='translate_selection', model='synthetic-model',
                source_provider='ollama', source_segments=[{'page': 1, 'quote': 'Original selected evidence.', 'rects': [[.1, .2, .3, .04]]}],
                source_page=1, source_quote='Original selected evidence.', anchor_sha=p['sha256'])
        rows.append(translation.translations(ctx, p['id'])[0])
    a, b = papers; key = 'selection:' + a['id'] + ':original-native-key'
    state = {'token': rows[0]['batch'], 'taskTokens': [rows[0]['batch']], 'content': rows[0]['translated'], 'rows': [rows[0]]}
    value = {'content': 'B' * 75639, 'state': state, 'baseline': state['content']}
    held = edit_drafts.write(ctx, key, {'expected_revision': None, 'value': value})
    path = ctx.data / 'edit-drafts' / (hashlib.sha256(key.encode()).hexdigest() + '.json')
    yield {'ctx': ctx, 'a': a, 'b': b, 'row': rows[0], 'brow': rows[1], 'key': key, 'path': path,
           'held': held, 'value': value, 'raw': path.read_bytes()}
    ctx.analysis.close()


def test_original_key_is_read_only_and_existing_store_keeps_revision_cas(case):
    x = case; ctx = x['ctx']
    assert edit_drafts.selection_key(ctx, x['a']['id'], x['row']['id']) == {'key': x['key']}
    assert x['path'].read_bytes() == x['raw']
    assert edit_drafts.read(ctx, x['key']) == x['held']
    updated = edit_drafts.write(ctx, x['key'], {'expected_revision': x['held']['revision'], 'value': {**x['value'], 'content': 'Latest retained input'}})
    with pytest.raises(Conflict):
        edit_drafts.write(ctx, x['key'], {'expected_revision': x['held']['revision'], 'value': x['value']})
    assert edit_drafts.read(ctx, x['key']) == updated
    assert edit_drafts.selection_key(ctx, x['a']['id'], x['row']['id']) == {'key': x['key']}


def test_route_returns_only_private_key_no_store_and_does_not_write_notes(case):
    x = case; client = TestClient(create_app(x['ctx']))
    response = client.get('/api/papers/' + x['a']['id'] + '/selection-edit-draft/' + x['row']['id'])
    assert response.status_code == 200 and response.json() == {'key': x['key']}
    assert response.headers['cache-control'] == 'no-store' and x['path'].read_bytes() == x['raw']
    with x['ctx'].connect() as c:
        assert c.execute('SELECT count(*) FROM notes').fetchone()[0] == 0
        assert c.execute('SELECT count(*) FROM translations').fetchone()[0] == 2


def test_missing_foreign_and_nonselection_results_never_reveal_a_private_key(case):
    x = case; ctx = x['ctx']
    for rid in (x['brow']['id'], 'missing-result'):
        with pytest.raises(NotFound):
            edit_drafts.selection_key(ctx, x['a']['id'], rid)
    assert edit_drafts.selection_key(ctx, x['b']['id'], x['brow']['id']) == {'key': None}
    with ctx.connect() as c:
        c.execute("UPDATE translation_batches SET mode='dictionary' WHERE batch=?", (x['row']['batch'],))
    with pytest.raises(NotFound):
        edit_drafts.selection_key(ctx, x['a']['id'], x['row']['id'])
    assert x['path'].read_bytes() == x['raw']


@pytest.mark.parametrize('anchor', [None, '', 'f' * 64])
def test_unknown_and_replaced_pdf_results_are_preserved_without_automatic_recovery(case, anchor):
    x = case
    with x['ctx'].connect() as c:
        c.execute('UPDATE translations SET anchor_sha=? WHERE id=?', (anchor, x['row']['id']))
    with pytest.raises(Conflict):
        edit_drafts.selection_key(x['ctx'], x['a']['id'], x['row']['id'])
    assert x['path'].read_bytes() == x['raw']


def test_multiple_reliable_inputs_are_preserved_instead_of_guessed(case):
    x = case; other = 'selection:' + x['a']['id'] + ':another-native-key'
    edit_drafts.write(x['ctx'], other, {'expected_revision': None, 'value': {**x['value'], 'content': 'Another pending input'}})
    before = {p: p.read_bytes() for p in x['path'].parent.glob('*.json')}
    with pytest.raises(Conflict, match='多份'):
        edit_drafts.selection_key(x['ctx'], x['a']['id'], x['row']['id'])
    assert all(p.read_bytes() == raw for p, raw in before.items())


def test_matching_row_with_another_task_identity_is_not_rebound_or_overwritten(case):
    x = case
    bad = {**x['value'], 'state': {**x['value']['state'], 'token': 'another-task', 'taskTokens': ['another-task']}}
    edit_drafts.write(x['ctx'], x['key'], {'expected_revision': x['held']['revision'], 'value': bad})
    before = x['path'].read_bytes()
    assert edit_drafts.selection_key(x['ctx'], x['a']['id'], x['row']['id']) == {'key': None}
    assert x['path'].read_bytes() == before


def test_only_reliable_same_paper_selection_material_is_considered_unknown_bytes_stay_exact(case):
    x = case; ctx = x['ctx']
    for key in ('settings-model', 'note-new:' + x['a']['id'] + ':free-note', 'selection:' + x['b']['id'] + ':foreign'):
        edit_drafts.write(ctx, key, {'expected_revision': None, 'value': x['value']})
    bad = x['path'].parent / ('a' * 64 + '.json'); bad.write_bytes(b'{"nonempty unknown material":')
    mismatch = 'selection:' + x['a']['id'] + ':wrong-metadata'
    edit_drafts.write(ctx, mismatch, {'expected_revision': None, 'value': x['value']})
    wrong = x['path'].parent / (hashlib.sha256(mismatch.encode()).hexdigest() + '.json')
    data = json.loads(wrong.read_text()); data['paper_id'] = x['b']['id']; wrong.write_text(json.dumps(data))
    before = {p: p.read_bytes() for p in x['path'].parent.glob('*.json')}
    assert edit_drafts.selection_key(ctx, x['a']['id'], x['row']['id']) == {'key': x['key']}
    assert all(p.read_bytes() == raw for p, raw in before.items())
