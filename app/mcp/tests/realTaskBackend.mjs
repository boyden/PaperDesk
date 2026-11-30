import {requestKey} from './requestKey.mjs';
// Explicit integration runner (not part of npm test) for an already-running, isolated synthetic library and an
// "organize" pairing with one import directory, both created by the parent harness. It drives the real stdio adapter
// through the official SDK: import from the allowed directory (new, duplicate, outside, symlink escape) -> the web
// library shows the import -> export the notes and the original PDF -> read the artifact bytes back and compare
// them with the web download -> retry returns the same operation -> cancel reports the true state.
import {Client} from '@modelcontextprotocol/client';
import {StdioClientTransport} from '@modelcontextprotocol/client/stdio';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';

const origin = process.env.PAPERDESK_ORIGIN;
const [allowed, outside] = [process.env.IMPORT_ROOT, process.env.OUTSIDE_ROOT];
const client = new Client({name: 'PaperDesk isolated task integration', version: '1.0.0'}, {versionNegotiation: {mode: 'auto'}});
const transport = new StdioClientTransport({command: process.execPath,
  args: [fileURLToPath(new URL('../server.mjs', import.meta.url))], stderr: 'pipe',
  env: {PAPERDESK_ORIGIN: origin, PAPERDESK_MCP_TOKEN: process.env.PAPERDESK_MCP_TOKEN}});
transport.stderr?.on('data', () => {});
const run = Date.now().toString(36);
const log = [];
const call = async (name, args = {}) => {
  const result = (await client.callTool({name: 'paperdesk_' + name, arguments: args})).structuredContent;
  log.push({tool: name, ok: result.ok, status: result.status, code: result.error?.code ?? null});
  return result;
};
const expect = (condition, code) => { if (!condition) throw Error(code); };
const settle = async operation => {
  for (let i = 0; i < 200; i++) {
    const state = (await call('get_operation', {operation_id: operation})).data;
    if (!['pending', 'running', 'cancelling'].includes(state.status)) return state;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw Error('TASK_DID_NOT_FINISH');
};
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
try {
  await client.connect(transport);
  const protocol = client.getNegotiatedProtocolVersion?.() ?? null;
  const tools = (await client.listTools()).tools.map(tool => tool.name);
  for (const name of ['import_pdf', 'export', 'cancel_operation']) expect(tools.includes('paperdesk_' + name), 'NOT_DISCOVERED_' + name);
  const before = (await (await fetch(origin + '/api/library')).json()).papers.length;
  const paths = [allowed + '/new paper.pdf', allowed + '/duplicate.pdf', outside + '/secret.pdf', allowed + '/escape.pdf'];
  const args = {request_id: requestKey('e2e-import-' + run), paths};
  const started = await call('import_pdf', args);
  expect(started.ok && started.operation_id, 'IMPORT_NOT_STARTED');
  const task = await settle(started.operation_id);
  const statuses = task.result.items.map(item => item.status + (item.error ? ':' + item.error.code : ''));
  expect(JSON.stringify(statuses) === JSON.stringify(['imported', 'duplicate', 'failed:PERMISSION_DENIED', 'failed:PERMISSION_DENIED']), 'IMPORT_ITEMS ' + statuses);
  const library = (await (await fetch(origin + '/api/library')).json()).papers;
  expect(library.length === before + 1 && library.some(paper => paper.id === task.result.items[0].paper_id), 'WEB_DOES_NOT_SHOW_IMPORT');
  const replay = await call('import_pdf', args);
  expect(replay.operation_id === started.operation_id && replay.data.replayed === true, 'IMPORT_REPLAY');
  const paperId = task.result.items[0].paper_id;
  const artifacts = {};
  for (const kind of ['original_pdf', 'notes_markdown', 'annotated_pdf']) {
    const result = await call('export', {request_id: requestKey('e2e-export-' + kind + '-' + run), kind, paper_ids: [paperId]});
    const data = result.status === 'succeeded' ? result.data : (await settle(result.operation_id)).result;
    const read = await client.readResource({uri: data.artifact.uri});
    const bytes = Buffer.from(read.contents[0].blob, 'base64');
    expect(sha(bytes) === data.artifact.sha256 && bytes.length === data.artifact.bytes, 'ARTIFACT_HASH_' + kind);
    artifacts[kind] = {bytes: bytes.length, sha256: data.artifact.sha256, mime: read.contents[0].mimeType, expires_in_hours: Math.round((data.artifact.expires_at * 1000 - Date.now()) / 3.6e6)};
  }
  const webOriginal = Buffer.from(await (await fetch(origin + '/api/papers/' + paperId + '/export/original')).arrayBuffer());
  const webNotes = Buffer.from(await (await fetch(origin + '/api/papers/' + paperId + '/export/md')).arrayBuffer());
  expect(sha(webOriginal) === artifacts.original_pdf.sha256, 'ORIGINAL_DIFFERS_FROM_WEB');
  expect(sha(webNotes) === artifacts.notes_markdown.sha256, 'NOTES_DIFFER_FROM_WEB');
  const ris = await call('export', {request_id: requestKey('e2e-ris-' + run), kind: 'ris', paper_ids: [paperId]});
  expect(ris.error?.code === 'UNSUPPORTED_CAPABILITY', 'RIS_NOT_REFUSED');
  const cancel = await call('cancel_operation', {operation_id: started.operation_id});
  expect(cancel.data.operation_status === 'succeeded' && cancel.data.cancelled === false, 'CANCEL_FINISHED_TASK');
  process.stdout.write(JSON.stringify({ok: true, protocol, tool_count: tools.length, import_items: statuses, artifacts, calls: log}) + '\n');
} catch (error) {
  process.stdout.write(JSON.stringify({ok: false, error: String(error.message), calls: log}) + '\n');
  process.exitCode = 1;
} finally {
  await client.close();
}
