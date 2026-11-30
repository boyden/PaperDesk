from request_key_helpers import request_key
"""MCP reader control (PD-MCP-006): reader registration, commands, receipts and deadlines against a synthetic library."""
import pytest

from backend.integrations.mcp import readers as mcp_readers
from test_mcp_access import pair


@pytest.fixture
def mcp(tmp_path, monkeypatch):
    from test_core_api import client
    from backend import app as backend
    data = tmp_path / 'isolated data'
    (data / 'pdfs').mkdir(parents=True)
    monkeypatch.setattr(backend.ctx, 'db', data / 'library.sqlite3')
    monkeypatch.setattr(backend.ctx, 'files', data / 'pdfs')
    backend.ctx.initialize()
    access = backend.ctx.mcp_access
    monkeypatch.setattr(access, 'path', data / 'mcp-connections.json')
    monkeypatch.setattr(access, 'browser_sessions', {})
    monkeypatch.setattr(access.readers, 'readers', {})
    opened = []
    monkeypatch.setattr(access.readers, 'opener', lambda url: opened.append(url) or True)
    client.access = access
    connection, auth = pair(client, 'read')
    paper = client.post('/api/demo').json()['paper']
    browser = {'Origin': str(client.base_url).rstrip('/'), 'Sec-Fetch-Site': 'same-origin', 'Sec-Fetch-Mode': 'cors'}

    def call(tool, args=None, headers=auth):
        if isinstance(args,dict) and 'request_id' in args:args={**args,'request_id':request_key(args['request_id'])}
        response = client.post('/api/mcp/tools/' + tool, headers=headers, json=args or {})
        assert response.status_code == 200, response.text
        return response.json()

    def count(table):
        with backend.ctx.connect() as c:
            return c.execute('SELECT COUNT(*) FROM ' + table).fetchone()[0]

    class Page:
        """A reader tab of this origin: registers, reports its viewport, polls and answers commands."""
        def __init__(self, page=1, launch=None, **layout):
            self.state = dict(paper_id=paper['id'], page=page, page_count=paper['pages'], zoom=100, left_open=False, right_open=True,
                              left_width=204, right_width=360, left_tab='outline', right_tab='notes', left_mode='closed', right_mode='docked',
                              visible=True, focused=True) | layout
            body = {'state': self.state} | ({'launch': launch} if launch else {})
            response = client.post('/api/mcp/readers', headers=browser, json=body)
            assert response.status_code == 200, response.text
            self.registration = response.json()
            self.id, self.headers = self.registration['reader_id'], browser | {'X-PaperDesk-Reader': self.registration['token']}

        def report(self, selection=None, **changes):
            self.state |= changes
            response = client.post(f'/api/mcp/readers/{self.id}/state', headers=self.headers, json={'state': self.state, 'selection': selection})
            assert response.status_code == 200, response.text
            return response.json()['context_revision']

        def poll(self):
            response = client.post(f'/api/mcp/readers/{self.id}/poll', headers=self.headers)
            assert response.status_code == 200, response.text
            return response.json()

        def act(self, operation_id, action, status=200, **body):
            response = client.post(f'/api/mcp/readers/{self.id}/commands/{operation_id}', headers=self.headers, json={'action': action} | body)
            assert response.status_code == status, response.text
            return response.json()

    class Fixture:
        pass
    fixture = Fixture()
    fixture.__dict__.update(client=client, backend=backend, access=access, connection=connection, auth=auth, paper=paper, pid=paper['id'],
                            call=call, count=count, Page=Page, browser=browser, opened=opened)
    return fixture


def ok(result, status='succeeded'):
    assert result['ok'] is True and result['status'] == status and result['error'] is None, result
    return result['data']


def failed(result, code, status='failed'):
    assert result['ok'] is False and result['status'] == status and result['data'] is None, result
    assert result['error']['code'] == code, result
    return result['error']


def operation(mcp, operation_id, refresh=False):
    return ok(mcp.call('get_operation', {'operation_id': operation_id} | ({'refresh': True} if refresh else {})))


