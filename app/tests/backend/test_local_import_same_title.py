from request_key_helpers import request_key
"""Local upload by the paper's actual title, the same judgement as the extension (PD-LIB-001 按实际标题查重/批量与恢复,
HOF-20261119-001 r16; library.pending_imports).

Covers: single and several files; identical bytes are "existing" (and keep the folder rule); same title with different
bytes waits with the candidates, case and whitespace variants included; a missing title (the file name is never one)
waits for confirmation; two existing candidates need a choice; a target without a PDF takes "add PDF"; keep writes
nothing; replace keeps id, authors, folders and notes and marks old anchors; a target changed before the choice is
re-checked; a local upload and an extension import of the same title create one paper; retries and double clicks are
idempotent; waiting uploads are listed after a restart and broken, settled or old r15 staging is handled; a mixed batch.
"""
import hashlib
import json
from concurrent.futures import ThreadPoolExecutor

from backend.context import AppContext
from backend.library import pending_imports
from test_browser_extension import APP, count, ext, folder_ids, pair, server  # noqa: F401  (server is a fixture)
from test_extension_same_title import paper_row, staged, titled_pdf


def upload(client, raw, name='paper.pdf', request_id=None, folder='', status=200):
    request_id = request_key(request_id)
    data = {'request_id': request_id} if request_id else {}
    response = client.post('/api/import', params={'folder': folder} if folder else {}, data=data,
                           files={'file': (name, raw, 'application/pdf')})
    assert response.status_code == status, response.text
    return response.json()


def decide(client, key, action, status=200, **extra):
    key=request_key(key)
    response = client.post('/api/imports/pending/' + key, json={'action': action, **extra})
    assert response.status_code == status, response.text
    return response.json()


def waiting(client):
    return client.get('/api/imports/pending').json()['items']


def test_single_and_several_new_files_are_imported_with_a_local_source(server):
    one = upload(server, titled_pdf('A Single Local Paper'), request_id=request_key('local-one-0001'))
    assert one['status'] == 'imported' and one['paper']['title'] == 'A Single Local Paper'
    results = [upload(server, titled_pdf('Batch Paper Number %d' % n), 'b%d.pdf' % n) for n in range(3)]
    assert [r['status'] for r in results] == ['imported'] * 3 and count(server) == 4 and waiting(server) == []
    with server.ctx.connect() as c:
        assert c.execute("SELECT COUNT(*) FROM paper_sources WHERE kind='local'").fetchone()[0] == 4


def test_identical_bytes_are_existing_and_add_the_chosen_folder(server):
    raw = titled_pdf('Identical Local Bytes')
    first = upload(server, raw)['paper']
    folder = server.post('/api/folders', json={'name': 'Imported dir'}).json()
    again = upload(server, raw, 'renamed.pdf', folder=folder['id'])
    assert again['status'] == 'existing' and again['paper']['id'] == first['id'] and count(server) == 1
    assert folder_ids(server, first['id']) == [folder['id']] and staged(server) == []


def test_same_title_different_bytes_waits_and_case_whitespace_variants_match(server):
    first = upload(server, titled_pdf('Local Graph Networks Study', 'one'))['paper']
    held = upload(server, titled_pdf('LOCAL GRAPH\nnetworks   study', 'two'), 'other-name.pdf', request_id=request_key('local-gnn-0001'))
    assert held['status'] == 'pending' and held['id'] == request_key('local-gnn-0001')
    assert held['pending']['kind'] == 'same_title' and [p['id'] for p in held['pending']['papers']] == [first['id']]
    assert count(server) == 1 and len(staged(server)) == 2
    [item] = waiting(server)
    assert item['id'] == request_key('local-gnn-0001') and item['filename'] == 'other-name.pdf' and item['papers'][0]['id'] == first['id']
    # A different title with the same file name is a new paper.
    assert upload(server, titled_pdf('Something Entirely Different', 'x'), 'other-name.pdf')['status'] == 'imported'


