import {requestKey} from './requestKey.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {Client} from '@modelcontextprotocol/client';
import {StdioClientTransport} from '@modelcontextprotocol/client/stdio';
import {backendFixture, TOKEN, INITIAL_TOOLS} from './backendFixture.mjs';

const entry = fileURLToPath(new URL('../server.mjs', import.meta.url));
const toolCalls = backend => backend.state.calls.filter(call => call.path.startsWith('/api/mcp/tools/'));

async function connect(t, tools) {
  const backend = await backendFixture();
  backend.state.tools = tools;
  const transport = new StdioClientTransport({command: process.execPath, args: [entry], env: {PAPERDESK_ORIGIN: backend.origin, PAPERDESK_MCP_TOKEN: TOKEN}, stderr: 'pipe'});
  const client = new Client({name: 'Synthetic write client', version: '1.0.0'});
  t.after(async () => { await client.close(); await backend.close(); });
  await client.connect(transport);
  return {client, backend};
}

const args = {request_id: requestKey('write-request-0001'), paper_id: 'paper-a', kind: 'excerpt', content: 'Mine', source_refs: [{ref: 'page-text:paper-a:1:synthetic', start: 3, end: 8}]};

test('a read-only connection neither discovers nor reaches write tools', async t => {
  const {client, backend} = await connect(t, INITIAL_TOOLS);
  assert.ok(!(await client.listTools()).tools.some(tool => tool.name === 'paperdesk_create_note'));
  const denied = await client.callTool({name: 'paperdesk_create_note', arguments: args});
  assert.equal(denied.isError, true);
  assert.equal(denied.structuredContent.error.code, 'PERMISSION_DENIED');
  assert.equal(toolCalls(backend).length, 0);
});

test('an organize connection discovers annotated writes; calls carry request_id and return the operation identity', async t => {
  const {client, backend} = await connect(t, [...INITIAL_TOOLS, 'paperdesk_create_note']);
  const tool = (await client.listTools()).tools.find(item => item.name === 'paperdesk_create_note');
  assert.deepEqual(tool.annotations, {readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false});
  const created = await client.callTool({name: 'paperdesk_create_note', arguments: args});
  assert.equal(created.isError, false);
  assert.equal(created.structuredContent.operation_id, 'operation-1');
  assert.equal(created.structuredContent.data.note_id, 'note-new');
  assert.deepEqual(toolCalls(backend).at(-1), {path: '/api/mcp/tools/create_note', args});
  const retry = await client.callTool({name: 'paperdesk_create_note', arguments: args});
  assert.equal(retry.structuredContent.operation_id, 'operation-1');
  assert.equal(retry.structuredContent.data.replayed, true);
  const before = toolCalls(backend).length;
  for (const bad of [{...args, request_id: undefined}, {...args, approved: true}, {...args, source_refs: [{ref: 'x', start: 0, end: 1, quote: 'forged'}]}]) {
    const result = await client.callTool({name: 'paperdesk_create_note', arguments: JSON.parse(JSON.stringify(bad))});
    assert.equal(result.structuredContent.error.code, 'VALIDATION_ERROR');
  }
  assert.equal(toolCalls(backend).length, before);
});