def test_read_permission_discovers_reader_tools_and_no_reader_keeps_data_tools(mcp):
    tools = mcp.client.post('/api/mcp/session', headers=mcp.auth, json={'client': {'name': 'synthetic', 'version': '1'}}).json()['tools']
    for name in ('list_readers', 'get_reader', 'open_reader', 'navigate_reader', 'set_reader_layout'):
        assert 'paperdesk_' + name in tools
    assert 'paperdesk_create_note' not in tools
    assert 'reader_control' not in ok(mcp.call('get_status'))['limitations']['unimplemented']
    assert ok(mcp.call('list_readers')) == {'items': [], 'total': 0}
    failed(mcp.call('get_reader', {'reader_id': 'a' * 32}), 'UI_UNAVAILABLE')
    failed(mcp.call('navigate_reader', {'request_id': request_key('no-reader-1'), 'reader_id': 'a' * 32, 'expected_context_revision': 'x', 'page': 1}), 'UI_UNAVAILABLE')
    assert mcp.count('mcp_operations') == 0
    ok(mcp.call('get_paper', {'paper_id': mcp.pid}))  # no online reader never blocks data tools


def test_browser_endpoints_are_same_origin_and_per_reader_token(mcp):
    page = mcp.Page()
    state = {'state': page.state}
    assert mcp.client.post('/api/mcp/readers', json=state).status_code == 403
    assert mcp.client.post('/api/mcp/readers', headers={'Origin': 'http://evil.test', 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Mode': 'cors'}, json=state).status_code == 403
    assert mcp.client.post('/api/mcp/readers', headers=mcp.browser | mcp.auth, json=state).status_code == 403
    assert mcp.client.post(f'/api/mcp/readers/{page.id}/poll', headers=mcp.browser | {'X-PaperDesk-Reader': 'wrong'}).status_code == 404
    other = mcp.Page()
    assert mcp.client.post(f'/api/mcp/readers/{page.id}/poll', headers=other.headers).status_code == 404
    assert mcp.client.post('/api/mcp/readers', headers=mcp.browser, json={'state': page.state | {'extra': 1}}).status_code == 400


def test_two_readers_listed_separately_selection_only_on_request_and_refs_usable(mcp):
    first, second = mcp.Page(page=1), mcp.Page(page=2)
    items = ok(mcp.call('list_readers'))['items']
    assert [item['reader_id'] for item in items] == [first.id, second.id]
    assert {item['page'] for item in items} == {1, 2} and all('selection' not in item for item in items)
    text = mcp.call('read_pages', {'paper_id': mcp.pid, 'start_page': 1})['data']['pages'][0]['text']
    words = text.split()
    quote = ' '.join(words[3:9])
    # The browser's selection text may differ in whitespace from the stored page text.
    first.report(selection={'segments': [{'page': 1, 'quote': quote.replace(' ', '\n', 1)}]})
    plain = ok(mcp.call('get_reader', {'reader_id': first.id}))
    assert 'selection' not in plain and plain['has_selection'] is True and plain['layout']['right_tab'] == 'notes'
    selected = ok(mcp.call('get_reader', {'reader_id': first.id, 'include_selection': True}))['selection']
    ref = selected['source_refs'][0]
    assert selected['complete'] and ref['ref'].startswith('page-text:') and selected['segments'][0]['precision'] == 'text_offset'
    assert ' '.join(text[ref['start']:ref['end']].split()) == quote
    assert ok(mcp.call('get_reader', {'reader_id': second.id, 'include_selection': True}))['selection'] is None
    organizer, organize_auth = pair(mcp.client, 'organize', name='Organizer', enable=False)
    note = ok(mcp.call('create_note', {'request_id': request_key('selection-note-1'), 'paper_id': mcp.pid, 'kind': 'excerpt', 'content': 'mine', 'source_refs': [ref]}, organize_auth))
    web = next(item for item in mcp.client.get('/api/notes', params={'paper_id': mcp.pid}).json() if item['id'] == note['note_id'])
    assert ' '.join(web['quote'].split()) == quote


def test_navigate_needs_current_context_and_succeeds_only_on_receipt(mcp):
    first, second = mcp.Page(page=1), mcp.Page(page=1)
    revision = ok(mcp.call('get_reader', {'reader_id': first.id}))['context_revision']
    first.report(page=2)  # the user moved after the AI read the reader
    error = failed(mcp.call('navigate_reader', {'request_id': request_key('stale-nav-1'), 'reader_id': first.id, 'expected_context_revision': revision, 'page': 3}), 'CONTEXT_CHANGED')
    assert mcp.count('mcp_operations') == 0 and error['details']['context_revision'] != revision
    revision = error['details']['context_revision']
    failed(mcp.call('navigate_reader', {'request_id': request_key('both-nav-1'), 'reader_id': first.id, 'expected_context_revision': revision, 'page': 3, 'source_ref': 'x'}), 'VALIDATION_ERROR')
    failed(mcp.call('navigate_reader', {'request_id': request_key('range-nav-1'), 'reader_id': first.id, 'expected_context_revision': revision, 'page': 99}), 'VALIDATION_ERROR')
    args = {'request_id': request_key('navigate-1'), 'reader_id': first.id, 'expected_context_revision': revision, 'page': 3}
    created = mcp.call('navigate_reader', args)
    pending = ok(created, 'pending')
    op = created['operation_id']
    assert pending['kind'] == 'navigate' and pending['expires_at'] > 0 and pending['result'] is None and pending['replayed'] is False
    assert operation(mcp, op)['status'] == 'pending' and operation(mcp, op)['committed'] is False
    command = first.poll()['command']
    assert command['operation_id'] == op and command['target']['page'] == 3 and command['expected']['page'] == 2
    assert operation(mcp, op)['command']['claimed_at'] is not None
    assert first.act(op, 'start', state=first.state) == {'status': 'running', 'approved': True}
    assert operation(mcp, op)['status'] == 'running'
    first.state['page'] = 3
    receipt = first.act(op, 'receipt', ok=True, state=first.state)
    assert receipt['status'] == 'succeeded'
    done = operation(mcp, op)
    assert done['status'] == 'succeeded' and done['committed'] is True and done['result']['page'] == 3 and done['result']['reached'] is True
    assert done['result']['context_revision'] == receipt['context_revision'] == ok(mcp.call('get_reader', {'reader_id': first.id}))['context_revision']
    # The other tab never got the command and kept its page.
    assert ok(mcp.call('get_reader', {'reader_id': second.id}))['page'] == 1
    replay = mcp.call('navigate_reader', args)
    assert replay['operation_id'] == op and ok(replay)['replayed'] is True and replay['data']['result']['page'] == 3
    failed(mcp.call('navigate_reader', args | {'page': 4}), 'CONFLICT')
    assert mcp.count('mcp_operations') == 1


def test_page_rechecks_context_and_draft_wait_cancel_and_continue(mcp):
    page = mcp.Page()
    revision = ok(mcp.call('get_reader', {'reader_id': page.id}))['context_revision']
    op = mcp.call('navigate_reader', {'request_id': request_key('raced-nav-1'), 'reader_id': page.id, 'expected_context_revision': revision, 'page': 2})['operation_id']
    assert page.poll()['command']['operation_id'] == op
    page.state['zoom'] = 150  # the user zoomed while the command travelled
    assert page.act(op, 'start', state=page.state)['approved'] is False
    error = operation(mcp, op)
    assert error['status'] == 'failed' and error['error']['code'] == 'CONTEXT_CHANGED'

    revision = page.report()
    layout = {'request_id': request_key('layout-tab-1'), 'reader_id': page.id, 'expected_context_revision': revision, 'patch': {'right_tab': 'figures'}}
    op = mcp.call('set_reader_layout', layout)['operation_id']
    assert page.poll()['command']['patch'] == {'right_tab': 'figures'}
    waiting = page.act(op, 'waiting')
    assert waiting['status'] == 'waiting_user' and waiting['wait_until'] - operation(mcp, op)['command']['waiting_since'] == 600
    assert page.act(op, 'receipt', ok=False, code='CANCELLED') == {'status': 'cancelled'}
    cancelled = mcp.call('set_reader_layout', layout)
    failed(cancelled, 'CANCELLED', status='cancelled')

    op = mcp.call('set_reader_layout', layout | {'request_id': request_key('layout-tab-2')})['operation_id']
    page.poll()
    page.act(op, 'waiting')
    assert page.act(op, 'start', state=page.state)['approved'] is True  # the user saved or discarded the draft
    page.state['right_tab'] = 'figures'
    page.act(op, 'receipt', ok=True, state=page.state)
    assert operation(mcp, op)['result']['layout']['right_tab'] == 'figures'

    # Closing the tab while the user still decides ends the command as not applied.
    revision = page.report()
    op = mcp.call('set_reader_layout', layout | {'request_id': request_key('layout-tab-3'), 'expected_context_revision': revision, 'patch': {'right_tab': 'notes'}})['operation_id']
    page.poll()
    page.act(op, 'waiting')
    assert mcp.client.post(f'/api/mcp/readers/{page.id}/close', headers=page.headers).status_code == 200
    closed = operation(mcp, op)
    assert closed['status'] == 'failed' and closed['error']['code'] == 'UI_UNAVAILABLE'
    assert ok(mcp.call('list_readers'))['total'] == 0


def test_layout_patch_is_a_strict_whitelist(mcp):
    page = mcp.Page()
    revision = ok(mcp.call('get_reader', {'reader_id': page.id}))['context_revision']
    base = {'reader_id': page.id, 'expected_context_revision': revision}
    for index, patch in enumerate([{'zoom': 120, 'fit_width': True}, {'left_tab': 'pages'}, {'right_width': 279}, {'zoom': 10},
                                   {'fit_width': False}, {'right_tab': 'chat'}, {'left_open': 'yes'}, {}]):
        failed(mcp.call('set_reader_layout', base | {'request_id': f'bad-layout-{index}', 'patch': patch}), 'VALIDATION_ERROR')
    assert mcp.count('mcp_operations') == 0
    created = mcp.call('set_reader_layout', base | {'request_id': request_key('good-layout-1'), 'patch': {'fit_width': True, 'left_open': True, 'left_width': 250}})
    assert ok(created, 'pending')['patch'] == {'fit_width': True, 'left_open': True, 'left_width': 250}


def test_layout_widths_beyond_old_caps_succeed_only_after_matching_reader_receipt(mcp):
    page, other = mcp.Page(left_open=True, left_mode='docked'), mcp.Page()
    revision = ok(mcp.call('get_reader', {'reader_id': page.id}))['context_revision']
    patch = {'left_width': 400, 'right_width': 600}
    created = mcp.call('set_reader_layout', {'request_id': 'larger-reader-layout', 'reader_id': page.id,
                                           'expected_context_revision': revision, 'patch': patch})
    assert ok(created, 'pending')['patch'] == patch
    op = created['operation_id']
    assert page.poll()['command']['patch'] == patch
    assert page.act(op, 'start', state=page.state)['approved'] is True
    page.state.update(patch)
    assert page.act(op, 'receipt', ok=True, state=page.state)['status'] == 'succeeded'
    result = operation(mcp, op)
    assert result['committed'] is True and result['result']['layout']['left_width'] == 400
    assert result['result']['layout']['right_width'] == 600
    assert ok(mcp.call('get_reader', {'reader_id': other.id}))['layout']['right_width'] == 360


def test_a_clamped_or_unapplied_layout_cannot_claim_success(mcp):
    page = mcp.Page()
    revision = ok(mcp.call('get_reader', {'reader_id': page.id}))['context_revision']
    created = mcp.call('set_reader_layout', {'request_id': 'unreached-reader-width', 'reader_id': page.id,
                                           'expected_context_revision': revision, 'patch': {'right_width': 600}})
    op = created['operation_id'];page.poll()
    assert page.act(op, 'start', state=page.state)['approved'] is True
    page.state['right_width'] = 480
    assert page.act(op, 'receipt', ok=True, state=page.state)['status'] == 'failed'
    result = operation(mcp, op)
    assert result['status'] == 'failed' and result['committed'] is False
    assert result['error']['code'] == 'UI_FAILED'
    assert result['result'] is None


@pytest.mark.parametrize('patch', [{'left_width': 179}, {'right_width': 279}, {'left_width': True},
                                  {'right_width': float('nan')}, {'right_width': float('inf')}])
def test_layout_width_validation_retains_minimum_and_finite_number_rules(patch):
    with pytest.raises(mcp_readers.ReadError):
        mcp_readers.ReaderHub._layout(patch)


def test_unclaimed_and_unstarted_commands_expire_and_running_becomes_unknown_then_reconciles(mcp, monkeypatch):
    page = mcp.Page()
    revision = ok(mcp.call('get_reader', {'reader_id': page.id}))['context_revision']
    monkeypatch.setattr(mcp_readers, 'CLAIM_SECONDS', -1)
    op = mcp.call('navigate_reader', {'request_id': request_key('late-nav-1'), 'reader_id': page.id, 'expected_context_revision': revision, 'page': 2})['operation_id']
    expired = operation(mcp, op)
    assert expired['status'] == 'failed' and expired['error']['code'] == 'COMMAND_EXPIRED'
    monkeypatch.setattr(mcp_readers, 'CLAIM_SECONDS', 30)
    # A late page never receives an expired command (the queue only holds it; delivery re-checks).
    op = mcp.call('navigate_reader', {'request_id': request_key('unknown-nav-1'), 'reader_id': page.id, 'expected_context_revision': revision, 'page': 2})['operation_id']
    assert page.poll()['command']['operation_id'] == op
    monkeypatch.setattr(mcp_readers, 'APPLY_SECONDS', -1)
    page.act(op, 'start', state=page.state)
    assert operation(mcp, op)['status'] == 'execution_unknown'
    assert operation(mcp, op, refresh=True)['status'] == 'execution_unknown'  # reader still on page 1: cannot confirm
    page.report(page=2)
    reconciled = operation(mcp, op, refresh=True)
    assert reconciled['status'] == 'succeeded' and reconciled['result']['reconciled'] is True
    # Retrying the same request only reads the same operation.
    replay = mcp.call('navigate_reader', {'request_id': request_key('unknown-nav-1'), 'reader_id': page.id, 'expected_context_revision': revision, 'page': 2})
    assert replay['operation_id'] == op and replay['status'] == 'succeeded'


def test_open_reader_opens_only_its_own_route_and_completes_on_the_new_tab(mcp):
    failed(mcp.call('open_reader', {'request_id': request_key('open-missing-1'), 'paper_id': 'nope'}), 'NOT_FOUND')
    created = mcp.call('open_reader', {'request_id': request_key('open-reader-1'), 'paper_id': mcp.pid, 'page': 2})
    data = ok(created, 'pending')
    assert data['reader_url'] == '/papers/' + (mcp.paper['id'] or mcp.pid) and data['open_url'].endswith(data['reader_url'] + '?page=2')
    assert len(mcp.opened) == 1 and mcp.opened[0].startswith(data['open_url'] + '&mcp_open=')
    launch = mcp.opened[0].split('mcp_open=')[1]
    tab = mcp.Page(page=2, launch=launch)
    command = tab.registration['command']
    assert command['operation_id'] == created['operation_id'] and command['kind'] == 'open' and command['target']['page'] == 2
    assert mcp.Page(page=2, launch=launch).registration['command'] is None  # a reload or second tab cannot claim it again
    assert tab.act(command['operation_id'], 'start')['approved'] is True
    tab.act(command['operation_id'], 'receipt', ok=True, state=tab.state)
    done = operation(mcp, created['operation_id'])
    assert done['status'] == 'succeeded' and done['result']['reader_id'] == tab.id and done['result']['page'] == 2


def test_open_reader_blocked_returns_link_and_replays_the_same_failure(mcp):
    mcp.access.readers.opener = lambda url: False
    args = {'request_id': request_key('open-blocked-1'), 'paper_id': mcp.pid}
    error = failed(mcp.call('open_reader', args), 'UI_OPEN_BLOCKED')
    assert error['details']['reader_url'].startswith('/papers/') and error['details']['open_url'].startswith('http')
    again = mcp.call('open_reader', args)
    assert again['error']['code'] == 'UI_OPEN_BLOCKED' and again['operation_id'] == error['details']['operation_id']
    assert mcp.count('mcp_operations') == 1


def test_revoking_the_connection_cancels_unstarted_commands_and_disabled_mcp_stops_polling(mcp):
    page = mcp.Page()
    revision = ok(mcp.call('get_reader', {'reader_id': page.id}))['context_revision']
    op = mcp.call('navigate_reader', {'request_id': request_key('revoked-nav-1'), 'reader_id': page.id, 'expected_context_revision': revision, 'page': 2})['operation_id']
    assert page.poll()['command']['operation_id'] == op
    revoked = mcp.client.post(f'/api/mcp/connections/{mcp.connection["id"]}/revoke', headers=mcp.client.admin_headers,
                              json={'expected_revision': mcp.connection['scope_revision']})
    assert revoked.status_code == 200
    assert page.act(op, 'start', state=page.state) == {'status': 'cancelled', 'approved': False}
    assert mcp.client.put('/api/mcp/admin', headers=mcp.client.admin_headers, json={'enabled': False}).status_code == 200
    assert page.poll() == {'enabled': False, 'command': None}



def test_a_background_tab_poll_answers_at_once(mcp):
    """wait=0 (a hidden reader tab) never holds the connection: with nothing queued it answers at once, so background
    tabs leave the browser's few connections to this origin free for the PDF and the visible tab."""
    import time as clock
    page = mcp.Page()
    started = clock.monotonic()
    response = mcp.client.post(f'/api/mcp/readers/{page.id}/poll?wait=0', headers=page.headers)
    assert response.status_code == 200, response.text
    assert response.json()['command'] is None
    assert clock.monotonic() - started < 2
