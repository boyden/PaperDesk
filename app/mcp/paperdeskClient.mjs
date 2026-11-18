import {SESSION_SCHEMA} from './catalog.mjs';
import http from 'node:http';
import https from 'node:https';
import {Readable} from 'node:stream';

const MAX_RESPONSE_BYTES = 16 * 1024 * 1024;
const CLIENT_INFO = Object.freeze({name: 'PaperDesk stdio adapter', version: '0.1.0'});
export class BridgeError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

// Native HTTP goes directly to the validated literal address; ambient proxy
// environment variables must never receive the installation's pairing token.
function fetchLoopback(url, options) {
  return new Promise((resolve, reject) => {
    const transport = new URL(url).protocol === 'https:' ? https : http;
    const request = transport.request(url, {method: options.method, headers: options.headers, signal: options.signal, agent: false}, response => {
      if (response.statusCode >= 300 && response.statusCode < 400) {
        response.resume(); reject(Error('Redirect disallowed')); return;
      }
      const headers = new Headers();
      for (const [name, value] of Object.entries(response.headers)) if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(', ') : value);
      resolve(new Response(response.statusCode === 204 ? null : Readable.toWeb(response), {status: response.statusCode, headers}));
    });
    request.once('error', reject);
    request.end(options.body);
  });
}

export function parseOrigin(value) {
  try {
    // Check spelling before URL normalization (which accepts e.g. 127.1 and hex IPs).
    if (!/^https?:\/\/(?:127\.0\.0\.1|\[::1\])(?::[1-9][0-9]{0,4})?\/?$/.test(value || '')) throw Error();
    const url = new URL(value);
    if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw Error();
    return url.origin;
  } catch { throw new BridgeError('CONFIGURATION_ERROR', 'PAPERDESK_ORIGIN must be an explicit literal loopback origin.'); }
}

export function createBridge({origin, token, fetchImpl = fetchLoopback, timeoutMs = 3000} = {}) {
  origin = parseOrigin(origin);
  if (typeof token !== 'string' || token.length < 16 || token.length > 4096 || /\s/.test(token)) {
    throw new BridgeError('CONFIGURATION_ERROR', 'A valid PAPERDESK_MCP_TOKEN is required. Create a connection in PaperDesk settings.');
  }
  const scrub = text => String(text).split(token).join('[redacted]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
    .replace(/https?:\/\/[^\s]+/gi, '[endpoint]');

  async function post(path, args, signal) {
    let response;
    try {
      response = await fetchImpl(origin + path, {method: 'POST', redirect: 'error',
        headers: {'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token},
        body: JSON.stringify(args), signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs)});
    } catch {
      if (signal?.aborted) throw new BridgeError('CANCELLED', 'The protocol request was cancelled. No business rollback is implied.');
      throw new BridgeError('APP_UNAVAILABLE', 'PaperDesk is unavailable or did not answer in time. Start the existing app and retry.');
    }
    const length = Number(response.headers.get('content-length'));
    if (length > MAX_RESPONSE_BYTES) { await response.body?.cancel(); throw new BridgeError('LIMIT_EXCEEDED', 'The PaperDesk result is too large for this response.'); }
    let bytes = 0, chunks = [];
    try {
      if (response.body) {
        const reader = response.body.getReader();
        for (;;) {
          const {done, value} = await reader.read(); if (done) break;
          bytes += value.length;
          if (bytes > MAX_RESPONSE_BYTES) { await reader.cancel(); throw new BridgeError('LIMIT_EXCEEDED', 'The PaperDesk result is too large for this response.'); }
          chunks.push(value);
        }
      }
    } catch (error) {
      if (error instanceof BridgeError) throw error;
      if (signal?.aborted) throw new BridgeError('CANCELLED', 'The protocol request was cancelled.');
      throw new BridgeError('APP_UNAVAILABLE', 'PaperDesk disconnected before the complete result arrived.');
    }
    let payload;
    try { payload = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(Buffer.concat(chunks))); }
    catch { throw new BridgeError('INVALID_BACKEND_RESPONSE', 'PaperDesk returned an invalid structured response.'); }
    if (!response.ok) {
      const fallback = {401: 'PERMISSION_DENIED', 403: 'PERMISSION_DENIED', 404: 'NOT_FOUND', 409: 'CONFLICT', 413: 'LIMIT_EXCEEDED', 422: 'VALIDATION_ERROR'}[response.status] || 'APP_UNAVAILABLE';
      const supplied = payload?.error;
      const code = typeof supplied?.code === 'string' && /^[A-Z][A-Z0-9_]{0,63}$/.test(supplied.code) ? supplied.code : fallback;
      throw new BridgeError(code, typeof supplied?.message === 'string' ? scrub(supplied.message) : 'PaperDesk rejected the request. Check the connection and object permissions.');
    }
    if (payload?.ok === false && payload.error) {
      // Public error diagnostics never relay credentials, URLs or raw stacks.
      const code = typeof payload.error.code === 'string' && /^[A-Z][A-Z0-9_]{0,63}$/.test(payload.error.code) ? payload.error.code : 'INTERNAL_ERROR';
      return {ok: false, status: 'failed', data: null, error: {
        code, message: scrub(payload.error.message || 'PaperDesk could not complete this request.'),
        ...(typeof payload.error.retryable === 'boolean' ? {retryable: payload.error.retryable} : {}),
        ...(payload.error.details && typeof payload.error.details === 'object' ? {details: JSON.parse(JSON.stringify(payload.error.details), (_key, value) => typeof value === 'string' ? scrub(value) : value)} : {}),
      }};
    }
    return payload;
  }

  return {
    async session(signal) {
      const payload = await post('/api/mcp/session', {client: CLIENT_INFO}, signal);
      const parsed = SESSION_SCHEMA.safeParse(payload);
      if (!parsed.success) throw new BridgeError('INVALID_BACKEND_RESPONSE', 'PaperDesk returned invalid connection capabilities.');
      return parsed.data;
    },
    async call(name, args, signal) {
      // Names come from the fixed local catalog, never from a URL supplied by the model.
      if (!/^(get_status|list_papers|get_paper|list_notes|get_note|read_pages|search_text)$/.test(name)) throw new BridgeError('UNSUPPORTED_CAPABILITY', 'This tool is not implemented by this adapter.');
      return post('/api/mcp/tools/' + name, args, signal);
    },
    async readResource(uri, signal) {
      if (typeof uri !== 'string' || !uri.startsWith('paperdesk://papers/') || uri.length > 1024) throw new BridgeError('VALIDATION_ERROR', 'Unsupported PaperDesk resource URI.');
      return post('/api/mcp/resources/read', {uri}, signal);
    },
    scrub,
  };
}

export function failure(error) {
  return {ok: false, status: 'failed', data: null, error: {
    code: error instanceof BridgeError ? error.code : 'INTERNAL_ERROR',
    message: error instanceof BridgeError ? error.message : 'The PaperDesk adapter could not complete this request.',
  }};
}
