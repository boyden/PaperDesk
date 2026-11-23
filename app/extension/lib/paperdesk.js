// Calls to the local PaperDesk server. The browser adds this extension's chrome-extension:// Origin, which
// PaperDesk binds at pairing; the per-connection secret travels only as a bearer token to PaperDesk.

export const DEFAULT_SERVER = 'http://127.0.0.1:8421';

/** Accepts only a loopback PaperDesk address such as http://127.0.0.1:8421; returns its origin or ''. */
export function normalizeServer(value) {
  try {
    const parsed = new URL(String(value || '').trim());
    if (parsed.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(parsed.hostname)) return '';
    if (parsed.username || parsed.password || (parsed.pathname !== '/' && parsed.pathname !== '') || parsed.search || parsed.hash) return '';
    return parsed.origin;
  } catch {
    return '';
  }
}

// The page address to send as the source (PD-EXT-001 来源记录, HOF-20261122-023), the same rule as PaperDesk's
// library.rules.safe_source_url: no fragment and no user:password; a pre-signed link (S3 / CloudFront / Google / Azure
// signature parameters) has no usable address and is not sent at all (the source stays unknown); other secret-bearing
// parameters (tokens, sessions, keys, codes, passwords, hashes) are removed and the rest of the address kept. '' when
// nothing safe remains or the result is over 2048 characters. PaperDesk applies the same rule again on its side.
const SIGNED_PARAM = /^(?:x-amz-.*|x-goog-.*|awsaccesskeyid|signature|key-pair-id|policy|sig|se|sp|sv|skoid|sktid)$/i;
const SECRET_PARAM = /^(?:.*token.*|.*secret.*|.*passw.*|pwd|auth|authorization|.*session.*|.*sessid|sid|tid|code|state|ticket|key|.*api[-_]?key.*|apikey|access[-_]?key|credential.*|.*signature.*|expires?|exp|hash|md5|hmac|nonce|otp|login|user(?:name)?|email)$/i;
export function safeSourceUrl(value) {
  if (typeof value !== 'string' || !/^https?:\/\//i.test(value.trim())) return '';
  let url;
  try { url = new URL(value.trim()); } catch { return ''; }
  if (!url.hostname) return '';
  const keys = [...url.searchParams.keys()];
  if (keys.some(key => SIGNED_PARAM.test(key))) return '';
  url.hash = ''; url.username = ''; url.password = '';
  if (keys.some(key => SECRET_PARAM.test(key))) {
    const kept = [...url.searchParams].filter(([key]) => !SECRET_PARAM.test(key));
    url.search = new URLSearchParams(kept).toString();
  }
  return url.href.length <= 2048 ? url.href : '';
}

export class PaperDeskError extends Error {
  // kind: offline | unpaired | revoked | rejected | server
  constructor(kind, detail = '', status = 0) {
    super(kind);
    this.kind = kind;
    this.detail = detail;
    this.status = status;
  }
}

const REVOKED_DETAIL = '此扩展连接已在PaperDesk设置中撤销，请重新配对';

export function createClient({server, secret = '', fetchImpl = globalThis.fetch, timeoutMs = 120000}) {
  async function call(path, {json, form} = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response;
    try {
      response = await fetchImpl(server + '/api/extension/v1/' + path, {
        method: 'POST', cache: 'no-store', credentials: 'omit', signal: controller.signal,
        headers: {...(secret ? {Authorization: 'Bearer ' + secret} : {}), ...(json ? {'Content-Type': 'application/json'} : {})},
        body: form || JSON.stringify(json || {}),
      });
    } catch (error) {
      throw new PaperDeskError('offline', String(error?.message || ''));
    } finally {
      clearTimeout(timer);
    }
    let body = {};
    try { body = await response.json(); } catch { /* keep {} */ }
    if (response.ok) return body;
    const detail = typeof body.detail === 'string' ? body.detail : '';
    if (response.status === 401) throw new PaperDeskError('unpaired', detail, 401);
    if (response.status === 403 && detail === REVOKED_DETAIL) throw new PaperDeskError('revoked', detail, 403);
    if (response.status >= 500) throw new PaperDeskError('server', detail, response.status);
    throw new PaperDeskError('rejected', detail, response.status);
  }
  return {
    pair: (code, name) => call('pair', {json: {code, name}}),
    connection: () => call('connection', {json: {}}),
    // paperId: the paper this request reported earlier, so PaperDesk can confirm its deletion (never its presence).
    lookup: (requestId, paperId) => call('imports/lookup', {json: {request_id: requestId, ...(paperId ? {paper_id: paperId} : {})}}),
    // pageUrl: the page the user was on when this PDF was found, the article page (检查此页) or the PDF page itself
    // (PD-EXT-001 来源记录); PaperDesk makes it the current source of the PDF this request writes. Never the downloaded
    // file's address, a referrer or a DOI; '' when unknown (a download). Only its safe form is sent (`safeSourceUrl`:
    // no credentials, signatures or tokens); without one the field is left out and the import goes ahead.
    // pageTitle: that checked page's structured article title (citation_title, DC.title or og:title), which PaperDesk
    // compares with the PDF's own title for the same-title check (PD-EXT-001); never the tab title.
    // folderIds: the folders the user chose before "保存到文献库" (PD-EXT-001 r18); none means 未分类.
    // pageVenue: that checked page's structured venue; PaperDesk uses it only when the page title matches the PDF.
    // pageAuthors: that checked page's author list (citation_author / DC.creator), sent as a JSON array under the same rule.
    // updateOf: the paper id of a "检查更新" (PD-EXT-001 r25): identical bytes answer existing for that paper, changed bytes
    // wait for Replace / Keep on that paper only and never create a paper. Never sent together with folders.
    submit(requestId, bytes, filename, pageUrl = '', pageTitle = '', folderIds = [], pageVenue = '', updateOf = '', pageAuthors = []) {
      const form = new FormData();
      form.append('request_id', requestId);
      const page = safeSourceUrl(pageUrl);
      if (page) form.append('page_url', page);
      if (typeof pageTitle === 'string' && pageTitle.trim()) form.append('page_title', pageTitle.trim().slice(0, 1200));
      if (Array.isArray(folderIds) && folderIds.length) form.append('folder_ids', JSON.stringify(folderIds));
      if (typeof pageVenue === 'string' && pageVenue.trim()) form.append('page_venue', pageVenue.trim().slice(0, 1000));
      if (typeof updateOf === 'string' && updateOf) form.append('update_of', updateOf);
      const authors = Array.isArray(pageAuthors) ? pageAuthors.filter(name => typeof name === 'string' && name.trim()) : [];
      if (authors.length) form.append('page_authors', JSON.stringify(authors));
      form.append('file', new Blob([bytes], {type: 'application/pdf'}), filename);
      return call('imports', {form});
    },
    // The user's choice for a pending request: {action: 'check', title} | {action: 'replace' | 'attach', paper_id,
    // revision} | {action: 'import'} | {action: 'keep'}. PaperDesk re-checks before it writes.
    resolve: (requestId, choice) => call('imports/resolve', {json: {request_id: requestId, ...choice}}),
    // The folder tree for choosing folders before a save; no paper needed.
    folders: () => call('folders', {json: {}}),
    membership: requestId => call('imports/membership', {json: {request_id: requestId}}),
    addFolders: (requestId, folderIds) => call('imports/folders', {json: {request_id: requestId, folder_ids: folderIds}}),
  };
}
