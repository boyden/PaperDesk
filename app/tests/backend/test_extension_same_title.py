from request_key_helpers import request_key
"""Extension import by the paper's actual title (PD-EXT-001 同标题冲突/冲突交互/后台及并发, HOF-20261119-001 r15).

Covers: identical bytes wait for Replace / Keep on the paper owning them (`same_file`: no title step, no import;
replace writes no bytes and moves the source, keep settles "existing"; replay; a restart keeps the wait); same title with different bytes becomes pending with the candidates; case,
whitespace and newline differences match while different titles with the same file name do not; page boilerplate
("Author Information") is never a title; an unreliable or conflicting title asks the user to confirm it; two existing
same-title papers need an explicit choice; a target without a PDF takes "add PDF"; replace keeps the paper's id,
authors, folders and notes and marks old anchors; keep writes nothing and removes the staged file; a target deleted or
edited before the choice is re-checked; concurrent same-title uploads create one paper; retries replay; pending
uploads survive a restart. Every test runs on its own temporary data directory.
"""
import hashlib
import json
from concurrent.futures import ThreadPoolExecutor

import pymupdf
import pytest

from backend.context import AppContext
from backend.library import pdf_import
from backend.library import pending_imports
from backend.library import rules as library_rules
from backend.library import service as library_service
from test_browser_extension import APP, EXT, count, ext, folder_ids, pair, server  # noqa: F401  (server is a fixture)


def titled_pdf(title, body='body', meta_title=None, heading=True):
    """A PDF whose first page sets `title` in a large font (over two lines when it contains a newline)."""
    doc = pymupdf.open()
    page = doc.new_page()
    y = 90
    if heading:
        for line in title.split('\n'):
            page.insert_text((72, y), line, fontsize=20)
            y += 26
    page.insert_text((72, y + 30), body, fontsize=10)
    doc.set_metadata({'title': meta_title or ''})
    raw = doc.tobytes()
    doc.close()
    return raw


def submit(client, secret, raw, request_id, name='paper.pdf', page_title=None, page_url=None):
    request_id = request_key(request_id)
    data = {'request_id': request_id}
    if page_title is not None:
        data['page_title'] = page_title
    if page_url is not None:
        data['page_url'] = page_url
    response = client.post('/api/extension/v1/imports', data=data, files={'file': (name, raw, 'application/pdf')}, headers=ext(secret))
    assert response.status_code == 200, response.text
    return response.json()


def resolve(client, secret, request_id, action, status=200, **extra):
    request_id = request_key(request_id)
    response = client.post('/api/extension/v1/imports/resolve', json={'request_id': request_id, 'action': action, **extra}, headers=ext(secret))
    assert response.status_code == status, response.text
    return response.json()


def lookup(client, secret, request_id):
    request_id = request_key(request_id)
    return client.post('/api/extension/v1/imports/lookup', json={'request_id': request_id}, headers=ext(secret)).json()


def staged(client):
    folder = client.ctx.data / pending_imports.STAGING_DIR
    return sorted(p.name for p in folder.iterdir()) if folder.is_dir() else []


def paper_row(client, pid):
    with client.ctx.connect() as c:
        return dict(c.execute('SELECT * FROM papers WHERE id=?', (pid,)).fetchone())


def test_title_key_and_trusted_titles():
    assert library_rules.title_key('  Deep\n  LEARNING\tfor ＣＴ ') == library_rules.title_key('deep learning for CT')
    assert library_rules.comparison_titles('Author Information', [])['reason'] == 'no_title'
    assert library_rules.comparison_titles('', ['paper.pdf', 'paper'], 'paper.pdf')['reason'] == 'no_title'
    assert library_rules.comparison_titles('A Study of Things | Author Information', ['A Study of Things'])['titles'] == ['A Study of Things']
    mismatch = library_rules.comparison_titles('A Study of Things', ['Something else entirely'])
    assert mismatch['reason'] == 'mismatch' and mismatch['suggestion'] == 'A Study of Things' and mismatch['alternatives'] == ['Something else entirely']
    # A heading cut short agrees with the page's full title; both are compared.
    assert library_rules.comparison_titles('Deep residual learning for image recognition', ['Deep residual learning for'])['titles'] == [
        'Deep residual learning for image recognition', 'Deep residual learning for']


