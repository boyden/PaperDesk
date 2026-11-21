// PDF candidate detection (PD-EXT-001). Pure functions: no chrome.* access, unit-tested in app/tests.
// A candidate is only a URL worth fetching; it becomes a PDF only after its bytes carry the %PDF- signature.

export const PDF_MIME = new Set(['application/pdf', 'application/x-pdf', 'application/acrobat', 'applications/vnd.pdf', 'text/pdf']);
// Servers often label PDFs as generic binary; those count only with a .pdf file name in Content-Disposition.
const GENERIC_BINARY = new Set(['application/octet-stream', 'binary/octet-stream', 'application/download', 'application/force-download', 'application/x-download']);
const FRAME_TYPES = new Set(['main_frame', 'sub_frame', 'object']);
export const SIGNATURE_WINDOW = 1024;
const SIGNATURE = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-

export function mimeType(value) {
  return String(value || '').split(';')[0].trim().toLowerCase();
}

export function header(headers, name) {
  const wanted = name.toLowerCase();
  const found = (headers || []).find(item => String(item.name).toLowerCase() === wanted);
  return found ? String(found.value ?? '') : '';
}

/** File name from a Content-Disposition header (RFC 6266 filename* preferred), or ''. */
export function dispositionFilename(value) {
  const text = String(value || '');
  const extended = text.match(/filename\*\s*=\s*([^']*)'[^']*'([^;]+)/i);
  if (extended) {
    try { return basename(decodeURIComponent(extended[2].trim().replace(/^"|"$/g, ''))); } catch { /* fall through */ }
  }
  const plain = text.match(/filename\s*=\s*("((?:[^"\\]|\\.)*)"|[^;]+)/i);
  if (!plain) return '';
  return basename((plain[2] !== undefined ? plain[2].replace(/\\(.)/g, '$1') : plain[1]).trim());
}

export function basename(path) {
  return String(path || '').split(/[\\/]/).pop().trim();
}

export const hasPdfName = name => /\.pdf$/i.test(String(name || '').trim());

export function normalizeUrl(url) {
  try {
    const parsed = new URL(url);
    parsed.hash = '';
    return parsed.href;
  } catch {
    return '';
  }
}

export function isWebUrl(url) {
  try {
    return ['http:', 'https:'].includes(new URL(url).protocol);
  } catch {
    return false;
  }
}

/** Origins treated as PaperDesk itself: the paired server, including its 127.0.0.1/localhost alias. */
export function ownOrigins(server) {
  try {
    const parsed = new URL(server);
    const port = parsed.port ? ':' + parsed.port : '';
    return new Set([parsed.origin, `http://127.0.0.1${port}`, `http://localhost${port}`]);
  } catch {
    return new Set();
  }
}

export function isOwnUrl(url, own) {
  try {
    return own.has(new URL(url).origin);
  } catch {
    return false;
  }
}

/** Browser pages where an extension cannot read or fetch content. */
export function isRestrictedUrl(url) {
  const text = String(url || '');
  return /^(chrome|edge|about|chrome-extension|devtools|view-source|file|data|blob|javascript):/i.test(text)
    || /^https:\/\/(chromewebstore\.google\.com|chrome\.google\.com\/webstore)/i.test(text);
}

export function urlFilename(url) {
  try {
    return basename(decodeURIComponent(new URL(url).pathname));
  } catch {
    return '';
  }
}

export function displayFilename(...names) {
  const name = names.map(basename).find(Boolean) || 'document.pdf';
  return (hasPdfName(name) ? name : name + '.pdf').slice(-200);
}

/**
 * A PDF the browser actually loaded in a frame (webRequest.onHeadersReceived details), or null. A PDF opened as the
 * page itself (main_frame) has that PDF page as `pageUrl`, the page the user is on (PD-EXT-001 来源记录); for a PDF
 * embedded in a page the worker reads the tab's address instead.
 */
export function candidateFromResponse(details, own) {
  if (!details || !FRAME_TYPES.has(details.type) || !(details.tabId >= 0) || details.statusCode !== 200) return null;
  if (!isWebUrl(details.url) || isOwnUrl(details.url, own) || (details.initiator && isOwnUrl(details.initiator, own))) return null;
  const type = mimeType(header(details.responseHeaders, 'content-type'));
  const name = dispositionFilename(header(details.responseHeaders, 'content-disposition'));
  if (!PDF_MIME.has(type) && !(GENERIC_BINARY.has(type) && hasPdfName(name))) return null;
  const url = normalizeUrl(details.url);
  return {url, source: 'response', filename: displayFilename(name, urlFilename(details.url)), tabId: details.tabId,
          pageUrl: details.type === 'main_frame' ? url : ''};
}

/** A user-started download that looks like a PDF (downloads.onCreated item), or null. Bytes are checked later. */
export function candidateFromDownload(item, own) {
  if (!item) return null;
  const url = item.finalUrl || item.url || '';
  const type = mimeType(item.mime);
  const name = basename(item.filename) || urlFilename(url);
  const looksPdf = PDF_MIME.has(type) || ((!type || GENERIC_BINARY.has(type)) && (hasPdfName(name) || hasPdfName(urlFilename(url))));
  if (!looksPdf || isOwnUrl(url, own) || (item.referrer && isOwnUrl(item.referrer, own))) return null;
  if (!isWebUrl(url)) {
    // Page-generated (blob:/data:) downloads cannot be fetched again by the extension.
    return /^(blob|data):/i.test(url) ? {url: 'download:' + item.id, source: 'download', filename: displayFilename(name), blocked: 'generated'} : null;
  }
  return {url: normalizeUrl(url), source: 'download', filename: displayFilename(name, urlFilename(url))};
}

/**
 * Explicit paper PDF links declared by a paper page: Highwire `citation_pdf_url` meta tags and
 * `<link rel="alternate" type="application/pdf">`. Other links (supplements, references) are never guessed.
 * page = {url, title, venue, citation: [string], alternates: [string]} as read from the DOM.
 */
export function candidatesFromPage(page, own, limit = 3) {
  if (!page || !isWebUrl(page.url) || isOwnUrl(page.url, own)) return [];
  const seen = new Set(), found = [];
  // citation_pdf_url is the publisher's statement of the article PDF; alternates are used only without it.
  const declared = page.citation?.length ? page.citation : page.alternates || [];
  // The page's declared article title names its candidates; a bare file name like 9.pdf is not readable.
  const title = String(page.title || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  const venue = String(page.venue || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  for (const raw of declared) {
    let url;
    try { url = normalizeUrl(new URL(String(raw).trim(), page.url).href); } catch { continue; }
    if (!url || !isWebUrl(url) || isOwnUrl(url, own) || seen.has(url)) continue;
    seen.add(url);
    found.push({url, source: 'page', filename: displayFilename(urlFilename(url)), title, venue, pageUrl: normalizeUrl(page.url)});
    if (found.length >= limit) break;
  }
  return found;
}

/** True when the first kilobyte contains %PDF- (the PDF header may follow a few junk bytes). */
export function hasPdfSignature(bytes) {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  const end = Math.min(view.length, SIGNATURE_WINDOW) - SIGNATURE.length;
  for (let i = 0; i <= end; i++) {
    let match = true;
    for (let j = 0; j < SIGNATURE.length; j++) {
      if (view[i + j] !== SIGNATURE[j]) { match = false; break; }
    }
    if (match) return true;
  }
  return false;
}

/** Host permission pattern for one site, e.g. https://example.org/* (port-independent, as Chrome matches). */
export function sitePattern(url) {
  try {
    const parsed = new URL(url);
    return isWebUrl(url) ? `${parsed.protocol}//${parsed.hostname}/*` : '';
  } catch {
    return '';
  }
}

/** Runs inside the page (chrome.scripting.executeScript): reads only the declared PDF links. */
export function readDeclaredPdfLinks() {
  const values = selector => [...document.querySelectorAll(selector)].map(node => node.getAttribute('content') || node.getAttribute('href') || '').filter(Boolean);
  return {
    url: location.href,
    contentType: document.contentType || '',
    // The article's structured title only (never document.title, the tab title): Highwire, Dublin Core, Open Graph.
    title: values('meta[name="citation_title" i]')[0] || values('meta[name="dc.title" i]')[0] || values('meta[property="og:title" i]')[0] || '',
    // The article's structured venue (PD-LIB-003): journal, conference, PRISM, or a non-URL Dublin Core source.
    venue: values('meta[name="citation_journal_title" i]')[0] || values('meta[name="citation_conference_title" i]')[0] || values('meta[name="prism.publicationName" i]')[0] || values('meta[name="dc.source" i]').find(v => !/^https?:/i.test(v)) || (values('meta[name="citation_arxiv_id" i]')[0] ? 'arXiv' : ''),
    citation: values('meta[name="citation_pdf_url" i]'),
    alternates: values('link[rel~="alternate" i][type="application/pdf" i]'),
  };
}