def test_missing_title_waits_for_confirmation_and_the_file_name_is_never_the_title(server):
    upload(server, titled_pdf('Already Here Paper', 'old'))
    blank = upload(server, titled_pdf('', heading=False, body=''), 'Already Here Paper.pdf', request_id=request_key('local-blank-001'))
    assert blank['status'] == 'pending' and blank['pending']['kind'] == 'title' and blank['pending']['reason'] == 'no_title'
    assert count(server) == 1
    assert decide(server, request_key('local-blank-001'), 'import', 409)
    assert decide(server, request_key('local-blank-001'), 'check', 400, title='  ')
    matched = decide(server, request_key('local-blank-001'), 'check', title='already here PAPER')
    assert matched['status'] == 'pending' and matched['pending']['kind'] == 'same_title' and matched['id'] == request_key('local-blank-001')
    # A new title creates the paper under that title.
    other = upload(server, titled_pdf('', heading=False, body=''), 'scan.pdf', request_id=request_key('local-blank-002'))
    assert other['status'] == 'pending'
    created = decide(server, request_key('local-blank-002'), 'check', title='A Confirmed Scan Title')
    assert created['status'] == 'imported' and created['paper']['title'] == 'A Confirmed Scan Title' and count(server) == 2


def test_two_existing_candidates_need_a_choice(server):
    ids = [upload(server, titled_pdf('Local Twin %d' % n, 'copy %d' % n))['paper']['id'] for n in range(2)]
    with server.ctx.connect() as c:
        c.execute("UPDATE papers SET title='Local Twin Paper'")
    new = titled_pdf('Local Twin Paper', 'new copy')
    held = upload(server, new, request_id=request_key('local-twin-001'))
    papers = held['pending']['papers']
    assert [p['id'] for p in papers] == ids
    assert decide(server, request_key('local-twin-001'), 'replace')['pending']['changed'] is True  # never picked automatically
    before = paper_row(server, ids[0])
    done = decide(server, request_key('local-twin-001'), 'replace', paper_id=ids[1], revision=papers[1]['revision'])
    assert done['status'] == 'replaced' and done['paper']['id'] == ids[1] and count(server) == 2
    assert paper_row(server, ids[0]) == before and paper_row(server, ids[1])['sha256'] == hashlib.sha256(new).hexdigest()


def test_target_without_pdf_takes_add_pdf(server):
    pid = server.post('/api/metadata', json={'title': 'Local Metadata Only'}).json()['paper']['id']
    raw = titled_pdf('Local Metadata Only', 'pdf')
    held = upload(server, raw, request_id=request_key('local-attach-01'))
    [candidate] = held['pending']['papers']
    assert candidate['has_pdf'] is False
    assert decide(server, request_key('local-attach-01'), 'replace', paper_id=pid, revision=candidate['revision'])['pending']['changed'] is True
    done = decide(server, request_key('local-attach-01'), 'attach', paper_id=pid, revision=candidate['revision'])
    assert done['status'] == 'attached' and count(server) == 1 and paper_row(server, pid)['sha256'] == hashlib.sha256(raw).hexdigest()
    assert waiting(server) == []


def test_keep_existing_writes_nothing_and_changes_no_folder(server):
    pid = upload(server, titled_pdf('Local Keep Paper', 'old'))['paper']['id']
    folder = server.post('/api/folders', json={'name': 'Target'}).json()
    before = paper_row(server, pid)
    held = upload(server, titled_pdf('Local Keep Paper', 'new'), request_id=request_key('local-keep-001'), folder=folder['id'])
    assert held['status'] == 'pending'
    assert decide(server, request_key('local-keep-001'), 'keep') == {'id': request_key('local-keep-001'), 'status': 'discarded', 'replayed': False}
    assert paper_row(server, pid) == before and folder_ids(server, pid) == [] and count(server) == 1 and staged(server) == []
    assert decide(server, request_key('local-keep-001'), 'keep')['status'] == 'discarded' and waiting(server) == []