def test_identical_bytes_wait_for_replace_or_keep_on_the_paper_owning_them(server):
    """The user's decision (HOF-20261119-001): saving a PDF already in the library always offers Replace / Keep."""
    secret = pair(server)['secret']
    raw = titled_pdf('Identical Bytes Paper')
    first = submit(server, secret, raw, 'req-same-0001', page_url='https://journal.example/first')
    pid = first['paper']['id']
    assert first['status'] == 'imported'
    with server.ctx.connect() as c:
        c.execute("INSERT INTO notes(id,paper_id,page,content,created,updated) VALUES('n-same',?,1,'anchored',1,1)", (pid,))
    before, stored = paper_row(server, pid), (server.ctx.files / paper_row(server, pid)['filename']).read_bytes()
    # A page title that disagrees with the PDF would normally ask for the title: identical bytes never do.
    held = submit(server, secret, raw, 'req-same-0002', page_title='Something Else Entirely', page_url='https://mirror.example/a')
    pending = held['pending']
    assert held['status'] == 'pending' and pending['same_file'] is True and pending['kind'] == 'same_title' and 'update_of' not in pending
    assert [p['id'] for p in pending['papers']] == [pid] and pending['papers'][0]['has_pdf'] is True
    assert count(server) == 1 and len(staged(server)) == 2 and count(server, 'extension_imports') == 1
    # Replay: a retried request and a lookup answer the same wait without writing.
    again = submit(server, secret, raw, 'req-same-0002')
    assert again['status'] == 'pending' and again['replayed'] is True and again['pending']['same_file']
    assert lookup(server, secret, 'req-same-0002')['pending']['papers'][0]['id'] == pid
    # Not offered while that paper owns the bytes: import, attach, title check (pending again or refused).
    assert resolve(server, secret, 'req-same-0002', 'import')['pending']['changed'] is True
    assert resolve(server, secret, 'req-same-0002', 'check', 409, title='x')
    assert resolve(server, secret, 'req-same-0002', 'replace', paper_id=pid, revision='stale')['pending']['changed'] is True
    # Replace: no byte, row, note or anchor change; the page becomes the current source; ledger `replaced`.
    done = resolve(server, secret, 'req-same-0002', 'replace', paper_id=pid, revision=pending['papers'][0]['revision'])
    assert done['status'] == 'replaced' and done['paper']['id'] == pid and done['replayed'] is False
    assert paper_row(server, pid) == before and (server.ctx.files / before['filename']).read_bytes() == stored
    assert staged(server) == [] and count(server) == 1
    with server.ctx.connect() as c:
        assert library_service.paper_source(c, pid) == {'kind': 'web', 'url': 'https://mirror.example/a'}
        assert tuple(c.execute("SELECT content, page FROM notes WHERE id='n-same'").fetchone()) == ('anchored', 1)
        assert c.execute("SELECT status FROM extension_imports WHERE request_id=?", (request_key('req-same-0002'),)).fetchone()[0] == 'replaced'
    # A second click or a retry replays the recorded outcome.
    assert resolve(server, secret, 'req-same-0002', 'replace', paper_id=pid, revision='x')['replayed'] is True
    assert submit(server, secret, raw, 'req-same-0002')['status'] == 'replaced'
    # Keep: settles `existing` for that paper; the source stays the replaced one.
    submit(server, secret, raw, 'req-same-0003', page_url='https://other.example/b')
    kept = resolve(server, secret, 'req-same-0003', 'keep')
    assert kept['status'] == 'existing' and kept['paper']['id'] == pid and staged(server) == []
    assert lookup(server, secret, 'req-same-0003')['status'] == 'existing' and paper_row(server, pid) == before
    with server.ctx.connect() as c:
        assert library_service.paper_source(c, pid) == {'kind': 'web', 'url': 'https://mirror.example/a'}


