// Explicit integration runner for an already-running, isolated test library.
// It never enables MCP or creates a connection; the parent harness pairs first.
import {Client} from '@modelcontextprotocol/client';
import {StdioClientTransport} from '@modelcontextprotocol/client/stdio';
import {fileURLToPath} from 'node:url';

const client = new Client({name: 'PaperDesk isolated backend integration', version: '1.0.0'}, {versionNegotiation: {mode: 'auto'}});
const transport = new StdioClientTransport({command: process.execPath,
  args: [fileURLToPath(new URL('../server.mjs', import.meta.url))], stderr: 'pipe',
  env: {PAPERDESK_ORIGIN: process.env.PAPERDESK_ORIGIN, PAPERDESK_MCP_TOKEN: process.env.PAPERDESK_MCP_TOKEN}});
transport.stderr?.on('data', () => {});
const read = async (name, args = {}) => {
  const result = await client.callTool({name: 'paperdesk_' + name, arguments: args});
  if (result.isError || result.structuredContent?.ok !== true) throw Error(result.structuredContent?.error?.code || 'INVALID_RESULT');
  return result.structuredContent.data;
};
try {
  await client.connect(transport);
  const tools = (await client.listTools()).tools.map(tool => tool.name);
  const status = await read('get_status');
  if (status.tools.length !== tools.length || tools.some(name => !status.tools.includes(name))) throw Error('CAPABILITY_MISMATCH');
  const papers = await read('list_papers', {limit: 1});
  if (!papers.items.length) throw Error('SYNTHETIC_PAPER_REQUIRED');
  const paper = await read('get_paper', {paper_id: papers.items[0].paper_id});
  const notes = await read('list_notes', {paper_id: paper.paper.paper_id, limit: 1});
  if (!notes.items.length) throw Error('SYNTHETIC_NOTE_REQUIRED');
  const note = await read('get_note', {note_id: notes.items[0].note_id});
  const ids = new Set(papers.items.map(item => item.paper_id));
  let cursor = papers.next_cursor;
  while (cursor) {
    const next = await read('list_papers', {limit: 1, cursor});
    for (const item of next.items) { if (ids.has(item.paper_id)) throw Error('DUPLICATE_PAGE_ID'); ids.add(item.paper_id); }
    cursor = next.next_cursor;
  }
  if (ids.size !== papers.total) throw Error('PAGINATION_COUNT_MISMATCH');
  const invalid = await client.callTool({name: 'paperdesk_get_note', arguments: {note_id: notes.items[0].note_id, approved: true}});
  if (!invalid.isError || invalid.structuredContent.error.code !== 'VALIDATION_ERROR') throw Error('FORGED_APPROVAL_NOT_REJECTED');
  process.stdout.write(JSON.stringify({ok: true, protocol_version: client.getNegotiatedProtocolVersion(), tools,
    server_version: status.server_version, paper_id: paper.paper.paper_id, note_id: note.note.note_id,
    paper_count: papers.total, paginated_unique_papers: ids.size, revision: Boolean(note.revision),
    history_revision: Boolean(note.history_revision), real_note_source_refs: note.refs.length, forged_approval_rejected: true}) + '\n');
} catch (error) {
  process.stdout.write(JSON.stringify({ok: false, code: /^[A-Z_]+$/.test(error.message) ? error.message : 'INTEGRATION_FAILED'}) + '\n');
  process.exitCode = 1;
} finally { await client.close(); }
