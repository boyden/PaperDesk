"""Same-key recovery permission uses the server's execution window, not client time."""
import hashlib

import pytest

from backend.shared import request_identity
from test_browser_extension import count, ext, pair, pdf, server  # noqa: F401

ISSUED = 1795000000.0
KEY = 'r1.1795000000000.' + 'a' * 32


def lookup(client, secret):
    response = client.post('/api/extension/v1/imports/lookup', json={'request_id': KEY}, headers=ext(secret))
    assert response.status_code == 200, response.text
    return response.json()


def send(client, secret, raw):
    return client.post('/api/extension/v1/imports', data={'request_id': KEY},
                       files={'file': ('retry.pdf', raw, 'application/pdf')}, headers=ext(secret))


def files(client):
    return {p.relative_to(client.ctx.data).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest()
            for p in client.ctx.data.rglob('*.pdf')}


@pytest.mark.parametrize(('offset', 'permitted'), [(-0.001, False), (0, True),
    (30 * 86400 - 0.001, True), (30 * 86400, False), (30 * 86400 + 0.001, False)])
def test_unknown_permission_has_exact_server_boundaries(server, monkeypatch, offset, permitted):
    now = ISSUED + offset
    monkeypatch.setattr(request_identity.time, 'time', lambda: now)
    secret = pair(server)['secret']
    before = files(server)
    assert lookup(server, secret) == {'request_id': KEY, 'status': 'unknown', 'can_submit': permitted}
    assert count(server) == 0 and count(server, 'extension_imports') == 0 and files(server) == before
    if not permitted:
        response = send(server, secret, pdf('Outside execution window'))
        assert response.status_code == 410
        assert count(server) == 0 and count(server, 'extension_imports') == 0 and files(server) == before


def test_live_unknown_can_submit_once_and_lost_response_replays_original(server, monkeypatch):
    monkeypatch.setattr(request_identity.time, 'time', lambda: ISSUED + 60)
    secret = pair(server)['secret']
    raw = pdf('Original explicit retry')
    assert lookup(server, secret)['can_submit'] is True
    first = send(server, secret, raw)
    assert first.status_code == 200, first.text
    original = first.json()
    assert original['status'] == 'imported'
    before = files(server)
    found = lookup(server, secret)
    assert found['paper']['id'] == original['paper']['id'] and 'can_submit' not in found
    repeated = send(server, secret, raw).json()
    assert repeated['replayed'] is True and repeated['paper']['id'] == original['paper']['id']
    assert count(server) == 1 and count(server, 'extension_imports') == 1 and files(server) == before


def test_permission_does_not_renew_window_or_override_final_submit_check(server, monkeypatch):
    clock = [ISSUED + 30 * 86400 - 0.001]
    monkeypatch.setattr(request_identity.time, 'time', lambda: clock[0])
    secret = pair(server)['secret']
    assert lookup(server, secret)['can_submit'] is True
    clock[0] = ISSUED + 30 * 86400
    assert send(server, secret, pdf('Too late')).status_code == 410
    assert lookup(server, secret)['can_submit'] is False
    assert count(server) == 0 and count(server, 'extension_imports') == 0 and files(server) == {}


def test_expired_receipt_stays_unknown_without_recreating_original(server, monkeypatch):
    clock = [ISSUED + 60]
    monkeypatch.setattr(request_identity.time, 'time', lambda: clock[0])
    secret = pair(server)['secret']
    raw = pdf('Existing result after receipt expiry')
    original = send(server, secret, raw).json()['paper']['id']
    before = files(server)
    clock[0] = ISSUED + 60 + 30 * 86400
    assert lookup(server, secret) == {'request_id': KEY, 'status': 'unknown', 'can_submit': False}
    assert send(server, secret, raw).status_code == 410
    with server.ctx.connect() as c:
        assert c.execute('SELECT id FROM papers').fetchone()[0] == original
        c.execute('DELETE FROM extension_imports')
    assert lookup(server, secret)['can_submit'] is False
    assert send(server, secret, raw).status_code == 410
    assert count(server) == 1 and count(server, 'extension_imports') == 0 and files(server) == before


def test_known_deletion_never_grants_permission_to_reimport_same_request(server, monkeypatch):
    monkeypatch.setattr(request_identity.time, 'time', lambda: ISSUED + 60)
    secret = pair(server)['secret']
    raw = pdf('Deleted original')
    original = send(server, secret, raw).json()['paper']['id']
    assert server.delete('/api/papers/' + original).status_code == 200
    found = lookup(server, secret)
    assert found['status'] == 'deleted' and 'can_submit' not in found
    assert send(server, secret, raw).json()['status'] == 'deleted'
    assert count(server) == 0 and files(server) == {}
