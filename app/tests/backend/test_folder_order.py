"""PD-FLD-003: folder reorder / reparent with sibling order, one write, stale guard, cycle and name rules."""
import uuid

from test_core_api import client, connect
from test_reader_details import clean_added_records  # noqa: F401  (autouse cleanup)
from api_contract_helpers import restore_backup


def make(name, parent=None):
    r = client.post('/api/folders', json={'name': name + uuid.uuid4().hex[:5], 'parent_id': parent})
    assert r.status_code == 200, r.text
    return r.json()['id']


def tree():
    return {f['id']: f for f in client.get('/api/library').json()['folders']}


def kids(parent):
    return [i for i, f in tree().items() if (f['parent_id'] or None) == parent]


def arrange(fid, parent, before, expected=None):
    old = tree()[fid]['parent_id'] or None
    return client.post(f'/api/folders/{fid}/order', json={
        'parent_id': parent, 'before_id': before, 'expected_parent': old,
        'expected_order': kids(parent) if expected is None else expected})


def rows():
    with connect() as c:
        return [tuple(r) for r in c.execute('SELECT folder_id,sort_order FROM folder_order ORDER BY folder_id')], \
               [tuple(r) for r in c.execute('SELECT id,name,parent_id FROM folders ORDER BY id')]


def test_new_folders_append_under_their_parent():
    root = make('Root')
    a, b, c = make('A', root), make('B', root), make('C', root)
    assert kids(root) == [a, b, c]


def test_same_parent_reorder_saves_once_and_noop_writes_nothing():
    root = make('Root')
    a, b, c = (make(n, root) for n in 'ABC')
    result = arrange(c, root, a)
    assert result.status_code == 200 and result.json()['changed'] is True
    assert kids(root) == [c, a, b]
    before = rows()
    assert arrange(c, root, a).json()['changed'] is False and rows() == before
    assert arrange(b, root, None).json()['changed'] is False and rows() == before  # already last


def test_reparent_and_sibling_position_commit_together():
    p, q = make('P'), make('Q')
    x, y = make('X', q), make('Y', q)
    m = make('M', p)
    result = arrange(m, q, y)
    assert result.status_code == 200 and result.json()['order'] == [x, m, y]
    assert tree()[m]['parent_id'] == q and kids(q) == [x, m, y] and kids(p) == []
    assert arrange(m, None, None).status_code == 200 and tree()[m]['parent_id'] is None


def test_self_and_descendant_targets_are_rejected_without_writing():
    a = make('A')
    b = make('B', a)
    c = make('C', b)
    before = rows()
    for target in (a, b, c):
        assert arrange(a, target, None).status_code == 400
    assert arrange(b, c, None).status_code == 400
    assert rows() == before


def test_same_name_sibling_conflict_everywhere():
    p, q = make('P'), make('Q')
    name = 'Same' + uuid.uuid4().hex[:4]
    one = client.post('/api/folders', json={'name': name, 'parent_id': p}).json()['id']
    assert client.post('/api/folders', json={'name': name.upper(), 'parent_id': p}).status_code == 409
    two = client.post('/api/folders', json={'name': name, 'parent_id': q}).json()['id']
    before = rows()
    assert arrange(two, p, None).status_code == 409 and rows() == before
    assert client.patch('/api/folders/' + two, json={'parent_id': p}).status_code == 409
    other = make('Other', p)
    assert client.patch('/api/folders/' + other, json={'name': name}).status_code == 409
    assert arrange(one, None, None).status_code == 200  # moving away from a clash is fine


def test_stale_siblings_or_parent_change_nothing():
    root = make('Root')
    a, b = make('A', root), make('B', root)
    stale = kids(root)
    make('Late', root)
    before = rows()
    assert arrange(a, root, None, expected=stale).status_code == 409
    assert arrange(a, root, 'missing').status_code == 409
    wrong_parent = client.post(f'/api/folders/{a}/order', json={'parent_id': root, 'before_id': None, 'expected_parent': None, 'expected_order': kids(root)})
    assert wrong_parent.status_code == 409
    assert rows() == before


def test_menu_move_uses_the_same_placement_and_deleting_lifts_children_last():
    p = make('P')
    top = make('Top')
    k1, k2 = make('K1', p), make('K2', p)
    assert client.patch('/api/folders/' + k2, json={'parent_id': None}).status_code == 200
    assert kids(None)[-1] == k2
    client.delete('/api/folders/' + p)
    roots = kids(None)
    assert tree()[k1]['parent_id'] is None
    assert roots.index(top) < roots.index(k2) < roots.index(k1)


def test_backup_and_restore_keep_parents_and_sibling_order():
    root = make('Root')
    a, b, c = (make(n, root) for n in 'ABC')
    assert arrange(c, root, a).status_code == 200
    assert arrange(b, None, None).status_code == 200
    expected = (kids(root), kids(None), tree()[b]['parent_id'])
    archive = client.get('/api/backup').content
    assert restore_backup(client, archive, 'backup.zip').status_code == 200
    assert (kids(root), kids(None), tree()[b]['parent_id']) == expected
