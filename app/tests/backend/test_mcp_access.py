"""Pairing and revocation tested without provider, formal data, or real client config."""
import json
import io
from concurrent.futures import ThreadPoolExecutor
import shutil
import subprocess
from threading import Event
from unittest.mock import patch
import zipfile
import os
from pathlib import Path
import stat

from fastapi import FastAPI
from fastapi.testclient import TestClient
import pytest

from backend.integrations.mcp.access import McpAccess, TOOLS, connection_tools
from backend.shared.errors import DomainError


class Reads:
    def call_read_tool(self, name, args, connection, runtime):
        return {'ok': True, 'status': 'succeeded', 'data': {'connection_id': connection['id']}, 'error': None}


def access_client(access):
    app = FastAPI()
    # As create_app does (ADR-07 D8). Imported here, not at module level: importing backend.app first would bind its
    # shared ctx to the default data directory before test_core_api points PAPERDESK_DATA at a temporary one.
    from backend.app import domain_error
    app.add_exception_handler(DomainError, domain_error)

    @app.post('/api/mcp/browser-session')
    def browser(request: __import__('fastapi').Request):
        return access.browser_session(request)

    from fastapi import Request

    @app.api_route('/api/mcp/admin', methods=['GET', 'PUT'])
    def admin(request: Request, body: dict = None):
        return access.admin_state(request) if request.method == 'GET' else access.enabled(request, body)

    @app.post('/api/mcp/connections')
    def create(request: Request, body: dict):
        return access.create(request, body)

    @app.patch('/api/mcp/connections/{identifier}')
    def modify(identifier: str, request: Request, body: dict):
        return access.modify(request, identifier, body)

    @app.post('/api/mcp/connections/{identifier}/configuration')
    def configuration(identifier: str, request: Request, body: dict):
        return access.configuration(request, identifier, body)

    @app.post('/api/mcp/connections/{identifier}/revoke')
    def revoke(identifier: str, request: Request, body: dict):
        return access.modify(request, identifier, body, True)

    @app.post('/api/mcp/connections/{identifier}/test')
    def probe(identifier: str, request: Request, body: dict):
        return access.test(request, identifier, body)

    @app.post('/api/mcp/session')
    def session(request: Request, body: dict):
        return access.session(request, body)

    @app.post('/api/mcp/tools/{name}')
    def tool(name: str, request: Request, body: dict):
        return access.tool(request, name, body)

    browser = TestClient(app)
    browser.access = access
    return browser


@pytest.fixture
def client(tmp_path):
    with access_client(McpAccess(tmp_path, tmp_path, Reads())) as browser:
        yield browser


def pair(client, permission='read', name='Fixture client', enable=True):
    if enable:
        headers = {'Origin': str(client.base_url).rstrip('/'), 'Sec-Fetch-Site': 'same-origin', 'Sec-Fetch-Mode': 'cors'}
        r = client.post('/api/mcp/browser-session', headers=headers)
        assert r.status_code == 200
        headers['X-PaperDesk-CSRF'] = r.json()['csrf']
        client.admin_headers = headers
        assert client.put('/api/mcp/admin', headers=headers, json={'enabled': True}).status_code == 200
    r = client.post('/api/mcp/connections', headers=client.admin_headers, json={'name': name, 'permission': permission})
    assert r.status_code == 200
    c = r.json()
    assert 'secret' not in c and c['scopes'] == (['read', 'organize'] if permission == 'organize' else ['read'])
    raw = next(item for item in client.access._load()['connections'] if item['id'] == c['id'])
    return c, {'Authorization': 'Bearer ' + raw['secret']}


