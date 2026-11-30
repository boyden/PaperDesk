import {requestKey} from './requestKey.mjs';
// Explicit integration runner (not part of npm test) for an already-running, isolated synthetic library whose
// translation services point at a loopback stand-in (STANDIN_URL: an OpenAI-compatible local model at /v1 and a
// LibreTranslate-compatible service at /translate, with /stats and /control), and an "organize" pairing that the user
// allowed to start translation tasks. It drives the real stdio adapter through the official SDK: prepare sends
// nothing -> execute runs without any reader page or Send -> same request_id never sends twice -> a partial failure
// is retried with failed_units -> cancel keeps the unit in flight -> a restarted adapter polls the same operations
// -> the web translation history shows the results.
import {Client} from '@modelcontextprotocol/client';
import {StdioClientTransport} from '@modelcontextprotocol/client/stdio';
import {fileURLToPath} from 'node:url';

const origin = process.env.PAPERDESK_ORIGIN, standin = process.env.STANDIN_URL;
const log = [];
const expect = (condition, code) => { if (!condition) throw Error(code); };
const stats = async () => (await (await fetch(standin + '/stats')).json()).calls;
const control = async script => { await fetch(standin + '/control', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({script})}); };
let client;
async function connect() {
  client = new Client({name: 'PaperDesk isolated translation integration', version: '1.0.0'}, {versionNegotiation: {mode: 'auto'}});
  const transport = new StdioClientTransport({command: process.execPath, args: [fileURLToPath(new URL('../server.mjs', import.meta.url))], stderr: 'pipe',
    env: {PAPERDESK_ORIGIN: origin, PAPERDESK_MCP_TOKEN: process.env.PAPERDESK_MCP_TOKEN}});
  transport.stderr?.on('data', () => {});
  await client.connect(transport);
}
const call = async (name, args = {}) => {
  const result = (await client.callTool({name: 'paperdesk_' + name, arguments: args})).structuredContent;
  log.push({tool: name, ok: result.ok, status: result.status, code: result.error?.code ?? null});
  return result;
};
const settle = async operation => {
  for (let i = 0; i < 300; i++) {
    const state = (await call('get_operation', {operation_id: operation})).data;
    if (!['pending', 'running', 'cancelling'].includes(state.status)) return state;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw Error('TASK_DID_NOT_FINISH');
};
const statuses = task => task.result.items.map(item => item.status);
const run = Date.now().toString(36);
try {
  await connect();
  const protocol = client.getNegotiatedProtocolVersion?.() ?? null;
  const tools = (await client.listTools()).tools.map(tool => tool.name);
  for (const name of ['prepare_translation', 'execute_translation', 'retry_translation']) expect(tools.includes('paperdesk_' + name), 'NOT_DISCOVERED_' + name);
  const paperId = (await call('list_papers')).data.items[0].paper_id;
  const page = (await call('read_pages', {paper_id: paperId, start_page: 1})).data.pages[0];
  const start = page.text.indexOf('A calmer');
  const sent0 = await stats();

  // 1. Selection through the local model: prepare sends nothing; execute runs once with no reader page open.
  const readers = (await call('list_readers')).data.total;
  const prepared = (await call('prepare_translation', {paper_id: paperId, mode: 'translate_selection', service: 'model', source_refs: [{ref: page.ref, start, end: start + 29}]})).data;
  expect(prepared.executed === false && prepared.service.remote === false && await stats() === sent0, 'PREPARE_SENT_SOMETHING');
  const args = {request_id: requestKey('e2e-selection-' + run), snapshot_token: prepared.snapshot_token};
  const started = await call('execute_translation', args);
  const selection = await settle(started.operation_id);
  expect(selection.status === 'succeeded' && await stats() === sent0 + 1, 'SELECTION_NOT_RUN_ONCE');
  const replay = await call('execute_translation', args);
  expect(replay.operation_id === started.operation_id && replay.data.replayed === true && await stats() === sent0 + 1, 'REPLAY_SENT_AGAIN');
  const resultId = selection.result.items[0].result_id;
  const saved = (await call('get_translation', {paper_id: paperId, result_id: resultId})).data.translation;
  await call('list_translations', {paper_id: paperId});
  expect(saved.translated.startsWith('译文(stand-in)') && saved.mode === 'translate_selection' && await stats() === sent0 + 1, 'HISTORY_READ_SENT');

  // 2. Full paper through the LibreTranslate-compatible service: unit 2 fails, failed_units retries only the rest.
  await control(['ok', 'fail500']);
  const full = (await call('prepare_translation', {paper_id: paperId, mode: 'translate_full'})).data;
  const fullRun = await call('execute_translation', {request_id: requestKey('e2e-full-' + run), snapshot_token: full.snapshot_token});
  // A task that already ended as failed answers ok=false; its operation_id is then in error.details.
  const fullId = fullRun.operation_id ?? fullRun.error?.details?.operation_id;
  const failedTask = await settle(fullId);
  expect(failedTask.status === 'failed' && JSON.stringify(statuses(failedTask)) === '["succeeded","failed","not_started"]', 'PARTIAL_FAILURE ' + statuses(failedTask));
  const retry = await call('retry_translation', {request_id: requestKey('e2e-retry-' + run), operation_id: fullId, expected_revision: failedTask.revision, scope: 'failed_units'});
  const retried = await settle(retry.operation_id);
  expect(retried.status === 'succeeded' && retried.result.retry_of === fullId && retried.result.batch === failedTask.result.batch
    && JSON.stringify(statuses(retried)) === '["reused","succeeded","succeeded"]', 'RETRY ' + statuses(retried));
  const sentAfterRetry = await stats();
  expect(sentAfterRetry === sent0 + 1 + 2 + 2, 'RETRY_SENT_WRONG_COUNT ' + sentAfterRetry);

  // 3. Cancel while the first model request is in flight: it finishes and is kept; the rest never start.
  await control(['delay:3']);
  const slow = (await call('prepare_translation', {paper_id: paperId, mode: 'translate_full', service: 'model'})).data;
  const slowRun = await call('execute_translation', {request_id: requestKey('e2e-cancel-' + run), snapshot_token: slow.snapshot_token});
  expect(slowRun.status === 'running', 'NOT_RUNNING ' + slowRun.status);
  const cancel = (await call('cancel_operation', {operation_id: slowRun.operation_id})).data;
  expect(cancel.operation_status === 'cancelling', 'CANCEL ' + cancel.operation_status);
  const cancelled = await settle(slowRun.operation_id);
  expect(cancelled.status === 'cancelled' && JSON.stringify(statuses(cancelled)) === '["succeeded","not_started","not_started"]', 'CANCELLED ' + statuses(cancelled));
  expect(await stats() === sentAfterRetry + 1, 'CANCEL_SENT_MORE');

  // 4. A restarted MCP process polls the same operations from PaperDesk; nothing is sent again.
  await client.close();
  await connect();
  const polled = await Promise.all([started.operation_id, retry.operation_id, slowRun.operation_id].map(async id => (await call('get_operation', {operation_id: id})).data.status));
  expect(JSON.stringify(polled) === '["succeeded","succeeded","cancelled"]' && await stats() === sentAfterRetry + 1, 'RESTART_POLL ' + polled);

  // 5. The web history shows every saved result with its task provenance.
  const web = await (await fetch(origin + '/api/papers/' + paperId + '/translations')).json();
  const batches = Object.fromEntries([selection.result.batch, retried.result.batch, cancelled.result.batch].map(batch => [batch, web.filter(row => row.batch === batch).map(row => row.mode + ':' + row.page)]));
  expect(batches[retried.result.batch].length === 3 && batches[selection.result.batch].length === 1 && batches[cancelled.result.batch].length === 1, 'WEB_HISTORY');
  process.stdout.write(JSON.stringify({ok: true, protocol, tool_count: tools.length, readers_open: readers, provider_calls: await stats() - sent0,
    selection: {service: prepared.service, status: selection.status}, partial: statuses(failedTask), retry: statuses(retried), cancel: statuses(cancelled),
    restart_poll: polled, web_history: batches, calls: log}) + '\n');
} catch (error) {
  process.stdout.write(JSON.stringify({ok: false, error: String(error.message), calls: log}) + '\n');
  process.exitCode = 1;
} finally {
  await client?.close();
}
