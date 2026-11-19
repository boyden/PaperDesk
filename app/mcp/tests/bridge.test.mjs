import test from 'node:test';
import assert from 'node:assert/strict';
import {createBridge, parseOrigin, BridgeError} from '../paperdeskClient.mjs';
import {CATALOG, availableTools} from '../catalog.mjs';

const token = 'synthetic-private-pairing-token';
const session = {connection_id: 'connection-a', scope_revision: '1', tools: ['paperdesk_get_status'], installation_id: 'synthetic-installation', server_version: 'test-build'};

test('literal loopback is required before URL normalization; no remote/proxy/credential origins', () => {
  for (const origin of ['https://example.com', 'http://localhost:8421', 'http://127.1:8421', 'http://0x7f000001', 'http://2130706433', 'http://127.0.0.1/path', 'http://user:pass@127.0.0.1', 'http://127.0.0.1?x=1', 'file:///tmp', 'http://127.0.0.1:65536', 'http://127.0.0.1#fragment']) {
    assert.throws(() => parseOrigin(origin), {code: 'CONFIGURATION_ERROR'});
  }
  assert.equal(parseOrigin('http://127.0.0.1:8421/'), 'http://127.0.0.1:8421');
  assert.equal(parseOrigin('http://[::1]:8421'), 'http://[::1]:8421');
});

test('configuration never silently defaults to an unpaired library', () => {
  assert.throws(() => createBridge({token}), {code: 'CONFIGURATION_ERROR'});
  for (const bad of [undefined, '', 'short', 'x'.repeat(16) + '\n']) {
    assert.throws(() => createBridge({origin: 'http://127.0.0.1', token: bad}), {code: 'CONFIGURATION_ERROR'});
  }
});

test('only fixed authenticated POST endpoints; token never enters args; no redirects', async () => {
  const calls = [];
  const bridge = createBridge({origin: 'http://127.0.0.1:8421', token, fetchImpl: async (url, options) => {
    calls.push({url, options}); return Response.json(url.endsWith('/session') ? session : {ok: true, status: 'succeeded', data: {}});
  }});
  assert.equal((await bridge.session()).connection_id, 'connection-a');
  await bridge.call('get_paper', {paper_id: 'paper-a'});
  assert.equal(calls[0].url, 'http://127.0.0.1:8421/api/mcp/session');
  assert.equal(calls[1].url, 'http://127.0.0.1:8421/api/mcp/tools/get_paper');
  for (const {options} of calls) {
    assert.equal(options.headers.Authorization, 'Bearer ' + token);
    assert.equal(options.redirect, 'error');
    assert.ok(!options.body.includes(token));
  }
  await assert.rejects(bridge.call('../settings', {}), {code: 'UNSUPPORTED_CAPABILITY'});
  assert.equal(calls.length, 2);
});

test('connection failure and provider diagnostics never expose a secret or endpoint', async () => {
  const bridge = createBridge({origin: 'http://127.0.0.1:8421', token, fetchImpl: async () => { throw Error('fetch ' + token); }});
  await assert.rejects(bridge.session(), error => error.code === 'APP_UNAVAILABLE' && !error.message.includes(token));
  const reject = createBridge({origin: 'http://127.0.0.1:8421', token, fetchImpl: async () => Response.json({error: {code: 'PERMISSION_DENIED', message: `Denied Bearer ${token} at https://remote.invalid?key=${token}`}}, {status: 403})});
  await assert.rejects(reject.session(), error => error.code === 'PERMISSION_DENIED' && !error.message.includes(token) && !error.message.includes('remote.invalid'));
  const failed = createBridge({origin: 'http://127.0.0.1:8421', token, fetchImpl: async () => Response.json({ok: false, status: 'failed', data: null, error: {code: 'CURSOR_EXPIRED', message: token, details: {reason: 'CURSOR_EXPIRED', debug: token}, retryable: true}})});
  const result = await failed.call('list_papers', {});
  assert.equal(result.error.code, 'CURSOR_EXPIRED');
  assert.equal(result.error.retryable, true);
  assert.ok(!JSON.stringify(result).includes(token));
});

test('invalid backend data, oversized results, truncated UTF8 and cancellation are explicit', async () => {
  const factory = fetchImpl => createBridge({origin: 'http://127.0.0.1:8421', token, fetchImpl});
  await assert.rejects(factory(async () => new Response('<html>failure</html>')).session(), {code: 'INVALID_BACKEND_RESPONSE'});
  await assert.rejects(factory(async () => Response.json({connection_id: 'missing fields'})).session(), {code: 'INVALID_BACKEND_RESPONSE'});
  await assert.rejects(factory(async () => new Response('{}', {headers: {'content-length': String(17 * 1024 * 1024)}})).session(), {code: 'LIMIT_EXCEEDED'});
  await assert.rejects(factory(async () => new Response(new Uint8Array([0xff, 0xfe]))).session(), {code: 'INVALID_BACKEND_RESPONSE'});
  const abort = new AbortController(); abort.abort();
  await assert.rejects(factory(async () => { throw Error(); }).session(abort.signal), {code: 'CANCELLED'});
});

test('catalog only has the delivered read tools and actual authorized intersection, never future names', () => {
  const tools = availableTools({...session, tools: ['paperdesk_get_paper', 'paperdesk_get_status', 'paperdesk_execute_translation', 'shell']});
  assert.deepEqual(tools.map(tool => tool.name), ['paperdesk_get_paper', 'paperdesk_get_status']);
  assert.deepEqual([...CATALOG.keys()].sort(), ['get_note', 'get_paper', 'get_status', 'list_notes', 'list_papers', 'read_pages', 'search_text']);
  for (const entry of CATALOG.values()) assert.equal(entry.tool.annotations.readOnlyHint, true);
  for (const tool of tools) {
    assert.equal(tool.annotations.readOnlyHint, true);
    assert.equal(tool.annotations.openWorldHint, false);
    assert.equal(tool.inputSchema.additionalProperties, false);
    assert.ok(tool.outputSchema);
  }
});

test('read schema rejects forged approval, duplicate filters, implicit page zero and wrong limits', () => {
  for (const [name, args] of [
    ['get_status', {approved: true}], ['get_paper', {paper_id: 'a', page: 0}],
    ['get_note', {note_id: 'n', confirmation: 'Send'}], ['list_papers', {limit: 101}],
    ['list_papers', {limit: 0}], ['list_papers', {tags: ['a', 'a']}],
    ['list_papers', {starred: true}], ['list_papers', {importance_min: 6}], ['list_notes', {kinds: ['shell']}], ['list_notes', {color: 'none'}],
  ]) assert.equal(CATALOG.get(name).input.safeParse(args).success, false, name + JSON.stringify(args));
  assert.equal(CATALOG.get('list_papers').input.safeParse({query: '研究😀', limit: 20, sort: 'updated_desc'}).success, true);
});
