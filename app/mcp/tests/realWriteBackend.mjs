import {requestKey} from './requestKey.mjs';
// Explicit integration runner (not part of npm test) for an already-running, isolated synthetic library and an
// "organize" pairing created by the parent harness. It drives the real stdio adapter through the official SDK and
// checks the MC02 loop: read page text -> excerpt from a real ref -> web sees it -> conflicting web edit -> AI
// re-reads and edits the same ID -> delete and undo -> paper and folder writes with CAS -> retry and operation record.
import {Client} from '@modelcontextprotocol/client';
import {StdioClientTransport} from '@modelcontextprotocol/client/stdio';
import {fileURLToPath} from 'node:url';

const origin = process.env.PAPERDESK_ORIGIN;
const client = new Client({name: 'PaperDesk isolated write integration', version: '1.0.0'}, {versionNegotiation: {mode: 'auto'}});
const transport = new StdioClientTransport({command: process.execPath,
  args: [fileURLToPath(new URL('../server.mjs', import.meta.url))], stderr: 'pipe',
  env: {PAPERDESK_ORIGIN: origin, PAPERDESK_MCP_TOKEN: process.env.PAPERDESK_MCP_TOKEN}});
transport.stderr?.on('data', () => {});
const run = Date.now().toString(36);
const call = async (name, args = {}) => (await client.callTool({name: 'paperdesk_' + name, arguments: args})).structuredContent;
const data = async (name, args) => {
  const result = await call(name, args);
  if (result?.ok !== true) throw Error((result?.error?.code || 'INVALID_RESULT') + '@' + name);
  return result;
};
const expect = (condition, code) => { if (!condition) throw Error(code); };
const web = async (path, options = {}) => (await fetch(origin + path, {...options, headers: {'Content-Type': 'application/json'}})).json();
try {
  await client.connect(transport);
  const tools = (await client.listTools()).tools.map(tool => tool.name);
  expect(tools.includes('paperdesk_create_note') && tools.includes('paperdesk_get_operation'), 'WRITE_TOOLS_NOT_DISCOVERED');
  const paper = (await data('list_papers', {limit: 1})).data.items[0];
  const page = (await data('read_pages', {paper_id: paper.paper_id, start_page: 2})).data.pages[0];
  const end = Math.min(40, page.text.length);
  const createArgs = {request_id: requestKey('mc02-create-' + run), paper_id: paper.paper_id, kind: 'excerpt', content: 'AI explanation', source_refs: [{ref: page.ref, start: 0, end}]};
  const created = await data('create_note', createArgs);
  const retry = await data('create_note', createArgs);
  expect(retry.operation_id === created.operation_id && retry.data.replayed === true, 'RETRY_NOT_IDEMPOTENT');
  const noteId = created.data.note_id;
  const webNotes = await web('/api/notes?paper_id=' + encodeURIComponent(paper.paper_id));
  const seenByWeb = webNotes.filter(note => note.id === noteId);
  expect(seenByWeb.length === 1 && seenByWeb[0].quote === [...page.text].slice(0, end).join('') && seenByWeb[0].page === 2, 'WEB_DOES_NOT_SEE_REAL_SOURCE');
  await web('/api/notes/' + noteId, {method: 'PATCH', body: JSON.stringify({content: 'web edit', expected_fields: {content: 'AI explanation'}})});
  const stale = await call('update_note', {request_id: requestKey('mc02-stale-' + run), note_id: noteId, patch: {content: 'AI v2'}, expected_revision: created.data.revision});
  expect(stale.ok === false && stale.error.code === 'CONFLICT' && stale.error.details.conflict_fields.join() === 'content', 'STALE_EDIT_NOT_CONFLICT');
  const fresh = await data('get_note', {note_id: noteId});
  const updated = await data('update_note', {request_id: requestKey('mc02-update-' + run), note_id: noteId, patch: {content: 'AI v2'}, expected_revision: fresh.data.revision});
  expect(updated.data.note_id === noteId && (await data('get_note', {note_id: noteId})).data.note.content === 'AI v2', 'EDIT_NOT_SAME_ID');
  const deleted = await data('delete_note', {request_id: requestKey('mc02-delete-' + run), note_id: noteId, expected_revision: updated.data.revision});
  const undone = await data('replay_note_change', {request_id: requestKey('mc02-undo-' + run), paper_id: paper.paper_id, action: 'undo', expected_history_revision: deleted.data.history_revision});
  expect(undone.data.present_note_ids.includes(noteId) && (await data('get_note', {note_id: noteId})).data.note.content === 'AI v2', 'UNDO_NOT_SAME_ID');
  const current = (await data('get_paper', {paper_id: paper.paper_id})).data.paper;
  const paperEdit = await data('update_paper', {request_id: requestKey('mc02-paper-' + run), paper_id: paper.paper_id, patch: {takeaway: 'AI takeaway ' + run, importance: 3},
    expected_fields: {takeaway: current.takeaway, importance: current.importance}});
  expect((await web('/api/papers/' + paper.paper_id)).takeaway === 'AI takeaway ' + run, 'WEB_DOES_NOT_SEE_PAPER_EDIT');
  const folder = await data('create_folder', {request_id: requestKey('mc02-folder-' + run), name: 'MCP ' + run});
  const member = await data('set_paper_folders', {request_id: requestKey('mc02-member-' + run), paper_ids: [paper.paper_id], folder_ids: [folder.data.folder_id], mode: 'add',
    expected_revisions: {[paper.paper_id]: paperEdit.data.paper.folders_revision}});
  const operation = await data('get_operation', {operation_id: created.operation_id});
  expect(operation.data.result.note_id === noteId && operation.data.committed, 'OPERATION_NOT_RECORDED');
  const reused = await call('create_note', {...createArgs, content: 'changed payload'});
  expect(reused.ok === false && reused.error.details.reason === 'REQUEST_ID_REUSED', 'REUSE_NOT_REJECTED');
  process.stdout.write(JSON.stringify({ok: true, protocol_version: client.getNegotiatedProtocolVersion(), tools: tools.length,
    paper_id: paper.paper_id, note_id: noteId, page: 2, quote_chars: end, operation_id: created.operation_id, retry_replayed: true,
    stale_edit: stale.error.code, conflict_fields: stale.error.details.conflict_fields, same_id_after_edit_and_undo: true,
    paper_fields: paperEdit.data.changed_fields, folder_membership: member.data.items[0].folder_ids.length, reuse: reused.error.code}) + '\n');
} catch (error) {
  process.stdout.write(JSON.stringify({ok: false, code: /^[A-Z_@a-z]+$/.test(error.message) ? error.message : 'INTEGRATION_FAILED'}) + '\n');
  process.exitCode = 1;
} finally { await client.close(); }
