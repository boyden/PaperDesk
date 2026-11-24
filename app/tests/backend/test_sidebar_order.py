"""PD-FLD-007: per-list manual order of sidebar papers, one-write placement, CAS and backup/restore."""

from api_contract_helpers import update_paper
import time
import uuid

import pymupdf
from test_core_api import client, connect
from test_reader_details import clean_added_records  # noqa: F401  (autouse cleanup)
from api_contract_helpers import restore_backup


def add_paper(title):
    doc = pymupdf.open()
    doc.new_page().insert_text((50, 70), f'Sidebar order {uuid.uuid4().hex}')
    doc.set_metadata({'title': title})
    response = client.post('/api/import', files={'file': (title + '.pdf', doc.tobytes(), 'application/pdf')})
    doc.close()
    assert response.status_code == 200, response.text
    pid = response.json()['paper']['id']
    # Distinct, controllable "existing display order": larger updated shows first.
    with connect() as c:
        c.execute('UPDATE papers SET updated=? WHERE id=?', (time.time() + add_paper.tick, pid))
    add_paper.tick += 10
    return pid


add_paper.tick = 100000


def folder(name):
    return client.post('/api/folders', json={'name': name}).json()['id']


def file_into(pid, *folders):
    assert update_paper(client, '/api/papers/' + pid, {'folder_ids': list(folders)}).status_code == 200


def order(scope):
    return client.get('/api/library').json()['sidebar_order'].get(scope, [])


def place(scope, ids, before, expected=None, move=False):
    return client.post('/api/sidebar-order', json={'scope': scope, 'paper_ids': ids, 'before_id': before,
                                                    'expected_order': order(scope) if expected is None else expected, 'move': move})


def rows():
    with connect() as c:
        return [tuple(r) for r in c.execute('SELECT scope,paper_id,position FROM sidebar_order ORDER BY scope,position')]


def mine(scope, ids):
    return [i for i in order(scope) if i in set(ids)]


def three_in_folder():
    f = folder('Order ' + uuid.uuid4().hex[:6])
    ids = [add_paper('P' + str(n)) for n in range(3)]
    for pid in ids:
        file_into(pid, f)
    return f, ids


def test_existing_display_order_is_kept_until_first_placement():
    f, (a, b, c3) = three_in_folder()
    assert order(f) == [c3, b, a]
    assert not [r for r in rows() if r[0] == f]


def test_same_scope_reorder_is_one_write_and_keeps_memberships():
    f, (a, b, c3) = three_in_folder()
    result = place(f, [a], c3)
    assert result.status_code == 200 and result.json() == {'changed': True, 'order': [a, c3, b]}
    assert order(f) == [a, c3, b]
    assert [pid for pid in order(f)] == [r[1] for r in rows() if r[0] == f]
    papers = {p['id']: p for p in client.get('/api/library').json()['papers']}
    assert papers[a]['folder_ids'] == [f]


def test_dropping_at_the_original_position_writes_nothing():
    f, (a, b, c3) = three_in_folder()
    before = rows()
    result = place(f, [b], a)
    assert result.json()['changed'] is False and rows() == before
    assert place(f, [c3], b).json()['changed'] is False
    assert place(f, [c3], None).json()['changed'] is True
    arranged = rows()
    assert place(f, [c3], None).json()['changed'] is False and rows() == arranged


def test_stale_expected_order_is_rejected_without_writing():
    f, (a, b, c3) = three_in_folder()
    stale = order(f)
    newcomer = add_paper('late')
    file_into(newcomer, f)
    before = rows()
    response = place(f, [a], c3, expected=stale)
    assert response.status_code == 409 and '列表已变化' in response.json()['detail']
    assert rows() == before and order(f)[0] == newcomer


def test_new_and_moved_in_papers_append_after_manual_order():
    f, (a, b, c3) = three_in_folder()
    assert place(f, [c3], None).status_code == 200
    assert order(f) == [b, a, c3]
    fresh = add_paper('fresh')
    file_into(fresh, f)
    assert order(f) == [b, a, c3, fresh]