def test_identical_bytes_wait_survives_a_restart_and_a_vanished_owner_is_judged_again(server):
    secret = pair(server)['secret']
    raw = titled_pdf('Restart Same File')
    pid = submit(server, secret, raw, 'req-srec-0001')['paper']['id']
    assert submit(server, secret, raw, 'req-srec-0002')['status'] == 'pending'
    ctx = AppContext(APP, server.ctx.data)
    ctx.initialize()  # PaperDesk starts again: the wait's bytes are in the library, which is its normal state
    assert len(staged(server)) == 2 and lookup(server, secret, 'req-srec-0002')['pending']['same_file'] is True
    # The owning paper is deleted meanwhile: nothing to replace; import fetches and judges the file again.
    assert server.delete('/api/papers/' + pid).status_code == 200
    assert lookup(server, secret, 'req-srec-0002')['pending']['papers'] == []
    assert resolve(server, secret, 'req-srec-0002', 'import')['status'] == 'unknown' and staged(server) == []
    again = submit(server, secret, raw, 'req-srec-0002')
    assert again['status'] == 'imported' and count(server) == 1


def test_same_title_wait_whose_bytes_arrive_meanwhile_becomes_a_same_file_choice(server):
    secret = pair(server)['secret']
    pid = submit(server, secret, titled_pdf('Arrives Meanwhile', 'v1'), 'req-arr-0001')['paper']['id']
    new = titled_pdf('Arrives Meanwhile', 'v2')
    held = submit(server, secret, new, 'req-arr-0002')
    assert held['status'] == 'pending' and 'same_file' not in held['pending']
    # The same new bytes reach the library meanwhile through another entry (MCP import_pdf: a second paper).
    other = pdf_import.ingest(server.ctx, new, 'v2.pdf')['paper']['id']
    assert other != pid
    answer = resolve(server, secret, 'req-arr-0002', 'replace', paper_id=pid, revision=held['pending']['papers'][0]['revision'])
    assert answer['status'] == 'pending' and answer['pending']['changed'] and answer['pending']['same_file']
    assert [p['id'] for p in answer['pending']['papers']] == [other]
    assert resolve(server, secret, 'req-arr-0002', 'keep')['status'] == 'existing'


def test_same_title_different_bytes_is_pending_and_case_whitespace_newlines_match(server):
    secret = pair(server)['secret']
    a = submit(server, secret, titled_pdf('Graph Neural Networks for Molecules', 'version one'), 'req-gnn-00001')
    assert a['status'] == 'imported'
    # The new PDF sets the title over two lines and in another case; whole-title match up to case and whitespace.
    held = submit(server, secret, titled_pdf('GRAPH NEURAL NETWORKS\nfor molecules', 'version two'), 'req-gnn-00002')
    assert held['status'] == 'pending' and held['replayed'] is False
    pending = held['pending']
    assert pending['kind'] == 'same_title' and [p['id'] for p in pending['papers']] == [a['paper']['id']]
    assert pending['papers'][0]['has_pdf'] is True and pending['papers'][0]['revision'] and pending['title'] == 'GRAPH NEURAL NETWORKS for molecules'
    assert count(server) == 1 and len(staged(server)) == 2 and count(server, 'extension_imports') == 1
    # A retry of the same request and a lookup answer the same pending state; nothing new is written.
    assert submit(server, secret, titled_pdf('GRAPH NEURAL NETWORKS\nfor molecules', 'version two'), 'req-gnn-00002')['status'] == 'pending'
    assert lookup(server, secret, 'req-gnn-00002')['pending']['papers'][0]['id'] == a['paper']['id']
    assert count(server) == 1


def test_different_titles_with_the_same_file_name_do_not_match(server):
    secret = pair(server)['secret']
    assert submit(server, secret, titled_pdf('First Paper About Cells'), 'req-name-0001', name='main.pdf')['status'] == 'imported'
    assert submit(server, secret, titled_pdf('Second Paper About Cells'), 'req-name-0002', name='main.pdf')['status'] == 'imported'
    # Part of a title is not the same title either.
    assert submit(server, secret, titled_pdf('First Paper About Cells and Tissues'), 'req-name-0003', name='main.pdf')['status'] == 'imported'
    assert count(server) == 3


