import {requestKey} from './requestKey.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {Client} from '@modelcontextprotocol/client';
import {StdioClientTransport} from '@modelcontextprotocol/client/stdio';
import {backendFixture, TOKEN, INITIAL_TOOLS} from './backendFixture.mjs';

const entry = fileURLToPath(new URL('../server.mjs', import.meta.url));
const TRANSLATION_TOOLS = ['prepare_translation', 'execute_translation', 'retry_translation'].map(name => 'paperdesk_' + name);
const ref = 'page-text:paper-a:1:synthetic';

async function sidecar(t, backend) {
  const transport = new StdioClientTransport({command: process.execPath, args: [entry], env: {PAPERDESK_ORIGIN: backend.origin, PAPERDESK_MCP_TOKEN: TOKEN}, stderr: 'pipe'});
  const client = new Client({name: 'Synthetic translation client', version: '1.0.0'});
  t.after(() => client.close());
  await client.connect(transport);
  return client;
}

async function connect(t, tools) {
  const backend = await backendFixture();
  backend.state.tools = [...INITIAL_TOOLS, 'paperdesk_get_operation', ...tools];
  t.after(() => backend.close());
  return {backend, client: await sidecar(t, backend)};
}

const toolCalls = backend => backend.state.calls.filter(call => call.path.startsWith('/api/mcp/tools/')).length;

test('translation tools are discovered only when the connection allows them', async t => {
  const {client} = await connect(t, []);
  const names = (await client.listTools()).tools.map(tool => tool.name);
  for (const name of TRANSLATION_TOOLS) assert.ok(!names.includes(name), name);
  const result = await client.callTool({name: 'paperdesk_prepare_translation', arguments: {paper_id: 'paper-a', mode: 'translate_full'}});
  assert.equal(result.structuredContent.error.code, 'PERMISSION_DENIED');
});

test('prepare shows the text, execute runs it as a task and the schema rejects invalid ranges before PaperDesk is called', async t => {
  const {backend, client} = await connect(t, TRANSLATION_TOOLS);
  const tools = (await client.listTools()).tools;
  for (const name of TRANSLATION_TOOLS) assert.ok(tools.some(tool => tool.name === name), name);
  const prepared = await client.callTool({name: 'paperdesk_prepare_translation', arguments: {paper_id: 'paper-a', mode: 'translate_page', page_range: {start: 1, end: 1}}});
  assert.equal(prepared.isError, false);
  assert.equal(prepared.structuredContent.data.executed, false);
  assert.equal(prepared.structuredContent.data.requests[0].page, 1);
  const executed = await client.callTool({name: 'paperdesk_execute_translation', arguments: {request_id: requestKey('translate-request-1'), snapshot_token: prepared.structuredContent.data.snapshot_token}});
  assert.equal(executed.isError, false);
  assert.equal(executed.structuredContent.status, 'running');
  assert.equal(executed.structuredContent.data.kind, 'translation');
  const before = toolCalls(backend);
  for (const [name, args] of [
    ['prepare_translation', {paper_id: 'paper-a', mode: 'translate_page', page_range: {start: 1, end: 2}}],
    ['prepare_translation', {paper_id: 'paper-a', mode: 'translate_page'}],
    ['prepare_translation', {paper_id: 'paper-a', mode: 'translate_full', page_range: {start: 1, end: 1}}],
    ['prepare_translation', {paper_id: 'paper-a', mode: 'translate_full', source_refs: [ref]}],
    ['prepare_translation', {paper_id: 'paper-a', mode: 'translate_selection'}],
    ['prepare_translation', {paper_id: 'paper-a', mode: 'dictionary', source_refs: [ref, ref + 'b']}],
    ['prepare_translation', {paper_id: 'paper-a', mode: 'dictionary', source_refs: [ref], page_range: {start: 1, end: 1}}],
    ['prepare_translation', {paper_id: 'paper-a', mode: 'chat'}],
    ['prepare_translation', {paper_id: 'paper-a', mode: 'translate_page', page_range: {start: 0, end: 0}}],
    ['execute_translation', {snapshot_token: 'snapshot-1'}],
    ['execute_translation', {request_id: requestKey('translate-request-2'), snapshot_token: 'snapshot-1', approved: true}],
    ['execute_translation', {request_id: requestKey('translate-request-3'), snapshot_token: 'snapshot-1', confirmation: 'Send'}],
    ['retry_translation', {request_id: requestKey('translate-retry-1'), operation_id: 'operation-translation-1', expected_revision: 'revision-1', scope: 'everything'}],
    ['retry_translation', {request_id: requestKey('translate-retry-2'), operation_id: 'operation-translation-1', expected_revision: 'revision-1', scope: 'failed_units', service: 'deepl'}],
  ]) {
    const result = await client.callTool({name: 'paperdesk_' + name, arguments: args});
    assert.equal(result.structuredContent.error.code, 'VALIDATION_ERROR', name + JSON.stringify(args));
  }
  assert.equal(toolCalls(backend), before);
  const dictionary = await client.callTool({name: 'paperdesk_prepare_translation', arguments: {paper_id: 'paper-a', mode: 'dictionary', source_refs: [{ref, start: 3, end: 8}]}});
  assert.equal(dictionary.isError, false);
  const retried = await client.callTool({name: 'paperdesk_retry_translation', arguments: {request_id: requestKey('translate-retry-3'), operation_id: 'operation-translation-1', expected_revision: 'revision-1', scope: 'failed_units'}});
  assert.equal(retried.structuredContent.data.retry_of, 'operation-translation-1');
});

test('an unknown outcome is a successful protocol answer, and a restarted sidecar polls the same operation', async t => {
  const {backend, client} = await connect(t, TRANSLATION_TOOLS);
  backend.state.translationStatus = 'execution_unknown';
  const executed = await client.callTool({name: 'paperdesk_execute_translation', arguments: {request_id: requestKey('translate-request-9'), snapshot_token: 'snapshot-1'}});
  assert.equal(executed.isError, false);
  assert.equal(executed.structuredContent.status, 'execution_unknown');
  await client.close();
  // A new MCP process (the client restarted it) keeps no state of its own: the operation is read from PaperDesk.
  const restarted = await sidecar(t, backend);
  const polled = await restarted.callTool({name: 'paperdesk_get_operation', arguments: {operation_id: 'operation-translation-1'}});
  assert.equal(polled.isError, false);
  assert.equal(polled.structuredContent.data.status, 'execution_unknown');
  assert.equal(polled.structuredContent.data.revision, 'revision-2');
  assert.equal(polled.structuredContent.data.error.code, 'EXECUTION_UNKNOWN');
});