def test_multi_select_keeps_relative_order():
    f, (a, b, c3) = three_in_folder()
    assert place(f, [a, c3], b).json()['order'] == [c3, a, b]  # the source list's relative order, not the click order


def test_move_into_another_folder_commits_membership_and_order_together():
    f, (a, b, c3) = three_in_folder()
    g, (x, y, z) = three_in_folder()
    result = place(g, [a, b], y, move=True)
    assert result.status_code == 200 and result.json()['order'] == [z, a, b, y, x]
    papers = {p['id']: p for p in client.get('/api/library').json()['papers']}
    assert papers[a]['folder_ids'] == [g] and papers[b]['folder_ids'] == [g] and papers[c3]['folder_ids'] == [f]
    assert order(f) == [c3] and order(g) == [z, a, b, y, x]


def test_stale_move_changes_neither_membership_nor_order():
    f, (a, b, c3) = three_in_folder()
    g, (x, y, z) = three_in_folder()
    stale = order(g)
    file_into(add_paper('interloper'), g)
    before = rows()
    assert place(g, [a], y, expected=stale, move=True).status_code == 409
    papers = {p['id']: p for p in client.get('/api/library').json()['papers']}
    assert papers[a]['folder_ids'] == [f] and rows() == before


def test_unfiled_list_has_its_own_order_and_moving_out_forgets_the_old_place():
    f, (a, b, c3) = three_in_folder()
    loose = [add_paper('loose' + str(n)) for n in range(2)]
    assert mine('', loose) == [loose[1], loose[0]]
    assert place('', [loose[1]], None).json()['changed'] is True
    assert mine('', loose) == [loose[0], loose[1]]
    assert place('', [a], loose[1], move=True).status_code == 200
    papers = {p['id']: p for p in client.get('/api/library').json()['papers']}
    assert papers[a]['folder_ids'] == []
    assert mine('', [a] + loose) == [loose[0], a, loose[1]]
    assert a not in order(f)
    file_into(a, f)
    assert ('', a) not in [(r[0], r[1]) for r in rows()]


def test_multi_membership_papers_keep_independent_orders():
    f, (a, b, c3) = three_in_folder()
    g = folder('Second ' + uuid.uuid4().hex[:6])
    file_into(a, f, g)
    file_into(b, g)
    first, other = order(f), order(g)
    assert place(f, [first[0]], None).status_code == 200
    assert order(f) == first[1:] + first[:1] and order(g) == other
    shared = order(f)
    assert place(g, [other[0]], None).status_code == 200
    assert order(g) == other[::-1] and order(f) == shared


def test_deleting_a_folder_or_paper_drops_its_positions():
    f, (a, b, c3) = three_in_folder()
    place(f, [a], None)
    client.delete('/api/papers/' + b)
    assert b not in [r[1] for r in rows()]
    client.delete('/api/folders/' + f)
    assert not [r for r in rows() if r[0] == f]


def test_backup_and_restore_round_trip_keeps_the_order():
    f, (a, b, c3) = three_in_folder()
    assert place(f, [a], c3).status_code == 200
    expected = order(f)
    archive = client.get('/api/backup').content
    client.delete('/api/folders/' + f)
    for pid in (a, b, c3):
        client.delete('/api/papers/' + pid)
    assert restore_backup(client, archive, 'backup.zip').status_code == 200
    assert order(f) == expected == [a, c3, b]


def test_bad_requests_are_rejected():
    f, (a, b, c3) = three_in_folder()
    assert client.post('/api/sidebar-order', json={'scope': f, 'paper_ids': [], 'expected_order': order(f)}).status_code == 400
    assert client.post('/api/sidebar-order', json={'scope': f, 'paper_ids': [a], 'expected_order': order(f), 'extra': 1}).status_code == 400
    assert place('no-such-folder', [a], None).status_code == 409
    assert place(f, [a], 'gone').status_code == 409
    assert place(f, ['gone'], None).status_code == 409
