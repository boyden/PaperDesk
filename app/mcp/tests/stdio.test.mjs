import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm, access} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {Client} from '@modelcontextprotocol/client';
import {StdioClientTransport} from '@modelcontextprotocol/client/stdio';
import {backendFixture, TOKEN, INITIAL_TOOLS} from './backendFixture.mjs';

const entry = fileURLToPath(new URL('../server.mjs', import.meta.url));
const probe = fileURLToPath(new URL('../probe.mjs', import.meta.url));

async function connection(t, mode = 'auto') {
  const backend = await backendFixture();
  const cwd = await mkdtemp(path.join(os.tmpdir(), 'PaperDesk MCP 中文 空格 '));
  const data = path.join(cwd, 'must-not-create-library');
  let stderr = '';
  const transport = new StdioClientTransport({command: process.execPath, args: [entry], cwd,
    env: {PAPERDESK_ORIGIN: backend.origin, PAPERDESK_MCP_TOKEN: TOKEN, PAPERDESK_DATA: data,
      HTTP_PROXY: 'http://127.0.0.1:1', HTTPS_PROXY: 'http://127.0.0.1:1', NODE_USE_ENV_PROXY: '1', NO_PROXY: ''}, stderr: 'pipe', maxBufferSize: 32 * 1024 * 1024});
  transport.stderr?.on('data', chunk => { stderr += chunk.toString(); });
  const client = new Client({name: 'Synthetic PaperDesk test client', version: '1.0.0'}, {versionNegotiation: {mode}});
  t.after(async () => { await client.close(); await backend.close(); await rm(cwd, {recursive: true, force: true}); });
  await client.connect(transport);
  return {client, backend, data, get stderr() { return stderr; }};
}

for (const mode of ['auto', 'legacy']) test(`official SDK stdio ${mode} negotiation, five-tool discovery and structured read`, async t => {
  const run = await connection(t, mode);
  const result = await run.client.listTools();
  assert.deepEqual(result.tools.map(tool => tool.name).sort(), [...INITIAL_TOOLS].sort());
  const status = await run.client.callTool({name: 'paperdesk_get_status', arguments: {}});
  assert.equal(status.isError, false);
  assert.equal(status.structuredContent.ok, true);
  assert.equal(status.structuredContent.data.server_version, 'synthetic-backend');
  assert.ok(['2026-07-28', '2025-11-25', '2025-06-18'].includes(run.client.getNegotiatedProtocolVersion()));
  assert.equal(run.client.getProtocolEra(), mode === 'auto' ? 'modern' : 'legacy');
  assert.equal(run.stderr, '');
  await assert.rejects(access(run.data));
});

test('read inputs preserve Unicode and opaque cursor; backend snapshot errors are tool failures', async t => {
  const {client, backend} = await connection(t);
  const args = {query: '研究😀', limit: 1, sort: 'updated_desc', tags: ['方法']};
  const first = await client.callTool({name: 'paperdesk_list_papers', arguments: args});
  assert.equal(first.structuredContent.data.items[0].title, '研究😀');
  const cursor = first.structuredContent.data.next_cursor;
  const next = await client.callTool({name: 'paperdesk_list_papers', arguments: {...args, cursor}});
  assert.equal(next.structuredContent.data.next_cursor, null);
  assert.deepEqual(backend.state.calls.at(-1).args, {...args, cursor});
  const paper = await client.callTool({name: 'paperdesk_get_paper', arguments: {paper_id: 'paper-a'}});
  assert.equal(paper.structuredContent.data.revision, 'paper-1');
  const note = await client.callTool({name: 'paperdesk_get_note', arguments: {note_id: 'note-a'}});
  assert.equal(note.structuredContent.data.note.page, 0);
  assert.deepEqual(note.structuredContent.data.refs, []);
  backend.state.stale = true;
  const stale = await client.callTool({name: 'paperdesk_list_papers', arguments: {...args, cursor}});
  assert.equal(stale.isError, true);
  assert.equal(stale.structuredContent.ok, false);
  assert.equal(stale.structuredContent.error.code, 'CURSOR_EXPIRED');
});

test('forged approval and undeclared write tools never reach the backend', async t => {
  const {client, backend} = await connection(t);
  const before = backend.state.calls.length;
  const bad = await client.callTool({name: 'paperdesk_get_note', arguments: {note_id: 'note-a', approved: true}});
  assert.equal(bad.isError, true);
  assert.equal(bad.structuredContent.error.code, 'VALIDATION_ERROR');
  const write = await client.callTool({name: 'paperdesk_delete_note', arguments: {note_id: 'note-a', confirmation: 'Send'}});
  assert.equal(write.isError, true);
  assert.equal(write.structuredContent.error.code, 'UNSUPPORTED_CAPABILITY');
  assert.equal(backend.state.calls.length, before);
});

test('permissions are rechecked on calls and discovery; unimplemented backend names stay hidden', async t => {
  const {client, backend} = await connection(t);
  backend.state.tools = ['paperdesk_get_status', 'paperdesk_execute_translation'];
  assert.deepEqual((await client.listTools()).tools.map(tool => tool.name), ['paperdesk_get_status']);
  const status = await client.callTool({name: 'paperdesk_get_status', arguments: {}});
  assert.deepEqual(status.structuredContent.data.tools, ['paperdesk_get_status']);
  const missing = await client.callTool({name: 'paperdesk_get_note', arguments: {note_id: 'note-a'}});
  assert.equal(missing.isError, true);
  assert.equal(missing.structuredContent.error.code, 'PERMISSION_DENIED');
  backend.state.revoked = true;
  const revoked = await client.callTool({name: 'paperdesk_get_status', arguments: {}});
  assert.equal(revoked.structuredContent.error.code, 'PERMISSION_DENIED');
  assert.ok(!JSON.stringify(revoked).includes(TOKEN));
});

