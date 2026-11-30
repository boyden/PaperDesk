from request_key_helpers import request_key
"""Extension "检查更新" on a paper already in the library (PD-EXT-001 同一网址再次检查更新, HOF-20261119-001 r25).

The upload names the row's paper with `update_of` under a new request_id. Covers: identical bytes wait for Replace /
Keep on that paper (`same_file`; replace writes no bytes and records the page as the source, keep answers "existing"); changed bytes with the same title wait for Replace / Keep on that paper (replace records the page as the
current source, keep writes nothing); changed bytes with another or no readable title still offer only that paper, flag
the title, refuse "import" and never create a paper; an unknown, foreign or deleted paper is 404 with nothing written;
folders cannot be combined with it. Every test runs on its own temporary data directory.
"""
import hashlib

from backend.library import pending_imports
from backend.library import service as library_service
from test_browser_extension import OTHER_EXT, count, ext, pair, server  # noqa: F401  (server is a fixture)
from test_extension_same_title import lookup, paper_row, resolve, staged, submit, titled_pdf


def check(client, secret, raw, request_id, update_of, status=200, page_url=None, **data):
    request_id = request_key(request_id)
    form = {'request_id': request_id, 'update_of': update_of, **data}
    if page_url is not None:
        form['page_url'] = page_url
    response = client.post('/api/extension/v1/imports', data=form, files={'file': ('showPdf.pdf', raw, 'application/pdf')}, headers=ext(secret))
    assert response.status_code == status, response.text
    return response.json()


def test_identical_bytes_wait_for_replace_or_keep_on_that_paper(server):
    secret = pair(server)['secret']
    raw = titled_pdf('Update Check Same Bytes')
    pid = submit(server, secret, raw, 'req-upd-0001', page_url='https://journal.example/old')['paper']['id']
    before = paper_row(server, pid)
    same = check(server, secret, raw, 'req-upd-0002', pid, page_url='https://journal.example/new')
    p = same['pending']
    assert same['status'] == 'pending' and same['replayed'] is False and p['same_file'] is True
    assert p['update_of'] == pid and p['title_match'] == 'same' and [x['id'] for x in p['papers']] == [pid]
    assert count(server) == 1 and paper_row(server, pid) == before
    # An update check never imports as new.
    assert resolve(server, secret, 'req-upd-0002', 'import')['pending']['changed'] is True
    done = resolve(server, secret, 'req-upd-0002', 'replace', paper_id=pid, revision=p['papers'][0]['revision'])
    assert done['status'] == 'replaced' and done['paper']['id'] == pid and staged(server) == []
    assert paper_row(server, pid) == before and count(server) == 1
    with server.ctx.connect() as c:
        assert library_service.paper_source(c, pid) == {'kind': 'web', 'url': 'https://journal.example/new'}
    check(server, secret, raw, 'req-upd-0003', pid)
    kept = resolve(server, secret, 'req-upd-0003', 'keep')
    assert kept['status'] == 'existing' and kept['paper']['id'] == pid and staged(server) == []
    assert lookup(server, secret, 'req-upd-0003')['status'] == 'existing' and paper_row(server, pid) == before


def test_changed_bytes_same_title_wait_for_replace_or_keep_on_that_paper(server):
    secret = pair(server)['secret']
    pid = submit(server, secret, titled_pdf('Update Check Paper', 'version one'), 'req-upd-0101', page_url='https://journal.example/old')['paper']['id']
    old_sha = paper_row(server, pid)['sha256']
    new = titled_pdf('Update Check Paper', 'version two')
    held = check(server, secret, new, 'req-upd-0102', pid, page_url='https://journal.example/article/7')
    pending = held['pending']
    assert held['status'] == 'pending' and pending['kind'] == 'same_title' and pending['update_of'] == pid and pending['title_match'] == 'same'
    assert [p['id'] for p in pending['papers']] == [pid] and count(server) == 1 and paper_row(server, pid)['sha256'] == old_sha
    # Keep: nothing written, staging removed.
    other = check(server, secret, titled_pdf('Update Check Paper', 'version three'), 'req-upd-0103', pid)
    assert resolve(server, secret, 'req-upd-0103', 'keep')['status'] == 'discarded'
    assert paper_row(server, pid)['sha256'] == old_sha and count(server) == 1 and other['status'] == 'pending'
    # Replace after the user's confirmation only; the checked page becomes the current source.
    [candidate] = pending['papers']
    done = resolve(server, secret, 'req-upd-0102', 'replace', paper_id=pid, revision=candidate['revision'])
    assert done['status'] == 'replaced' and done['paper']['id'] == pid and count(server) == 1
    assert paper_row(server, pid)['sha256'] == hashlib.sha256(new).hexdigest() and staged(server) == []
    with server.ctx.connect() as c:
        assert library_service.paper_source(c, pid) == {'kind': 'web', 'url': 'https://journal.example/article/7'}


