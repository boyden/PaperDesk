import http from 'node:http';

export const TOKEN = 'synthetic-pairing-token-never-log';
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
      response.end(JSON.stringify(envelope({paper: {paper_id: args.paper_id, title: '研究😀', short_id: 'abcdef'}, revision: 'paper-1', history_revision: 'history-1',
        ref: 'paperdesk://papers/paper-a/metadata?revision=paper-1', reader_url: '/papers/abcdef'}))); return;
    }
    if (name === 'get_note') {
      response.end(JSON.stringify(envelope({note: {note_id: args.note_id, paper_id: 'paper-a', content: 'Personal explanation😀', page: 0, kind: 'summary'},
        revision: 'note-1', history_revision: 'history-1', refs: []}))); return;
    }
    response.writeHead(404); response.end('{}');
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  return {state, origin: 'http://127.0.0.1:' + server.address().port, close: () => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); })};
}
