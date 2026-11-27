"""Explicit current foreground protocol; never intercept TestClient or mask a run failure."""


def run_reviewed_translation(client, path, body):
    response = client.post(path, json=body)
    while response.status_code == 200 and response.json().get('dispatch_token'):
        value = response.json()
        response = client.post('/api/remote-translations/' + value['task_id'] + '/next',
                               json={'dispatch_token': value['dispatch_token']})
    return response