def test_changed_bytes_other_or_unreadable_title_flag_it_and_never_create_a_paper(server):
    secret = pair(server)['secret']
    pid = submit(server, secret, titled_pdf('Original Library Title', 'one'), 'req-upd-0201')['paper']['id']
    differs = check(server, secret, titled_pdf('A Completely Different Heading', 'two'), 'req-upd-0202', pid)
    p = differs['pending']
    assert differs['status'] == 'pending' and p['title_match'] == 'differs' and p['title'] == 'A Completely Different Heading'
    assert [x['id'] for x in p['papers']] == [pid] and count(server) == 1
    # "import" is refused for an update check: it would create a paper.
    assert resolve(server, secret, 'req-upd-0202', 'import', 409)['detail'] == pending_imports.UPDATE_NO_IMPORT
    assert count(server) == 1
    unknown = check(server, secret, titled_pdf('', heading=False, body=''), 'req-upd-0203', pid)
    assert unknown['pending']['kind'] == 'same_title' and unknown['pending']['title_match'] == 'unknown' and count(server) == 1
    # The user may still replace that paper once they confirm.
    done = resolve(server, secret, 'req-upd-0202', 'replace', paper_id=pid, revision=p['papers'][0]['revision'])
    assert done['status'] == 'replaced' and done['paper']['id'] == pid and count(server) == 1
    # Target deleted while waiting: no candidate left, import still refused, keep only.
    assert server.delete('/api/papers/' + pid).status_code == 200
    assert lookup(server, secret, 'req-upd-0203')['pending']['papers'] == []
    assert resolve(server, secret, 'req-upd-0203', 'import', 409)
    assert count(server) == 0 and resolve(server, secret, 'req-upd-0203', 'keep')['status'] == 'discarded'


def test_unknown_foreign_or_deleted_paper_is_refused_and_nothing_is_written(server):
    secret = pair(server)['secret']
    raw = titled_pdf('Owned Paper', 'one')
    pid = submit(server, secret, raw, 'req-upd-0301')['paper']['id']
    new = titled_pdf('Owned Paper', 'two')
    assert check(server, secret, new, 'req-upd-0302', 'no-such-paper', 404)['detail'] == pending_imports.UPDATE_GONE
    # A paper the extension did not import (the library's own upload) cannot be named.
    local = server.post('/api/import', files={'file': ('l.pdf', titled_pdf('Local Paper', 'x'), 'application/pdf')}).json()['paper']['id']
    assert check(server, secret, new, 'req-upd-0303', local, 404)
    # Another extension install cannot name this install's paper.
    other = pair(server, OTHER_EXT)['secret']
    response = server.post('/api/extension/v1/imports', data={'request_id': request_key('req-upd-0304'), 'update_of': pid},
                           files={'file': ('a.pdf', new, 'application/pdf')}, headers=ext(other, OTHER_EXT))
    assert response.status_code == 404
    # Folders are never changed by an update check.
    assert check(server, secret, new, 'req-upd-0305', pid, 400, folder_ids='["f1"]')
    assert server.delete('/api/papers/' + pid).status_code == 200
    assert check(server, secret, new, 'req-upd-0306', pid, 404)
    assert count(server) == 1 and staged(server) == [] and lookup(server, secret, 'req-upd-0302')['status'] == 'unknown'