def test_replace_keeps_id_authors_folders_notes_and_marks_old_anchors(server):
    pid = upload(server, titled_pdf('Local Replaceable Paper', 'old'))['paper']['id']
    folder = server.post('/api/folders', json={'name': 'Kept'}).json()
    other = server.post('/api/folders', json={'name': 'Upload target'}).json()
    old_sha = paper_row(server, pid)['sha256']
    with server.ctx.connect() as c:
        c.execute("UPDATE papers SET authors=?, year='2019' WHERE id=?", (json.dumps(['Grace Hopper']), pid))
        c.execute('INSERT INTO paper_folders VALUES(?,?)', (pid, folder['id']))
        c.execute("INSERT INTO notes(id,paper_id,page,quote,content,created,updated) VALUES('ln1',?,1,'q','mine',1,1)", (pid,))
    new = titled_pdf('Local Replaceable Paper', 'new')
    held = upload(server, new, request_id=request_key('local-repl-001'), folder=other['id'])
    [candidate] = held['pending']['papers']
    done = decide(server, request_key('local-repl-001'), 'replace', paper_id=pid, revision=candidate['revision'])
    assert done['status'] == 'replaced' and done['paper']['id'] == pid
    row = paper_row(server, pid)
    assert row['sha256'] == hashlib.sha256(new).hexdigest() and json.loads(row['authors']) == ['Grace Hopper'] and row['year'] == '2019'
    assert (server.ctx.files / row['filename']).read_bytes() == new
    # Replace changes no folder membership: the upload's target folder is not added.
    assert folder_ids(server, pid) == [folder['id']] and count(server) == 1
    with server.ctx.connect() as c:
        note = c.execute("SELECT content, anchor_sha FROM notes WHERE id='ln1'").fetchone()
    assert note['content'] == 'mine' and note['anchor_sha'] == old_sha
    # A double click writes nothing more.
    again = decide(server, request_key('local-repl-001'), 'replace', paper_id=pid, revision=candidate['revision'])
    assert again['status'] == 'replaced' and again['replayed'] is True and paper_row(server, pid)['sha256'] == row['sha256']
    assert staged(server) == []


def test_target_changed_before_the_choice_is_checked_again(server):
    pid = upload(server, titled_pdf('Local Moving Target', 'old'))['paper']['id']
    held = upload(server, titled_pdf('Local Moving Target', 'new'), request_id=request_key('local-move-001'))
    [candidate] = held['pending']['papers']
    with server.ctx.connect() as c:
        c.execute("UPDATE papers SET title='Local Moving Target (revised)' WHERE id=?", (pid,))
    changed = decide(server, request_key('local-move-001'), 'replace', paper_id=pid, revision=candidate['revision'])
    assert changed['status'] == 'pending' and changed['pending']['changed'] is True and changed['pending']['papers'] == []
    imported = decide(server, request_key('local-move-001'), 'import')
    assert imported['status'] == 'imported' and count(server) == 2 and waiting(server) == []


def test_local_and_extension_imports_of_one_title_create_one_paper(server):
    secret = pair(server)['secret']
    raws = [titled_pdf('Cross Entry Race Paper', 'variant %d' % n) for n in range(4)]

    def send(n):
        if n % 2:
            response = server.post('/api/extension/v1/imports', data={'request_id': request_key('req-cross-%04d' % n)},
                                   files={'file': ('x.pdf', raws[n], 'application/pdf')}, headers=ext(secret))
            return response.json()['status']
        return upload(server, raws[n], request_id='local-cross-%04d' % n)['status']
    with ThreadPoolExecutor(4) as pool:
        statuses = list(pool.map(send, range(4)))
    assert sorted(statuses) == ['imported', 'pending', 'pending', 'pending'] and count(server) == 1


def test_retry_of_the_same_request_is_idempotent(server):
    upload(server, titled_pdf('Local Retry Paper', 'old'))
    raw = titled_pdf('Local Retry Paper', 'new')
    first = upload(server, raw, request_id=request_key('local-retry-01'))
    again = upload(server, raw, request_id=request_key('local-retry-01'))
    assert first['status'] == again['status'] == 'pending' and again['replayed'] is True
    assert len(waiting(server)) == 1 and len(staged(server)) == 2 and count(server) == 1
    assert upload(server, raw, request_id='bad id', status=400)
    # A new paper uploaded again after a lost response is the same paper, not a second one.
    fresh = titled_pdf('Local Fresh Retry Paper')
    assert upload(server, fresh, request_id=request_key('local-retry-02'))['status'] == 'imported'
    assert upload(server, fresh, request_id=request_key('local-retry-02'))['status'] == 'imported' and count(server) == 2