def test_page_boilerplate_is_ignored_and_the_pdf_title_is_used(server):
    secret = pair(server)['secret']
    a = submit(server, secret, titled_pdf('Boilerplate Free Title', 'one'), 'req-boil-0001')
    held = submit(server, secret, titled_pdf('Boilerplate Free Title', 'two'), 'req-boil-0002', page_title='Author Information',
                  page_url='https://journal.example/article/1')
    assert held['status'] == 'pending' and held['pending']['papers'][0]['id'] == a['paper']['id']
    held = submit(server, secret, titled_pdf('Boilerplate Free Title', 'three'), 'req-boil-0003', page_title='Boilerplate Free Title | Author Information')
    assert held['status'] == 'pending' and held['pending']['kind'] == 'same_title'


def test_unreliable_or_conflicting_title_waits_for_confirmation_then_checks(server):
    secret = pair(server)['secret']
    existing = submit(server, secret, titled_pdf('Confirmed Title Paper', 'old'), 'req-conf-0001')['paper']
    # No text at all: only the file name is known, which is never a title.
    blank = submit(server, secret, titled_pdf('', heading=False, body=''), 'req-conf-0002', name='Confirmed Title Paper.pdf')
    assert blank['status'] == 'pending' and blank['pending']['kind'] == 'title' and blank['pending']['reason'] == 'no_title'
    assert blank['pending']['suggestion'] == '' and count(server) == 1
    # The page and the PDF disagree.
    conflict = submit(server, secret, titled_pdf('A PDF Heading Here', 'x'), 'req-conf-0003', page_title='The Page Says Otherwise')
    assert conflict['pending']['reason'] == 'mismatch' and conflict['pending']['suggestion'] == 'The Page Says Otherwise'
    assert count(server) == 1
    # Replace/attach/import are refused until the title is confirmed; an empty title is refused.
    assert resolve(server, secret, 'req-conf-0002', 'import', 409)
    assert resolve(server, secret, 'req-conf-0002', 'check', 400, title='   ')
    # Confirming a title that matches an existing paper turns it into the same-title choice.
    matched = resolve(server, secret, 'req-conf-0002', 'check', title='confirmed  title paper')
    assert matched['status'] == 'pending' and matched['pending']['kind'] == 'same_title' and matched['pending']['papers'][0]['id'] == existing['id']
    # Confirming a new title creates the paper with that title, once.
    created = resolve(server, secret, 'req-conf-0003', 'check', title='The Page Says Otherwise')
    assert created['status'] == 'imported' and created['paper']['title'] == 'The Page Says Otherwise' and count(server) == 2
    assert resolve(server, secret, 'req-conf-0003', 'check', title='The Page Says Otherwise')['replayed'] is True and count(server) == 2
    assert lookup(server, secret, 'req-conf-0003')['status'] == 'imported'
    assert len(staged(server)) == 2  # only req-conf-0002 is still pending


def test_several_same_title_papers_require_a_choice(server):
    secret = pair(server)['secret']
    ids = []
    for n in range(2):
        raw = titled_pdf('Twin Title Paper %d' % n, 'copy %d' % n)
        response = server.post('/api/import', files={'file': ('twin%d.pdf' % n, raw, 'application/pdf')})
        ids.append(response.json()['paper']['id'])
    # Two historical same-title papers (imported before titles were checked).
    with server.ctx.connect() as c:
        c.execute("UPDATE papers SET title='Twin Title Paper'")
        c.execute("UPDATE papers SET authors=?, year='2021' WHERE id=?", (json.dumps(['Ada Lovelace']), ids[1]))
    new = titled_pdf('Twin Title Paper', 'copy new')
    held = submit(server, secret, new, 'req-twin-0001')
    papers = held['pending']['papers']
    assert [p['id'] for p in papers] == ids and papers[1]['authors'] == ['Ada Lovelace'] and papers[1]['year'] == '2021'
    # Nothing is picked automatically: replace needs the paper and its revision.
    assert resolve(server, secret, 'req-twin-0001', 'replace')['pending']['changed'] is True
    before = paper_row(server, ids[0])
    done = resolve(server, secret, 'req-twin-0001', 'replace', paper_id=ids[1], revision=papers[1]['revision'])
    assert done['status'] == 'replaced' and done['paper']['id'] == ids[1] and count(server) == 2
    assert paper_row(server, ids[0]) == before
    assert paper_row(server, ids[1])['sha256'] == hashlib.sha256(new).hexdigest()


