import {Server} from '@modelcontextprotocol/server';
import {serveStdio} from '@modelcontextprotocol/server/stdio';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {CATALOG, availableResourceTemplates, availableTools} from './catalog.mjs';
import {BridgeError, createBridge, failure} from './paperdeskClient.mjs';

export function createPaperDeskServer(bridge) {
  const server = new Server({name: 'PaperDesk', version: '0.1.0'}, {capabilities: {tools: {listChanged: false}, resources: {listChanged: false, subscribe: false}}});
  const protocolError = error => new Error(`${failure(error).error.code}: ${failure(error).error.message}`);
  // Concrete resources are discovered through tools; only templates are listed.
  server.setRequestHandler('resources/list', async (_request, context) => {
    try { await bridge.session(context.mcpReq.signal); return {resources: []}; }
    catch (error) { throw protocolError(error); }
  });
  server.setRequestHandler('resources/templates/list', async (_request, context) => {
    try { return {resourceTemplates: availableResourceTemplates(await bridge.session(context.mcpReq.signal))}; }
    catch (error) { throw protocolError(error); }
  });
  server.setRequestHandler('resources/read', async (request, context) => {
    let response;
    try { response = await bridge.readResource(request.params.uri, context.mcpReq.signal); }
    catch (error) { throw protocolError(error); }
    if (!response?.ok) throw new Error(`${response?.error?.code || 'INTERNAL_ERROR'}: ${response?.error?.message || 'PaperDesk could not read this resource.'}`);
    if (response.data?.uri !== request.params.uri) throw protocolError(new BridgeError('INVALID_BACKEND_RESPONSE', 'PaperDesk returned a different resource.'));
    // Export artifacts are bytes (base64 blob with their own MIME type); everything else is JSON text.
    if (typeof response.data.blob === 'string') {
      if (typeof response.data.mime_type !== 'string' || !/^[A-Za-z0-9+/=]*$/.test(response.data.blob)) throw protocolError(new BridgeError('INVALID_BACKEND_RESPONSE', 'PaperDesk returned an invalid artifact.'));
      return {contents: [{uri: response.data.uri, mimeType: response.data.mime_type, blob: response.data.blob}]};
    }
    return {contents: [{uri: response.data.uri, mimeType: 'application/json', text: JSON.stringify(response.data.content)}]};
  });
  server.setRequestHandler('tools/list', async (_request, context) => {
    try { return {tools: availableTools(await bridge.session(context.mcpReq.signal))}; }
    catch (error) { throw new Error(`${failure(error).error.code}: ${failure(error).error.message}`); }
  });
  server.setRequestHandler('tools/call', async (request, context) => {
    let result, outputSchema;
    try {
      const fullName = request.params.name;
      const name = fullName.startsWith('paperdesk_') ? fullName.slice(10) : '';
      const entry = CATALOG.get(name);
      if (!entry) throw new BridgeError('UNSUPPORTED_CAPABILITY', 'This PaperDesk tool is not implemented.');
      outputSchema = entry.tool.outputSchema;
      const input = entry.input.safeParse(request.params.arguments ?? {});
      if (!input.success) throw new BridgeError('VALIDATION_ERROR', input.error.issues.map(issue => `${issue.path.join('.') || 'arguments'}: ${issue.code}`).join('; '));
      const session = await bridge.session(context.mcpReq.signal);
      if (!session.tools.includes(fullName)) throw new BridgeError('PERMISSION_DENIED', 'This connection does not currently allow the requested tool.');
      const response = await bridge.call(name, input.data, context.mcpReq.signal);
      const validated = entry.output.safeParse(response);
      if (!validated.success) throw new BridgeError('INVALID_BACKEND_RESPONSE', 'PaperDesk returned a result that does not match the tool contract.');
      result = validated.data;
      if (name === 'get_status' && result.ok) result.data.tools = availableTools(result.data).map(tool => tool.name);
    } catch (error) { result = failure(error); }
    return server.projectCallToolResult({content: [{type: 'text', text: JSON.stringify(result)}], structuredContent: result, isError: !result.ok}, outputSchema);
  });
  return server;
}

export function startSidecar(env = process.env) {
  const bridge = createBridge({origin: env.PAPERDESK_ORIGIN, token: env.PAPERDESK_MCP_TOKEN});
  const handle = serveStdio(() => createPaperDeskServer(bridge), {
    onerror: () => process.stderr.write('PaperDesk MCP transport error.\n'),
  });
  const stop = () => void handle.close();
  process.once('SIGINT', stop); process.once('SIGTERM', stop);
  return handle;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try { startSidecar(); }
  catch (error) { process.stderr.write(failure(error).error.code + ': ' + failure(error).error.message + '\n'); process.exitCode = 1; }
}
