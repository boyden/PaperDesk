import {requestKey} from './requestKey.mjs';
import http from 'node:http';

export const TOKEN = 'synthetic-pairing-token-never-log';
export const PAGE_TEXT = '研究😀Alpha 方法';
export const ARTIFACT_BYTES = Buffer.from('%PDF-1.7 synthetic artifact 😀');
export const ARTIFACT_ID = 'c'.repeat(32);
export const PAGE_TOOLS = ['read_pages', 'search_text'].map(name => 'paperdesk_' + name);
export const INITIAL_TOOLS = ['get_status', 'list_papers', 'get_paper', 'list_notes', 'get_note'].map(name => 'paperdesk_' + name);
export async function backendFixture() {
  const state = {tools: [...INITIAL_TOOLS], revoked: false, calls: [], stale: false, badResult: false, hang: false};
  const session = () => ({connection_id: 'synthetic-connection', scope_revision: state.revoked ? '2' : '1',
    tools: [...state.tools], installation_id: 'synthetic-installation', server_version: 'synthetic-backend'});
  const envelope = data => ({ok: true, status: 'succeeded', data, error: null});
  const server = http.createServer(async (request, response) => {
    response.setHeader('Content-Type', 'application/json');
    if (request.headers.authorization !== 'Bearer ' + TOKEN || state.revoked) {
      response.writeHead(403); response.end(JSON.stringify({ok: false, status: 'failed', data: null, error: {code: 'PERMISSION_DENIED', message: 'Connection revoked'}})); return;
    }
    if (state.hang) return;
    let text = ''; for await (const chunk of request) text += chunk;
    const args = JSON.parse(text || '{}');
    state.calls.push({path: request.url, args});
    if (request.url === '/api/mcp/session') { response.end(JSON.stringify(session())); return; }
    if (request.url === '/api/mcp/resources/read' && args.uri === 'paperdesk://artifacts/' + ARTIFACT_ID) {
      response.end(JSON.stringify(envelope({uri: args.uri, mime_type: 'application/pdf', blob: ARTIFACT_BYTES.toString('base64'), bytes: ARTIFACT_BYTES.length, part: 1, parts: 1}))); return;
    }
    if (request.url === '/api/mcp/resources/read') {
      const page = /^paperdesk:\/\/papers\/paper-a\/pages\/(\d+)$/.exec(args.uri);
      if (!page) { response.end(JSON.stringify({ok: false, status: 'failed', data: null, error: {code: 'NOT_FOUND', message: 'Resource not found.'}})); return; }
      response.end(JSON.stringify(envelope({uri: args.uri, mime_type: 'application/json', content: {paper_id: 'paper-a', pages: [{page: Number(page[1]), text: PAGE_TEXT}]}}))); return;
    }
    const name = request.url.slice('/api/mcp/tools/'.length);
    if (state.badResult) { response.end(JSON.stringify(envelope({unrelated: true}))); return; }
    if (name === 'get_status') { response.end(JSON.stringify(envelope({...session(), limitations: {read_only: true, unimplemented: ['writes', 'reader_control']}}))); return; }
    if (state.stale && name.startsWith('list_')) {
      response.end(JSON.stringify({ok: false, status: 'failed', data: null, error: {code: 'CURSOR_EXPIRED', message: 'Restart listing', retryable: true, details: {reason: 'CURSOR_EXPIRED'}}})); return;
    }
    if (name.startsWith('list_')) {
      const isNotes = name === 'list_notes';
      const data = {items: args.cursor ? [] : [isNotes ? {note_id: 'note-a', paper_id: 'paper-a', kind: 'summary', summary: '摘要😀'} : {paper_id: 'paper-a', title: '研究😀'}],
        next_cursor: args.cursor ? null : 'opaque-page-two', total: 1, filters: args,
        sort: isNotes ? 'created_desc' : args.sort || 'updated_desc', snapshot_revision: 'snapshot-one'};
      response.end(JSON.stringify(envelope(data))); return;
    }
    if (name === 'get_paper') {
      response.end(JSON.stringify(envelope({paper: {paper_id: args.paper_id, title: '研究😀'}, revision: 'paper-1', history_revision: 'history-1',
        ref: 'paperdesk://papers/paper-a/metadata?revision=paper-1', reader_url: '/papers/paper-a'}))); return;
    }
    if (name === 'read_pages' || name === 'search_text') {
      const identity = {paper_id: 'paper-a', title: '研究😀', reader_url: '/papers/paper-a', page_count: 2};
      const ref = 'page-text:paper-a:' + (args.start_page ?? 1) + ':synthetic';
      const data = name === 'read_pages'
        ? {...identity, start_page: args.start_page, end_page: args.end_page ?? args.start_page, returned_chars: [...PAGE_TEXT].length, total_chars: [...PAGE_TEXT].length, truncated: false, next_cursor: null, snapshot_revision: 'pages-1',
          pages: [{page: args.start_page, text: PAGE_TEXT, start: 0, end: [...PAGE_TEXT].length, page_length: [...PAGE_TEXT].length, complete: true, has_text: true, ref, precision: 'text_offset'}]}
        : {...identity, items: [{match_id: 'm1', page: 1, text: 'Alpha', start: 3, end: 8, before: '研究😀', after: ' 方法', source_ref: {ref, start: 3, end: 8}, precision: 'text_offset'}],
          next_cursor: null, total: 1, filters: args, sort: 'page_offset_asc', snapshot_revision: 'pages-1'};
      response.end(JSON.stringify(envelope(data))); return;
    }
    if (name === 'create_note') {
      response.end(JSON.stringify({ok: true, status: 'succeeded', operation_id: 'operation-1', data: {note_id: 'note-new', revision: 'note-new-1', replayed: state.calls.filter(call => call.path === request.url).length > 1}, error: null})); return;
    }
    if (name === 'export' || name === 'import_pdf') {
      const artifact = {artifact_id: ARTIFACT_ID, uri: 'paperdesk://artifacts/' + ARTIFACT_ID, part_uris: [], filename: 'original.pdf', mime_type: 'application/pdf', bytes: ARTIFACT_BYTES.length, sha256: 'x', scope: {}, expires_at: 1};
      response.end(JSON.stringify({ok: true, status: name === 'export' ? 'succeeded' : 'running', operation_id: 'operation-task-1', error: null,
        data: name === 'export' ? {kind: 'export', export_kind: args.kind, paper_ids: args.paper_ids, artifact, progress: {done: 1, total: 1, cancel_requested: false}, task_status: 'succeeded', replayed: false}
          : {kind: 'import', items: [{index: 0, name: 'a.pdf', status: 'pending'}], progress: {done: 0, total: 1, cancel_requested: false}, task_status: 'running', replayed: false}})); return;
    }
    if (name === 'prepare_translation') {
      response.end(JSON.stringify(envelope({paper_id: args.paper_id, mode: args.mode, snapshot_token: 'snapshot-1', expires_at: 900, executed: false,
        service: {id: 'microsoft', remote: true}, target_language: 'zh', source_pages: [1], skipped_pages: [], characters: [...PAGE_TEXT].length,
        requests_total: 1, instructions: null, requests: [{index: 1, page: 1, text: PAGE_TEXT}]}))); return;
    }
    if (name === 'execute_translation' || name === 'retry_translation' || (name === 'get_operation' && args.operation_id === 'operation-translation-1')) {
      const status = state.translationStatus ?? 'running';
      const result = {kind: 'translation', mode: 'translate_page', batch: 'batch-1', retry_of: name === 'retry_translation' ? args.operation_id : null,
        items: [{seq: 0, page: 1, characters: 5, status: status === 'running' ? 'running' : 'unknown'}]};
      const progress = {done: 0, total: 1, cancel_requested: false};
      if (name === 'get_operation') {
        response.end(JSON.stringify(envelope({operation_id: args.operation_id, tool: 'paperdesk_execute_translation', request_id: requestKey('translate-request-1'), status, committed: false,
          created: 1, expires_at: 2, result, error: status === 'execution_unknown' ? {code: 'EXECUTION_UNKNOWN', message: 'Unknown outcome.', retryable: false} : null, progress, revision: 'revision-2'}))); return;
      }
      response.end(JSON.stringify({ok: true, status, operation_id: 'operation-translation-1', error: null,
        data: {...result, progress, task_status: status, revision: 'revision-1', replayed: false}})); return;
    }
    if (name === 'cancel_operation') {
      response.end(JSON.stringify(envelope({operation_id: args.operation_id, operation_kind: 'import', operation_status: 'cancelling', cancelled: false, stopping: true, message: 'Stopping.'}))); return;
    }
    if (name === 'navigate_reader') {
      response.end(JSON.stringify({ok: true, status: 'pending', operation_id: 'operation-reader-1', error: null, data: {kind: 'navigate', reader_id: args.reader_id,
        paper_id: 'paper-a', status: 'pending', expires_at: 30, result: null, target: {page: args.page, fraction: 0, precision: 'page'}, replayed: false}})); return;
    }
    if (name === 'get_note') {
      response.end(JSON.stringify(envelope({note: {note_id: args.note_id, paper_id: 'paper-a', content: 'Personal explanation😀', page: 0, kind: 'summary'},
        revision: 'note-1', history_revision: 'history-1', refs: []}))); return;
    }
    response.writeHead(404); response.end('{}');
  });
  const port=Number(process.env.PAPERDESK_TEST_PORT??18501);
  if(!Number.isInteger(port)||port<18500||port>18509)throw new Error('Use a registered PaperDesk test port');
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve); });
  return {state, origin: 'http://127.0.0.1:' + server.address().port, close: () => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); })};
}
