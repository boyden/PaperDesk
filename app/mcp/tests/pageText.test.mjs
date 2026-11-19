import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {Client} from '@modelcontextprotocol/client';
import {StdioClientTransport} from '@modelcontextprotocol/client/stdio';
import {backendFixture, TOKEN, INITIAL_TOOLS, PAGE_TOOLS, PAGE_TEXT} from './backendFixture.mjs';
import {RESOURCE_TEMPLATES} from '../catalog.mjs';

const entry = fileURLToPath(new URL('../server.mjs', import.meta.url));

async function connect(t, tools) {
  const backend = await backendFixture();
  backend.state.tools = tools;
  let stderr = '';
  const transport = new StdioClientTransport({command: process.execPath, args: [entry],
    env: {PAPERDESK_ORIGIN: backend.origin, PAPERDESK_MCP_TOKEN: TOKEN}, stderr: 'pipe'});
  transport.stderr?.on('data', chunk => { stderr += chunk.toString(); });
  const client = new Client({name: 'Synthetic page text client', version: '1.0.0'});
  t.after(async () => { await client.close(); await backend.close(); });
  await client.connect(transport);
  return {client, backend, get stderr() { return stderr; }};
}

test('page text tools are discovered only when the backend grants them and keep Unicode text', async t => {
  const {client, backend} = await connect(t, [...INITIAL_TOOLS, ...PAGE_TOOLS]);
  const names = (await client.listTools()).tools.map(tool => tool.name);
  for (const name of PAGE_TOOLS) assert.ok(names.includes(name));
  const read = await client.callTool({name: 'paperdesk_read_pages', arguments: {paper_id: 'paper-a', start_page: 1}});
  assert.equal(read.isError, false);
  assert.equal(read.structuredContent.data.pages[0].text, PAGE_TEXT);
  const found = await client.callTool({name: 'paperdesk_search_text', arguments: {paper_id: 'paper-a', query: 'alpha'}});
  assert.deepEqual(found.structuredContent.data.items[0].source_ref, {ref: 'page-text:paper-a:1:synthetic', start: 3, end: 8});
  assert.deepEqual(backend.state.calls.at(-1), {path: '/api/mcp/tools/search_text', args: {paper_id: 'paper-a', query: 'alpha'}});
});

test('page text inputs over published limits are rejected before reaching PaperDesk', async t => {
  const {client, backend} = await connect(t, [...INITIAL_TOOLS, ...PAGE_TOOLS]);
  const before = backend.state.calls.length;
  for (const args of [{paper_id: 'paper-a', start_page: 0}, {paper_id: 'paper-a', start_page: 1, max_chars: 50001},
    {paper_id: 'paper-a', query: ''}, {paper_id: 'paper-a', start_page: 1, extra: true}]) {
    const name = 'query' in args ? 'paperdesk_search_text' : 'paperdesk_read_pages';
    const result = await client.callTool({name, arguments: args});
    assert.equal(result.isError, true);
    assert.equal(result.structuredContent.error.code, 'VALIDATION_ERROR');
  }
  assert.equal(backend.state.calls.filter(call => call.path.startsWith('/api/mcp/tools/')).length, backend.state.calls.slice(0, before).filter(call => call.path.startsWith('/api/mcp/tools/')).length);
});

test('resource templates follow granted tools and resources/read returns the backend content', async t => {
  const {client, stderr} = await connect(t, [...INITIAL_TOOLS, ...PAGE_TOOLS]);
  const templates = (await client.listResourceTemplates()).resourceTemplates;
  assert.deepEqual(templates.map(item => item.uriTemplate), RESOURCE_TEMPLATES.filter(item => [...INITIAL_TOOLS, ...PAGE_TOOLS].includes(item.tool)).map(item => item.uriTemplate));
  assert.ok(templates.every(item => item.mimeType === 'application/json' && !('tool' in item)));
  assert.deepEqual((await client.listResources()).resources, []);
  const uri = 'paperdesk://papers/paper-a/pages/2';
  const read = await client.readResource({uri});
  assert.equal(read.contents[0].uri, uri);
  assert.equal(JSON.parse(read.contents[0].text).pages[0].text, PAGE_TEXT);
  await assert.rejects(client.readResource({uri: 'paperdesk://papers/paper-b/pages/1'}), /NOT_FOUND/);
  await assert.rejects(client.readResource({uri: 'file:///etc/passwd'}), /VALIDATION_ERROR/);
  assert.equal(stderr, '');
});

test('without page text grants only the metadata and note templates are listed', async t => {
  const {client} = await connect(t, INITIAL_TOOLS);
  const templates = (await client.listResourceTemplates()).resourceTemplates.map(item => item.uriTemplate);
  assert.deepEqual(templates, ['paperdesk://papers/{paper_id}/metadata', 'paperdesk://papers/{paper_id}/notes/{note_id}']);
  assert.ok(!(await client.listTools()).tools.some(tool => PAGE_TOOLS.includes(tool.name)));
});
