import {requestKey} from './requestKey.mjs';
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

const READ_NAMES = ['get_figure', 'get_note', 'get_operation', 'get_paper', 'get_preferences', 'get_status', 'get_translation', 'list_attachments', 'list_figures', 'list_folders',
  'list_notes', 'list_papers', 'list_references', 'list_translations', 'read_pages', 'search_text'];
const WRITE_NAMES = ['create_folder', 'create_note', 'delete_note', 'replay_note_change', 'set_paper_folders', 'update_folder', 'update_note', 'update_paper', 'update_preferences'];
const READER_READ_NAMES = ['get_reader', 'list_readers'];
const READER_COMMAND_NAMES = ['navigate_reader', 'open_reader', 'set_reader_layout'];
const TASK_NAMES = ['cancel_operation', 'export', 'import_pdf'];
const TRANSLATION_NAMES = ['execute_translation', 'prepare_translation', 'retry_translation'];

test('catalog only has the delivered tools and actual authorized intersection, never future names', () => {
  const tools = availableTools({...session, tools: ['paperdesk_get_paper', 'paperdesk_get_status', 'paperdesk_commit_change', 'paperdesk_prepare_change', 'shell']});
  assert.deepEqual(tools.map(tool => tool.name), ['paperdesk_get_paper', 'paperdesk_get_status']);
  assert.deepEqual([...CATALOG.keys()].sort(), [...READ_NAMES, ...READER_READ_NAMES, ...READER_COMMAND_NAMES, ...WRITE_NAMES, ...TASK_NAMES, ...TRANSLATION_NAMES].sort());
  // prepare only builds a local snapshot; execute/retry may reach a remote service and are keyed by request_id.
  assert.deepEqual(CATALOG.get('prepare_translation').tool.annotations, {readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: false});
  for (const name of ['execute_translation', 'retry_translation']) {
    const {annotations, inputSchema} = CATALOG.get(name).tool;
    assert.deepEqual(annotations, {readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true}, name);
    assert.ok(inputSchema.required.includes('request_id'), name);
  }
  for (const name of TASK_NAMES) {
    const {annotations, inputSchema} = CATALOG.get(name).tool;
    // Tasks never delete or reach other hosts; import/export are keyed by request_id, cancel is naturally repeatable.
    assert.deepEqual(annotations, {readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false}, name);
    assert.equal(inputSchema.required.includes('request_id'), name !== 'cancel_operation', name);
  }
  for (const name of [...READ_NAMES, ...READER_READ_NAMES]) assert.equal(CATALOG.get(name).tool.annotations.readOnlyHint, true, name);
  for (const name of READER_COMMAND_NAMES) {
    const {annotations, inputSchema} = CATALOG.get(name).tool;
    assert.deepEqual(annotations, {readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false}, name);
    assert.ok(inputSchema.required.includes('request_id'), name);
  }
  for (const name of WRITE_NAMES) {
    const {annotations, inputSchema} = CATALOG.get(name).tool;
    assert.equal(annotations.readOnlyHint, false, name);
    assert.equal(annotations.idempotentHint, true, name);
    assert.equal(annotations.openWorldHint, false, name);
    assert.equal(annotations.destructiveHint, !name.startsWith('create_'), name);
    assert.ok(inputSchema.required.includes('request_id'), name);
  }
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

test('reader schemas need explicit reader_id/context, one target and a strict layout patch', () => {
  const rid = requestKey('request-0001'), reader = 'a'.repeat(32), base = {request_id: rid, reader_id: reader, expected_context_revision: 'c'};
  for (const [name, args] of [
    ['get_reader', {reader_id: 'latest'}], ['get_reader', {reader_id: reader, include_selection: 'yes'}], ['list_readers', {active: true}],
    ['open_reader', {paper_id: 'p'}], ['open_reader', {request_id: rid, paper_id: 'p', url: 'https://example.com'}],
    ['open_reader', {request_id: rid, paper_id: 'p', page: 2, source_ref: 'page-text:p:2:abc'}], ['open_reader', {request_id: rid, paper_id: 'p', page: 0}],
    ['navigate_reader', {...base}], ['navigate_reader', {...base, page: 1, source_ref: 'r'}], ['navigate_reader', {request_id: rid, reader_id: reader, page: 1}],
    ['set_reader_layout', {...base, patch: {}}], ['set_reader_layout', {...base, patch: {zoom: 120, fit_width: true}}],
    ['set_reader_layout', {...base, patch: {fit_width: false}}], ['set_reader_layout', {...base, patch: {left_tab: 'pages'}}],
    ['set_reader_layout', {...base, patch: {right_width: 279}}], ['set_reader_layout', {...base, patch: {right_tab: 'chat'}}],
  ]) assert.equal(CATALOG.get(name).input.safeParse(args).success, false, name + JSON.stringify(args));
  assert.equal(CATALOG.get('navigate_reader').input.safeParse({...base, source_ref: {ref: 'page-text:p:2:abc', start: 0, end: 3}}).success, true);
  assert.equal(CATALOG.get('set_reader_layout').input.safeParse({...base, patch: {fit_width: true, right_open: true, right_tab: 'figures'}}).success, true);
  // A pending command is a successful answer without an error; a failed one has an error and no data.
  const output = CATALOG.get('navigate_reader').output;
  const pending = {kind: 'navigate', reader_id: reader, paper_id: 'p', status: 'pending', expires_at: 1, result: null, replayed: false};
  assert.equal(output.safeParse({ok: true, status: 'pending', operation_id: 'o', data: pending, error: null}).success, true);
  assert.equal(output.safeParse({ok: true, status: 'failed', operation_id: 'o', data: pending, error: null}).success, false);
  assert.equal(output.safeParse({ok: false, status: 'cancelled', operation_id: 'o', data: null, error: {code: 'CANCELLED', message: 'x'}}).success, true);
});

test('write schemas need a request_id, reject forged approval, unknown patch fields, empty patches and mixed note sources', () => {
  const rid = requestKey('request-0001');
  for (const [name, args] of [
    ['create_note', {paper_id: 'p', kind: 'summary', content: 'x'}],
    ['create_note', {request_id: 'short', paper_id: 'p', kind: 'summary', content: 'x'}],
    ['create_note', {request_id: 'has space 01', paper_id: 'p', kind: 'summary', content: 'x'}],
    ['create_note', {request_id: rid, paper_id: 'p', kind: 'drawing', content: 'x'}],
    ['create_note', {request_id: rid, paper_id: 'p', kind: 'excerpt', content: 'x', source_refs: []}],
    ['create_note', {request_id: rid, paper_id: 'p', kind: 'excerpt', content: 'x', source_refs: [{ref: 'r', start: 0, end: 1, quote: 'forged'}]}],
    ['create_note', {request_id: rid, paper_id: 'p', kind: 'summary', content: 'x', approved: true}],
    ['update_note', {request_id: rid, note_id: 'n', patch: {}, expected_revision: 'r'}],
    ['update_note', {request_id: rid, note_id: 'n', patch: {quote: 'forged'}, expected_revision: 'r'}],
    ['update_note', {request_id: rid, note_id: 'n', patch: {content: 'x'}}],
    ['update_paper', {request_id: rid, paper_id: 'p', patch: {starred: true}, expected_fields: {starred: false}}],
    ['update_paper', {request_id: rid, paper_id: 'p', patch: {page: 3}, expected_fields: {page: 1}}],
    ['update_paper', {request_id: rid, paper_id: 'p', patch: {importance: 6}, expected_fields: {importance: 1}}],
    ['update_paper', {request_id: rid, paper_id: 'p', patch: {authors: 'A; B'}, expected_fields: {authors: []}}],
    ['set_paper_folders', {request_id: rid, paper_ids: [], folder_ids: [], mode: 'add', expected_revisions: {}}],
    ['set_paper_folders', {request_id: rid, paper_ids: ['p', 'p'], folder_ids: [], mode: 'add', expected_revisions: {}}],
    ['set_paper_folders', {request_id: rid, paper_ids: ['p'], folder_ids: [], mode: 'move', expected_revisions: {p: 'r'}}],
    ['replay_note_change', {request_id: rid, paper_id: 'p', action: 'undo'}],
    ['delete_note', {request_id: rid, note_id: 'n', expected_revision: 'r', confirmation: 'Send'}],
  ]) assert.equal(CATALOG.get(name).input.safeParse(args).success, false, name + JSON.stringify(args));
  assert.equal(CATALOG.get('create_note').input.safeParse({request_id: rid, paper_id: 'p', kind: 'excerpt', content: '',
    source_refs: ['page-text:p:1:abc', {ref: 'page-text:p:2:def', start: 0, end: 4}]}).success, true);
  assert.equal(CATALOG.get('update_paper').input.safeParse({request_id: rid, paper_id: 'p', patch: {authors: ['A', 'B'], importance: 3}, expected_fields: {authors: [], importance: 0}}).success, true);
  assert.equal(CATALOG.get('update_folder').input.safeParse({request_id: rid, folder_id: 'f', patch: {parent_id: null}, expected_revision: 'r'}).success, true);
});