def test_replace_keeps_paper_id_authors_folders_notes_and_marks_old_anchors(server):
    secret = pair(server)['secret']
    first = submit(server, secret, titled_pdf('Replaceable Paper Title', 'old text'), 'req-repl-0001')['paper']
    pid = first['id']
    folder = server.post('/api/folders', json={'name': 'Kept'}).json()
    old_sha = paper_row(server, pid)['sha256']
    with server.ctx.connect() as c:
        c.execute("UPDATE papers SET authors=?, year='2020' WHERE id=?", (json.dumps(['Grace Hopper']), pid))
        c.execute('INSERT INTO paper_folders VALUES(?,?)', (pid, folder['id']))
        c.execute("INSERT INTO notes(id,paper_id,page,quote,content,created,updated) VALUES('n1',?,1,'old quote','my note',1,1)", (pid,))
    new = titled_pdf('Replaceable Paper Title', 'new text')
    held = submit(server, secret, new, request_key('req-repl-0002'), page_url='https://journal.example/replaceable')
    [candidate] = held['pending']['papers']
    done = resolve(server, secret, request_key('req-repl-0002'), 'replace', paper_id=pid, revision=candidate['revision'])
    assert done['status'] == 'replaced' and done['paper']['id'] == pid and done['replayed'] is False
    row = paper_row(server, pid)
    assert row['sha256'] == hashlib.sha256(new).hexdigest() and json.loads(row['authors']) == ['Grace Hopper'] and row['year'] == '2020'
    assert row['title'] == first['title'] and (server.ctx.files / row['filename']).read_bytes() == new
    assert folder_ids(server, pid) == [folder['id']] and count(server) == 1
    with server.ctx.connect() as c:
        note = c.execute("SELECT content, anchor_sha FROM notes WHERE id='n1'").fetchone()
    assert note['content'] == 'my note' and note['anchor_sha'] == old_sha
    # The replacing page became the current source together with the PDF (PD-EXT-001 来源记录).
    with server.ctx.connect() as c:
        assert library_service.paper_source(c, pid) == {'kind': 'web', 'url': 'https://journal.example/replaceable'}
    assert staged(server) == [] and not [p for p in server.ctx.files.iterdir() if p.name.startswith('.')]
    # A second click or a lost response replays the recorded outcome and replaces nothing again.
    again = resolve(server, secret, request_key('req-repl-0002'), 'replace', paper_id=pid, revision=candidate['revision'])
    assert again['status'] == 'replaced' and again['replayed'] is True and paper_row(server, pid)['sha256'] == row['sha256']
    assert lookup(server, secret, request_key('req-repl-0002'))['status'] == 'replaced'
    # The folder entry of the extension works for the replaced paper.
    assert server.post('/api/extension/v1/imports/membership', json={'request_id': request_key('req-repl-0002')}, headers=ext(secret)).json()['folder_ids'] == [folder['id']]


def test_keep_existing_writes_nothing_and_removes_the_staged_file(server):
    secret = pair(server)['secret']
    pid = submit(server, secret, titled_pdf('Keep This Paper', 'old'), 'req-keep-0001')['paper']['id']
    before = paper_row(server, pid)
    folder = server.post('/api/folders', json={'name': 'F'}).json()
    held = submit(server, secret, titled_pdf('Keep This Paper', 'new'), request_key('req-keep-0002'))
    assert held['status'] == 'pending' and staged(server)
    kept = resolve(server, secret, request_key('req-keep-0002'), 'keep')
    assert kept == {'request_id': request_key('req-keep-0002'), 'status': 'discarded', 'replayed': False}
    assert staged(server) == [] and count(server) == 1 and paper_row(server, pid) == before and folder_ids(server, pid) == []
    assert count(server, 'extension_imports') == 2 and folder
    # Repeating keep returns the same bounded cancellation receipt.
    assert resolve(server, secret, request_key('req-keep-0002'), 'keep')['status'] == 'discarded'
    assert lookup(server, secret, request_key('req-keep-0002'))['status'] == 'discarded'


