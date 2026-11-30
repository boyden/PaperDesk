import {requestKey} from './requestKey.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {Client} from '@modelcontextprotocol/client';
import {StdioClientTransport} from '@modelcontextprotocol/client/stdio';
import {backendFixture, TOKEN, INITIAL_TOOLS, ARTIFACT_BYTES, ARTIFACT_ID} from './backendFixture.mjs';

const entry = fileURLToPath(new URL('../server.mjs', import.meta.url));
const TASK_TOOLS = ['import_pdf', 'export', 'cancel_operation'].map(name => 'paperdesk_' + name);

async function connect(t, tools) {
  const backend = await backendFixture();
  backend.state.tools = [...INITIAL_TOOLS, ...tools];
  const transport = new StdioClientTransport({command: process.execPath, args: [entry], env: {PAPERDESK_ORIGIN: backend.origin, PAPERDESK_MCP_TOKEN: TOKEN}, stderr: 'pipe'});
  const client = new Client({name: 'Synthetic task client', version: '1.0.0'});
  t.after(async () => { await client.close(); await backend.close(); });
  await client.connect(transport);
  return {backend, client};
}

test('export returns an artifact whose bytes are read back as a blob resource of the same connection', async t => {
  const {backend, client} = await connect(t, TASK_TOOLS);
  const names = (await client.listTools()).tools.map(tool => tool.name);
  for (const name of TASK_TOOLS) assert.ok(names.includes(name), name);
  const templates = (await client.listResourceTemplates()).resourceTemplates.map(template => template.uriTemplate);
  assert.ok(templates.includes('paperdesk://artifacts/{artifact_id}') && templates.includes('paperdesk://artifacts/{artifact_id}/parts/{part}'));
  const exported = await client.callTool({name: 'paperdesk_export', arguments: {request_id: requestKey('export-request-1'), kind: 'original_pdf', paper_ids: ['paper-a']}});
  assert.equal(exported.isError, false);
  assert.equal(exported.structuredContent.data.artifact.uri, 'paperdesk://artifacts/' + ARTIFACT_ID);
  const read = await client.readResource({uri: exported.structuredContent.data.artifact.uri});
  assert.equal(read.contents[0].mimeType, 'application/pdf');
  assert.deepEqual(Buffer.from(read.contents[0].blob, 'base64'), ARTIFACT_BYTES);
  // Schema rules are enforced before PaperDesk is called.
  const before = backend.state.calls.filter(call => call.path.startsWith('/api/mcp/tools/')).length;
  for (const args of [{request_id: requestKey('export-request-2'), kind: 'bilingual_pdf', paper_ids: ['paper-a']},
    {request_id: requestKey('export-request-3'), kind: 'notes_html', paper_ids: ['paper-a'], figure_id: 'f'},
    {request_id: requestKey('export-request-4'), kind: 'pdf', paper_ids: ['paper-a']},
    {request_id: 'short', kind: 'bibtex', paper_ids: ['paper-a']},
    {request_id: requestKey('export-request-5'), kind: 'bibtex', paper_ids: ['paper-a'], path: '/tmp/out.bib'}]) {
    const result = await client.callTool({name: 'paperdesk_export', arguments: args});
    assert.equal(result.structuredContent.error.code, 'VALIDATION_ERROR', JSON.stringify(args));
  }
  assert.equal(backend.state.calls.filter(call => call.path.startsWith('/api/mcp/tools/')).length, before);
  await assert.rejects(client.readResource({uri: 'paperdesk://artifacts/../../etc/passwd'}));
});

test('import_pdf is a running task until polled; cancel reports the true state; arguments never widen access', async t => {
  const {backend, client} = await connect(t, TASK_TOOLS);
  const started = await client.callTool({name: 'paperdesk_import_pdf', arguments: {request_id: requestKey('import-request-1'), paths: ['/allowed/a.pdf']}});
  assert.equal(started.isError, false);
  assert.equal(started.structuredContent.status, 'running');
  assert.equal(started.structuredContent.operation_id, 'operation-task-1');
  const cancel = await client.callTool({name: 'paperdesk_cancel_operation', arguments: {operation_id: 'operation-task-1'}});
  assert.equal(cancel.structuredContent.data.operation_status, 'cancelling');
  const before = backend.state.calls.length;
  for (const args of [{request_id: requestKey('import-request-2'), paths: ['/a.pdf', '/b.pdf'], attach_to: 'paper-a'},
    {request_id: requestKey('import-request-3'), paths: []},
    {request_id: requestKey('import-request-4'), paths: ['/a.pdf'], import_roots: ['/']}]) {
    const result = await client.callTool({name: 'paperdesk_import_pdf', arguments: args});
    assert.equal(result.structuredContent.error.code, 'VALIDATION_ERROR', JSON.stringify(args));
  }
  assert.equal(backend.state.calls.slice(before).filter(call => call.path.startsWith('/api/mcp/tools/')).length, 0);
});

test('a connection without import directories does not discover import_pdf', async t => {
  const {client} = await connect(t, ['paperdesk_export', 'paperdesk_cancel_operation']);
  const names = (await client.listTools()).tools.map(tool => tool.name);
  assert.ok(!names.includes('paperdesk_import_pdf') && names.includes('paperdesk_export'));
  const result = await client.callTool({name: 'paperdesk_import_pdf', arguments: {request_id: requestKey('import-request-9'), paths: ['/a.pdf']}});
  assert.equal(result.structuredContent.error.code, 'PERMISSION_DENIED');
});
