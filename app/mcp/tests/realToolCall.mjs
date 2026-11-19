// Explicit integration helper (not part of npm test): one official-SDK stdio session against an already-running,
// isolated PaperDesk, calling one tool. Used for steps that need a real browser in between (reader control).
// Usage: PAPERDESK_ORIGIN=... PAPERDESK_MCP_TOKEN=... node tests/realToolCall.mjs <tool-without-prefix> '<json arguments>'
import {Client} from '@modelcontextprotocol/client';
import {StdioClientTransport} from '@modelcontextprotocol/client/stdio';
import {fileURLToPath} from 'node:url';

const [name, json = '{}'] = process.argv.slice(2);
const client = new Client({name: 'PaperDesk isolated tool call', version: '1.0.0'}, {versionNegotiation: {mode: 'auto'}});
const transport = new StdioClientTransport({command: process.execPath, args: [fileURLToPath(new URL('../server.mjs', import.meta.url))], stderr: 'pipe',
  env: {PAPERDESK_ORIGIN: process.env.PAPERDESK_ORIGIN, PAPERDESK_MCP_TOKEN: process.env.PAPERDESK_MCP_TOKEN}});
transport.stderr?.on('data', () => {});
try {
  await client.connect(transport);
  const result = await client.callTool({name: 'paperdesk_' + name, arguments: JSON.parse(json)});
  process.stdout.write(JSON.stringify({isError: result.isError, ...result.structuredContent}) + '\n');
} finally { await client.close(); }
