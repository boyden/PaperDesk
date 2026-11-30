import {requestKey} from './requestKey.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {Client} from '@modelcontextprotocol/client';
import {StdioClientTransport} from '@modelcontextprotocol/client/stdio';
import {backendFixture, TOKEN, INITIAL_TOOLS} from './backendFixture.mjs';

const entry = fileURLToPath(new URL('../server.mjs', import.meta.url));
const READER_TOOLS = ['list_readers', 'get_reader', 'open_reader', 'navigate_reader', 'set_reader_layout'].map(name => 'paperdesk_' + name);
const reader = 'b'.repeat(32);

test('a read connection discovers reader control; a pending command is a non-error result that names its operation', async t => {
  const backend = await backendFixture();
  backend.state.tools = [...INITIAL_TOOLS, ...READER_TOOLS];
  const transport = new StdioClientTransport({command: process.execPath, args: [entry], env: {PAPERDESK_ORIGIN: backend.origin, PAPERDESK_MCP_TOKEN: TOKEN}, stderr: 'pipe'});
  const client = new Client({name: 'Synthetic reader client', version: '1.0.0'});
  t.after(async () => { await client.close(); await backend.close(); });
  await client.connect(transport);
  const names = (await client.listTools()).tools.map(tool => tool.name);
  for (const name of READER_TOOLS) assert.ok(names.includes(name), name);
  const args = {request_id: requestKey('navigate-request-1'), reader_id: reader, expected_context_revision: 'context-1', page: 2};
  const pending = await client.callTool({name: 'paperdesk_navigate_reader', arguments: args});
  assert.equal(pending.isError, false);
  assert.equal(pending.structuredContent.status, 'pending');
  assert.equal(pending.structuredContent.operation_id, 'operation-reader-1');
  assert.equal(pending.structuredContent.data.result, null);
  const before = backend.state.calls.length;
  for (const bad of [{...args, source_ref: 'page-text:paper-a:1:x'}, {...args, reader_id: 'latest'}, {...args, expected_context_revision: undefined}]) {
    const result = await client.callTool({name: 'paperdesk_navigate_reader', arguments: JSON.parse(JSON.stringify(bad))});
    assert.equal(result.structuredContent.error.code, 'VALIDATION_ERROR');
  }
  assert.equal(backend.state.calls.filter(call => call.path.startsWith('/api/mcp/tools/')).length, backend.state.calls.slice(0, before).filter(call => call.path.startsWith('/api/mcp/tools/')).length);
});
