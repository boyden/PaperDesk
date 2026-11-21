// Reads a candidate's bytes from the extension context with the browser's own access to that site (its cookies
// stay with that site; nothing is forwarded to PaperDesk). Stops early on non-PDF content or oversize files.
import {dispositionFilename, hasPdfSignature, SIGNATURE_WINDOW} from './detect.js';

export const MAX_BYTES = 80 * 1024 * 1024; // PD-LIB-001; PaperDesk enforces the same limit again.
export const HEADERS_TIMEOUT = 60 * 1000; // no response headers by then: the request is stopped and reported as such

export class FetchError extends Error {
  constructor(code, detail = '', {redirectHost = ''} = {}) {
    super(code);
    this.code = code;
    this.detail = detail;
    this.redirectHost = redirectHost; // host only (never the full, possibly signed, address)
  }
}

// 401 asks for sign-in; 403 is the site refusing this request, which is not proof the user is signed out (r1).
function statusCode(status) {
  if (status === 401) return 'login';
  if (status === 403) return 'forbidden';
  if (status === 404 || status === 410) return 'not_found';
  return 'http';
}

/**
 * fetchPdf(url, {signal, fetchImpl, maxBytes, isOwnUrl, referer, withReferer, timeoutMs}) -> {bytes, finalUrl, filename, refererApplied}
 * `withReferer(url, referer, request)` (lib/referer.js) puts a Referer rule in place for this one request only and
 * removes it once the headers arrive or the request fails, is cancelled or times out.
 * Throws FetchError with code: network | login | forbidden | not_found | http | redirected_own | too_large | not_pdf |
 * timeout | cancelled.
 */
export async function fetchPdf(url, {signal, fetchImpl = globalThis.fetch, maxBytes = MAX_BYTES, isOwnUrl = () => false,
                                     referer = '', withReferer = null, timeoutMs = HEADERS_TIMEOUT} = {}) {
  const local = new AbortController();
  const stop = () => local.abort();
  if (signal?.aborted) stop(); else signal?.addEventListener('abort', stop, {once: true});
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; local.abort(); }, timeoutMs);
  const request = () => fetchImpl(url, {credentials: 'include', redirect: 'follow', cache: 'no-store', signal: local.signal});
  let response, refererApplied = false;
  try {
    if (withReferer && referer) ({response, applied: refererApplied} = await withReferer(url, referer, request));
    else response = await request();
  } catch (error) {
    throw new FetchError(timedOut ? 'timeout' : signal?.aborted ? 'cancelled' : 'network', timedOut ? String(Math.round(timeoutMs / 1000)) : String(error?.message || ''));
  } finally {
    clearTimeout(timer);
  }
  try {
    return await readPdf(url, response, {signal, maxBytes, isOwnUrl, refererApplied});
  } finally {
    signal?.removeEventListener('abort', stop);
  }
}

const hostOf = value => { try { return new URL(value).host; } catch { return ''; } };

async function readPdf(url, response, {signal, maxBytes, isOwnUrl, refererApplied}) {
  const finalUrl = response.url || url;
  if (isOwnUrl(finalUrl)) throw new FetchError('redirected_own');
  if (!response.ok) {
    // A redirect to another host is named (host only): the temporary Referer is set on the first address only.
    const moved = hostOf(finalUrl) !== hostOf(url) ? hostOf(finalUrl) : '';
    throw new FetchError(statusCode(response.status), String(response.status), {redirectHost: moved});
  }
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) throw new FetchError('too_large');
  const reader = response.body?.getReader();
  const chunks = [];
  let total = 0, checked = false;
  try {
    if (!reader) {
      const whole = new Uint8Array(await response.arrayBuffer());
      chunks.push(whole);
      total = whole.length;
    } else {
      for (;;) {
        const {done, value} = await reader.read();
        if (done) break;
        chunks.push(value);
        total += value.length;
        if (total > maxBytes) throw new FetchError('too_large');
        if (!checked && total >= SIGNATURE_WINDOW) {
          checked = true;
          if (!hasPdfSignature(concat(chunks, SIGNATURE_WINDOW))) throw new FetchError('not_pdf');
        }
      }
    }
  } catch (error) {
    reader?.cancel().catch(() => {});
    if (error instanceof FetchError) throw error;
    throw new FetchError(signal?.aborted ? 'cancelled' : 'network', String(error?.message || ''));
  }
  if (total > maxBytes) throw new FetchError('too_large');
  const bytes = concat(chunks, total);
  if (!hasPdfSignature(bytes)) throw new FetchError('not_pdf');
  return {bytes, finalUrl, filename: dispositionFilename(response.headers.get('content-disposition')), refererApplied};
}

function concat(chunks, limit) {
  const out = new Uint8Array(Math.min(limit, chunks.reduce((sum, chunk) => sum + chunk.length, 0)));
  let offset = 0;
  for (const chunk of chunks) {
    if (offset >= out.length) break;
    const part = chunk.subarray(0, out.length - offset);
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}