test('malformed backend success is not reported as a successful read', async t => {
  const {client, backend} = await connection(t);
  backend.state.badResult = true;
  const result = await client.callTool({name: 'paperdesk_get_paper', arguments: {paper_id: 'paper-a'}});
  assert.equal(result.isError, true);
  assert.equal(result.structuredContent.error.code, 'INVALID_BACKEND_RESPONSE');
});

function runProbe(origin, token = TOKEN) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [probe], {cwd: os.tmpdir(), env: {PAPERDESK_ORIGIN: origin, PAPERDESK_MCP_TOKEN: token}, stdio: ['ignore', 'pipe', 'pipe']});
    let stdout = '', stderr = '';
    child.stdout.on('data', chunk => { stdout += chunk; }); child.stderr.on('data', chunk => { stderr += chunk; });
    child.once('error', reject); child.once('close', code => resolve({code, stdout, stderr}));
  });
}

test('settings probe does real SDK discovery and status, emits one redacted JSON diagnostic', async t => {
  const backend = await backendFixture(); t.after(backend.close);
  const result = await runProbe(backend.origin);
  assert.equal(result.code, 0, result.stderr);
  const output = JSON.parse(result.stdout);
  assert.equal(output.ok, true);
  assert.equal(output.protocol_version, '2026-07-28');
  assert.equal(output.server_version, 'synthetic-backend');
  assert.deepEqual(output.tools.sort(), [...INITIAL_TOOLS].sort());
  assert.equal(result.stdout.trim().split('\n').length, 1);
  assert.equal(result.stderr, '');
  assert.ok(backend.state.calls.some(call => call.path.endsWith('/tools/get_status')));
  assert.ok(!result.stdout.includes(TOKEN));
});

test('probe unavailable app and invalid secret fail within the 12 second budget without leaking', async t => {
  const backend = await backendFixture(); await backend.close();
  const started = Date.now();
  const result = await runProbe(backend.origin);
  assert.equal(JSON.parse(result.stdout).ok, false);
  assert.equal(result.code, 1);
  assert.ok(Date.now() - started < 12000);
  assert.ok(!result.stdout.includes(TOKEN) && !result.stderr.includes(TOKEN));
  const bad = await runProbe('https://remote.invalid', TOKEN);
  assert.equal(JSON.parse(bad.stdout).ok, false);
  assert.equal(bad.stderr, '');
});

test('raw stdout remains protocol-only and stdin EOF releases the SDK child', async t => {
  const backend = await backendFixture(); t.after(backend.close);
  const child = spawn(process.execPath, [entry], {cwd: os.tmpdir(), env: {PAPERDESK_ORIGIN: backend.origin, PAPERDESK_MCP_TOKEN: TOKEN}, stdio: ['pipe', 'pipe', 'pipe']});
  let buffer = '', stderr = ''; const messages = [];
  const finished = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => { child.kill('SIGKILL'); reject(Error('EOF shutdown timed out')); }, 5000);
    child.once('error', error => { clearTimeout(timeout); reject(error); });
    child.once('close', code => { clearTimeout(timeout); resolve(code); });
    child.stdout.on('data', chunk => {
      buffer += chunk.toString();
      while (buffer.includes('\n')) {
        const index = buffer.indexOf('\n'), line = buffer.slice(0, index); buffer = buffer.slice(index + 1);
        try {
          const message = JSON.parse(line); messages.push(message);
          if (message.id === 1) {
            child.stdin.write(JSON.stringify({jsonrpc: '2.0', method: 'notifications/initialized'}) + '\n');
            child.stdin.write(JSON.stringify({jsonrpc: '2.0', id: 2, method: 'tools/list', params: {}}) + '\n');
          }
          if (message.id === 2) child.stdin.end();
        } catch { child.kill('SIGKILL'); reject(Error('Non-protocol stdout line')); }
      }
    });
  });
  child.stderr.on('data', chunk => { stderr += chunk; });
  child.stdin.write(JSON.stringify({jsonrpc: '2.0', id: 1, method: 'initialize', params: {protocolVersion: '2025-11-25', capabilities: {}, clientInfo: {name: 'Synthetic wire test', version: '1'}}}) + '\n');
  assert.equal(await finished, 0);
  assert.equal(buffer, '');
  assert.ok(messages.length >= 2);
  assert.ok(messages.every(message => message.jsonrpc === '2.0'));
  assert.equal(messages.find(message => message.id === 2).result.tools.length, 5);
  assert.ok(!stderr.includes(TOKEN));
});

test('unresponsive synthetic backend probe cleans up within its twelve-second promise', async t => {
  const backend = await backendFixture(); t.after(backend.close); backend.state.hang = true;
  const started = Date.now();
  const result = await runProbe(backend.origin);
  assert.equal(result.code, 1);
  assert.equal(JSON.parse(result.stdout).ok, false);
  assert.ok(Date.now() - started < 12000);
  assert.equal(result.stderr, '');
});
