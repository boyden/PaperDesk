"""F15: a complete pairing grant is accepted once, before any client or external service runs.

The real browser-admin HTTP boundary writes only each pytest tmp_path. No real client
configuration, provider, production library, or public credential is used.
"""
import json
import stat

import pytest

from backend.integrations.mcp.access import McpAccess, connection_tools
from backend.integrations.mcp.tasks import IMPORT_TOOLS, TRANSLATION_TOOLS
from backend.integrations.mcp.writes import WRITE_TOOLS
from test_mcp_access import Reads, access_client


@pytest.fixture
def setup_client(tmp_path):
    with access_client(McpAccess(tmp_path, tmp_path, Reads())) as client:
        headers = {'Origin': str(client.base_url).rstrip('/'),
                   'Sec-Fetch-Site': 'same-origin', 'Sec-Fetch-Mode': 'cors'}
        response = client.post('/api/mcp/browser-session', headers=headers)
        assert response.status_code == 200
        headers['X-PaperDesk-CSRF'] = response.json()['csrf']
        client.admin_headers = headers
        yield client


def enable(client):
    assert client.put('/api/mcp/admin', headers=client.admin_headers,
                      json={'enabled': True}).status_code == 200


def create(client, **body):
    return client.post('/api/mcp/connections', headers=client.admin_headers,
                       json={'name': 'Setup fixture', 'permission': 'read', **body})


def private_connection(client, identifier):
    return next(item for item in client.access._load()['connections']
                if item['id'] == identifier)


def session(client, connection):
    raw = private_connection(client, connection['id'])
    return client.post('/api/mcp/session',
                       headers={'Authorization': 'Bearer ' + raw['secret']},
                       json={'client': {'name': 'Synthetic setup probe', 'version': '1'}})


def test_read_create_defaults_have_no_write_import_or_translation_grant(setup_client):
    client = setup_client
    enable(client)
    response = create(client)
    assert response.status_code == 200
    connection = response.json()
    assert connection['scopes'] == ['read']
    assert connection['import_roots'] == []
    assert connection['allow_translation'] is False
    assert connection['connected'] is False and connection['last_call'] is None
    assert 'secret' not in connection
    runtime = session(client, connection)
    assert runtime.status_code == 200
    tools = runtime.json()['tools']
    assert 'paperdesk_get_status' in tools
    assert not set(tools) & {'paperdesk_' + name for name in (*WRITE_TOOLS, *IMPORT_TOOLS, *TRANSLATION_TOOLS)}


@pytest.mark.parametrize('translation', [False, True])
def test_complete_organize_grant_created_and_persisted_without_followup_patch(setup_client, tmp_path, translation):
    client = setup_client
    enable(client)
    root = tmp_path / 'Papers with spaces'
    root.mkdir()
    response = create(client, permission='organize', import_roots=[str(root)],
                      allow_translation=translation)
    assert response.status_code == 200
    connection = response.json()
    assert connection['scopes'] == ['read', 'organize']
    assert connection['import_roots'] == [str(root.resolve())]
    assert connection['allow_translation'] is translation
    public = client.get('/api/mcp/admin', headers=client.admin_headers).json()
    assert public['connections'] == [connection]
    restarted = McpAccess(tmp_path, tmp_path, Reads())
    stored = restarted._load()['connections']
    assert len(stored) == 1
    assert restarted._public(stored[0]) == connection
    assert set(WRITE_TOOLS + IMPORT_TOOLS).issubset(connection_tools(stored[0]))
    assert set(TRANSLATION_TOOLS).issubset(connection_tools(stored[0])) is translation
    assert stat.S_IMODE(client.access.path.stat().st_mode) == 0o600
    assert stored[0]['secret'] not in json.dumps(public)


def test_organize_with_empty_roots_and_default_translation_has_no_import_or_translation(setup_client):
    client = setup_client
    enable(client)
    connection = create(client, permission='organize').json()
    assert connection['import_roots'] == []
    assert connection['allow_translation'] is False
    actual = set(session(client, connection).json()['tools'])
    assert 'paperdesk_update_note' in actual
    assert not actual & {'paperdesk_' + name for name in IMPORT_TOOLS + TRANSLATION_TOOLS}


