import {Client} from '@modelcontextprotocol/client';
import {StdioClientTransport} from '@modelcontextprotocol/client/stdio';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {parseOrigin} from './paperdeskClient.mjs';

export async function probeConnection(env = process.env) {
  let client, transport, deadline;
  const unavailable = {ok: false, protocol_version: null, tools: [], server_version: null};
  try {
    parseOrigin(env.PAPERDESK_ORIGIN);
    if (!env.PAPERDESK_MCP_TOKEN) return unavailable;
    transport = new StdioClientTransport({command: process.execPath,
      args: [fileURLToPath(new URL('./server.mjs', import.meta.url))],
      env: {PAPERDESK_ORIGIN: env.PAPERDESK_ORIGIN, PAPERDESK_MCP_TOKEN: env.PAPERDESK_MCP_TOKEN}, stderr: 'pipe', maxBufferSize: 32 * 1024 * 1024});
    transport.stderr?.on('data', () => {});
    client = new Client({name: 'PaperDesk connection probe', version: '0.1.0'}, {versionNegotiation: {mode: 'auto'}});
    const run = async () => {
      await client.connect(transport);
      const discovered = await client.listTools();
      const names = discovered.tools.map(tool => tool.name);
      if (!names.includes('paperdesk_get_status')) return unavailable;
      const status = await client.callTool({name: 'paperdesk_get_status', arguments: {}});
      if (status.isError || status.structuredContent?.ok !== true) return unavailable;
      const actual = status.structuredContent.data.tools;
      if (!Array.isArray(actual) || actual.length !== names.length || names.some(name => !actual.includes(name))) return unavailable;
      return {ok: true, protocol_version: client.getNegotiatedProtocolVersion(), tools: names,
        server_version: status.structuredContent.data.server_version};
    };
    return await Promise.race([run(), new Promise(resolve => { deadline = setTimeout(() => resolve(unavailable), 11000); })]);
  } catch { return unavailable; }
  finally {
    clearTimeout(deadline);
    if (client) {
      let stopTimer;
      await Promise.race([client.close().catch(() => {}), new Promise(resolve => { stopTimer = setTimeout(resolve, 400); })]);
      clearTimeout(stopTimer);
    }
    if (transport?.pid) { try { process.kill(transport.pid, 'SIGKILL'); } catch {} }
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const result = await probeConnection();
  process.stdout.write(JSON.stringify(result) + '\n');
  process.exitCode = result.ok ? 0 : 1;
}
