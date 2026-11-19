// Reads a candidate's bytes from the extension context with the browser's own access to that site (its cookies
// stay with that site; nothing is forwarded to PaperDesk). Stops early on non-PDF content or oversize files.
import {dispositionFilename, hasPdfSignature, SIGNATURE_WINDOW} from './detect.js';

export const MAX_BYTES = 80 * 1024 * 1024; // PD-LIB-001; PaperDesk enforces the same limit again.

export class FetchError extends Error {
  constructor(code, detail = '') {
    super(code);
    this.code = code;
    this.detail = detail;
  }
}

function statusCode(status) {
  if (status === 401 || status === 403) return 'login';
  if (status === 404 || status === 410) return 'not_found';
  return 'http';
}

/**
 * fetchPdf(url, {signal, fetchImpl, maxBytes, isOwnUrl}) -> {bytes, finalUrl, filename}
 * Throws FetchError with code: network | login | not_found | http | redirected_own | too_large | not_pdf | cancelled.
 */
export async function fetchPdf(url, {signal, fetchImpl = globalThis.fetch, maxBytes = MAX_BYTES, isOwnUrl = () => false} = {}) {
  let response;
  try {
    response = await fetchImpl(url, {credentials: 'include', redirect: 'follow', cache: 'no-store', signal});
  } catch (error) {
    throw new FetchError(signal?.aborted ? 'cancelled' : 'network', String(error?.message || ''));
  }
  const finalUrl = response.url || url;
  if (isOwnUrl(finalUrl)) throw new FetchError('redirected_own');
  if (!response.ok) throw new FetchError(statusCode(response.status), String(response.status));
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
  return {bytes, finalUrl, filename: dispositionFilename(response.headers.get('content-disposition'))};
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