def test_roots_are_deduplicated_as_actual_directories_in_the_single_create(setup_client, tmp_path):
    client = setup_client
    enable(client)
    root = tmp_path / 'Import Here'
    root.mkdir()
    child = root / 'child'
    child.mkdir()
    response = create(client, permission='organize',
                      import_roots=[str(root), str(child / '..'), str(root)],
                      allow_translation=False)
    assert response.status_code == 200
    assert response.json()['import_roots'] == [str(root.resolve())]
    assert len(client.access._load()['connections']) == 1


@pytest.mark.parametrize('invalid', ['relative', 'missing', 'file', 'filesystem-root', 'not-list', 'bad-element', 'bad-translation'])
def test_invalid_complete_setup_changes_no_state_or_partial_connection(setup_client, tmp_path, invalid):
    client = setup_client
    enable(client)
    existing = create(client, name='Existing untouched').json()
    before = client.access.path.read_bytes()
    root = tmp_path / 'Allowed'
    root.mkdir()
    plain = root / 'not-a-directory.pdf'
    plain.write_text('synthetic test file')
    body = {'permission': 'organize', 'import_roots': [str(root)], 'allow_translation': False}
    values = {'relative': ['relative/path'], 'missing': [str(tmp_path / 'missing')],
              'file': [str(plain)], 'filesystem-root': ['/'], 'not-list': str(root),
              'bad-element': [1]}
    if invalid == 'bad-translation':
        body['allow_translation'] = 'true'
    else:
        body['import_roots'] = values[invalid]
    response = create(client, **body)
    assert response.status_code == 400
    assert client.access.path.read_bytes() == before
    assert client.get('/api/mcp/admin', headers=client.admin_headers).json()['connections'] == [existing]


@pytest.mark.parametrize('name', ['Setup fixture', ' SETUP FIXTURE '])
def test_repeated_same_name_after_uncertain_response_never_creates_a_second_connection(setup_client, tmp_path, name):
    client = setup_client
    enable(client)
    root = tmp_path / 'Allowed'
    root.mkdir()
    original = create(client, permission='organize', import_roots=[str(root)], allow_translation=True).json()
    before = client.access.path.read_bytes()
    repeated = create(client, name=name, permission='organize', import_roots=[str(root)], allow_translation=True)
    assert repeated.status_code == 409
    assert client.access.path.read_bytes() == before
    assert client.get('/api/mcp/admin', headers=client.admin_headers).json()['connections'] == [original]


def test_disabled_default_and_switch_off_reject_create_without_adding_grants(setup_client):
    client = setup_client
    assert client.access._load()['enabled'] is False
    assert create(client, permission='organize', allow_translation=True).status_code == 409
    assert not client.access.path.exists()
    enable(client)
    original = create(client).json()
    client.put('/api/mcp/admin', headers=client.admin_headers, json={'enabled': False})
    before = client.access.path.read_bytes()
    assert create(client, name='Other', permission='organize', allow_translation=True).status_code == 409
    assert client.access.path.read_bytes() == before
    assert session(client, original).status_code == 403


def test_revocation_does_not_revive_old_grant_when_same_name_is_created_again(setup_client, tmp_path):
    client = setup_client
    enable(client)
    root = tmp_path / 'Allowed'
    root.mkdir()
    old = create(client, permission='organize', import_roots=[str(root)], allow_translation=True).json()
    old_secret = private_connection(client, old['id'])['secret']
    revoked = client.post('/api/mcp/connections/' + old['id'] + '/revoke',
                          headers=client.admin_headers, json={'expected_revision': old['scope_revision']})
    assert revoked.status_code == 200
    fresh = create(client).json()
    assert fresh['id'] != old['id']
    assert fresh['scopes'] == ['read'] and fresh['import_roots'] == [] and fresh['allow_translation'] is False
    old_session = client.post('/api/mcp/session', headers={'Authorization': 'Bearer ' + old_secret},
                              json={'client': {'name': 'Synthetic old client', 'version': '1'}})
    assert old_session.status_code == 403
    assert len(client.access._load()['connections']) == 2