def test_target_without_pdf_takes_add_pdf_only(server):
    secret = pair(server)['secret']
    manual = server.post('/api/metadata', json={'title': 'Metadata Only Paper'})
    assert manual.status_code == 200, manual.text
    pid = manual.json()['paper']['id']
    raw = titled_pdf('Metadata Only Paper', 'the pdf')
    held = submit(server, secret, raw, 'req-attach-001')
    [candidate] = held['pending']['papers']
    assert candidate['id'] == pid and candidate['has_pdf'] is False
    # Replace does not apply to a paper without a PDF; the choice is shown again.
    assert resolve(server, secret, 'req-attach-001', 'replace', paper_id=pid, revision=candidate['revision'])['pending']['changed'] is True
    done = resolve(server, secret, 'req-attach-001', 'attach', paper_id=pid, revision=candidate['revision'])
    assert done['status'] == 'attached' and done['paper']['id'] == pid and count(server) == 1
    assert paper_row(server, pid)['sha256'] == hashlib.sha256(raw).hexdigest() and staged(server) == []


def test_target_deleted_or_edited_before_the_choice_is_checked_again(server):
    secret = pair(server)['secret']
    pid = submit(server, secret, titled_pdf('Moving Target Paper', 'old'), 'req-move-0001')['paper']['id']
    held = submit(server, secret, titled_pdf('Moving Target Paper', 'new'), 'req-move-0002')
    [candidate] = held['pending']['papers']
    # Edited title: the stale choice is refused and the fresh candidates (none now) are shown.
    with server.ctx.connect() as c:
        c.execute("UPDATE papers SET title='Moving Target Paper (revised)' WHERE id=?", (pid,))
    changed = resolve(server, secret, 'req-move-0002', 'replace', paper_id=pid, revision=candidate['revision'])
    assert changed['status'] == 'pending' and changed['pending']['changed'] is True and changed['pending']['papers'] == []
    assert paper_row(server, pid)['title'] == 'Moving Target Paper (revised)' and staged(server)
    # A title edited back with another file under it changes the revision too.
    with server.ctx.connect() as c:
        c.execute("UPDATE papers SET title='Moving Target Paper', sha256='other' WHERE id=?", (pid,))
    assert resolve(server, secret, 'req-move-0002', 'replace', paper_id=pid, revision=candidate['revision'])['pending']['changed'] is True
    # Deleted target: no candidate is left, so the user may import it as a new paper (re-checked once more).
    assert server.delete('/api/papers/' + pid).status_code == 200
    assert lookup(server, secret, 'req-move-0002')['pending']['papers'] == []
    imported = resolve(server, secret, 'req-move-0002', 'import')
    assert imported['status'] == 'imported' and count(server) == 1 and staged(server) == []


def test_import_after_the_candidates_vanished_is_refused_when_one_reappears(server):
    secret = pair(server)['secret']
    pid = submit(server, secret, titled_pdf('Reappearing Paper', 'a'), 'req-back-0001')['paper']['id']
    submit(server, secret, titled_pdf('Reappearing Paper', 'b'), 'req-back-0002')
    assert server.delete('/api/papers/' + pid).status_code == 200
    submit(server, secret, titled_pdf('Reappearing Paper', 'c'), 'req-back-0003')  # a new same-title paper meanwhile
    response = resolve(server, secret, 'req-back-0002', 'import')
    assert response['status'] == 'pending' and response['pending']['changed'] is True and len(response['pending']['papers']) == 1
    assert count(server) == 1


