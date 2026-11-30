from request_key_helpers import request_key
"""Domain errors (ADR-07 D8, HOF-20261120-005 r3 stage H): one error raised by domain code answers the web with the
same HTTP status and `detail`, and MCP with the same error code, as before the change.

Expected values are hard-coded from the pre-change baseline (archive/eng/ENG-20261120-016/errors-aa6a7d4.json, taken
at aa6a7d4), so a changed status, text or MCP code fails here. Everything runs on an isolated temporary library.
"""
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from test_mcp_access import pair
from backend.context import AppContext
from backend.integrations.mcp.reads import domain_error
from backend.shared import errors

APP = Path(__file__).resolve().parents[2]


@pytest.fixture
def app(tmp_path):
    from backend.app import create_app  # not at import time; see test_mcp_access.access_client
    ctx = AppContext(APP, tmp_path / 'data')
    with TestClient(create_app(ctx)) as client:
        client.access = ctx.mcp_access
        _, auth = pair(client, 'organize')
        pid = client.post('/api/demo').json()['paper']['id']
        client.post('/api/folders', json={'name': 'Existing'})
        nid = client.post('/api/notes', json={'paper_id': pid, 'kind': 'summary', 'page': 1, 'content': 'n', 'creation_token': 'a' * 32}).json()['id']

        def tool(name, args):
            response = client.post('/api/mcp/tools/' + name, headers=auth, json=args)
            assert response.status_code == 200, response.text
            return response.json()['error']
        yield client, ctx, tool, pid, nid


def answer(response):
    return response.status_code, response.json()


def test_not_found_http_and_mcp(app):
    client, ctx, tool, pid, nid = app
    assert answer(client.get('/api/papers/missing')) == (404, {'detail': '文献不存在'})
    assert answer(client.delete('/api/notes/missing')) == (404, {'detail': '笔记不存在'})
    # MCP checks the paper itself first; a paper removed between that check and the domain write still reaches MCP as
    # the domain's NotFound, mapped as the former 404 was.
    real = ctx.mcp_access.writes.update_paper_transaction
    ctx.mcp_access.writes.update_paper_transaction = lambda c, _pid, body: real(c, 'missing', body)
    try:
        error = tool('update_paper', {'request_id': request_key('not-found-1'), 'paper_id': pid, 'patch': {'remarks': 'x'}, 'expected_fields': {'remarks': ''}})
    finally:
        ctx.mcp_access.writes.update_paper_transaction = real
    assert error == {'code': 'NOT_FOUND', 'message': '文献不存在', 'retryable': False}


def test_invalid_input_http_and_mcp(app):
    client, _, tool, pid, _ = app
    year = client.get('/api/papers/' + pid).json()['year']
    assert answer(client.get('/api/papers/%s/page/999' % pid)) == (400, {'detail': '页码超出范围'})
    assert answer(client.patch('/api/papers/' + pid, json={'year': 'abc', 'expected_fields': {'year': year}})) == (
        400, {'detail': '年份须为空或 1000–9999 的整数；原资料未修改'})
    assert tool('update_paper', {'request_id': request_key('invalid-1'), 'paper_id': pid, 'patch': {'year': 'abc'}, 'expected_fields': {'year': year}}) == {
        'code': 'VALIDATION_ERROR', 'message': '年份须为空或 1000–9999 的整数；原资料未修改', 'retryable': False}
    assert answer(client.post('/api/notes', json={'paper_id': pid, 'kind': 'summary', 'page': 1, 'content': 'x' * 2200001, 'creation_token': 'e' * 32})) == (
        413, {'detail': '笔记内容过大，请减少插图或分成多条笔记（最多 220 万字符）'})
    assert tool('create_note', {'request_id': request_key('invalid-2'), 'paper_id': pid, 'kind': 'summary', 'content': 'x' * 2200001}) == {
        'code': 'LIMIT_EXCEEDED', 'message': '笔记内容过大，请减少插图或分成多条笔记（最多 220 万字符）', 'retryable': False}


def test_conflict_http_and_mcp(app):
    client, _, tool, pid, nid = app
    assert answer(client.post('/api/folders', json={'name': 'Existing'})) == (409, {'detail': '同一位置已有同名文件夹“Existing”'})
    assert tool('create_folder', {'request_id': request_key('conflict-1'), 'name': 'Existing'}) == {
        'code': 'CONFLICT', 'message': '同一位置已有同名文件夹“Existing”', 'retryable': True}
    assert answer(client.patch('/api/notes/' + nid, json={'content': 'x', 'expected_fields': {'content': 'stale'}})) == (
        409, {'detail': '笔记已被其他入口修改，请保留草稿并重新核对：content'})


def test_every_domain_error_keeps_its_status_and_mcp_code():
    # status -> (class, MCP code), as the former HTTP-status mappings answered (writes: 404, 409, 413, >= 500).
    table = {400: (errors.InvalidInput, 'VALIDATION_ERROR'), 403: (errors.PreconditionFailed, 'VALIDATION_ERROR'),
             404: (errors.NotFound, 'NOT_FOUND'), 409: (errors.Conflict, 'CONFLICT'), 413: (errors.TooLarge, 'LIMIT_EXCEEDED'),
             422: (errors.Unprocessable, 'VALIDATION_ERROR'), 429: (errors.Busy, 'VALIDATION_ERROR'),
             500: (errors.OperationFailed, 'INTERNAL_ERROR'), 502: (errors.UpstreamFailed, 'INTERNAL_ERROR'),
             503: (errors.Unavailable, 'INTERNAL_ERROR'), 504: (errors.UpstreamTimeout, 'INTERNAL_ERROR')}
    classes = [c for c in vars(errors).values() if isinstance(c, type) and issubclass(c, errors.DomainError) and c is not errors.DomainError]
    assert sorted(c.status for c in classes) == sorted(table) and len({c.code for c in classes}) == len(classes)
    for status, (cls, code) in table.items():
        error = cls('message')
        assert error.status == status and str(error) == error.message == 'message'
        mapped = domain_error(error)
        assert (mapped.code, mapped.message, mapped.retryable) == (code, 'message', code == 'CONFLICT')
