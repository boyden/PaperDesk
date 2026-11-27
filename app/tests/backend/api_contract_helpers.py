"""Explicit current-contract requests for ordinary test setup and workflows.

Protocol rejection, stale-baseline and task-note identity tests should call the
client directly. These helpers never intercept requests from another test.
"""
import time
import uuid


SETTINGS_FIELDS = frozenset({
    'provider', 'base_url', 'model', 'context_window', 'translation_provider',
    'translation_url', 'translation_target', 'dictionary_provider', 'selection_action',
})
CREDENTIAL_FIELDS = ('api_key', 'translation_key', 'clear_key', 'clear_translation_key', 'dictionary_key', 'clear_dictionary_key')
NOTE_EDIT_FIELDS = frozenset({'content', 'tags', 'color', 'page'})


def update_paper(client, path, body):
    """A fresh conditional edit for ordinary setup/workflows; protocol and race tests call PATCH directly.

    This is an explicit request builder, never a client interceptor. Tests that need a stale or missing baseline
    supply it in a raw request so this helper cannot hide a broken conditional-write contract.
    """
    assert 'expected_fields' not in body, 'Use raw PATCH for a supplied/stale/malformed baseline'
    original = client.get(path)
    assert original.status_code == 200, original.text
    baseline = original.json()
    assert set(body) <= baseline.keys(), 'Unknown/legacy fields must be tested with raw requests'
    return client.patch(path, json={**body, 'expected_fields': {field: baseline[field] for field in body}})


def create_note(client, body, *, token=None):
    """Create one ordinary draft; pass its original token explicitly on retry."""
    assert not {'task_token', 'task_tokens', 'creation_token'} & body.keys(), (
        'Use raw requests for task-note or creation-token contract tests'
    )
    return client.post('/api/notes', json={
        **body, 'creation_token': token if token is not None else uuid.uuid4().hex,
    })


def update_settings(client, changes):
    """Save an ordinary settings edit against the current public GET baseline."""
    assert not {'expected_fields', 'expected_revision'} & changes.keys(), (
        'Use raw requests when testing an explicit or stale settings baseline'
    )
    response = client.get('/api/settings')
    assert response.status_code == 200, response.text
    baseline = response.json()
    body = {**changes, 'expected_fields': {
        field: baseline[field] for field in changes if field in SETTINGS_FIELDS
    }}
    if any(changes.get(field) for field in CREDENTIAL_FIELDS):
        body['expected_revision'] = baseline['settings_revision']
    return client.put('/api/settings', json=body)


def update_note(client, nid, changes, baseline=None):
    """Edit explicit fields against a supplied snapshot or a fresh public read.

    Source-immutability and malformed-CAS tests must use raw requests so their
    exact envelope remains visible to the test reviewer.
    """
    assert set(changes) <= NOTE_EDIT_FIELDS, 'Use raw requests for immutable or comparison-field tests'
    if baseline is None:
        response = client.get('/api/notes')
        assert response.status_code == 200, response.text
        baseline = next(note for note in response.json() if note['id'] == nid)
    return client.patch('/api/notes/' + nid, json={
        **changes, 'expected_fields': {field: baseline[field] for field in changes},
    })


def analysis(client, pid, kind, timeout=60):
    """Poll an analysis endpoint (architecture 06 D4) until its complete body is available."""
    deadline = time.monotonic() + timeout
    while True:
        response = client.get(f'/api/papers/{pid}/{kind}')
        body = response.json()
        if response.status_code == 200:
            assert body['status'] == 'complete', body
            return body
        assert response.status_code == 202 and body['status'] in {'queued', 'running'}, response.text
        assert time.monotonic() < deadline, f'{kind} analysis did not finish: {body}'
        time.sleep(.05)


def figure_items(client, pid):
    return analysis(client, pid, 'figures')['items']


def restore_backup(client, content, name='backup.zip'):
    """Restore a backup ZIP the current two-step way (preview, then apply); returns the apply response, or the
    preview response when the preview was refused. Tests of the preview itself call the client directly."""
    preview = client.post('/api/restore/previews', files={'file': (name, content, 'application/zip')})
    if preview.status_code != 200:
        return preview
    if preview.json().get('source', {}).get('confirmed') is False:
        # Test fixtures with v1 bytes make the same explicit source decision as a user.
        preview = client.post('/api/restore/previews/' + preview.json()['id'] + '/choices', json={'source_library_id': 'new'})
        if preview.status_code != 200:
            return preview
    return client.post('/api/restore/previews/' + preview.json()['id'] + '/apply')