def test_concurrent_same_title_uploads_create_one_paper(server):
    secret = pair(server)['secret']
    raws = [titled_pdf('Race Condition Paper', 'variant %d' % n) for n in range(4)]
    with ThreadPoolExecutor(4) as pool:
        results = list(pool.map(lambda n: submit(server, secret, raws[n], 'req-race-%04d' % n), range(4)))
    assert sorted(r['status'] for r in results) == ['imported', 'pending', 'pending', 'pending']
    assert count(server) == 1


def test_pending_uploads_survive_a_restart_and_broken_or_settled_staging_is_removed(server):
    secret = pair(server)['secret']
    pid = submit(server, secret, titled_pdf('Restart Safe Paper', 'old'), 'req-boot-0001')['paper']['id']
    held = submit(server, secret, titled_pdf('Restart Safe Paper', 'new'), 'req-boot-0002')
    folder = server.ctx.data / pending_imports.STAGING_DIR
    (folder / 'orphan.pdf').write_bytes(b'%PDF-1.4 half')
    (folder / ('x' * 32 + '-y.json.tmp')).write_text('{}')
    # A settled request whose staged files outlived a crash after the commit.
    with server.ctx.connect() as c:
        connection_id = c.execute('SELECT connection_id FROM extension_imports').fetchone()[0]
    leftover = pending_imports._path(server.ctx, connection_id, request_key('req-boot-0001'))
    leftover.write_text(json.dumps({'owner': connection_id, 'key': request_key('req-boot-0001'), 'size': 3, 'created': 10 ** 10,
                                    'sha256': paper_row(server, pid)['sha256']}))
    leftover.with_suffix('.pdf').write_bytes(b'abc')
    ctx = AppContext(APP, server.ctx.data)
    ctx.initialize()  # PaperDesk starts again
    assert len(list(folder.iterdir())) == 2
    after = lookup(server, secret, 'req-boot-0002')
    assert after['status'] == 'pending' and after['pending']['papers'][0]['id'] == pid
    revision = held['pending']['papers'][0]['revision']
    assert resolve(server, secret, 'req-boot-0002', 'replace', paper_id=pid, revision=revision)['status'] == 'replaced'
    assert list(folder.iterdir()) == []


def test_unsaved_pending_input_survives_30_day_boundary_at_start(server, monkeypatch):
    secret = pair(server)['secret']
    submit(server, secret, titled_pdf('Old Pending Paper', 'a'), 'req-old-00001')
    submit(server, secret, titled_pdf('Old Pending Paper', 'b'), 'req-old-00002')
    real = pending_imports.time.time
    monkeypatch.setattr(pending_imports.time, 'time', lambda: real() + 30 * 86400 + 60)
    assert pending_imports.recover(server.ctx) == {'kept': 1, 'removed': 0}
    monkeypatch.undo()
    assert lookup(server, secret, 'req-old-00002')['status'] == 'pending'


def test_resolve_needs_the_paired_extension_and_valid_parameters(server):
    secret = pair(server)['secret']
    body = {'request_id': request_key('req-auth-0001'), 'action': 'keep'}
    assert server.post('/api/extension/v1/imports/resolve', json=body, headers={'Origin': EXT}).status_code == 401
    assert server.post('/api/extension/v1/imports/resolve', json=body | {'action': 'merge'}, headers=ext(secret)).status_code == 400
    assert server.post('/api/extension/v1/imports/resolve', json=body | {'extra': 1}, headers=ext(secret)).status_code == 400
    assert resolve(server, secret, request_key('req-auth-0001'), 'replace', paper_id='p', revision='r')['status'] == 'unknown'


def test_pending_uploads_are_limited_per_connection(server, monkeypatch):
    secret = pair(server)['secret']
    monkeypatch.setattr(pending_imports, 'MAX_PENDING', 1)
    submit(server, secret, titled_pdf('', heading=False, body=''), 'req-limit-001')
    response = server.post('/api/extension/v1/imports', data={'request_id': request_key('req-limit-002')},
                           files={'file': ('b.pdf', titled_pdf('', heading=False, body=' '), 'application/pdf')}, headers=ext(secret))
    assert response.status_code == 409 and response.json()['detail'] == pending_imports.TOO_MANY_PENDING
    assert count(server) == 0