def test_waiting_uploads_survive_a_restart_and_old_extension_staging_is_adopted(server):
    pid = upload(server, titled_pdf('Local Restart Paper', 'old'))['paper']['id']
    held = upload(server, titled_pdf('Local Restart Paper', 'new'), request_id=request_key('local-boot-001'))
    folder = server.ctx.data / pending_imports.STAGING_DIR
    (folder / request_key('local-half.pdf')).write_bytes(b'%PDF-1.4 half')
    (folder / request_key('local-x.json.tmp')).write_text('{}')
    # A pending extension upload staged by r15 under extension-staging/ with its old decision fields.
    old = server.ctx.data / pending_imports.OLD_STAGING_DIR
    old.mkdir()
    raw = titled_pdf('Local Restart Paper', 'from the extension')
    token = hashlib.sha256(b'req-old-r15-001').hexdigest()[:32]
    (old / ('c' * 32 + '-' + token + '.pdf')).write_bytes(raw)
    (old / ('c' * 32 + '-' + token + '.json')).write_text(json.dumps({
        'connection_id': 'c' * 32, 'request_id': request_key('req-old-r15-001'), 'sha256': hashlib.sha256(raw).hexdigest(), 'size': len(raw),
        'filename': 'r15.pdf', 'article_url': 'https://journal.example/r15', 'titles': ['Local Restart Paper'], 'reason': '',
        'suggestion': 'Local Restart Paper', 'alternatives': [], 'kind': 'same_title', 'created': 10 ** 10}))
    ctx = AppContext(APP, server.ctx.data)
    ctx.initialize()  # PaperDesk starts again
    assert not old.exists() and len(list(folder.iterdir())) == 4
    adopted = pending_imports.read(server.ctx, 'c' * 32, request_key('req-old-r15-001'))
    assert adopted['source'] == ['web', 'https://journal.example/r15'] and adopted['folders'] == []
    [item] = waiting(server)
    assert item['id'] == request_key('local-boot-001') and item['papers'][0]['id'] == pid
    revision = held['pending']['papers'][0]['revision']
    assert decide(server, request_key('local-boot-001'), 'replace', paper_id=pid, revision=revision)['status'] == 'replaced'
    # The extension's adopted upload now finds the replaced paper under a new revision: re-checked, not overwritten.
    assert len(list(folder.iterdir())) == 2


def test_mixed_batch_reports_each_file(server):
    folder = server.post('/api/folders', json={'name': 'Batch'}).json()
    upload(server, titled_pdf('Mixed Batch Existing', 'old'))
    dup = titled_pdf('Mixed Batch Duplicate')
    upload(server, dup)
    batch = [('new.pdf', titled_pdf('Mixed Batch New One')), ('dup.pdf', dup), ('same.pdf', titled_pdf('Mixed Batch Existing', 'new')),
             ('blank.pdf', titled_pdf('', heading=False, body='')), ('bad.pdf', b'%PDF-1.4 not really')]
    statuses = []
    for n, (name, raw) in enumerate(batch):
        response = server.post('/api/import', params={'folder': folder['id']}, data={'request_id': request_key('local-mix-%04d' % n)},
                               files={'file': (name, raw, 'application/pdf')})
        statuses.append(response.json()['status'] if response.status_code == 200 else 'failed')
    assert statuses == ['imported', 'existing', 'pending', 'pending', 'failed']
    assert count(server) == 3 and [i['id'] for i in waiting(server)] == [request_key('local-mix-0002'), request_key('local-mix-0003')]
    # The waiting ones keep their folder for a new paper; confirming the untitled one files it there.
    created = decide(server, request_key('local-mix-0003'), 'check', title='Mixed Batch Scanned Paper')
    assert created['status'] == 'imported' and folder_ids(server, created['paper']['id']) == [folder['id']]


def test_resolve_rejects_bad_requests(server):
    assert decide(server, request_key('local-none-0001'), 'merge', 400)
    assert server.post('/api/imports/pending/local-none-0001', json={'action': 'keep', 'extra': 1}).status_code == 400
    assert decide(server, request_key('local-none-0001'), 'replace', paper_id='p', revision='r')['status'] == 'unknown'