def test_disabled_by_default_and_browser_principal(client):
    assert not client.access._load()['enabled']
    assert not client.access.path.exists()
    assert client.post('/api/mcp/browser-session').status_code == 403
    assert client.post('/api/mcp/browser-session', headers={'Origin': 'http://evil.test', 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Mode': 'cors'}).status_code == 403
    assert client.get('/api/mcp/admin').status_code == 403
    assert client.post('/api/mcp/session', json={'client': {'name': 'x', 'version': '1'}}).status_code == 401


def test_token_cannot_manage_and_revocation_immediate(client):
    c, headers = pair(client)
    assert client.get('/api/mcp/admin', headers=headers).status_code == 403
    session = {'client': {'name': 'Fixture SDK', 'version': '1'}}
    r = client.post('/api/mcp/session', headers=headers, json=session)
    assert r.status_code == 200 and r.json()['tools'] == ['paperdesk_' + name for name in connection_tools({'scopes': ['read']})]
    assert 'secret' not in json.dumps(r.json())
    assert client.post('/api/mcp/tools/get_status', headers=headers, json={}).json()['ok']
    assert client.post('/api/mcp/tools/create_note', headers=headers, json={}).json()['error']['code'] == 'PERMISSION_DENIED'
    assert client.post(f"/api/mcp/connections/{c['id']}/revoke", headers=client.admin_headers, json={'expected_revision': c['scope_revision']}).status_code == 200
    assert client.post('/api/mcp/session', headers=headers, json=session).status_code == 403
    assert client.post('/api/mcp/tools/get_status', headers=headers, json={}).status_code == 403
    assert client.access._load()['connections'][0]['secret'] == ''
    assert stat.S_IMODE(client.access.path.stat().st_mode) == 0o600


def test_admin_csrf_strict_payload_conflicts_and_disabled_reject(client):
    c, headers = pair(client)
    bad = dict(client.admin_headers, **{'X-PaperDesk-CSRF': 'wrong'})
    assert client.put('/api/mcp/admin', headers=bad, json={'enabled': False}).status_code == 403
    assert client.put('/api/mcp/admin', headers=client.admin_headers, json={'enabled': 1}).status_code == 400
    assert client.post('/api/mcp/connections', headers=client.admin_headers, json={'name': 'Fixture client', 'permission': 'read'}).status_code == 409
    assert client.post('/api/mcp/connections', headers=client.admin_headers, json={'name': 'Other', 'scopes': ['write']}).status_code == 400
    assert client.post(f"/api/mcp/connections/{c['id']}/revoke", headers=client.admin_headers, json={'expected_revision': 'old'}).status_code == 409
    assert client.put('/api/mcp/admin', headers=client.admin_headers, json={'enabled': False}).status_code == 200
    assert client.post('/api/mcp/tools/get_status', headers=headers, json={}).status_code == 403


def test_secret_only_explicit_configuration_and_persisted_restart(client,tmp_path):
    c, headers = pair(client)
    (tmp_path/'mcp').mkdir()
    (tmp_path/'mcp/server.mjs').write_text('//fixture')
    r = client.post(f"/api/mcp/connections/{c['id']}/configuration", headers=client.admin_headers, json={})
    assert r.status_code == 200
    config = r.json()['configuration']
    assert Path(config['command']).is_absolute() and len(config['args']) == 1
    assert config['env']['PAPERDESK_MCP_TOKEN'] in headers['Authorization']
    public = client.get('/api/mcp/admin', headers=client.admin_headers).json()
    assert config['env']['PAPERDESK_MCP_TOKEN'] not in json.dumps(public)
    restarted = McpAccess(tmp_path,tmp_path,Reads())
    assert restarted._load()['connections'][0]['id'] == c['id']
    assert not restarted.browser_sessions


def install_probe_files(client):
    directory = client.access.root / 'mcp'
    directory.mkdir(parents=True, exist_ok=True)
    (directory / 'server.mjs').write_text('// synthetic server boundary')
    (directory / 'probe.mjs').write_text('// subprocess is controlled in lifecycle tests')


def test_get_admin_rejects_an_explicit_wrong_origin_even_with_valid_browser_session(client):
    pair(client)
    before = client.access.path.read_bytes()
    headers = {**client.admin_headers, 'Origin': 'http://evil.test'}
    assert client.get('/api/mcp/admin', headers=headers).status_code == 403
    assert client.access.path.read_bytes() == before


@pytest.mark.parametrize('principal', ['tool', 'csrf'])
def test_non_ascii_invalid_secret_returns_auth_failure_without_exception_or_state_write(client, principal):
    pair(client)
    before = client.access.path.read_bytes()
    if principal == 'tool':
        response = client.post('/api/mcp/tools/get_status', headers={'Authorization': b'Bearer ' + b'\xff' * 24}, json={})
        assert response.status_code in {401, 403}
    else:
        headers = {**client.admin_headers, 'X-PaperDesk-CSRF': b'\xff' * 24}
        response = client.put('/api/mcp/admin', headers=headers, json={'enabled': False})
        assert response.status_code == 403
    assert client.access.path.read_bytes() == before


@pytest.mark.parametrize('stdout', ['[]', 'null', 'true'])
def test_probe_json_nonobject_is_a_controlled_failure_and_not_connected(client, stdout):
    connection, _ = pair(client)
    install_probe_files(client)
    with patch('backend.integrations.mcp.access.subprocess.run', return_value=subprocess.CompletedProcess([], 0, stdout, '')):
        result = client.post(f"/api/mcp/connections/{connection['id']}/test", headers=client.admin_headers, json={})
    assert result.status_code == 503
    current = client.access._load()['connections'][0]
    assert not current['connected'] and current['last_error'] == 'PROTOCOL_TEST_FAILED'


def test_corrupt_connection_file_is_503_and_is_not_overwritten(client):
    pair(client)
    corrupt = b'{ malformed connection configuration'
    client.access.path.write_bytes(corrupt)
    result = client.get('/api/mcp/admin', headers=client.admin_headers)
    assert result.status_code == 503
    assert client.access.path.read_bytes() == corrupt


def create_another(client, name='Second client'):
    response = client.post('/api/mcp/connections', headers=client.admin_headers, json={'name': name, 'permission': 'read'})
    assert response.status_code == 200, response.text
    public = response.json()
    record = next(c for c in client.access._load()['connections'] if c['id'] == public['id'])
    return public, {'Authorization': 'Bearer ' + record['secret']}


def probe_success():
    return {'ok': True, 'protocol_version': '2025-11-25',
            'tools': ['paperdesk_get_status', 'paperdesk_list_papers', 'paperdesk_get_paper', 'paperdesk_list_notes', 'paperdesk_get_note'],
            'server_version': 'synthetic-protocol-version'}


@pytest.mark.parametrize('method,target,body', [
    ('POST', '/api/mcp/browser-session', {}), ('GET', '/api/mcp/admin', None),
    ('PUT', '/api/mcp/admin', {'enabled': False}),
    ('POST', '/api/mcp/connections', {'name': 'Unauthorized', 'permission': 'organize'}),
    ('PATCH', '/api/mcp/connections/{id}', {'name': 'Unauthorized', 'permission': 'organize', 'expected_revision': '{revision}'}),
    ('POST', '/api/mcp/connections/{id}/revoke', {'expected_revision': '{revision}'}),
    ('POST', '/api/mcp/connections/{id}/configuration', {}),
    ('POST', '/api/mcp/connections/{id}/test', {}),
])
def test_tool_token_cannot_manage_even_when_combined_with_a_valid_browser_cookie_and_csrf(client, method, target, body):
    connection, auth = pair(client)
    before = client.access.path.read_bytes()
    sessions = dict(client.access.browser_sessions)
    if body and 'expected_revision' in body:
        body = {**body, 'expected_revision': connection['scope_revision']}
    with patch('backend.integrations.mcp.access.subprocess.run') as process:
        response = client.request(method, target.format(id=connection['id']), headers={**client.admin_headers, **auth}, json=body)
    assert response.status_code == 403
    process.assert_not_called()
    assert client.access.path.read_bytes() == before and client.access.browser_sessions == sessions


@pytest.mark.parametrize('field,value', [
    ('Sec-Fetch-Site', None), ('Sec-Fetch-Site', 'cross-site'), ('Sec-Fetch-Site', 'same-site'),
    ('Sec-Fetch-Mode', None), ('Sec-Fetch-Mode', 'navigate'),
    ('Origin', None), ('Origin', 'null'), ('Origin', 'http://evil.test'),
    ('X-PaperDesk-CSRF', None), ('X-PaperDesk-CSRF', 'unrelated-token'),
])
def test_admin_mutations_require_each_browser_boundary_and_leave_state_unchanged(client, field, value):
    pair(client)
    headers = dict(client.admin_headers)
    headers.pop(field, None)
    if value is not None:
        headers[field] = value
    before = client.access.path.read_bytes()
    assert client.put('/api/mcp/admin', headers=headers, json={'enabled': False}).status_code == 403
    assert client.access.path.read_bytes() == before


def test_csrf_without_cookie_or_from_a_different_browser_session_cannot_manage(client):
    pair(client)
    headers = dict(client.admin_headers)
    cookie = client.cookies.get('paperdesk_mcp_admin')
    client.cookies.clear()
    assert client.get('/api/mcp/admin', headers=headers).status_code == 403
    replacement = client.post('/api/mcp/browser-session', headers={key: value for key, value in headers.items() if key != 'X-PaperDesk-CSRF'})
    assert replacement.status_code == 200
    assert client.cookies.get('paperdesk_mcp_admin') != cookie
    assert client.get('/api/mcp/admin', headers=headers).status_code == 403
    # GET may omit Origin; the matching cookie, CSRF and Fetch Metadata remain mandatory.
    headers.pop('Origin')
    headers['X-PaperDesk-CSRF'] = replacement.json()['csrf']
    assert client.get('/api/mcp/admin', headers=headers).status_code == 200


def test_two_connections_keep_their_identity_and_revoking_one_never_revokes_the_other(client):
    first, first_auth = pair(client)
    second, second_auth = create_another(client)
    assert first_auth != second_auth
    session = {'client': {'name': second['name'], 'version': '1'}}
    assert client.post('/api/mcp/session', headers=first_auth, json=session).json()['connection_id'] == first['id']
    assert client.post('/api/mcp/session', headers=second_auth, json=session).json()['connection_id'] == second['id']
    for connection, auth in [(first, first_auth), (second, second_auth)]:
        assert client.post('/api/mcp/tools/get_status', headers=auth, json={}).json()['data']['connection_id'] == connection['id']
    assert client.post(f"/api/mcp/connections/{first['id']}/revoke", headers=client.admin_headers,
                       json={'expected_revision': first['scope_revision']}).status_code == 200
    assert client.post('/api/mcp/tools/get_status', headers=first_auth, json={}).status_code == 403
    assert client.post('/api/mcp/tools/get_status', headers=second_auth, json={}).status_code == 200
    assert client.put('/api/mcp/admin', headers=client.admin_headers, json={'enabled': False}).status_code == 200
    assert client.post('/api/mcp/tools/get_status', headers=second_auth, json={}).status_code == 403
    assert client.put('/api/mcp/admin', headers=client.admin_headers, json={'enabled': True}).status_code == 200
    assert client.post('/api/mcp/tools/get_status', headers=first_auth, json={}).status_code == 403
    assert client.post('/api/mcp/tools/get_status', headers=second_auth, json={}).status_code == 200


def test_restart_keeps_installation_connection_and_secret_but_invalidates_browser_sessions(client):
    connection, auth = pair(client)
    previous = client.post('/api/mcp/session', headers=auth, json={'client': {'name': 'Before restart', 'version': '1'}}).json()
    old_cookie = client.cookies.get('paperdesk_mcp_admin')
    restarted = McpAccess(client.access.path.parent, client.access.root, Reads())
    assert restarted.runtime_id != client.access.runtime_id
    with access_client(restarted) as other:
        other.cookies.set('paperdesk_mcp_admin', old_cookie)
        assert other.get('/api/mcp/admin', headers=client.admin_headers).status_code == 403
        current = other.post('/api/mcp/session', headers=auth, json={'client': {'name': 'After restart', 'version': '1'}})
        assert current.status_code == 200
        assert current.json()['connection_id'] == connection['id']
        assert current.json()['installation_id'] == previous['installation_id']
        assert current.json()['scope_revision'] == previous['scope_revision']


def test_configuration_uses_one_absolute_path_argument_with_spaces_and_no_shell(client, tmp_path):
    connection, auth = pair(client)
    client.access.root = tmp_path / 'application directory with spaces'
    install_probe_files(client)
    response = client.post(f"/api/mcp/connections/{connection['id']}/configuration", headers=client.admin_headers, json={})
    assert response.status_code == 200
    config = response.json()['configuration']
    assert Path(config['command']).is_absolute()
    assert config['args'] == [str((client.access.root / 'mcp/server.mjs').resolve())]
    assert config['env']['PAPERDESK_MCP_TOKEN'] == auth['Authorization'][7:]
    assert set(config) == {'command', 'args', 'env'}


@pytest.mark.parametrize('mutation', ['revoke', 'disable'])
def test_revocation_or_global_disable_during_probe_never_marks_connection_connected(client, mutation):
    connection, auth = pair(client)
    install_probe_files(client)
    started, release = Event(), Event()
    def pending_probe(*args, **kwargs):
        started.set()
        assert release.wait(3), 'test did not release synthetic probe'
        return subprocess.CompletedProcess(args[0], 0, json.dumps(probe_success()), '')
    with patch('backend.integrations.mcp.access.subprocess.run', side_effect=pending_probe), ThreadPoolExecutor(max_workers=1) as executor:
        result = executor.submit(client.post, f"/api/mcp/connections/{connection['id']}/test", headers=client.admin_headers, json={})
        try:
            assert started.wait(3)
            if mutation == 'revoke':
                assert client.post(f"/api/mcp/connections/{connection['id']}/revoke", headers=client.admin_headers,
                                   json={'expected_revision': connection['scope_revision']}).status_code == 200
            else:
                assert client.put('/api/mcp/admin', headers=client.admin_headers, json={'enabled': False}).status_code == 200
            assert client.post('/api/mcp/tools/get_status', headers=auth, json={}).status_code == 403
        finally:
            release.set()
        response = result.result(timeout=3)
    assert response.status_code == 409
    assert not client.access._load()['connections'][0]['connected']


def test_actual_probe_rejects_invalid_nonloopback_configuration_without_contacting_a_service(client):
    connection, _ = pair(client)
    # Run the real probe and pinned SDK. This origin is deliberately rejected by
    # parseOrigin before any fetch/stdio startup; no HTTP service is started.
    client.access.root = Path(__file__).resolve().parents[2]
    assert shutil.which('node') and (client.access.root / 'mcp/node_modules').is_dir()
    real_run = subprocess.run
    actual_configuration = client.access.configuration
    def malformed_configuration(request, identifier, body):
        result = actual_configuration(request, identifier, body)
        result['configuration']['env']['PAPERDESK_ORIGIN'] = 'http://testserver'
        return result
    with patch.object(client.access, 'configuration', side_effect=malformed_configuration), patch('backend.integrations.mcp.access.subprocess.run', wraps=real_run) as launched:
        result = client.post(f"/api/mcp/connections/{connection['id']}/test", headers=client.admin_headers, json={})
    assert launched.call_count == 1
    assert launched.call_args.kwargs['env']['PAPERDESK_ORIGIN'] == 'http://testserver'
    assert result.status_code == 503
    assert client.access._load()['connections'][0]['last_error'] == 'PROTOCOL_TEST_FAILED'


def test_browser_localhost_configuration_uses_literal_loopback_with_the_same_server_port(client):
    client.base_url = 'http://localhost:8459'
    connection, _ = pair(client)
    install_probe_files(client)
    result = client.post(f"/api/mcp/connections/{connection['id']}/configuration", headers=client.admin_headers, json={})
    assert result.status_code == 200
    assert client.admin_headers['Origin'] == 'http://localhost:8459'
    assert result.json()['configuration']['env']['PAPERDESK_ORIGIN'] == 'http://127.0.0.1:8459'


def test_real_app_public_responses_and_backup_never_include_pairing_secrets(tmp_path, monkeypatch):
    # Importing test_core_api establishes PAPERDESK_DATA in a TemporaryDirectory
    # before the application module is imported. All additional state is here.
    from test_core_api import client as app_client
    from backend import app as backend
    data = tmp_path / 'isolated data with spaces'
    data.mkdir()
    pdfs = data / 'pdfs'
    pdfs.mkdir()
    monkeypatch.setattr(backend.ctx, 'db', data / 'library.sqlite3')
    monkeypatch.setattr(backend.ctx, 'files', pdfs)
    backend.ctx.initialize()
    access = backend.ctx.mcp_access
    monkeypatch.setattr(access, 'path', data / 'mcp-connections.json')
    monkeypatch.setattr(access, 'browser_sessions', {})
    monkeypatch.setattr(access, 'reads', Reads())
    app_client.access = access
    connection, auth = pair(app_client)
    secret = auth['Authorization'][7:]
    assert access.path.exists() and stat.S_IMODE(access.path.stat().st_mode) == 0o600
    responses = [app_client.get('/api/mcp/admin', headers=app_client.admin_headers),
                 app_client.post('/api/mcp/session', headers=auth, json={'client': {'name': 'synthetic', 'version': '1'}}),
                 app_client.post('/api/mcp/tools/get_status', headers=auth, json={}),
                 app_client.post('/api/mcp/tools/unknown', headers=auth, json={})]
    for response in responses:
        assert response.status_code == 200
        assert response.headers['Cache-Control'] == 'no-store'
        assert secret not in response.text and 'secret' not in response.json()
    settings = backend.ctx.get_settings()
    synthetic_keys = ['model-key-' + secret, 'translation-key-' + secret, 'dictionary-key-' + secret, 'profile-key-' + secret]
    settings.update(api_key=synthetic_keys[0], translation_key=synthetic_keys[1], dictionary_key=synthetic_keys[2],
                    translation_keys={'merriam_webster': {'url': 'https://dictionaryapi.com', 'key': synthetic_keys[2]}},
                    model_profiles={'compatible': {'base_url': 'https://model.example/v1', 'model': 'synthetic', 'key': synthetic_keys[3]}})
    monkeypatch.setattr(backend.ctx, 'get_settings', lambda: settings)
    backup = app_client.get('/api/backup')
    assert backup.status_code == 200
    with zipfile.ZipFile(io.BytesIO(backup.content)) as archive:
        assert not any('mcp' in name for name in archive.namelist())
        saved_settings = json.loads(archive.read('settings.json'))
        from backend.settings import portable
        assert set(saved_settings) <= set(portable.FIELDS) | {'model_profiles'}
        assert not {'api_key', 'translation_key', 'dictionary_key', 'translation_keys', 'settings_revision'} & set(saved_settings)
        assert all('key' not in profile for profile in saved_settings.get('model_profiles', {}).values())
        assert all(secret.encode() not in archive.read(name) for name in archive.namelist())
        assert all(key.encode() not in archive.read(name) for key in synthetic_keys for name in archive.namelist())
    assert app_client.post(f"/api/mcp/connections/{connection['id']}/revoke", headers=app_client.admin_headers,
                           json={'expected_revision': connection['scope_revision']}).status_code == 200
    assert app_client.post('/api/mcp/tools/get_status', headers=auth, json={}).status_code == 403


def test_admin_session_expires_at_its_deadline_without_a_last_instant_write(client):
    pair(client)
    cookie = client.cookies.get('paperdesk_mcp_admin')
    expires = client.access.browser_sessions[cookie][1]
    before = client.access.path.read_bytes()
    with patch('backend.integrations.mcp.access.time.time', return_value=expires):
        response = client.put('/api/mcp/admin', headers=client.admin_headers, json={'enabled': False})
    assert response.status_code == 403
    assert client.access.path.read_bytes() == before


@pytest.mark.parametrize('bad_shape', ['missing_enabled', 'enabled_string', 'connection_not_object'])
def test_structurally_invalid_security_file_fails_closed_and_preserves_original(client, bad_shape):
    pair(client)
    state = client.access._load()
    if bad_shape == 'missing_enabled':
        del state['enabled']
    elif bad_shape == 'enabled_string':
        state['enabled'] = 'false'
    else:
        state['connections'] = ['not a connection object']
    raw = json.dumps(state).encode()
    client.access.path.write_bytes(raw)
    response = client.get('/api/mcp/admin', headers=client.admin_headers)
    assert response.status_code == 503
    assert client.access.path.read_bytes() == raw


@pytest.mark.parametrize('changes', [
    {'protocol_version': None}, {'tools': []}, {'server_version': ''},
    {'tools': ['paperdesk_get_status', 42]},
])
def test_probe_success_requires_typed_protocol_and_capability_evidence(client, changes):
    connection, _ = pair(client)
    install_probe_files(client)
    payload = {**probe_success(), **changes}
    with patch('backend.integrations.mcp.access.subprocess.run', return_value=subprocess.CompletedProcess([], 0, json.dumps(payload), '')):
        response = client.post(f"/api/mcp/connections/{connection['id']}/test", headers=client.admin_headers, json={})
    assert response.status_code == 503
    assert not client.access._load()['connections'][0]['connected']


def test_probe_diagnostics_cannot_return_a_secret_outside_explicit_configuration(client):
    connection, auth = pair(client)
    install_probe_files(client)
    secret = auth['Authorization'][7:]
    payload = {**probe_success(), 'diagnostic': {'connection_token': secret}}
    with patch('backend.integrations.mcp.access.subprocess.run', return_value=subprocess.CompletedProcess([], 0, json.dumps(payload), '')):
        response = client.post(f"/api/mcp/connections/{connection['id']}/test", headers=client.admin_headers, json={})
    assert response.status_code in {200, 503}
    leaked = secret in response.text
    assert not leaked, 'Probe response contained the synthetic pairing secret'
    if response.status_code == 200:
        assert set(response.json()) == {'ok', 'protocol_version', 'tools', 'server_version'}
